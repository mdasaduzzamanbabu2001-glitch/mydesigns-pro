/* Pro Tool Suite - bootstrapper + online updater.
 *
 * Why this file exists: colleagues' OLD standalone apps (Pixelcut / MyDesigns) auto-update by
 * overwriting only 5 root files (package.json, main.js, preload.js, renderer.js, index.html).
 * After that overwrite this file runs; if the suite files (apps/...) are missing it downloads
 * them from the same GitHub repo, then starts the merged app. The same code keeps the suite
 * updated afterwards (checks the repo's package.json version). */
'use strict';
const { app, dialog, BrowserWindow, ipcMain, Menu, session, safeStorage } = require('electron');
const path = require('path');
const fs = require('fs');
const https = require('https');
const vm = require('vm');

const ROOT = __dirname;
const DEFAULT_REPO = { owner: 'mdasaduzzamanbabu2001-glitch', repo: 'mydesigns-pro' };
const FAST_WINDOWS_UPDATES = process.platform === 'win32';
const CHECK_EVERY_MS = (FAST_WINDOWS_UPDATES ? 5 : 30) * 1000;
const STAGE_UPDATES_IN_BACKGROUND = true;   // true = while the app is open, a new version is downloaded quietly (NO restart); it installs the next time the app is opened
const SESSION_PARTITIONS = ['persist:pixelcut_pro', 'persist:mydesigns_pro'];
const COOKIE_LIFETIME_S = 60 * 60 * 24 * 365;

// Files that make up the suite. 'text' files are syntax-checked before being written.
const SUITE_FILES = [
    ['apps/mockup-thumbnail.js', 'text'], ['apps/mockup-preview.js', 'text'], ['apps/mockup-preview.css', 'text'],
    ['apps/task-notifications.js', 'text'], ['apps/import-design-batch.js', 'text'],
    ['apps/hub.js', 'text'], ['apps/suite-nav.js', 'text'],
    ['apps/hoodie/main.js', 'text'], ['apps/hoodie/preload.js', 'text'], ['apps/hoodie/index.html', 'text'],
    ['apps/hoodie/renderer.js', 'text'], ['apps/hoodie/studio.css', 'text'],
    ['apps/mockup/main.js', 'text'], ['apps/mockup/preload.js', 'text'], ['apps/mockup/index.html', 'text'],
    ['apps/mockup/renderer.js', 'text'], ['apps/mockup/studio.css', 'text'],
    ['apps/story/main.js', 'text'], ['apps/story/preload.js', 'text'], ['apps/story/index.html', 'text'],
    ['apps/story/renderer.js', 'text'], ['apps/story/studio.css', 'text'],
    ['apps/upscaler/main.js', 'text'], ['apps/upscaler/preload.js', 'text'],
    ['apps/upscaler/renderer.js', 'text'], ['apps/upscaler/index.html', 'text'],
    ['apps/upscaler/studio.css', 'text'],
    ['apps/upscaler/local-model.js', 'text'],
    ['apps/pixelcut/main.js', 'text'], ['apps/pixelcut/preload.js', 'text'],
    ['apps/pixelcut/renderer.js', 'text'], ['apps/pixelcut/index.html', 'text'],
    ['apps/pixelcut/package.json', 'text'], ['apps/pixelcut/icon.png', 'bin'],
    ['apps/mydesign/main.js', 'text'], ['apps/mydesign/preload.js', 'text'],
    ['apps/mydesign/renderer.js', 'text'], ['apps/mydesign/index.html', 'text'],
    ['apps/mydesign/package.json', 'text'], ['apps/mydesign/icon.png', 'bin'],
    ['apps/mydesign/icon.ico', 'bin']
];
// Local inference assets can be absent without blocking the rest of the suite.
const OPTIONAL_FILES = [
    ['apps/upscaler/models/upscayl-lite-4x.param', 'text'],
    ['apps/upscaler/models/upscayl-lite-4x.bin', 'bin'],
    ['apps/upscaler/engine/windows.gz', 'bin'], ['apps/upscaler/engine/macos.gz', 'bin'],
    ['apps/upscaler/engine/linux.gz', 'bin'],
    ['apps/upscaler/engine/LICENSE', 'text'], ['apps/upscaler/engine/NOTICE.md', 'text'],
];
// Root files the old updaters also sync. main.js is replaced last, package.json (version) very last.
const ROOT_FILES = [['preload.js', 'text'], ['renderer.js', 'text'], ['index.html', 'text'], ['main.js', 'text'], ['package.json', 'text']];


