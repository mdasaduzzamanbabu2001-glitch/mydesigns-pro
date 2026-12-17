'use strict';

const { nativeImage } = require('electron');
const fs = require('node:fs/promises');
const path = require('node:path');

async function mockupThumbnail(designs, tones, extensions, request) {
    const { tone, name } = request || {};
    if (!tones.includes(tone) || typeof name !== 'string' ||
        name !== path.basename(name) || /[\\/:]/.test(name) ||
        !extensions.includes(path.extname(name).slice(1).toLowerCase())) return null;
    const file = path.join(designs, tone, name);
    try {
        const stat = await fs.lstat(file);
        if (!stat.isFile()) return null;
        let image;
        if (process.platform === 'win32' || process.platform === 'darwin') {
            image = await nativeImage.createThumbnailFromPath(file, { width: 160, height: 160 }).catch(() => null);
        }
        if (!image || image.isEmpty()) image = nativeImage.createFromPath(file);
        if (image.isEmpty()) return null;
        const { width, height } = image.getSize();
        const scale = Math.min(1, 160 / Math.max(width, height));
        return image.resize({ width: Math.max(1, Math.round(width * scale)), quality: 'good' }).toDataURL();
    } catch (_) {
        return null;
    }
}

module.exports = { mockupThumbnail };
