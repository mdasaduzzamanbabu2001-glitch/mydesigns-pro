/* Pro Tool Suite - bootstrapper + online updater.
 *
 * Why this file exists: colleagues' OLD standalone apps (Pixelcut / MyDesigns) auto-update by
 * overwriting only 5 root files (package.json, main.js, preload.js, renderer.js, index.html).
 * After that overwrite this file runs; if the suite files (apps/...) are missing it downloads
 * them from the same GitHub repo, then starts the merged app. The same code keeps the suite
 * updated afterwards (checks the repo's package.json version). */
'use strict';
const { app, dialog, BrowserWindow, ipcMain } = require('electron');
const path = require('path');
const fs = require('fs');
const https = require('https');
const vm = require('vm');

const ROOT = __dirname;
const DEFAULT_REPO = { owner: 'mdasaduzzamanbabu2001-glitch', repo: 'pixelcut-pro' };
const CHECK_EVERY_MS = 30 * 60 * 1000;

// Files that make up the suite. 'text' files are syntax-checked before being written.
const SUITE_FILES = [
    ['apps/hub.js', 'text'], ['apps/suite-nav.js', 'text'],
    ['apps/pixelcut/main.js', 'text'], ['apps/pixelcut/preload.js', 'text'],
    ['apps/pixelcut/renderer.js', 'text'], ['apps/pixelcut/index.html', 'text'],
    ['apps/pixelcut/package.json', 'text'], ['apps/pixelcut/icon.png', 'bin'],
    ['apps/mydesign/main.js', 'text'], ['apps/mydesign/preload.js', 'text'],
    ['apps/mydesign/renderer.js', 'text'], ['apps/mydesign/index.html', 'text'],
    ['apps/mydesign/package.json', 'text'], ['apps/mydesign/icon.png', 'bin'],
    ['apps/mydesign/icon.ico', 'bin']
];
// Root files the old updaters also sync. main.js is replaced last, package.json (version) very last.
const ROOT_FILES = [['preload.js', 'text'], ['renderer.js', 'text'], ['index.html', 'text'], ['main.js', 'text'], ['package.json', 'text']];

