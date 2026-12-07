'use strict';

const { execFile } = require('node:child_process');
const { createHash } = require('node:crypto');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { promisify } = require('node:util');
const { gunzip } = require('node:zlib');

const unpack = promisify(gunzip);
const runEngine = promisify(execFile);
const runtimes = {
    win32: {
        file: 'windows.gz', executable: 'upscayl-bin.exe', arch: ['x64'],
        sha256: '294d31be8f29d047c0d91a8dcd5e739616ece56bce3188ac688f9a52d70abe60'
    },
    darwin: {
        file: 'macos.gz', executable: 'upscayl-bin', arch: ['x64', 'arm64'],
        sha256: 'b7f54f362fc10d5f334e587fb90917e95a5557ec1cfefbddce78657dd3fee055'
    },
    linux: {
        file: 'linux.gz', executable: 'upscayl-bin', arch: ['x64'],
        sha256: '8b0980197d5bdb6fc4fbc0cc50dae721f3df18d91d0d912ec0a3aeea6495367e'
    }
};
const models = path.join(__dirname, 'models');
const pngHeader = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);

const crcTable = Uint32Array.from({ length: 256 }, (_, n) => {
    for (let bit = 0; bit < 8; bit++) n = (n >>> 1) ^ ((n & 1) ? 0xedb88320 : 0);
    return n;
});

function validatePNG(image) {
    const fail = () => { throw new Error('The engine produced an incomplete or invalid PNG.'); };
    if (!image.subarray(0, 8).equals(pngHeader)) fail();
    let foundData = false;
    for (let offset = 8; offset + 12 <= image.length;) {
        const length = image.readUInt32BE(offset);
        const end = offset + 8 + length;
        if (end + 4 > image.length) fail();
        const type = image.toString('ascii', offset + 4, offset + 8);
        if (offset === 8 && (type !== 'IHDR' || length !== 13)) fail();
        let crc = 0xffffffff;
        for (let i = offset + 4; i < end; i++) crc = crcTable[(crc ^ image[i]) & 0xff] ^ (crc >>> 8);
        if (((crc ^ 0xffffffff) >>> 0) !== image.readUInt32BE(end)) fail();
        if (type === 'IDAT') foundData = true;
        if (type === 'IEND') {
            if (!foundData || length !== 0 || end + 4 !== image.length) fail();
            return;
        }
        offset = end + 4;
    }
    fail();
}

async function runLocalModel(bytes, extension, signal, maxOutput, report = () => {}, scale = 4) {
    const runtime = runtimes[process.platform];
    if (!runtime?.arch.includes(process.arch)) {
        throw new Error('Local 4× is unavailable on this system. Choose DeepAI Online instead.');
    }
    const packedEngine = path.join(__dirname, 'engine', runtime.file);
    try {
        await Promise.all([
            fs.access(packedEngine),
            fs.access(path.join(models, 'upscayl-lite-4x.param')),
            fs.access(path.join(models, 'upscayl-lite-4x.bin'))
        ]);
    } catch (_) {
        throw new Error('Local 4× model files are missing. Update the app or use DeepAI Online.');
    }
    const jobDir = await fs.mkdtemp(path.join(os.tmpdir(), 'suite-upscale-'));
    try {
        const enginePath = path.join(jobDir, runtime.executable);
        const packed = await fs.readFile(packedEngine);
        const engine = await unpack(packed, { maxOutputLength: 32 * 1024 * 1024 });
        if (createHash('sha256').update(engine).digest('hex') !== runtime.sha256) {
            throw new Error('The local engine is damaged. Install the latest app update.');
        }

        const input = path.join(jobDir, 'input.' + extension);
        const output = path.join(jobDir, 'output.png');
        signal.throwIfAborted();
        await fs.writeFile(enginePath, engine, { mode: 0o700 });
        await fs.writeFile(input, bytes, { mode: 0o600 });
        const args = ['-i', input, '-o', output, '-m', models,
            '-n', 'upscayl-lite-4x', '-z', '4', '-s', String(scale), '-f', 'png'];
        try {
            report('Processing locally');
            const running = runEngine(enginePath, args, {
                cwd: jobDir, windowsHide: true, maxBuffer: 1024 * 1024, signal
            });
            let partialLine = '';
            let lastPercent = -1;
            running.child.stderr?.setEncoding('utf8').on('data', (chunk) => {
                const lines = (partialLine + chunk).split(/\r\n|[\r\n]/);
                partialLine = lines.pop().slice(-128);
                for (const line of lines) {
                    const match = /^\s*(\d+(?:\.\d+)?)%\s*$/.exec(line);
                    if (!match) continue;
                    const percent = Math.min(99, Math.floor(Number(match[1])));
                    if (percent > lastPercent) {
                        lastPercent = percent;
                        report('Processing locally', percent);
                    }
                }
            });
            const { stderr } = await running;
            if (/nos+(?:compatibles+|vulkans+)*gpu|invalid gpu|vk_error_incompatible_driver/i.test(stderr)) {
                throw new Error('gpu unavailable');
            }
        } catch (error) {
            if (signal.aborted) throw error;
            const details = String(error.stderr || '') + ' ' + error.message;
            if (/gpu unavailable|no\s+(?:compatible\s+|vulkan\s+)*gpu|invalid gpu|vk_error_incompatible_driver/i.test(details)) {
                throw new Error('Local 4× needs a supported graphics driver. Update your GPU driver or choose DeepAI Online.');
            }
            throw new Error('The local engine could not process this image. Try a smaller image or choose DeepAI Online.');
        }

        report('Preparing preview');
        let info;
        try { info = await fs.stat(output); } catch (_) {
            throw new Error('The local engine produced no image. Check your graphics driver or try a smaller image.');
        }
        if (info.size > maxOutput) throw new Error('The local result exceeds 80 MB. Try a smaller image.');
        const image = await fs.readFile(output);
        validatePNG(image);
        return { bytes: image, type: 'image/png', extension: 'png' };
    } finally {
        await fs.rm(jobDir, { recursive: true, force: true, maxRetries: 3, retryDelay: 100 }).catch(() => {});
    }
}

module.exports = { runLocalModel };
