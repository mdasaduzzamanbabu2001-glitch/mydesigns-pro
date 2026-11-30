/* Pro Tool Suite - bootstrapper + online updater.
 *
 * Why this file exists: colleagues' OLD standalone apps (Pixelcut / MyDesigns) auto-update by
 * overwriting only 5 root files (package.json, main.js, preload.js, renderer.js, index.html).
 * After that overwrite this file runs; if the suite files (apps/...) are missing it downloads
 * them from the same GitHub repo, then starts the merged app. The same code keeps the suite
 * updated afterwards (checks the repo's package.json version). */
'use strict';
const { app, dialog, BrowserWindow } = require('electron');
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
let promptedVersion = null, updating = false;
async function checkForUpdate() {
    if (updating) return;
    try {
        const remote = JSON.parse((await fetchRepoFile('package.json')).toString('utf8'));
        const local = localPkg();
        if (!isNewer(local.version, remote.version) || promptedVersion === remote.version) return;
        promptedVersion = remote.version;
        const parent = BrowserWindow.getAllWindows().find((w) => w.isVisible()) || undefined;
        const { response } = await dialog.showMessageBox(parent, {
            type: 'info', buttons: ['Update now', 'Later'], defaultId: 0, cancelId: 1,
            title: 'Pro Tool Suite update',
            message: 'New version v' + remote.version + ' is available',
            detail: (remote.updateNotes || 'Improvements and fixes.') + '\n\nThe app will restart. Any running batch will stop, so choose "Later" if one is running.'
        });
        if (response !== 0) return;
        updating = true;
        await syncAll();
        app.relaunch();
        app.exit(0);
    } catch (e) {
        updating = false; // silent: never bother colleagues because of a network hiccup
    }
}

// ---------- start ----------
(async function main() {
    if (!suiteInstalled()) {
        if (!(await firstRunSetup())) return;
    }
    require('./apps/hub.js'); // starts the merged app
    app.whenReady().then(() => {
        setTimeout(checkForUpdate, 15000);
        setInterval(checkForUpdate, CHECK_EVERY_MS);
    });
})();

module.exports = { isNewer, checkForUpdate, syncAll, suiteInstalled, _setFetch: (f) => { fetchRepoFile = f; } };