// ---------- helpers ----------
function localPkg() {
    try { return JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8')); } catch (e) { return {}; }
}
function ownerRepo() {
    const m = String(localPkg().updateRepoUrl || '').match(/github(?:usercontent)?\.com\/([^\/]+)\/([^\/]+)/i);
    return m ? { owner: m[1], repo: m[2].replace(/\.git$/i, '') } : DEFAULT_REPO;
}
function isNewer(local, remote) {
    const a = String(local || '').replace(/[^0-9.]/g, '').split('.').map(Number);
    const b = String(remote || '').replace(/[^0-9.]/g, '').split('.').map(Number);
    for (let i = 0; i < Math.max(a.length, b.length); i++) {
        const x = a[i] || 0, y = b[i] || 0;
        if (y > x) return true;
        if (y < x) return false;
    }
    return false;
}
function httpsGet(urlStr, timeoutMs = 20000, redirects = 4) {
    return new Promise((resolve, reject) => {
        const u = new URL(urlStr);
        const req = https.get({ hostname: u.hostname, path: u.pathname + u.search, headers: { 'User-Agent': 'ProToolSuite-Updater', 'Cache-Control': 'no-cache' } }, (res) => {
            if (res.statusCode >= 300 && res.statusCode < 400 && res.headers.location && redirects > 0) {
                res.resume();
                return resolve(httpsGet(new URL(res.headers.location, urlStr).toString(), timeoutMs, redirects - 1));
            }
            if (res.statusCode !== 200) { res.resume(); return reject(new Error('HTTP ' + res.statusCode + ' for ' + u.pathname)); }
            const chunks = [];
            res.on('data', (c) => chunks.push(c));
            res.on('end', () => resolve(Buffer.concat(chunks)));
        });
        req.setTimeout(timeoutMs, () => req.destroy(new Error('Network timeout')));
        req.on('error', reject);
    });
}
// Overridable (used by tests)
let fetchRepoFile = async function (rel) {
    const { owner, repo } = ownerRepo();
    let lastErr;
    for (const branch of ['main', 'master']) {
        try { return await httpsGet(`https://raw.githubusercontent.com/${owner}/${repo}/${branch}/${rel}?cb=${Date.now()}`); }
        catch (e) { lastErr = e; }
    }
    throw lastErr || new Error('Download failed: ' + rel);
};

function validate(rel, kind, buf) {
    if (!buf || !buf.length) throw new Error('Empty file: ' + rel);
    if (kind !== 'text') return;
    const text = buf.toString('utf8');
    if (text.trim().length < 20) throw new Error('Invalid content: ' + rel);
    if (rel.endsWith('.json')) JSON.parse(text);
    else if (rel.endsWith('.js')) new vm.Script(text, { filename: rel }); // syntax check only, never runs
}
function writeAtomic(rel, buf) {
    const target = path.join(ROOT, rel);
    fs.mkdirSync(path.dirname(target), { recursive: true });
    const tmp = target + '.tmp';
    fs.writeFileSync(tmp, buf);
    fs.renameSync(tmp, target);
}

// Download everything first, validate, and only then write (a failed download never breaks the install).
async function syncAll(onProgress) {
    const all = SUITE_FILES.concat(ROOT_FILES);
    const got = {};
    for (let i = 0; i < all.length; i++) {
        const [rel, kind] = all[i];
        if (onProgress) onProgress(rel, Math.round(((i + 1) / all.length) * 100));
        const buf = await fetchRepoFile(rel);
        validate(rel, kind, buf);
        got[rel] = buf;
    }
    // keep this install's own repo url (same behaviour as the old updaters)
    const pkg = JSON.parse(got['package.json'].toString('utf8'));
    const keepUrl = localPkg().updateRepoUrl;
    if (keepUrl) pkg.updateRepoUrl = keepUrl;
    got['package.json'] = Buffer.from(JSON.stringify(pkg, null, 2), 'utf8');

    for (const [rel] of SUITE_FILES) writeAtomic(rel, got[rel]);
    for (const [rel] of ROOT_FILES) writeAtomic(rel, got[rel]); // package.json last
    return pkg;
}
function suiteInstalled() {
    return SUITE_FILES.every(([rel]) => fs.existsSync(path.join(ROOT, rel)));
}

// ---------- first-run setup (after an old app auto-updated into the suite) ----------
async function firstRunSetup() {
    await app.whenReady();
    let win = null;
    try {
        win = new BrowserWindow({ width: 420, height: 170, frame: false, resizable: false, alwaysOnTop: true, show: true, backgroundColor: '#0b1220' });
        const page = (msg, pct) => 'data:text/html;charset=utf-8,' + encodeURIComponent(
            '<body style="margin:0;font-family:Segoe UI,Arial;color:#e8eefb;background:#0b1220;display:flex;flex-direction:column;justify-content:center;height:100vh;padding:0 28px;box-sizing:border-box">' +
            '<div style="font-size:17px;font-weight:700;margin-bottom:6px">Pro Tool <span style="color:#7dd3fc">Suite</span></div>' +
            '<div style="font-size:13px;color:#94a3b8;margin-bottom:14px">' + msg + '</div>' +
            '<div style="height:8px;background:#1e293b;border-radius:6px;overflow:hidden"><div style="height:100%;width:' + pct + '%;background:linear-gradient(90deg,#3390ec,#38bdf8)"></div></div></body>');
        await win.loadURL(page('Setting up your new combined app...', 3));
        await syncAll((rel, pct) => { if (win && !win.isDestroyed()) win.loadURL(page('Downloading ' + rel, pct)).catch(() => {}); });
    } catch (e) {
        if (win && !win.isDestroyed()) win.destroy();
        const notPushed = /HTTP 404/.test(e.message);
        dialog.showErrorBox('Pro Tool Suite - setup failed', notPushed
            ? 'The suite files are missing here AND not found on GitHub yet.\n\n' + e.message + '\n\nFix: copy the FULL ProToolSuite folder (including the apps folder) into this project, or push it to the GitHub repo first.'
            : 'Internet connection is needed for the first setup.\n\n' + e.message + '\n\nPlease connect and open the app again.');
        app.exit(1);
        return false;
    }
    if (win && !win.isDestroyed()) win.destroy();
    return true;
}

// ---------- online update (suite already installed) ----------
// The update popup is the app's OWN themed modal (same as the old standalone apps):
// we only send 'update-available' / 'update-status' to the visible section window.
let promptedVersion = null, updating = false;
function targetContents(preferred) {
    if (preferred && !preferred.isDestroyed()) return [preferred];
    const wins = BrowserWindow.getAllWindows().filter((w) => !w.isDestroyed());
    const visible = wins.filter((w) => w.isVisible());
    return (visible.length ? visible : wins).map((w) => w.webContents);
}
function notify(channel, payload, preferred) {
    for (const wc of targetContents(preferred)) { try { wc.send(channel, payload); } catch (e) {} }
}
async function checkForUpdate(isManual, preferred) {
    if (updating) return;
    try {
        const remote = JSON.parse((await fetchRepoFile('package.json')).toString('utf8'));
        const local = localPkg();
        if (isNewer(local.version, remote.version)) {
            if (isManual || promptedVersion !== remote.version) {
                promptedVersion = remote.version;
                notify('update-available', {
                    currentVersion: local.version,
                    newVersion: remote.version,
                    notes: remote.updateNotes || ('Version ' + remote.version + ' is now available with latest improvements!')
                }, preferred);
            }
        } else if (isManual) {
            notify('update-status', { type: 'toast', message: '✅ Your app is up to date! (v' + local.version + ')' }, preferred);
        }
    } catch (e) {
        if (isManual) notify('update-status', { type: 'toast', message: '⚠️ ' + e.message }, preferred);
    }
}
async function performUpdate(preferred) {
    if (updating) return;
    updating = true;
    try {
        await syncAll((rel, pct) => notify('update-status', { type: 'progress', message: '📥 Syncing files (' + pct + '%)...' }, preferred));
        notify('update-status', { type: 'progress', message: '✅ Update complete! Restarting app now...' }, preferred);
        await new Promise((r) => setTimeout(r, 800));
        app.relaunch();
        app.exit(0);
    } catch (e) {
        updating = false;
        notify('update-status', { type: 'error', message: '❌ Update failed: ' + e.message }, preferred);
    }
}

// ---------- start ----------
(async function main() {
    if (!suiteInstalled()) {
        if (!(await firstRunSetup())) return;
    }
    require('./apps/hub.js'); // starts the merged app
    // the sections' own updaters are switched off in the suite, these handlers do the work
    ipcMain.on('check-for-update', (e, isManual) => checkForUpdate(Boolean(isManual), e.sender));
    ipcMain.on('start-live-update', (e) => performUpdate(e.sender));
    app.whenReady().then(() => {
        setTimeout(() => checkForUpdate(false), 15000);
        setInterval(() => checkForUpdate(false), CHECK_EVERY_MS);
    });
})();

module.exports = { isNewer, checkForUpdate, syncAll, suiteInstalled, _setFetch: (f) => { fetchRepoFile = f; } };
