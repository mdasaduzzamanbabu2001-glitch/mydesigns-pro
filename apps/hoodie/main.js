'use strict';

const { BrowserWindow, dialog, ipcMain, shell } = require('electron');
const { execFile, spawn } = require('node:child_process');
const { createReadStream } = require('node:fs');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { createInterface } = require('node:readline');
const { trackMockups } = require('../task-notifications');
const { removeMockupDesign } = require('../mockup-thumbnail');
const { importDesignBatch, pasteDesignFromClipboard, startDesignBatch } = require('../import-design-batch');

const directory = path.join(os.homedir(), '.protoolsuite-hoodie-admin');
const designs = path.join(directory, 'data', 'designs');
const python = path.join(directory, 'venv', process.platform === 'win32' ? 'Scripts/python.exe' : 'bin/python');
const script = path.join(directory, 'engine', 'worker.py');
const paths = {
    state: ['GET', '/api/state'],
    templates: ['GET', '/api/psd'],
    progress: ['GET', '/api/progress'],
    settings: ['POST', '/api/settings'],
    output: ['POST', '/api/output'],
    generate: ['POST', '/api/generate'],
    stop: ['POST', '/api/stop'],
    reset: ['POST', '/api/reset']
};
const tones = ['white', 'black', 'grey'];
const imageExtensions = ['png', 'jpg', 'jpeg', 'webp', 'tif', 'tiff', 'bmp'];
let win;
let generation = 0;
let worker;
let requestId = 0;
let actionPending = false;
const pending = new Map();

async function engineReady() {
    try {
        await Promise.all([fs.access(python), fs.access(script)]);
        return true;
    } catch (_) { return false; }
}

function stopWorker(reason) {
    const child = worker;
    worker = undefined;
    child?.kill();
    for (const task of pending.values()) {
        clearTimeout(task.timer);
        task.reject(reason);
    }
    pending.clear();
}

function startWorker() {
    const child = spawn(python, ['-u', script], {
        env: { ...process.env, PYTHONIOENCODING: 'utf-8', MOCKUP_APP_DATA: path.join(directory, 'data') },
        windowsHide: true, stdio: ['pipe', 'pipe', 'pipe']
    });
    worker = child;
    child.stderr.resume();
    const failed = () => {
        if (child === worker) stopWorker(new Error('Hoodie engine unavailable. Run SETUP-HOODIE.bat again.'));
    };
    child.on('error', failed);
    child.on('exit', failed);
    child.stdin.on('error', failed);
    createInterface({ input: child.stdout }).on('line', line => {
        if (child !== worker) return;
        let message;
        try { message = JSON.parse(line); } catch (_) { failed(); return; }
        const task = pending.get(message.id);
        if (!task) return;
        pending.delete(message.id);
        clearTimeout(task.timer);
        if (message.ok) task.resolve(message.data);
        else task.reject(new Error(message.data?.error || 'Hoodie operation failed.'));
    });
    return child;
}

function callWorker([method, endpoint], { body, uploads } = {}) {
    const child = worker || startWorker();
    const id = ++requestId;
    return new Promise((resolve, reject) => {
        const timer = setTimeout(() => stopWorker(new Error('The Hoodie engine timed out.')), 120000);
        pending.set(id, { resolve, reject, timer });
        child.stdin.write(JSON.stringify({ id, method, path: endpoint, body, uploads }) + '\n');
    });
}

function requireWindow(session) {
    if (session !== generation) throw new Error('FB Hoodie Studio was closed or reloaded.');
}

async function upload(action, tone, session) {
    const template = action === 'template';
    if (!template && !tones.includes(tone)) throw new Error('Unknown hoodie colour.');
    const result = await dialog.showOpenDialog(win, {
        properties: template ? ['openFile'] : ['openFile', 'multiSelections'],
        filters: [{ name: template ? 'PSD template' : 'Design images', extensions: template ? ['psd'] : imageExtensions }]
    });
    requireWindow(session);
    if (result.canceled) return null;
    if (!template) {
        const state = await callWorker(paths.state);
        requireWindow(session);
        if (state.running) throw new Error('Wait for the current mockup batch to finish.');
        await importDesignBatch({
            files: result.filePaths,
            designs, tone,
            extensions: imageExtensions,
            assertActive: () => requireWindow(session)
        });
        requireWindow(session);
        return callWorker(paths.state);
    }
    const limit = 100 * 1024 * 1024;
    const uploads = [];
    let size = 0;
    for (const filename of result.filePaths) {
        if (!await fs.stat(filename).then(stat => stat.isFile())) throw new Error('Choose regular files.');
        const chunks = [];
        for await (const chunk of createReadStream(filename)) {
            size += chunk.length;
            if (size > limit) throw new Error('Choose a PSD template up to 100 MB.');
            chunks.push(chunk);
        }
        uploads.push({ field: 'file', name: path.basename(filename), data: Buffer.concat(chunks).toString('base64') });
    }
    requireWindow(session);
    return callWorker(['POST', '/api/psd/hoodie'], { uploads });
}

