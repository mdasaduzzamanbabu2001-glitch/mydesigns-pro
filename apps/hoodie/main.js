'use strict';

const { BrowserWindow, dialog, ipcMain, shell } = require('electron');
const { spawn } = require('node:child_process');
const { scrypt, timingSafeEqual } = require('node:crypto');
const { createReadStream } = require('node:fs');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { createInterface } = require('node:readline');
const { promisify } = require('node:util');

const directory = path.join(os.homedir(), '.protoolsuite-hoodie-admin');
const python = path.join(directory, 'venv', process.platform === 'win32' ? 'Scripts/python.exe' : 'bin/python');
const script = path.join(directory, 'engine', 'worker.py');
const derive = promisify(scrypt);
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
const imageExtensions = ['png', 'jpg', 'jpeg', 'webp', 'tif', 'tiff', 'bmp'];
let win;
let unlocked = false;
let checking = false;
let generation = 0;
let retryAt = 0;
let worker;
let requestId = 0;
let actionPending = false;
const pending = new Map();

async function configuration() {
    try {
        const record = JSON.parse(await fs.readFile(path.join(directory, 'admin.json'), 'utf8'));
        if (!/^[a-f0-9]{64}$/.test(record.salt) || !/^[a-f0-9]{128}$/.test(record.digest)) return null;
        await Promise.all([fs.access(python), fs.access(script)]);
        return record;
    } catch (_) { return null; }
}

function lock() {
    generation++;
    unlocked = false;
    if (win && !win.isDestroyed()) win.webContents.send('hoodie:locked');
}

async function unlock(password) {
    const now = Date.now();
    if (checking || now < retryAt) throw new Error('Wait a moment and try again.');
    if (typeof password !== 'string' || Buffer.byteLength(password) > 256) throw new Error('Invalid password.');
    checking = true;
    const attempt = generation;
    try {
        const record = await configuration();
        if (!record) throw new Error('The private admin setup is missing on this account.');
        const actual = await derive(password, Buffer.from(record.salt, 'hex'), 64);
        if (!timingSafeEqual(actual, Buffer.from(record.digest, 'hex'))) {
            retryAt = Date.now() + 2000;
            throw new Error('Incorrect admin password.');
        }
        if (attempt !== generation) throw new Error('Unlock cancelled.');
        unlocked = true;
        return { unlocked: true };
    } finally {
        checking = false;
    }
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
        if (child === worker) stopWorker(new Error('Hoodie engine unavailable. Run the private admin setup again.'));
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

function requireSession(session) {
    if (!unlocked || session !== generation) throw new Error('Unlock Hoodie Studio to continue.');
}

async function upload(action, tone, session) {
    const template = action === 'template';
    if (!template && !['white', 'black', 'grey'].includes(tone)) throw new Error('Unknown hoodie colour.');
    const result = await dialog.showOpenDialog(win, {
        properties: template ? ['openFile'] : ['openFile', 'multiSelections'],
        filters: [{ name: template ? 'PSD template' : 'Design images', extensions: template ? ['psd'] : imageExtensions }]
    });
    requireSession(session);
    if (result.canceled) return null;
    const limit = 100 * 1024 * 1024;
    const uploads = [];
    let size = 0;
    for (const filename of result.filePaths) {
        if (!await fs.stat(filename).then(stat => stat.isFile())) throw new Error('Choose regular files.');
        const chunks = [];
        for await (const chunk of createReadStream(filename)) {
            size += chunk.length;
            if (size > limit) throw new Error('Select up to 100 MB at a time.');
            chunks.push(chunk);
        }
        uploads.push({ field: template ? 'file' : 'files', name: path.basename(filename), data: Buffer.concat(chunks).toString('base64') });
    }
    requireSession(session);
    return callWorker(['POST', template ? '/api/psd/hoodie' : '/api/designs/' + tone], { uploads });
}

async function operate(action, value, session) {
    if (action === 'designs' || action === 'template') return upload(action, value, session);
    if (action === 'output') {
        const result = await dialog.showOpenDialog(win, { properties: ['openDirectory', 'createDirectory'] });
        requireSession(session);
        if (result.canceled) return null;
        return callWorker(paths.output, { body: { path: result.filePaths[0] } });
    }
    if (action === 'openOutput') {
        const state = await callWorker(paths.state);
        requireSession(session);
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

ipcMain.handle('hoodie:request', async (event, action, value) => {
    if (!win || event.sender !== win.webContents || event.senderFrame !== win.webContents.mainFrame) {
        throw new Error('Invalid Hoodie Studio window.');
    }
    if (action === 'access') return { unlocked, configured: Boolean(await configuration()) };
    if (action === 'lock') { lock(); return { unlocked: false }; }
    if (action === 'unlock') return unlock(value);
    const session = generation;
    requireSession(session);
    const readOnly = ['state', 'progress', 'templates'].includes(action);
    if (!readOnly && actionPending) throw new Error('Wait for the current action to finish.');
    if (!readOnly) actionPending = true;
    try {
        const result = await operate(action, value, session);
        requireSession(session);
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
        if (mainFrame && !inPlace) lock();
    });
    win.on('hide', lock);
    if (!background) win.once('ready-to-show', () => win?.show());
    win.once('closed', () => { win = null; cleanup(); });
    win.loadFile(path.join(__dirname, 'index.html')).catch(error => {
        console.error('Hoodie Studio failed to load:', error.message);
        win?.destroy();
    });
}

function cleanup() {
    lock();
    stopWorker(new Error('Hoodie Studio closed.'));
}

module.exports = { createWindow, getWindow: () => win, cleanup };
