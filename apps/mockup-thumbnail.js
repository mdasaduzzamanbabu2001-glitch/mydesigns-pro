'use strict';

const { nativeImage } = require('electron');
const fs = require('node:fs/promises');
const path = require('node:path');

function selectedDesignPath(designs, tones, extensions, request) {
    const { tone, name } = request || {};
    if (!tones.includes(tone) || typeof name !== 'string' ||
        name !== path.basename(name) || /[\\/:]/.test(name) ||
        !extensions.includes(path.extname(name).slice(1).toLowerCase())) return null;
    return path.join(designs, tone, name);
}

async function removeMockupDesign(designs, tones, extensions, request) {
    const file = selectedDesignPath(designs, tones, extensions, request);
    if (!file) throw new Error('Choose a design from the current selection.');
    try {
        const stat = await fs.lstat(file);
        if (!stat.isFile()) throw new Error('This design is unavailable.');
        await fs.unlink(file);
    } catch (error) {
        if (error.code !== 'ENOENT') throw error;
    }
}

async function mockupThumbnail(designs, tones, extensions, request, size = 160) {
    const file = selectedDesignPath(designs, tones, extensions, request);
    if (!file) return null;
    try {
        const stat = await fs.lstat(file);
        if (!stat.isFile()) return null;
        let image;
        if (process.platform === 'win32' || process.platform === 'darwin') {
            image = await nativeImage.createThumbnailFromPath(file, { width: size, height: size }).catch(() => null);
        }
        if (!image || image.isEmpty()) image = nativeImage.createFromPath(file);
        if (image.isEmpty()) return null;
        const { width, height } = image.getSize();
        const scale = Math.min(1, size / Math.max(width, height));
        return image.resize({ width: Math.max(1, Math.round(width * scale)), quality: 'good' }).toDataURL();
    } catch (_) {
        return null;
    }
}

module.exports = { mockupThumbnail, removeMockupDesign };
