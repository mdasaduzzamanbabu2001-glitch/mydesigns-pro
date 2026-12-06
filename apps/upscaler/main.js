'use strict';

const { BrowserWindow, dialog, ipcMain, session } = require('electron');
const fs = require('node:fs/promises');
const path = require('node:path');
const { runLocalModel } = require('./local-model');

const MODEL_URL = 'https://deepai.org/machine-learning-model/torch-srgan';
const WEB_PARTITION = 'persist:upscaler-deepai';
const JOB_TIMEOUT = 120_000;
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

function assertStudio(event) {
    if (!win || win.isDestroyed() || event.sender !== win.webContents ||
        event.senderFrame !== win.webContents.mainFrame) {
        throw new Error('This action is available in Upscaler Studio.');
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
    const extension = IMAGE_EXTENSIONS.get(request?.type);
    if (!extension || !(request.bytes instanceof Uint8Array) ||
        !request.bytes.length || request.bytes.length > MAX_INPUT) {
        throw new Error('Choose a PNG, JPG or WebP image up to 20 MB.');
    }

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
            ? await runLocalModel(request.bytes, extension, job.signal, MAX_OUTPUT, report)
            : await runWebsiteJob(request, extension, job, report);
        result = { bytes, extension: outputExtension };
        return { bytes, type };
    } catch (error) {
        if (job.signal.aborted) throw new Error(localMode
            ? 'Local 4× timed out. Try a smaller image.'
            : 'DeepAI did not finish in time. Try again later.');
        if (!localMode && error instanceof TypeError) throw new Error('Could not connect to the DeepAI website. Try again.');
        throw error;
    } finally {
        clearTimeout(timeout);
        controller = null;
        processing = false;
    }
}

async function saveResult(event, originalName) {
    assertStudio(event);
    if (saving || !result) return false;
    const { bytes, extension } = result;
    const base = path.parse(String(originalName || '').replace(/[\\/<>:"|?*\x00-\x1f]/g, '_')).name.slice(0, 120);
    saving = true;
    try {
        const destination = await dialog.showSaveDialog(win, {
            title: 'Save upscaled image',
            defaultPath: (base || 'image') + '-upscaled.' + extension,
            filters: [{ name: extension.toUpperCase() + ' image', extensions: [extension] }]
        });
        if (destination.canceled || !destination.filePath) return false;
        await fs.writeFile(destination.filePath, bytes);
        return true;
    } finally {
        saving = false;
    }
}

ipcMain.handle('upscaler:run', upscale);
ipcMain.handle('upscaler:save', saveResult);

function cleanup() {
    controller?.abort();
    result = null;
}

function createWindow() {
    win = new BrowserWindow({
        width: 1200, height: 800, minWidth: 820, minHeight: 620, show: false,
        autoHideMenuBar: true,
        backgroundColor: '#071929',
        icon: path.join(__dirname, '../../icon.png'),
        webPreferences: { preload: path.join(__dirname, 'preload.js'), sandbox: true, contextIsolation: true }
    });
    win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
    win.webContents.on('will-navigate', event => event.preventDefault());
    win.once('ready-to-show', () => win?.show());
    win.once('closed', () => { cleanup(); win = null; });
    win.loadFile(path.join(__dirname, 'index.html')).catch(error => {
        console.error('Upscaler Studio failed to load:', error.message);
        win?.destroy();
    });
}

module.exports = { createWindow, getWindow: () => win, cleanup };
