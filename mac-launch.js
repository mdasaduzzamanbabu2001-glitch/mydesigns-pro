'use strict';

const { app, dialog } = require('electron');
const fs = require('node:fs');
const path = require('node:path');

function installedVersion(folder) {
    try {
        if (!fs.statSync(path.join(folder, 'main.js')).isFile()) return null;
        const { version } = JSON.parse(fs.readFileSync(path.join(folder, 'package.json'), 'utf8'));
        return typeof version === 'string' && /^\d+(\.\d+)+$/.test(version) ? version : null;
    } catch (_) {
        return null;
    }
}

function isNewer(candidate, previous) {
    const a = candidate.split('.').map(Number);
    const b = previous.split('.').map(Number);
    for (let i = 0; i < Math.max(a.length, b.length); i++) {
        const delta = (a[i] || 0) - (b[i] || 0);
        if (delta) return delta > 0;
    }
    return false;
}

function makeRuntimeWritable(folder) {
    fs.chmodSync(folder, fs.statSync(folder).mode | 0o700);
    for (const entry of fs.readdirSync(folder, { withFileTypes: true })) {
        if (entry.isDirectory()) makeRuntimeWritable(path.join(folder, entry.name));
    }
}

function prepareRuntime() {
    const bundled = __dirname;
    const vault = path.join(app.getPath('appData'), 'ProToolSuite-Vault');
    const runtime = path.join(vault, 'mac-app');
    const previous = path.join(vault, 'mac-app-previous');
    const bundledVersion = installedVersion(bundled);
    if (!bundledVersion) throw new Error('The Mac installer is missing its bundled app files.');

    fs.mkdirSync(vault, { recursive: true, mode: 0o700 });
    if (!fs.existsSync(runtime) && fs.existsSync(previous)) fs.renameSync(previous, runtime);
    const localVersion = installedVersion(runtime);
    if (localVersion && !isNewer(bundledVersion, localVersion)) return runtime;

    const staging = fs.mkdtempSync(path.join(vault, 'mac-app-copy-'));
    try {
        fs.cpSync(bundled, staging, { recursive: true, verbatimSymlinks: true });
        makeRuntimeWritable(staging);
        fs.chmodSync(staging, 0o700);
        fs.rmSync(previous, { recursive: true, force: true });
        if (fs.existsSync(runtime)) fs.renameSync(runtime, previous);
        try {
            fs.renameSync(staging, runtime);
        } catch (error) {
            if (fs.existsSync(previous)) fs.renameSync(previous, runtime);
            throw error;
        }
        fs.rmSync(previous, { recursive: true, force: true });
    } finally {
        fs.rmSync(staging, { recursive: true, force: true });
    }
    return runtime;
}

if (!app.requestSingleInstanceLock()) {
    app.quit();
} else {
    try {
        require(path.join(prepareRuntime(), 'main.js'));
    } catch (error) {
        dialog.showErrorBox('Pro Tool Suite - Mac startup failed', error.message);
        app.exit(1);
    }
}