// ---------- LAYER 1: pin the profile folder forever ----------
// Electron derives the profile ("userData") folder from package.json name/productName. When an old
// standalone app auto-updated into the suite (or a repo update changed those fields) the folder
// changed and every login was lost. We remember the folder in a pointer file stored OUTSIDE it and
// always reuse that exact folder, whatever package.json says.
function hasStudioCookies(profile, partition) {
    const folder = path.join(profile, 'Partitions', partition);
    return ['Cookies', path.join('Network', 'Cookies')].some((relative) => {
        try { return fs.statSync(path.join(folder, relative)).size > 0; } catch (e) { return false; }
    });
}

function pinUserData() {
    try {
        const appData = app.getPath('appData');
        const pointerFile = path.join(appData, 'ProToolSuite.userdata.json');
        let pinned;
        try {
            const { userData } = JSON.parse(fs.readFileSync(pointerFile, 'utf8'));
            if (typeof userData === 'string' && path.isAbsolute(userData) && fs.statSync(userData).isDirectory()) {
                pinned = userData;
            }
        } catch (e) {}
        const defaultProfile = app.getPath('userData');
        const names = [app.getName(), 'Pro Tool Suite', 'pro-tool-suite', 'Pixelcut Pro Tool',
            'MyDesigns Pro Tool', 'MyDesigns Pro', 'pixelcut-pro', 'mydesigns-pro'];
        const candidates = [pinned, defaultProfile, ...names.map((name) => path.join(appData, name))].filter(Boolean);
        const hasLogin = (profile) => hasStudioCookies(profile, 'mydesigns_pro') || hasStudioCookies(profile, 'pixelcut_pro');

        // A DeepAI-only partition does not identify an existing studio profile.
        // Keep any active pinned studio profile to avoid switching accounts.
        const activeProfile = pinned || defaultProfile;
        const chosen = hasLogin(activeProfile) ? activeProfile
            : candidates.find((profile) => hasStudioCookies(profile, 'mydesigns_pro'))
                || candidates.find(hasLogin) || pinned || defaultProfile;

        fs.mkdirSync(chosen, { recursive: true });
        app.setPath('userData', chosen);
        app.setPath('sessionData', chosen);
        if (chosen !== pinned) {
            try { fs.writeFileSync(pointerFile, JSON.stringify({ userData: chosen }), 'utf8'); } catch (e) {}
        }
    } catch (e) {}
}
pinUserData();

// ---------- LAYER 3: cookie vault (our own backup of the login cookies) ----------
// Stored outside the profile folder, so even if Chromium's cookie database is lost/reset the logins
// are restored at the next start. Updated after every cookie change, every minute and on quit/relaunch.
const VAULT_DIR = () => path.join(app.getPath('appData'), 'ProToolSuite-Vault');
const vaultFile = (name) => path.join(VAULT_DIR(), 'cookies-' + name.replace(/[^a-z0-9_]/gi, '_') + '.dat');
function vaultWrite(name, cookies) {
    try {
        fs.mkdirSync(VAULT_DIR(), { recursive: true });
        const json = JSON.stringify(cookies);
        let out = 'raw:' + json;
        try { if (safeStorage && safeStorage.isEncryptionAvailable()) out = 'enc:' + safeStorage.encryptString(json).toString('base64'); } catch (e) {}
        const f = vaultFile(name);
        fs.writeFileSync(f + '.tmp', out, { mode: 0o600 });
        fs.renameSync(f + '.tmp', f);
    } catch (e) {}
}
function vaultRead(name) {
    try {
        const t = fs.readFileSync(vaultFile(name), 'utf8');
        if (t.startsWith('enc:')) return JSON.parse(safeStorage.decryptString(Buffer.from(t.slice(4), 'base64')));
        if (t.startsWith('raw:')) return JSON.parse(t.slice(4));
    } catch (e) {}
    return null;
}


// ---------- UPDATE HISTORY (shown in the top bar -> "Update History") ----------
// One line per installed update: when, from which version, to which version, how (auto / manual / setup).
// Stored outside the profile folder, so it is never lost.
const historyFile = () => path.join(VAULT_DIR(), 'update-history.json');
function readUpdateHistory() {
    try { const j = JSON.parse(fs.readFileSync(historyFile(), 'utf8')); return Array.isArray(j) ? j : []; } catch (e) { return []; }
}
function recordUpdate(entry) {
    try {
        const list = readUpdateHistory();
        list.push(entry);
        fs.mkdirSync(VAULT_DIR(), { recursive: true });
        fs.writeFileSync(historyFile(), JSON.stringify(list.slice(-50), null, 1), 'utf8');
    } catch (e) {}
}
let syncMode = 'manual';   // 'auto' | 'manual' | 'setup' - set right before syncAll() is called

