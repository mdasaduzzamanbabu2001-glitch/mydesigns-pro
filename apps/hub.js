/* Pro Tool Suite - hub.
 * Runs the Pixelcut Pro section and the MyDesigns Pro section inside ONE app.
 * Each section keeps its own original code (apps/<name>/main.js); this file only
 * decides which section window is in front and keeps the geometry in sync. */
const { app } = require('electron');
const path = require('path');
const fs = require('fs');

// ORDER MATTERS: MyDesigns reads the native Electron user-agent at load time,
// Pixelcut overrides app.userAgentFallback globally -> load MyDesigns first.
const mydesign = require('./mydesign/main.js');
const pixelcut = require('./pixelcut/main.js');
const upscaler = require('./upscaler/main.js');
const SECTIONS = { pixelcut, mydesign, upscaler };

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

const stateFile = () => path.join(app.getPath('userData'), 'suite-state.json');
function loadState() {
    try {
        const n = JSON.parse(fs.readFileSync(stateFile(), 'utf8')).last;
        if (SECTIONS[n]) return n;
    } catch (e) {}
    return 'pixelcut';
}
function saveState(name) { try { fs.writeFileSync(stateFile(), JSON.stringify({ last: name })); } catch (e) {} }

function winOf(name) {
    const w = SECTIONS[name] && SECTIONS[name].getWindow();
    return (w && !w.isDestroyed()) ? w : null;
}

function syncGeometry(from, to) {
    try {
        if (from.isFullScreen()) { if (!to.isFullScreen()) to.setFullScreen(true); return; }
        if (to.isFullScreen()) to.setFullScreen(false);
        if (from.isMaximized()) { if (!to.isMaximized()) to.maximize(); }
        else { if (to.isMaximized()) to.unmaximize(); to.setBounds(from.getBounds()); }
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

function ensureWindow(name, options) {
    let win = winOf(name);
    if (win) return win;
    SECTIONS[name].createWindow(options);
    win = winOf(name);
    if (win) win.on('closed', () => { if (started && !quitting) quitAll(); });
    return win;
}

function open(name) {
    const mod = SECTIONS[name];
    if (!mod || quitting) return;
    const prev = current && current !== name ? winOf(current) : null;
    const fresh = !winOf(name);
    const win = ensureWindow(name);
    if (!win) return;
    current = name;
    saveState(name);

    const leavePrev = () => {
        if (!prev || prev.isDestroyed() || prev === win) return;
        syncGeometry(prev, win);
        prev.hide();
        // Same hook the section already uses when its window is minimized during a batch
        // (re-attaches debugger / hooks) so a running automation keeps going in the background.
        try { prev.emit('minimize'); } catch (e) {}
    };
    if (fresh) {
        win.once('show', leavePrev);
    } else {
        if (prev) syncGeometry(prev, win);
        if (win.isMinimized()) win.restore();
        win.show();
        win.focus();
        leavePrev();
    }
    return win;
}

upscaler.setPixelcutSender((files, { foreground = false, temporaryFolder } = {}) => {
    if (quitting) throw new Error('The suite is closing.');
    if (foreground) open('pixelcut');
    else ensureWindow('pixelcut', { background: true });
    if (!winOf('pixelcut')) throw new Error('Could not open Pixelcut Studio.');
    pixelcut.queueSuiteTransfer(files, temporaryFolder);
});

app.on('second-instance', () => {
    const w = current && winOf(current);
    if (w) { if (w.isMinimized()) w.restore(); w.show(); w.focus(); }
});
app.on('window-all-closed', () => { if (started) quitAll(); });
require('electron').ipcMain.on('suite-switch', (_e, name) => {
    if (started && typeof name === 'string' && SECTIONS[name]) open(name);
});

async function start() {
    const win = open(loadState());
    if (!win) throw new Error('Could not create the main Studio window.');
    const contents = win.webContents;
    await new Promise((resolve, reject) => {
        let loaded = false;
        const timeout = setTimeout(() => finish(new Error('The Studio window did not finish opening.')), 20000);
        function finish(error) {
            clearTimeout(timeout);
            win.removeListener('closed', onClose);
            win.removeListener('show', onShow);
            contents.removeListener('did-finish-load', onLoad);
            contents.removeListener('did-fail-load', onFail);
            contents.removeListener('render-process-gone', onGone);
            if (error) reject(error);
            else resolve();
        }
        function onClose() { finish(new Error('The Studio window closed before it loaded.')); }
        function onShow() { if (loaded) finish(); }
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
                loaded = true;
                if (win.isVisible()) finish();
            } catch (error) { finish(error); }
        }
        win.on('closed', onClose);
        win.on('show', onShow);
        contents.on('did-finish-load', onLoad);
        contents.on('did-fail-load', onFail);
        contents.on('render-process-gone', onGone);
    });
    started = true;
}

module.exports = { start };
