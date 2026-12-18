/* Pro Tool Suite - hub.
 * Runs the Pixelcut Pro section and the MyDesigns Pro section inside ONE app.
 * Each section keeps its own original code (apps/<name>/main.js); this file only
 * decides which section window is in front and keeps the geometry in sync. */
const { app, clipboard, ipcMain } = require('electron');
const path = require('path');
const fs = require('fs');
const { configureTheme } = require('./task-notifications');

// ORDER MATTERS: MyDesigns reads the native Electron user-agent at load time,
// Pixelcut overrides app.userAgentFallback globally -> load MyDesigns first.
const mydesign = require('./mydesign/main.js');
const pixelcut = require('./pixelcut/main.js');
const upscaler = require('./upscaler/main.js');
const hoodie = require('./hoodie/main.js');
const mockup = require('./mockup/main.js');
const story = require('./story/main.js');
const SECTIONS = { pixelcut, mydesign, upscaler, hoodie, mockup, story };

// Chromium switches are process-wide: use the union of both apps' "disable-features" lists.
app.commandLine.appendSwitch('disable-features', [
    'CalculateNativeWinOcclusion', 'IntensiveWakeUpThrottling',
    'ThrottleDisplayNoneAndVisibilityHiddenCrossOriginIframes',
    'FedCm', 'FedCmAuthz', 'WebAuthentication'
].join(','));
if (process.platform === 'win32') app.setAppUserModelId('com.protool.suite');

let current = null;
let quitting = false;
let started = false;
let switchRequest = 0;
const windows = new Map();

const stateFile = () => path.join(app.getPath('userData'), 'suite-state.json');
function loadState() {
    try { return JSON.parse(fs.readFileSync(stateFile(), 'utf8')) || {}; }
    catch (_) { return {}; }
}
const initialState = loadState();
const validTheme = value => value === 'day' || value === 'night';
let theme = validTheme(initialState.theme) ? initialState.theme : null;
configureTheme(() => theme || 'night');

function saveState() {
    const target = stateFile();
    const temporary = target + '.tmp';
    try {
        fs.writeFileSync(temporary, JSON.stringify({ last: current, theme }), 'utf8');
        fs.renameSync(temporary, target);
    } catch (_) {}
}

function winOf(name) {
    const w = SECTIONS[name] && SECTIONS[name].getWindow();
    return (w && !w.isDestroyed()) ? w : null;
}

function syncGeometry(from, to) {
    try {
        const fullscreen = from.isFullScreen();
        if (fullscreen !== to.isFullScreen()) to.setFullScreen(fullscreen);
        if (fullscreen) return;

        // Set the hidden window's frame directly. Maximizing it would show it
        // immediately and can trigger an extra native resize animation.
        const bounds = from.getBounds();
        const target = to.getBounds();
        if (Object.keys(bounds).some(key => bounds[key] !== target[key])) {
            if (to.isMaximized()) to.unmaximize();
            to.setBounds(bounds, false);
        }
    } catch (e) {}
}

function quitAll() {
    if (quitting) return;
    quitting = true;
    for (const n of Object.keys(SECTIONS)) {
        const w = winOf(n);
        if (w) { try { w.destroy(); } catch (e) {} }
    }
    for (const m of Object.values(SECTIONS)) { try { m.cleanup(); } catch (e) {} }
    app.quit();
}

function waitForStudio(win) {
    const contents = win.webContents;
    return new Promise((resolve, reject) => {
        const timeout = setTimeout(() => finish(new Error('The Studio did not finish opening.')), 20000);
        function finish(error) {
            clearTimeout(timeout);
            win.removeListener('closed', onClose);
            contents.removeListener('did-finish-load', onLoad);
            contents.removeListener('did-fail-load', onFail);
            contents.removeListener('render-process-gone', onGone);
            if (error) reject(error);
            else resolve();
        }
        function onClose() { finish(new Error('The Studio closed before it loaded.')); }
        function onFail(_event, code, description, _url, mainFrame) {
            if (mainFrame && code !== -3) finish(new Error('The Studio page failed to load: ' + description));
        }
        function onGone() { finish(new Error('The Studio renderer stopped before it loaded.')); }
        async function onLoad() {
            try {
                const ready = await contents.executeJavaScript(
                    'Boolean(window.api && typeof window.api.switchSection === "function" && document.getElementById("suite-nav"))'
                );
                if (!ready) throw new Error('The Studio page is missing its app controls.');
                finish();
            } catch (error) { finish(error); }
        }
        win.on('closed', onClose);
        contents.on('did-finish-load', onLoad);
        contents.on('did-fail-load', onFail);
        contents.on('render-process-gone', onGone);
    });
}

