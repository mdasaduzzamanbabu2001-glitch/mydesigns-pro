'use strict';

const { app, BrowserWindow, dialog, ipcMain, session, shell } = require('electron');
const fs = require('node:fs/promises');
const { randomUUID } = require('node:crypto');
const path = require('node:path');
const os = require('node:os');
const { runLocalModel } = require('./local-model');

const MODEL_URL = 'https://deepai.org/machine-learning-model/torch-srgan';
const WEB_PARTITION = 'persist:upscaler-deepai';
const JOB_TIMEOUT = 120_000;
const USER_STOP = Symbol('user stopped upscaling');
const MAX_INPUT = 20 * 1024 * 1024;
const MAX_OUTPUT = 80 * 1024 * 1024;
const IMAGE_EXTENSIONS = new Map([
    ['image/png', 'png'], ['image/jpeg', 'jpg'], ['image/webp', 'webp']
]);

let win = null;
let processing = false;
let saving = false;
let result = null;
let controller = null;
let batchFolder = null;
let lastOutputFolder = null;
let sendToPixelcut = null;
const scaleFactor = value => [1, 2, 3, 4].includes(value) ? value : 4;
const BATCH_EXTENSIONS = new Set(['.png', '.jpg', '.jpeg', '.webp']);

function assertStudio(event) {
    if (!win || win.isDestroyed() || event.sender !== win.webContents ||
        event.senderFrame !== win.webContents.mainFrame) {
        throw new Error('This action is available in Upscaler Studio.');
    }
}

const HISTORY_LIMIT = 40;
const historyPath = () => path.join(app.getPath('userData'), 'upscaler-history.json');

async function readHistory() {
    try {
        return JSON.parse(await fs.readFile(historyPath(), 'utf8'));
    } catch (error) {
        if (error.code !== 'ENOENT') throw error;
        return {
            totals: { singleImages: 0, batchImages: 0, batches: 0, imageDurationMs: 0 },
            recent: []
        };
    }
}

async function recordHistory(run, startedAt, imageDurationMs) {
    try {
        const state = await readHistory();
        if (run.mode === 'batch') {
            state.totals.batches++;
            state.totals.batchImages += run.completed;
        } else {
            state.totals.singleImages += run.completed;
        }
        state.totals.imageDurationMs += imageDurationMs;
        state.recent.unshift({
            ...run,
            at: new Date().toISOString(),
            durationMs: Math.round(performance.now() - startedAt)
        });
        state.recent.length = Math.min(state.recent.length, HISTORY_LIMIT);
        const target = historyPath();
        const temporary = target + '.tmp';
        await fs.writeFile(temporary, JSON.stringify(state), { mode: 0o600 });
        await fs.rename(temporary, target);
    } catch (error) {
        console.warn('Could not save Upscaler history:', error.message);
    }
}

async function readOutput(response) {
    const chunks = [];
    let length = 0;
    for await (const chunk of response.body) {
        length += chunk.byteLength;
        if (length > MAX_OUTPUT) throw new Error('The result exceeds the 80 MB download limit.');
        chunks.push(chunk);
    }
    if (!length) throw new Error('DeepAI returned an empty image.');
    return Buffer.concat(chunks, length);
}

function putImageOnPage(base64, type, extension) {
    const picker = document.querySelector('#imgfile-input-image');
    const submit = document.querySelector('#modelSubmitButton');
    if (!picker || !submit) return false;
    const bytes = Uint8Array.from(atob(base64), char => char.charCodeAt(0));
    const files = new DataTransfer();
    files.items.add(new File([bytes], 'image.' + extension, { type }));
    picker.files = files.files;
    picker.dispatchEvent(new Event('change', { bubbles: true }));
    return true;
}

function readPageResult() {
    const dialogs = [...document.querySelectorAll('dialog[open]')];
    if (dialogs.some(dialog => dialog.id === 'out-of-credits-modal')) return { blocked: 'credits' };
    if (dialogs.some(dialog => /log in|sign up|sign in/i.test(dialog.innerText))) return { blocked: 'login' };
    if (dialogs.some(dialog => /captcha|verify (that )?you/i.test(dialog.innerText))) return { blocked: 'verification' };
    const output = document.querySelector('.try-it-result-area img[src*="/job-view-file/"]');
    return output?.currentSrc ? { url: output.currentSrc } : {};
}

