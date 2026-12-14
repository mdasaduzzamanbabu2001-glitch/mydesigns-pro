'use strict';

const { app, BrowserWindow, Notification, screen } = require('electron');
const { join } = require('node:path');

const pending = [];
const icon = join(__dirname, '..', 'icon.png');
const duration = 5500;
let getTheme = () => 'night';
let popup;
let timer;
let quitting = false;

const escapeHtml = text => String(text).replace(/[&<>"']/g, char => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
}[char]));

function configureTheme(readTheme) {
    getTheme = readTheme;
}

function nativeToast({ studio, heading, detail }) {
    try {
        if (Notification.isSupported()) {
            const notice = new Notification({ title: studio + ' · ' + heading, body: detail, icon, silent: true });
            notice.show();
        }
    } catch (_) {}
}

function html({ studio, heading, detail, good }) {
    const light = getTheme() === 'day';
    const theme = light ? {
        surface: '#f5faff', edge: '#c0d8ee', ink: '#102c4e', muted: '#476587', track: '#d8e7f5'
    } : {
        surface: '#101c30', edge: '#2d5171', ink: '#eef7ff', muted: '#a9c3da', track: '#243a51'
    };
    const accent = good ? (light ? '#0875b3' : '#67d4ff') : (light ? '#a75713' : '#ffd17a');
    const badge = good ? (light ? '#d9efff' : '#174360') : (light ? '#fde9ca' : '#503b23');
    const symbol = good ? '<path d="m5 12 4 4L19 6"/>' : '<path d="M12 6v7m0 4h.01"/>';
    return `<!doctype html><html lang="en"><head><meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'">
<style>
*{box-sizing:border-box}body{margin:0;font:14px 'Segoe UI',system-ui,sans-serif}
.card{margin:4px;padding:15px 16px 13px;display:grid;grid-template-columns:42px minmax(0,1fr);gap:12px;align-items:center;border:1px solid ${theme.edge};border-radius:16px;background:${theme.surface};color:${theme.ink};animation:enter .22s ease-out both}
.mark{display:grid;place-items:center;background:${badge};color:${accent};height:42px;border-radius:12px}
.studio{font-weight:650;color:${accent};font-size:12px}h1{font-size:17px;margin:2px 0;font-weight:650}p{font-size:12px;margin:0;color:${theme.muted};overflow-wrap:anywhere}
.track{grid-column:1/-1;height:3px;border-radius:3px;background:${theme.track};overflow:hidden}
.track i{display:block;height:100%;background:${accent};transform-origin:left;animation:time 5.5s linear both}
@keyframes enter{from{opacity:0;transform:translateY(8px)}to{opacity:1;transform:translateY(0)}}
@keyframes time{to{transform:scaleX(0)}}
@media(prefers-reduced-motion:reduce){.card,.track i{animation:none}}
</style></head><body><main class="card">
<div class="mark"><svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${symbol}</svg></div>
<div><div class="studio">${escapeHtml(studio)}</div><h1>${escapeHtml(heading)}</h1><p>${escapeHtml(detail)}</p></div>
<div class="track" aria-hidden="true"><i></i></div></main></body></html>`;
}

function showNext() {
    if (quitting || popup || !pending.length) return;
    const task = pending.shift();
    if (process.platform === 'linux' && process.env.XDG_SESSION_TYPE === 'wayland') {
        nativeToast(task);
        setImmediate(showNext);
        return;
    }
    try {
        const area = screen.getDisplayNearestPoint(screen.getCursorScreenPoint()).workArea;
        const width = Math.min(390, area.width);
        const height = 136;
        const win = new BrowserWindow({
            x: area.x + Math.max(0, area.width - width - 16),
            y: area.y + Math.max(0, area.height - height - 14),
            width, height, show: false, frame: false, transparent: true,
            resizable: false, movable: false, focusable: false, skipTaskbar: true,
            alwaysOnTop: true, fullscreenable: false, hasShadow: false,
            webPreferences: { sandbox: true, contextIsolation: true, nodeIntegration: false }
        });
        popup = win;
        win.setIgnoreMouseEvents(true);
        win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
        win.webContents.on('will-navigate', event => event.preventDefault());
        win.once('closed', () => {
            clearTimeout(timer);
            popup = null;
            setImmediate(showNext);
        });
        timer = setTimeout(() => { if (!win.isDestroyed()) win.destroy(); }, 10000);
        win.loadURL('data:text/html;charset=UTF-8,' + encodeURIComponent(html(task))).then(() => {
            if (win.isDestroyed() || quitting) return;
            win.showInactive();
            clearTimeout(timer);
            timer = setTimeout(() => { if (!win.isDestroyed()) win.destroy(); }, duration);
        }).catch(() => {
            if (!quitting && !win.isDestroyed()) nativeToast(task);
            if (!win.isDestroyed()) win.destroy();
        });
    } catch (_) {
        nativeToast(task);
        if (popup && !popup.isDestroyed()) popup.destroy();
        else setImmediate(showNext);
    }
}

function show(studio, heading, detail, good = true) {
    if (quitting || !app.isReady()) return;
    pending.push({ studio, heading, detail, good });
    showNext();
}

function reportBatch(studio, saved, total, noun = 'image') {
    if (!total) return;
    const failed = Math.max(0, total - saved);
    const detail = saved + ' ' + noun + (saved === 1 ? '' : 's') + ' saved' + (failed ? ' · ' + failed + ' unsuccessful' : '');
    show(studio, failed ? (saved ? 'Task finished with errors' : 'Task unsuccessful') : 'Task complete', detail, !failed);
}

function trackMockups(studio, result, readProgress, active) {
    if (!result?.ok) return;
    async function poll() {
        if (!active()) return;
        try {
            const progress = await readProgress();
            if (!active()) return;
            if (progress.running) {
                setTimeout(poll, 750).unref();
                return;
            }
            if (!progress.summary || progress.summary.startsWith('Stopped.')) return;
            const count = progress.items.filter(item => item.status === 'ok').length;
            if (progress.total) reportBatch(studio, count, progress.total, 'mockup');
            else if (progress.summary.startsWith('Failed:')) show(studio, 'Task unsuccessful', 'Open the Studio for details.', false);
        } catch (_) {}
    }
    setTimeout(poll, 250).unref();
}

app.on('before-quit', () => {
    quitting = true;
    pending.length = 0;
    if (popup && !popup.isDestroyed()) popup.destroy();
});

module.exports = { configureTheme, show, reportBatch, trackMockups };