function ensureWindow(name) {
    const existing = windows.get(name);
    if (existing && !existing.win.isDestroyed()) return existing;

    SECTIONS[name].createWindow({ background: true });
    const win = winOf(name);
    if (!win) throw new Error('Could not create the Studio window: ' + name);
    const record = { win, ready: waitForStudio(win).catch(error => {
        if (windows.get(name) === record) windows.delete(name);
        if (!win.isDestroyed()) win.destroy();
        throw error;
    }) };
    windows.set(name, record);
    win.on('closed', () => {
        if (windows.get(name) === record) windows.delete(name);
        if (started && current === name && !quitting) quitAll();
    });
    return record;
}

async function open(name) {
    if (quitting || !Object.hasOwn(SECTIONS, name)) return;
    const request = ++switchRequest;
    const { win, ready } = ensureWindow(name);
    await ready;
    if (request !== switchRequest || quitting || win.isDestroyed()) return;

    const previous = current && name !== current ? winOf(current) : null;
    if (win.isMinimized()) win.restore();
    if (previous) syncGeometry(previous, win);
    else if (!current && name !== 'upscaler' && !win.isMaximized()) win.maximize();
    current = name;
    if (win.isVisible()) win.focus();
    else win.show();
    if (previous && !previous.isDestroyed()) {
        previous.hide();
        // Keep the existing background automation hooks active.
        previous.emit('minimize');
    }
    saveState();
}

function reportWindowFailure(error) {
    console.error('Could not open Studio:', error.message);
}

upscaler.setPixelcutSender((files, { foreground = false, temporaryFolder } = {}) => {
    if (quitting) throw new Error('The suite is closing.');
    const pixelcutWindow = ensureWindow('pixelcut');
    if (foreground) open('pixelcut').catch(reportWindowFailure);
    else pixelcutWindow.ready.catch(reportWindowFailure);
    pixelcut.queueSuiteTransfer(files, temporaryFolder);
});

app.on('second-instance', () => {
    if (current) open(current).catch(reportWindowFailure);
});
app.on('window-all-closed', () => { if (started) quitAll(); });
ipcMain.on('suite-switch', (event, name) => {
    if (started && typeof name === 'string' && isStudioSender(event)) open(name).catch(reportWindowFailure);
});

function isStudioSender(event) {
    return Object.keys(SECTIONS).some(name => {
        const contents = winOf(name)?.webContents;
        return contents && contents === event.sender && event.senderFrame === contents.mainFrame;
    });
}

ipcMain.handle('suite-drop:send', async (event, target, items) => {
    if (!started || !isStudioSender(event) || typeof target !== 'string' ||
        !Object.hasOwn(SECTIONS, target) || ['hoodie', 'mockup', 'story'].includes(target) || !Array.isArray(items) || !items.length || items.length > 200 ||
        items.some(item => !item || typeof item.name !== 'string' || !item.name ||
            typeof item.type !== 'string' || !item.type.startsWith('image/') ||
            !(item.bytes instanceof Uint8Array) || !item.bytes.length || typeof item.sourcePath !== 'string') ||
        items.reduce((size, item) => size + item.bytes.length, 0) > 64 * 1024 * 1024) {
        throw new Error('This image drop could not be transferred.');
    }
    await open(target);
    const targetWindow = winOf(target);
    if (!targetWindow) throw new Error('The destination Studio is unavailable.');
    targetWindow.webContents.send('suite-drop:receive', items);
});

ipcMain.handle('suite-image:clipboard', event => {
    if (!isStudioSender(event)) throw new Error('Clipboard access is available from Studio windows.');
    const image = clipboard.readImage();
    if (image.isEmpty()) return null;
    const bytes = image.toPNG();
    if (bytes.length > 20 * 1024 * 1024) throw new Error('The clipboard image exceeds 20 MB.');
    return bytes;
});

ipcMain.handle('suite-theme:get', (event, legacyTheme) => {
    if (!isStudioSender(event)) throw new Error('Theme is available from Studio windows.');
    if (!theme) {
        theme = validTheme(legacyTheme) ? legacyTheme : 'day';
        saveState();
    }
    return theme;
});

ipcMain.handle('suite-theme:set', (event, value) => {
    if (!isStudioSender(event) || !validTheme(value)) throw new Error('Invalid Studio theme request.');
    theme = value;
    saveState();
    for (const name of Object.keys(SECTIONS)) {
        const win = winOf(name);
        if (win) {
            try { win.webContents.send('suite-theme:changed', theme); } catch (_) {}
        }
    }
    return theme;
});

async function start() {
    const first = Object.hasOwn(SECTIONS, initialState.last) ? initialState.last : 'pixelcut';
    await open(first);
    started = true;
    Object.keys(SECTIONS).filter(name => name !== first).forEach((name, index) => {
        setTimeout(() => {
            if (quitting) return;
            try { ensureWindow(name).ready.catch(reportWindowFailure); }
            catch (error) { reportWindowFailure(error); }
        }, 150 * (index + 1));
    });
}

module.exports = { start };