async function runWebsiteJob(request, extension, job, report) {
    const partition = session.fromPartition(WEB_PARTITION);
    partition.setPermissionRequestHandler((_contents, _permission, callback) => callback(false));

    const worker = new BrowserWindow({
        show: false,
        skipTaskbar: true,
        webPreferences: {
            partition: WEB_PARTITION,
            sandbox: true,
            contextIsolation: true,
            nodeIntegration: false,
            backgroundThrottling: false
        }
    });
    const destroy = () => { if (!worker.isDestroyed()) worker.destroy(); };
    job.signal.addEventListener('abort', destroy, { once: true });
    worker.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
    worker.webContents.on('will-navigate', event => event.preventDefault());
    worker.webContents.on('will-redirect', (event, url) => {
        const destination = new URL(url);
        if (destination.origin !== 'https://deepai.org' || destination.pathname !== new URL(MODEL_URL).pathname) {
            event.preventDefault();
        }
    });
    const script = (source, gesture = false) => worker.webContents.executeJavaScript(source, gesture);
    const wait = () => new Promise(resolve => setTimeout(resolve, 450));
    try {
        report('Connecting to DeepAI');
        await worker.loadURL(MODEL_URL);
        if (worker.webContents.getURL() !== MODEL_URL) throw new Error('The DeepAI model page moved.');
        const base64 = Buffer.from(request.bytes).toString('base64');
        const args = [base64, request.type, extension].map(value => JSON.stringify(value)).join(',');
        if (!await script(`(${putImageOnPage})(${args})`)) {
            throw new Error('The DeepAI upload controls are unavailable.');
        }
        let submitted = false;
        while (!job.signal.aborted) {
            const state = await script(`(${readPageResult})()`);
            if (state.blocked === 'login') throw new Error('DeepAI is asking for sign-in. Guest access may be unavailable or used up.');
            if (state.blocked === 'credits') throw new Error('DeepAI is asking for credits for this request.');
            if (state.blocked === 'verification') throw new Error('DeepAI is asking for browser verification.');
            if (state.url) {
                const output = new URL(state.url);
                if (output.protocol !== 'https:' || output.hostname !== 'api.deepai.org' ||
                    output.username || output.password || output.port || !output.pathname.startsWith('/job-view-file/')) {
                    throw new Error('DeepAI returned an unexpected download address.');
                }
                report('Downloading upscaled image');
                const image = await partition.fetch(output, { signal: job.signal, redirect: 'error' });
                const type = (image.headers.get('content-type') || '').split(';')[0].toLowerCase();
                const outputExtension = IMAGE_EXTENSIONS.get(type);
                if (!image.ok || !outputExtension) throw new Error('The upscaled image could not be downloaded.');
                return { bytes: await readOutput(image), type, extension: outputExtension };
            }
            if (!submitted) {
                submitted = await script(`(() => {
                    const button = document.querySelector('#modelSubmitButton');
                    if (!button || button.disabled) return false;
                    button.click();
                    return true;
                })()`, true);
                if (submitted) report('DeepAI is processing the image');
            }
            await wait();
        }
        throw new Error('The DeepAI website request ended.');
    } finally {
        job.signal.removeEventListener('abort', destroy);
        destroy();
    }
}