async function operate(action, value, session) {
    if (action === 'pasteDesign') return pasteDesignFromClipboard({
        window: win, designs, extensions: imageExtensions,
        assertActive: () => requireWindow(session),
        readState: () => callWorker(paths.state),
    });
    if (action === 'removeDesign') {
        const state = await callWorker(paths.state);
        requireWindow(session);
        if (state.running) throw new Error('Wait for the current mockup batch to finish.');
        await removeMockupDesign(designs, tones, imageExtensions, value);
        return callWorker(paths.state);
    }
    if (action === 'generate') return startDesignBatch(designs, () => {
        requireWindow(session);
        return callWorker(paths.generate);
    });
    if (action === 'designs' || action === 'template') return upload(action, value, session);
    if (action === 'output') {
        const result = await dialog.showOpenDialog(win, { properties: ['openDirectory', 'createDirectory'] });
        requireWindow(session);
        if (result.canceled) return null;
        return callWorker(paths.output, { body: { path: result.filePaths[0] } });
    }
    if (action === 'openOutput') {
        const state = await callWorker(paths.state);
        requireWindow(session);
        if (!state.output_dir) throw new Error('Choose an output folder first.');
        const error = await shell.openPath(state.output_dir);
        if (error) throw new Error(error);
        return null;
    }
    if (action === 'settings') {
        const quality = value?.quality;
        const trim = value?.trim;
        if (!Number.isInteger(quality) || quality < 60 || quality > 100 || typeof trim !== 'boolean') {
            throw new Error('Choose a JPG quality from 60 to 100.');
        }
        return callWorker(paths.settings, { body: { quality, trim } });
    }
    if (!Object.hasOwn(paths, action)) throw new Error('Unknown Hoodie operation.');
    return callWorker(paths[action]);
}

// Decode images in a separate process so large PNGs cannot block Electron's main thread.
const previewProgram = [
    'import sys',
    'from PIL import Image, ImageOps',
    'size = int(sys.argv[2])',
    'with Image.open(sys.argv[1]) as source:',
    '    source.draft(None, (size, size))',
    '    image = ImageOps.exif_transpose(source)',
    '    if image.mode not in ("RGB", "RGBA"):',
    '        image = image.convert("RGBA")',
    '    image.thumbnail((size, size), Image.Resampling.LANCZOS)',
    '    image.save(sys.stdout.buffer, format="PNG", compress_level=1)',
].join('\n');

const thumbnailTasks = new Set();

async function loadPreview(request, size) {
    const { tone, name } = request || {};
    if (!tones.includes(tone) || typeof name !== 'string' ||
        name !== path.basename(name) || /[\\/:]/.test(name) ||
        !imageExtensions.includes(path.extname(name).slice(1).toLowerCase())) return null;
    const file = path.join(designs, tone, name);
    const session = generation;
    try {
        if (!(await fs.lstat(file)).isFile() || session !== generation) return null;
        const activeForSize = [...thumbnailTasks].filter(task => task.size === size).length;
        if (activeForSize >= (size === 160 ? 2 : 1)) return null;
        return await new Promise(resolve => {
            const child = execFile(python, ['-I', '-c', previewProgram, file, String(size)], {
                encoding: 'buffer', maxBuffer: 8 * 1024 * 1024, timeout: 20000, windowsHide: true
            }, (error, bytes) => {
                thumbnailTasks.delete(task);
                resolve(!error && session === generation && bytes.length
                    ? 'data:image/png;base64,' + bytes.toString('base64') : null);
            });
            const task = { child, size };
            thumbnailTasks.add(task);
        });
    } catch (_) {
        return null;
    }
}

ipcMain.handle('hoodie:request', async (event, action, value) => {
    if (!win || event.sender !== win.webContents || event.senderFrame !== win.webContents.mainFrame) {
        throw new Error('Invalid FB Hoodie Studio window.');
    }
    if (action === 'thumbnail') return loadPreview(value, 160);
    if (action === 'preview') return loadPreview(value, 1200);
    if (action === 'engineStatus') return { ready: await engineReady() };
    const session = generation;
    if (!worker && !await engineReady()) throw new Error('Run SETUP-HOODIE.bat to install the engine.');
    requireWindow(session);
    const readOnly = ['state', 'progress', 'templates'].includes(action);
    if (!readOnly && actionPending) throw new Error('Wait for the current action to finish.');
    if (!readOnly) actionPending = true;
    try {
        const result = await operate(action, value, session);
        if (action === 'generate') {
            const jobWorker = worker;
            trackMockups('FB Hoodie Studio', result, () => callWorker(paths.progress),
                () => Boolean(win && !win.isDestroyed() && jobWorker && worker === jobWorker));
        }
        requireWindow(session);
        return result;
    } finally {
        if (!readOnly) actionPending = false;
    }
});

function createWindow({ background = false } = {}) {
    win = new BrowserWindow({
        width: 1200, height: 800, minWidth: 820, minHeight: 620, show: false,
        autoHideMenuBar: true, backgroundColor: '#071929',
        icon: path.join(__dirname, '../../icon.png'),
        webPreferences: { preload: path.join(__dirname, 'preload.js'), sandbox: true, contextIsolation: true, devTools: false }
    });
    win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
    win.webContents.on('will-navigate', event => event.preventDefault());
    win.webContents.on('did-start-navigation', (_event, _url, inPlace, mainFrame) => {
        if (mainFrame && !inPlace) generation++;
    });
    if (!background) win.once('ready-to-show', () => win?.show());
    win.once('closed', () => { win = null; cleanup(); });
    win.loadFile(path.join(__dirname, 'index.html')).catch(error => {
        console.error('FB Hoodie Studio failed to load:', error.message);
        win?.destroy();
    });
}

function cleanup() {
    generation++;
    for (const { child } of thumbnailTasks) child.kill();
    thumbnailTasks.clear();
    stopWorker(new Error('FB Hoodie Studio closed.'));
}

module.exports = { createWindow, getWindow: () => win, cleanup };
