'use strict';

const { createReadStream, createWriteStream } = require('node:fs');
const fs = require('node:fs/promises');
const path = require('node:path');
const os = require('node:os');
const { randomUUID } = require('node:crypto');
const { Transform } = require('node:stream');
const { pipeline } = require('node:stream/promises');

const LIMIT = 700 * 1024 * 1024;
const limitError = () => new Error('Select up to 700 MB of designs at a time.');

const batchMarker = designs => path.join(designs, '.batch-generated');

async function startDesignBatch(designs, generate) {
    await fs.mkdir(designs, { recursive: true });
    const marker = batchMarker(designs);
    let created = false;
    try {
        await fs.writeFile(marker, '', { flag: 'wx' });
        created = true;
    } catch (error) {
        if (error.code !== 'EEXIST') throw error;
    }
    try {
        const result = await generate();
        if (!result?.ok && created) await fs.rm(marker, { force: true });
        return result;
    } catch (error) {
        if (created) await fs.rm(marker, { force: true }).catch(() => {});
        throw error;
    }
}

async function importDesignBatch({ files, designs, tone, extensions, assertActive }) {
    const replaceBatch = await fs.stat(batchMarker(designs)).then(() => true, error => {
        if (error.code === 'ENOENT') return false;
        throw error;
    });
    const destination = replaceBatch ? designs : path.join(designs, tone);
    const selected = files.filter(file => extensions.includes(path.extname(file).slice(1).toLowerCase()));
    if (!selected.length) throw new Error('Choose at least one supported design image.');
    let expectedBytes = 0;
    for (const file of selected) {
        const stat = await fs.stat(file);
        if (!stat.isFile()) throw new Error('Choose regular files.');
        expectedBytes += stat.size;
        if (expectedBytes > LIMIT) throw limitError();
    }
    assertActive();

    const parent = path.dirname(destination);
    await fs.mkdir(parent, { recursive: true });
    const staging = await fs.mkdtemp(path.join(parent, '.import-'));
    const incoming = path.join(staging, 'incoming');
    const previous = path.join(staging, 'previous');
    let keepBackup = false;
    let bytes = 0;
    try {
        const incomingTone = replaceBatch ? path.join(incoming, tone) : incoming;
        await fs.mkdir(incomingTone, { recursive: true });
        for (const file of selected) {
            assertActive();
            const name = path.basename(file).replace(/[\\/:*?"<>|]+/g, '_').trim().replace(/^\.+|\.+$/g, '');
            if (!name) throw new Error('A selected design has an invalid file name.');
            const countBytes = new Transform({
                transform(chunk, _encoding, done) {
                    bytes += chunk.length;
                    if (bytes > LIMIT) done(limitError());
                    else done(null, chunk);
                }
            });
            await pipeline(createReadStream(file), countBytes, createWriteStream(path.join(incomingTone, name)));
        }
        assertActive();
        let hadPrevious = false;
        try {
            await fs.rename(destination, previous);
            hadPrevious = true;
        } catch (error) {
            if (error.code !== 'ENOENT') throw error;
        }
        try {
            await fs.rename(incoming, destination);
        } catch (error) {
            if (hadPrevious) {
                try { await fs.rename(previous, destination); }
                catch (_) {
                    keepBackup = true;
                    throw new Error('Could not replace the selection. Previous files are in ' + previous);
                }
            }
            throw error;
        }
    } finally {
        if (!keepBackup) await fs.rm(staging, { recursive: true, force: true }).catch(() => {});
    }
}

async function pasteDesignFromClipboard({ window, designs, extensions, assertActive, readState }) {
    const { clipboard, dialog } = require('electron');
    const image = clipboard.readImage();
    if (image.isEmpty()) throw new Error('Copy an image before using Paste Design.');

    const state = await readState();
    assertActive();
    if (state.running) throw new Error('Wait for the current mockup batch to finish.');
    const { response } = await dialog.showMessageBox(window, {
        type: 'question',
        title: 'Paste Design',
        message: 'Which colour should receive the pasted design?',
        detail: Array.isArray(state.grey) ? undefined : 'Grey requires a Grey-enabled studio engine and PSD.',
        buttons: ['Black', 'White', 'Grey', 'Cancel'],
        defaultId: 0,
        cancelId: 3,
        noLink: true,
    });
    assertActive();
    const tone = ['black', 'white', 'grey'][response];
    if (!tone) return null;
    if (!Array.isArray(state[tone])) {
        throw new Error('This studio engine does not support ' + tone + ' designs.');
    }
    const png = image.toPNG();
    if (png.length > LIMIT) throw limitError();
    const temporary = await fs.mkdtemp(path.join(os.tmpdir(), 'studio-paste-'));
    try {
        const file = path.join(temporary, 'Pasted design ' + randomUUID().slice(0, 8) + '.png');
        await fs.writeFile(file, png);
        await importDesignBatch({ files: [file], designs, tone, extensions, assertActive });
        assertActive();
        return await readState();
    } finally {
        await fs.rm(temporary, { recursive: true, force: true }).catch(() => {});
    }
}

module.exports = { importDesignBatch, pasteDesignFromClipboard, startDesignBatch };