async function upscale(event, request) {
    assertStudio(event);
    if (processing || saving) throw new Error('Wait for the current action to finish.');
    const localMode = request?.mode === 'local';
    const scale = scaleFactor(request?.scale);
    const extension = IMAGE_EXTENSIONS.get(request?.type);
    if (!extension || !(request.bytes instanceof Uint8Array) ||
        !request.bytes.length || request.bytes.length > MAX_INPUT) {
        throw new Error('Choose a PNG, JPG or WebP image up to 20 MB.');
    }

    const startedAt = performance.now();
    const history = {
        mode: localMode ? 'local' : 'online',
        name: typeof request.name === 'string' ? path.basename(request.name).slice(0, 180) : 'Image',
        completed: 0, total: 1, status: 'failed'
    };
    processing = true;
    result = null;
    const contents = event.sender;
    const report = (stage, percent) => {
        try {
            if (!contents.isDestroyed()) contents.send('upscaler:progress', { stage, percent });
        } catch (_) {} // The Studio may have closed while the job was running.
    };
    const job = new AbortController();
    controller = job;
    const timeout = setTimeout(() => job.abort(), localMode ? 10 * 60_000 : JOB_TIMEOUT);
    try {
        if (localMode) report('Preparing local engine');
        const { bytes, type, extension: outputExtension } = localMode
            ? await runLocalModel(request.bytes, extension, job.signal, MAX_OUTPUT, report, scale)
            : await runWebsiteJob(request, extension, job, report);
        job.signal.throwIfAborted();
        const name = outputName(request.name, outputExtension, localMode ? scale + 'x' : 'upscaled');
        result = { bytes, extension: outputExtension, type, name };
        history.completed = 1;
        history.status = 'completed';
        let savedName;
        let saveIssue;
        try {
            const folder = await singleOutputFolder(request.sourcePath, request.bytes);
            await fs.mkdir(folder, { recursive: true });
            savedName = path.basename(await writeOutput(folder, name, bytes));
        } catch (error) {
            saveIssue = error.message;
        }
        return { bytes, type, savedName, saveIssue };
    } catch (error) {
        if (job.signal.reason === USER_STOP) {
            history.status = 'stopped';
            return { stopped: true };
        }
        if (job.signal.aborted) throw new Error(localMode
            ? 'Local 4× timed out. Try a smaller image.'
            : 'DeepAI did not finish in time. Try again later.');
        if (!localMode && error instanceof TypeError) throw new Error('Could not connect to the DeepAI website. Try again.');
        throw error;
    } finally {
        clearTimeout(timeout);
        await recordHistory(history, startedAt, history.completed ? performance.now() - startedAt : 0);
        controller = null;
        processing = false;
    }
}

async function saveResult(event) {
    assertStudio(event);
    if (processing || saving || !result) return false;
    const { bytes, extension, name } = result;
    saving = true;
    try {
        const destination = await dialog.showSaveDialog(win, {
            title: 'Save upscaled image',
            defaultPath: name,
            filters: [{ name: extension.toUpperCase() + ' image', extensions: [extension] }]
        });
        if (destination.canceled || !destination.filePath) return false;
        await fs.writeFile(destination.filePath, bytes);
        return true;
    } finally {
        saving = false;
    }
}

async function sendSingleToPixelcut(event) {
    assertStudio(event);
    if (processing || saving || !result) return false;
    if (!sendToPixelcut) throw new Error('Pixelcut Studio is unavailable.');
    saving = true;
    let temporaryFolder;
    try {
        const { bytes, type, name } = result;
        temporaryFolder = await fs.mkdtemp(path.join(os.tmpdir(), 'suite-pixelcut-'));
        const sourcePath = path.join(temporaryFolder, name);
        await fs.writeFile(sourcePath, bytes, { mode: 0o600 });
        sendToPixelcut([{ sourcePath, name, type }], { foreground: true, temporaryFolder });
        temporaryFolder = null; // Pixelcut owns the file until its processing and history are complete.
        return true;
    } finally {
        if (temporaryFolder) await fs.rm(temporaryFolder, { recursive: true, force: true }).catch(() => {});
        saving = false;
    }
}

async function listBatchImages(folder) {
    const entries = await fs.readdir(folder, { withFileTypes: true });
    return entries.filter(entry => entry.isFile() && BATCH_EXTENSIONS.has(path.extname(entry.name).toLowerCase()))
        .map(entry => entry.name).sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));
}

async function chooseBatchFolder(event, scale) {
    assertStudio(event);
    if (processing || saving) return null;
    const selection = await dialog.showOpenDialog(win, { title: 'Choose a folder of images', properties: ['openDirectory'] });
    if (selection.canceled || !selection.filePaths.length) return null;
    const input = await fs.realpath(selection.filePaths[0]);
    const parent = path.dirname(input);
    const output = path.join(parent, scaleFactor(scale) + 'x Output Folder');
    if (input === parent || input.toLowerCase() === output.toLowerCase()) {
        throw new Error('Choose an input folder beside which the output folder can be created.');
    }
    const count = (await listBatchImages(input)).length;
    batchFolder = { input, customOutput: null };
    lastOutputFolder = null;
    return { input, output, count };
}

async function chooseBatchOutput(event) {
    assertStudio(event);
    if (processing || saving || !batchFolder) return null;
    const selection = await dialog.showOpenDialog(win, {
        title: 'Choose the upscaled output folder',
        properties: ['openDirectory', 'createDirectory']
    });
    if (selection.canceled || !selection.filePaths.length) return null;
    const output = await fs.realpath(selection.filePaths[0]);
    if (output.toLowerCase() === batchFolder.input.toLowerCase()) {
        throw new Error('Choose an output folder different from the input folder.');
    }
    batchFolder.customOutput = output;
    return output;
}