// ---------- helpers ----------
function localPkg() {
    try { return JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8')); } catch (e) { return {}; }
}
function repoFromUrl(url) {
    const m = String(url || '').match(/github(?:usercontent)?\.com\/([^\/]+)\/([^\/]+)/i);
    return m ? { owner: m[1], repo: m[2].replace(/\.git$/i, '') } : null;
}
function isLegacySuiteRepo(pkg) {
    const source = repoFromUrl(pkg.updateRepoUrl);
    return pkg.name === 'pro-tool-suite' && source?.owner.toLowerCase() === DEFAULT_REPO.owner &&
        source.repo.toLowerCase() === 'pixelcut-pro';
}
function ownerRepo() {
    const pkg = localPkg();
    return isLegacySuiteRepo(pkg) ? DEFAULT_REPO : repoFromUrl(pkg.updateRepoUrl) || DEFAULT_REPO;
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
function httpsGet(urlStr, timeoutMs = 20000, redirects = 4, signal) {
    return new Promise((resolve, reject) => {
        const u = new URL(urlStr);
        const req = https.get({ hostname: u.hostname, path: u.pathname + u.search, signal, headers: { 'User-Agent': 'ProToolSuite-Updater', 'Cache-Control': 'no-cache' } }, (res) => {
            if (res.statusCode >= 300 && res.statusCode < 400 && res.headers.location && redirects > 0) {
                res.resume();
                return resolve(httpsGet(new URL(res.headers.location, urlStr).toString(), timeoutMs, redirects - 1, signal));
            }
            if (res.statusCode !== 200) { res.resume(); return reject(new Error('HTTP ' + res.statusCode + ' for ' + u.pathname)); }
            const chunks = [];
            res.on('data', (c) => chunks.push(c));
            res.on('error', reject);
            res.on('end', () => resolve(Buffer.concat(chunks)));
        });
        req.setTimeout(timeoutMs, () => req.destroy(new Error('Network timeout')));
        req.on('error', reject);
    });
}
// Overridable (used by tests)
let fetchRepoFile = async function (rel, revision, signal) {
    if (revision) {
        return httpsGet(`https://raw.githubusercontent.com/${revision.owner}/${revision.repo}/${revision.sha}/${rel}`, 20000, 4, signal);
    }
    const { owner, repo } = ownerRepo();
    let lastErr;
    for (const branch of ['main', 'master']) {
        signal?.throwIfAborted();
        try { return await httpsGet(`https://raw.githubusercontent.com/${owner}/${repo}/${branch}/${rel}?cb=${Date.now()}`, 20000, 4, signal); }
        catch (e) { lastErr = e; }
    }
    throw lastErr || new Error('Download failed: ' + rel);
};

async function resolveUpdateRevision(signal) {
    const { owner, repo } = ownerRepo();
    const data = await httpsGet(
        `https://github.com/${owner}/${repo}.git/info/refs?service=git-upload-pack`, 3500, 4, signal
    );
    const refs = new Map();
    for (let offset = 0; offset + 4 <= data.length;) {
        const length = Number.parseInt(data.toString('ascii', offset, offset + 4), 16);
        if (length === 0) {
            offset += 4;
            continue;
        }
        if (!(length >= 4) || offset + length > data.length) break;
        const line = data.toString('ascii', offset + 4, offset + length);
        const match = /^([a-f0-9]{40}) (refs\/heads\/(?:main|master))(?=[\0\n]|$)/.exec(line);
        if (match) refs.set(match[2], match[1]);
        offset += length;
    }
    const sha = refs.get('refs/heads/main') || refs.get('refs/heads/master');
    if (!sha) throw new Error('Could not resolve the GitHub update branch');
    return { owner, repo, sha };
}

async function readRemoteUpdate(signal) {
    const revision = await resolveUpdateRevision(signal);
    const remote = JSON.parse((await fetchRepoFile('package.json', revision, signal)).toString('utf8'));
    return { remote, revision };
}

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

// Download everything first and validate it (nothing is written to the app folder here).
async function downloadAll(onProgress, revision, signal) {
    const all = SUITE_FILES.concat(ROOT_FILES, OPTIONAL_FILES);
    const optional = new Set(OPTIONAL_FILES.map(([rel]) => rel));
    const got = {};
    let completed = 0;
    const batchSize = revision ? 5 : 1;
    for (let i = 0; i < all.length; i += batchSize) {
        signal?.throwIfAborted();
        await Promise.all(all.slice(i, i + batchSize).map(async ([rel, kind]) => {
            if (!revision && onProgress) onProgress(rel, Math.round(((i + 1) / all.length) * 100));
            try {
                const buf = await fetchRepoFile(rel, revision, signal);
                validate(rel, kind, buf);
                got[rel] = buf;
            } catch (error) {
                if (signal?.aborted || !optional.has(rel)) throw error;
            }
            if (revision && onProgress) onProgress(rel, Math.round((++completed / all.length) * 100));
        }));
    }
    // keep this install's own repo url (same behaviour as the old updaters)
    const pkg = JSON.parse(got['package.json'].toString('utf8'));
    const installed = localPkg();
    if (installed.updateRepoUrl && !isLegacySuiteRepo(installed)) {
        pkg.updateRepoUrl = installed.updateRepoUrl;
    }
    got['package.json'] = Buffer.from(JSON.stringify(pkg, null, 2), 'utf8');
    return { got, pkg };
}
const recoveryDir = () => path.join(VAULT_DIR(), 'update-recovery');
const recoveryFile = () => path.join(recoveryDir(), 'state.json');
const blockedUpdateFile = () => path.join(VAULT_DIR(), 'blocked-update.json');

function fileBytes(target) {
    try { return fs.readFileSync(target); }
    catch (error) {
        if (error.code === 'ENOENT') return null;
        throw error;
    }
}

function isBlockedUpdate(version) {
    try { return JSON.parse(fs.readFileSync(blockedUpdateFile(), 'utf8')).version === version; }
    catch (_) { return false; }
}

function readRecovery() {
    const raw = fileBytes(recoveryFile());
    return raw ? JSON.parse(raw.toString('utf8')) : null;
}

function prepareRecovery(files, got, history) {
    const vault = VAULT_DIR();
    fs.mkdirSync(vault, { recursive: true });
    const temporary = fs.mkdtempSync(path.join(vault, 'update-backup-'));
    try {
        const entries = [];
        for (const rel of files) {
            const previous = fileBytes(path.join(ROOT, rel));
            if (previous?.equals(got[rel])) continue;
            entries.push({ rel, existed: previous !== null });
            if (previous !== null) {
                const destination = path.join(temporary, 'app', rel);
                fs.mkdirSync(path.dirname(destination), { recursive: true });
                fs.writeFileSync(destination, previous);
            }
        }
        const backup = { history, entries, attempted: false };
        fs.writeFileSync(path.join(temporary, 'state.json'), JSON.stringify(backup));
        fs.renameSync(temporary, recoveryDir());
        return backup;
    } finally {
        fs.rmSync(temporary, { recursive: true, force: true });
    }
}

function restoreUpdate(backup, reason) {
    for (const { rel, existed } of backup.entries) {
        if (rel.split('/').some(segment => !/^[a-zA-Z0-9_.-]+$/.test(segment) ||
            segment === '..' || segment === '.')) throw new Error('Invalid recovery path.');
        const target = path.join(ROOT, rel);
        if (existed) {
            const previous = fs.readFileSync(path.join(recoveryDir(), 'app', rel));
            if (!fileBytes(target)?.equals(previous)) writeAtomic(rel, previous);
        } else {
            fs.rmSync(target, { force: true });
        }
    }
    fs.writeFileSync(blockedUpdateFile(), JSON.stringify({ version: backup.history.to, reason }));
    fs.rmSync(recoveryDir(), { recursive: true, force: true });
}

function updateTrial() {
    const backup = readRecovery();
    if (!backup) return null;
    const version = localPkg().version;
    if (version !== backup.history.from && version !== backup.history.to) {
        // A separate installer replaced this update.
        fs.rmSync(recoveryDir(), { recursive: true, force: true });
        return null;
    }
    if (backup.attempted || version !== backup.history.to) {
        restoreUpdate(backup, 'The application did not finish opening after the update.');
        return { restored: true, version: backup.history.from };
    }
    backup.attempted = true;
    const temporary = recoveryFile() + '.tmp';
    fs.writeFileSync(temporary, JSON.stringify(backup));
    fs.renameSync(temporary, recoveryFile());
    return backup;
}

// Save previous files before modifying any installed release. Write the version last.
function writeAll(got, pkg, fromVersion) {
    const files = SUITE_FILES.concat(OPTIONAL_FILES, ROOT_FILES).map(([rel]) => rel).filter(rel => got[rel]);
    const history = {
        at: new Date().toISOString(),
        from: (syncMode === 'setup' && fromVersion === pkg.version) ? 'Old app' : String(fromVersion || '?'),
        to: String(pkg.version || '?'),
        mode: syncMode,
        notes: String(pkg.updateNotes || '')
    };
    const backup = app.isPackaged && suiteInstalled() && isNewer(fromVersion, pkg.version)
        ? prepareRecovery(files, got, history) : null;
    try {
        for (const rel of files) {
            if (!fileBytes(path.join(ROOT, rel))?.equals(got[rel])) writeAtomic(rel, got[rel]);
        }
    } catch (error) {
        if (backup) restoreUpdate(backup, error.message);
        throw error;
    }
    if (!backup) recordUpdate(history);
}
async function syncAll(onProgress, revision, expectedVersion) {
    const fromVersion = localPkg().version;
    const { got, pkg } = await downloadAll(onProgress, revision);
    if (expectedVersion && pkg.version !== expectedVersion) throw new Error('The update version changed while downloading.');
    writeAll(got, pkg, fromVersion);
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
        syncMode = 'setup';
        const revision = await resolveUpdateRevision();
        await syncAll((rel, pct) => { if (win && !win.isDestroyed()) win.loadURL(page('Downloading ' + rel, pct)).catch(() => {}); }, revision);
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

// ---------- BACKGROUND DOWNLOAD (hidden) + install at the NEXT start ----------
// While the app is open and a new version appears on GitHub, the files are downloaded quietly into a hidden
// folder (AppData/ProToolSuite-Vault/pending-update). NOTHING in the running app is touched and the app is never
// restarted, so a running batch is safe. The next time the app is opened, the staged files are installed first.
const PENDING_DIR = () => path.join(VAULT_DIR(), 'pending-update');
let staging = false, stagedVersion = null;
async function stageUpdate(version, revision) {
    if (!STAGE_UPDATES_IN_BACKGROUND || !app.isPackaged || staging || stagedVersion === version || isBlockedUpdate(version)) return false;
    staging = true;
    try {
        const { got, pkg } = await downloadAll(undefined, revision);
        if (pkg.version !== version) return false;
        fs.rmSync(PENDING_DIR(), { recursive: true, force: true });
        const dir = path.join(PENDING_DIR(), String(version));
        for (const rel of Object.keys(got)) {
            const target = path.join(dir, rel);
            fs.mkdirSync(path.dirname(target), { recursive: true });
            fs.writeFileSync(target, got[rel]);
        }
        fs.writeFileSync(path.join(dir, 'ready.json'), JSON.stringify({ version: String(version), at: new Date().toISOString() }));   // written LAST = download is complete
        stagedVersion = version;
        notifyAll('update-status', { type: 'toast', message: '⬇️ Update v' + version + ' downloaded in the background. It installs automatically the next time you open the app.' });
        return true;
    } catch (e) {
        try { fs.rmSync(PENDING_DIR(), { recursive: true, force: true }); } catch (err) {}
        return false;
    } finally { staging = false; }
}
// Called at start. Returns the installed version, or null when nothing was staged.
function applyStagedUpdate() {
    try {
        const base = PENDING_DIR();
        if (!fs.existsSync(base)) return null;
        let result = null;
        for (const name of fs.readdirSync(base)) {
            const dir = path.join(base, name);
            const readyFile = path.join(dir, 'ready.json');
            if (!fs.existsSync(readyFile)) continue;
            const meta = JSON.parse(fs.readFileSync(readyFile, 'utf8'));
            if (!isNewer(localPkg().version, meta.version) || isBlockedUpdate(meta.version)) continue;
            const got = {};
            for (const [rel, kind] of SUITE_FILES.concat(ROOT_FILES)) {
                got[rel] = fs.readFileSync(path.join(dir, rel));
                validate(rel, kind, got[rel]);
            }
            for (const [rel, kind] of OPTIONAL_FILES) {
                const target = path.join(dir, rel);
                if (!fs.existsSync(target)) continue;
                got[rel] = fs.readFileSync(target);
                validate(rel, kind, got[rel]);
            }
            const pkg = JSON.parse(got['package.json'].toString('utf8'));
            if (pkg.version !== meta.version) continue;
            syncMode = 'auto';
            writeAll(got, pkg, localPkg().version);
            result = String(meta.version);
            break;
        }
        fs.rmSync(base, { recursive: true, force: true });
        return result;
    } catch (e) {
        try { fs.rmSync(PENDING_DIR(), { recursive: true, force: true }); } catch (err) {}
        return null;                                                          // broken staging -> ignore, start normally
    }
}

// ---------- keep website logins alive (never log out after update / restart) ----------
// Many sites use "session cookies" (no expiry) which Chromium throws away on quit, and cookies are
// flushed to disk lazily - an abrupt relaunch loses them. We make session cookies persistent and
// flush cookies + storage to disk before every quit/relaunch.
function persistCookie(ses, c) {
    const host = String(c.domain || '').replace(/^\./, '');
    const details = {
        url: (c.secure ? 'https' : 'http') + '://' + host + (c.path || '/'),
        name: c.name, value: c.value, path: c.path || '/', secure: !!c.secure, httpOnly: !!c.httpOnly,
        expirationDate: (c.session || !c.expirationDate) ? Math.floor(Date.now() / 1000) + COOKIE_LIFETIME_S : c.expirationDate
    };
    if (!c.hostOnly) details.domain = c.domain;
    if (c.sameSite) details.sameSite = c.sameSite;
    return ses.cookies.set(details).catch(() => {});
}
async function restoreVaults() {
    for (const name of SESSION_PARTITIONS) {
        try {
            const saved = vaultRead(name);
            if (!saved || !saved.length) continue;
            const ses = session.fromPartition(name);
            const key = (c) => c.name + '|' + c.domain + '|' + c.path;
            const have = new Set((await ses.cookies.get({})).map(key));
            const now = Date.now() / 1000;
            for (const c of saved) {
                if (have.has(key(c))) continue;                       // already there
                if (!c.session && c.expirationDate && c.expirationDate < now) continue; // really expired
                await persistCookie(ses, c);
            }
            await ses.cookies.flushStore();
        } catch (e) {}
    }
}
async function backupVaults() {
    for (const name of SESSION_PARTITIONS) {
        try { vaultWrite(name, await session.fromPartition(name).cookies.get({})); } catch (e) {}
    }
}
function keepLoginsAlive() {
    let timer = null;
    for (const name of SESSION_PARTITIONS) {
        try {
            const ses = session.fromPartition(name);
            ses.cookies.on('changed', (event, cookie, cause, removed) => {
                if (!removed && cookie.session) persistCookie(ses, cookie);
                clearTimeout(timer);
                timer = setTimeout(backupVaults, 3000);   // quick backup after any login/logout
            });
        } catch (e) {}
    }
    setInterval(flushSessions, 60 * 1000);
}
async function flushSessions() {
    for (const name of SESSION_PARTITIONS) {
        try {
            const ses = session.fromPartition(name);
            for (const c of await ses.cookies.get({})) { if (c.session) await persistCookie(ses, c); }
            await ses.cookies.flushStore();
            ses.flushStorageData();
        } catch (e) {}
    }
    await backupVaults();
}
let flushedForQuit = false;
let loginSessionsReady = false;
app.on('before-quit', (e) => {
    if (flushedForQuit || !loginSessionsReady) return;
    e.preventDefault();
    flushedForQuit = true;
    Promise.race([flushSessions(), new Promise((r) => setTimeout(r, 3000))]).finally(() => app.quit());
});

// ---------- online update (suite already installed) ----------
// The popup is the app's OWN themed modal. Update found -> modal (once per version) + an
// "Update Available" button state in every section window, so "Later" never loses the update.
let modalShownFor = null, updating = false, pendingInfo = null, lastCheckAt = 0, checking = false;
function sendWhenReady(wc, channel, payload) {
    try {
        if (wc.isDestroyed()) return;
        if (wc.isLoading()) wc.once('did-finish-load', () => { try { wc.send(channel, payload); } catch (e) {} });
        else wc.send(channel, payload);
    } catch (e) {}
}
function targetContents(preferred) {
    if (preferred && !preferred.isDestroyed()) return [preferred];
    const wins = BrowserWindow.getAllWindows().filter((w) => !w.isDestroyed());
    const visible = wins.filter((w) => w.isVisible());
    return (visible.length ? visible : wins).map((w) => w.webContents);
}
function notify(channel, payload, preferred) {
    for (const wc of targetContents(preferred)) sendWhenReady(wc, channel, payload);
}
function notifyAll(channel, payload) {
    for (const w of BrowserWindow.getAllWindows()) { if (!w.isDestroyed()) sendWhenReady(w.webContents, channel, payload); }
}
// [SUITEVER] show the ROOT package.json "version" under "Pro Tool Suite" in the top bar (read fresh every time)
function pushSuiteVersion(wc) {
    try {
        if (!wc || wc.isDestroyed() || !/^file:/i.test(wc.getURL())) return;   // only our own pages, never websites
        const v = String(localPkg().version || '');
        const h = JSON.stringify(readUpdateHistory());
        wc.executeJavaScript('window.__SUITE_VERSION__=' + JSON.stringify(v) + ';window.dispatchEvent(new CustomEvent("suite-version",{detail:' + JSON.stringify(v) + '}));' +
            'window.__SUITE_UPDATES__=' + h + ';window.dispatchEvent(new CustomEvent("suite-updates",{detail:window.__SUITE_UPDATES__}));').catch(() => {});
    } catch (e) {}
}
app.on('browser-window-focus', (_event, win) => {
    if (!win || win.isDestroyed()) return;
    pushSuiteVersion(win.webContents);
});
app.on('browser-window-created', (_event, win) => {
    const contents = win.webContents;
    contents.on('did-finish-load', () => {
        if (win.isDestroyed() || contents.isDestroyed()) return;
        pushSuiteVersion(contents);
        if (pendingInfo) sendWhenReady(contents, 'update-status', { type: 'pending', info: pendingInfo });
    });
});

async function checkForUpdate(isManual, preferred) {
    if (updating || checking) {
        if (isManual) {
            const message = updating ? 'An update is being installed.' : 'An update check is already running. Try again in a moment.';
            notify('update-status', { type: 'toast', message }, preferred);
        }
        return;
    }
    checking = true;
    lastCheckAt = Date.now();
    try {
        const { remote, revision } = await readRemoteUpdate();
        const local = localPkg();
        if (isBlockedUpdate(remote.version)) {
            if (isManual) notify('update-status', { type: 'toast', message: 'This update was rolled back. Waiting for a newer version.' }, preferred);
            return;
        }
        if (isNewer(local.version, remote.version)) {
            pendingInfo = {
                currentVersion: local.version,
                newVersion: remote.version,
                notes: remote.updateNotes || ('Version ' + remote.version + ' is now available with latest improvements!')
            };
            notifyAll('update-status', { type: 'pending', info: pendingInfo });
            if (isManual) {
                notify('update-available', pendingInfo, preferred);          // user clicked the Update button -> themed modal
            } else if (STAGE_UPDATES_IN_BACKGROUND && app.isPackaged) {
                stageUpdate(remote.version, revision);                                  // hidden background download, no restart
            } else if (modalShownFor !== remote.version) {
                modalShownFor = remote.version;                              // dev mode / staging off -> quiet toast only
                notifyAll('update-status', { type: 'toast', message: '⬇️ Update v' + remote.version + ' is ready. It installs automatically next time you open the app (or click "Update Available").' });
            }
        } else if (isManual) {
            notify('update-status', { type: 'toast', message: '✅ Your app is up to date! (v' + local.version + ')' }, preferred);
        }
    } catch (e) {
        if (isManual) notify('update-status', { type: 'toast', message: '⚠️ ' + e.message }, preferred);
    } finally { checking = false; }
}
async function performUpdate(preferred) {
    if (updating) return;
    updating = true;
    try {
        const { remote, revision } = await readRemoteUpdate();
        if (!isNewer(localPkg().version, remote.version) || isBlockedUpdate(remote.version)) {
            throw new Error('There is no newer update ready to install.');
        }
        syncMode = 'manual';
        await syncAll((rel, pct) => notify('update-status', { type: 'progress', message: '📥 Syncing files (' + pct + '%)...' }, preferred), revision, remote.version);
        notify('update-status', { type: 'progress', message: '✅ Update complete! Restarting app now...' }, preferred);
        await flushSessions();                 // save logins to disk BEFORE restarting
        await new Promise((r) => setTimeout(r, 500));
        app.relaunch();
        app.quit();                            // graceful quit (flushes storage)
        setTimeout(() => app.exit(0), 6000);   // safety net
    } catch (e) {
        updating = false;
        notify('update-status', { type: 'error', message: '❌ Update failed: ' + e.message }, preferred);
    }
}

// An app that was closed at release time has no staged files yet.
async function installUpdateAtLaunch() {
    const local = localPkg();
    let splash;
    try {
        const { remote, revision } = await readRemoteUpdate(AbortSignal.timeout(3500));
        if (typeof remote.version !== 'string' || !/^\d+(?:\.\d+){2}$/.test(remote.version) ||
            !isNewer(local.version, remote.version) || isBlockedUpdate(remote.version)) return;

        await app.whenReady();
        splash = new BrowserWindow({
            width: 400, height: 160, frame: false, resizable: false,
            autoHideMenuBar: true, backgroundColor: '#0b1220'
        });
        const page = '<body style="margin:0;padding:32px;background:#0b1220;color:#e8eefb;font:15px Segoe UI,sans-serif">' +
            '<strong>Pro Tool Suite</strong><p>Installing update v' + remote.version + '…</p></body>';
        splash.loadURL('data:text/html;charset=UTF-8,' + encodeURIComponent(page)).catch(() => {});

        const deadline = AbortSignal.timeout(35000);
        const { got, pkg } = await downloadAll(undefined, revision, deadline);
        deadline.throwIfAborted();
        if (pkg.version !== remote.version) return;
        syncMode = 'auto';
        writeAll(got, pkg, local.version);
    } catch (_) {
        // A slow or unavailable release can be staged by the in-app updater later.
    } finally {
        if (splash && !splash.isDestroyed()) splash.destroy();
    }
}

// ---------- start ----------
async function main() {
    if (!app.requestSingleInstanceLock()) {
        app.quit();
        return;
    }
    // An update splash can close before the hub creates its first Studio window.
    const keepBootProcessAlive = () => {};
    app.on('window-all-closed', keepBootProcessAlive);
    let trial = app.isPackaged ? updateTrial() : null;
    if (trial?.restored) {
        app.relaunch();
        app.quit();
        return;
    }
    if (!suiteInstalled()) {
        if (!(await firstRunSetup())) return;
    } else if (app.isPackaged && !trial) {
        if (!applyStagedUpdate()) await installUpdateAtLaunch();
        const installedUpdate = readRecovery();
        if (installedUpdate?.entries.some(({ rel }) => rel === 'main.js')) {
            // Verify the new bootstrap in a fresh process before discarding its backup.
            app.relaunch();
            app.quit();
            return;
        }
        trial = updateTrial();
    }
    await app.whenReady();
    if (process.platform === 'win32') Menu.setApplicationMenu(null);
    await restoreVaults();
    try {
        await require('./apps/hub.js').start();
    } catch (error) {
        if (!trial || trial.restored) throw error;
        restoreUpdate(trial, error.message);
        app.relaunch();
        app.quit();
        return;
    }
    if (trial) {
        fs.rmSync(recoveryDir(), { recursive: true, force: true });
        recordUpdate(trial.history);
    }
    app.removeListener('window-all-closed', keepBootProcessAlive);
    loginSessionsReady = true;
    keepLoginsAlive();
    // the sections' own updaters are switched off in the suite, these handlers do the work
    ipcMain.on('check-for-update', (e, isManual) => checkForUpdate(Boolean(isManual), e.sender));
    ipcMain.on('start-live-update', (e) => performUpdate(e.sender));
    // INSTANT first check: as soon as the first window exists (no long timer)
    let tries = 0;
    const firstCheck = setInterval(() => {
        if (BrowserWindow.getAllWindows().length > 0 || ++tries > 40) { clearInterval(firstCheck); checkForUpdate(false); }
    }, 250);
    setInterval(() => checkForUpdate(false), CHECK_EVERY_MS);
    app.on('browser-window-focus', () => { if (Date.now() - lastCheckAt > 10 * 1000) checkForUpdate(false); });
}
main().catch((error) => {
    console.error('Suite startup failed:', error);
    dialog.showErrorBox('Pro Tool Suite - startup failed', String(error.stack || error.message || error));
    app.exit(1);
});

module.exports = { stageUpdate, applyStagedUpdate, readUpdateHistory, recordUpdate, isNewer, checkForUpdate, performUpdate, flushSessions, restoreVaults, backupVaults, pinUserData, syncAll, suiteInstalled, _setFetch: (f) => { fetchRepoFile = f; } };