async function singleOutputFolder(sourcePath, bytes) {
    if (typeof sourcePath !== 'string' || !path.isAbsolute(sourcePath)) return app.getPath('downloads');
    const info = await fs.stat(sourcePath);
    if (!info.isFile() || info.size !== bytes.length ||
        !(await fs.readFile(sourcePath)).equals(Buffer.from(bytes.buffer, bytes.byteOffset, bytes.byteLength))) {
        throw new Error('The source file changed. Select it again or save the preview manually.');
    }
    return path.dirname(sourcePath);
}

function outputName(name, extension, suffix, sequence = '') {
    const clean = String(name || '').replace(/[\\/<>:"|?*\x00-\x1f]/g, '_');
    const base = Array.from(path.parse(clean).name).slice(0, 48).join('').replace(/[. ]+$/, '') || 'image';
    return base + sequence + '-' + suffix + '.' + extension;
}

async function writeOutput(directory, filename, bytes) {
    // Write to a separate inode before publishing a completed image.
    const temp = path.join(directory, '.upscale-' + randomUUID() + '.tmp');
    const extension = path.extname(filename);
    const stem = filename.slice(0, -extension.length);
    const split = stem.lastIndexOf('-');
    const variant = sequence => stem.slice(0, split) + sequence + stem.slice(split) + extension;
    try {
        await fs.writeFile(temp, bytes, { mode: 0o600, flag: 'wx' });
        for (let number = 1; ; number++) {
            const dest = path.join(directory, number === 1 ? filename : variant('-' + number));
            try {
                await fs.link(temp, dest);
                return dest;
            } catch (error) {
                if (error.code === 'EEXIST') continue;
                // Some virtual drives (including Google Drive on Windows) return EISDIR for hard links.
                if (!['EISDIR', 'ENOTSUP', 'EOPNOTSUPP', 'EPERM', 'EXDEV', 'ENOSYS'].includes(error.code)) throw error;
                let fallback = dest;
                try {
                    await fs.lstat(dest);
                    fallback = path.join(directory, variant('-' + randomUUID().slice(0, 8)));
                } catch (statError) {
                    if (statError.code !== 'ENOENT') throw statError;
                }
                await fs.rename(temp, fallback);
                return fallback;
            }
        }
    } finally {
        await fs.rm(temp, { force: true }).catch(() => {});
    }
}

async function runBatch(event, { transferMode, scale, useCustom } = {}) {
    assertStudio(event);
    if (processing || saving) throw new Error('Wait for the current action to finish.');
    if (!batchFolder) throw new Error('Choose an image folder first.');

    const { input, customOutput } = batchFolder;
    scale = scaleFactor(scale);
    const output = useCustom && customOutput ? customOutput : path.join(path.dirname(input), scale + 'x Output Folder');
    if (input.toLowerCase() === output.toLowerCase()) throw new Error('Choose a different output folder.');
    const startedAt = performance.now();
    let imageDurationMs = 0;
    let status = 'failed';
    processing = true;
    const job = new AbortController();
    controller = job;
    const failureDetails = [];
    const pendingTransfer = [];
    let transferred = 0;
    let transferIssue = '';
    const send = (files) => {
        try {
            if (!sendToPixelcut) throw new Error('Pixelcut Studio is unavailable.');
            sendToPixelcut(files);
            transferred += files.length;
        } catch (error) {
            transferIssue = error.message;
        }
    };
    let completed = 0;
    let failed = 0;
    let total = 0;
    const notify = progress => {
        try {
            if (!event.sender.isDestroyed()) event.sender.send('upscaler:batch-progress', progress);
        } catch (_) {}
    };
    try {
        const images = await listBatchImages(input);
        total = images.length;
        job.signal.throwIfAborted();
        if (!total) throw new Error('This folder contains no PNG, JPG or WebP images.');
        try { await fs.mkdir(output); } catch (error) { if (error.code !== 'EEXIST') throw error; }
        const target = await fs.lstat(output);
        if (!target.isDirectory() || target.isSymbolicLink()) {
            throw new Error('The output location must be a regular folder.');
        }
        lastOutputFolder = output;
        for (const [index, file] of images.entries()) {
            job.signal.throwIfAborted();
            const imageStartedAt = performance.now();
            let percent = 0;
            const report = (stage, tilePercent = percent) => {
                percent = tilePercent;
                notify({ file, stage, completed, failed, total: images.length,
                    percent: Math.floor((index * 100 + percent) / images.length) });
            };
            report('Preparing image');
            const image = AbortSignal.any([job.signal, AbortSignal.timeout(10 * 60_000)]);
            try {
                const source = path.join(input, file);
                const info = await fs.lstat(source);
                if (!info.isFile() || !info.size || info.size > MAX_INPUT) throw new Error('Image is empty or exceeds 20 MB.');
                const bytes = await fs.readFile(source, { signal: image });
                if (bytes.length > MAX_INPUT) throw new Error('Image exceeds 20 MB.');
                const extension = path.extname(file).slice(1).toLowerCase();
                const result = await runLocalModel(bytes, extension === 'jpeg' ? 'jpg' : extension, image, MAX_OUTPUT, report, scale);
                job.signal.throwIfAborted();
                const sourcePath = await writeOutput(output, outputName(file, 'png', scale + 'x'), result.bytes);
                completed++;
                imageDurationMs += performance.now() - imageStartedAt;
                if (!job.signal.aborted && (transferMode === 'each' || transferMode === 'after')) {
                    const item = { sourcePath, name: path.basename(sourcePath), type: 'image/png' };
                    if (transferMode === 'each') send([item]);
                    else pendingTransfer.push(item);
                }
            } catch (error) {
                job.signal.throwIfAborted();
                failed++;
                if (failureDetails.length < 10) {
                    failureDetails.push(file + ': ' + (image.aborted ? 'Timed out.' : error.message));
                }
            }
            report('Finished image', 100);
        }
        job.signal.throwIfAborted();
        if (pendingTransfer.length) send(pendingTransfer);
        status = failed ? (completed ? 'partial' : 'failed') : 'completed';
        return { completed, failed, total, output, failureDetails, transferred, transferIssue };
    } catch (error) {
        if (job.signal.reason !== USER_STOP) throw error;
        status = 'stopped';
        return { stopped: true, completed, failed, total, output: lastOutputFolder, failureDetails, transferred, transferIssue };
    } finally {
        if (total) {
            await recordHistory({ name: path.basename(input), mode: 'batch', completed, total, status },
                startedAt, imageDurationMs);
        }
        controller = null;
        processing = false;
    }
}

async function openBatchOutput(event) {
    assertStudio(event);
    if (!lastOutputFolder) return false;
    const error = await shell.openPath(lastOutputFolder);
    if (error) throw new Error('Could not open the output folder.');
    return true;
}

ipcMain.handle('upscaler:stop', (event) => {
    assertStudio(event);
    if (!controller || controller.signal.aborted) return false;
    controller.abort(USER_STOP);
    return true;
});
ipcMain.handle('upscaler:batch-select', chooseBatchFolder);
ipcMain.handle('upscaler:batch-output-select', chooseBatchOutput);
ipcMain.handle('upscaler:batch-run', runBatch);
ipcMain.handle('upscaler:batch-open', openBatchOutput);

ipcMain.handle('upscaler:history', (event) => {
    assertStudio(event);
    return readHistory();
});
ipcMain.handle('upscaler:run', upscale);
ipcMain.handle('upscaler:save', saveResult);
ipcMain.handle('upscaler:send-to-pixelcut', sendSingleToPixelcut);

function cleanup() {
    controller?.abort();
    result = null;
    batchFolder = null;
    lastOutputFolder = null;
}

function createWindow({ background = false } = {}) {
    win = new BrowserWindow({
        width: 1200, height: 800, minWidth: 820, minHeight: 620, show: false,
        autoHideMenuBar: true,
        backgroundColor: '#071929',
        icon: path.join(__dirname, '../../icon.png'),
        webPreferences: { preload: path.join(__dirname, 'preload.js'), sandbox: true, contextIsolation: true }
    });
    win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
    win.webContents.on('will-navigate', event => event.preventDefault());
    if (!background) win.once('ready-to-show', () => win?.show());
    win.once('closed', () => { cleanup(); win = null; });
    win.loadFile(path.join(__dirname, 'index.html')).catch(error => {
        console.error('Upscaler Studio failed to load:', error.message);
        win?.destroy();
    });
}

module.exports = {
    createWindow, getWindow: () => win, cleanup,
    setPixelcutSender: sender => { sendToPixelcut = sender; }
};
