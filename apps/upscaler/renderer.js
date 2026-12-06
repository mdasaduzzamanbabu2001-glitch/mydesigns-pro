'use strict';

const byId = id => document.getElementById(id);
const form = byId('upscale-form');
const picker = byId('image-file');
const pick = byId('pick');
const run = byId('run');
const save = byId('save');
const zone = byId('drop-zone');
const original = byId('original-preview');
const output = byId('result-preview');
const status = byId('status');
const mode = byId('mode');
const progressPanel = byId('upscale-progress');
const progressBar = byId('progress-bar');
const progressLabel = byId('progress-label');
const imageTypes = ['image/png', 'image/jpeg', 'image/webp'];

let file;
let busy = false;
let runningUpscale = false;

function showProgress(stage, percent) {
    if (Number.isFinite(percent)) {
        progressBar.value = percent;
        progressLabel.textContent = stage + ' · ' + percent + '%';
    } else {
        progressBar.removeAttribute('value');
        progressLabel.textContent = stage;
    }
}

window.api.onUpscaleProgress(({ stage, percent }) => {
    if (runningUpscale) showProgress(stage, percent);
});

function showStatus(message, error = false) {
    status.textContent = message;
    status.toggleAttribute('data-error', error);
}

function setBusy(value) {
    busy = value;
    pick.disabled = value;
    mode.disabled = value;
    run.disabled = value || !file;
    save.disabled = value || output.hidden;
}

function clearPreview(image, sizeId) {
    if (image.hasAttribute('src')) URL.revokeObjectURL(image.src);
    image.removeAttribute('src');
    image.hidden = true;
    byId(sizeId).textContent = '';
}

function showPreview(image, sizeId, blob) {
    image.onload = () => {
        byId(sizeId).textContent = image.naturalWidth + ' × ' + image.naturalHeight;
    };
    image.src = URL.createObjectURL(blob);
    image.hidden = false;
}

function resetOutput(message = 'Result will appear here') {
    clearPreview(output, 'result-size');
    byId('result-prompt').hidden = false;
    byId('result-message').textContent = message;
    save.disabled = true;
}

function selectFile(candidate) {
    if (busy || !candidate) return;
    if (!imageTypes.includes(candidate.type) || !candidate.size || candidate.size > 20 * 1024 * 1024) {
        showStatus('Choose a PNG, JPG or WebP image up to 20 MB.', true);
        return;
    }
    file = candidate;
    clearPreview(original, 'original-size');
    showPreview(original, 'original-size', file);
    byId('choose-prompt').hidden = true;
    byId('file-name').textContent = file.name;
    byId('file-name').title = file.name;
    resetOutput();
    showStatus('');
    setBusy(false);
}

original.addEventListener('error', () => {
    clearPreview(original, 'original-size');
    byId('choose-prompt').hidden = false;
    byId('file-name').textContent = 'No image selected';
    byId('file-name').title = '';
    file = undefined;
    run.disabled = true;
    showStatus('This image could not be opened.', true);
});

output.addEventListener('error', () => {
    resetOutput();
    showStatus('The upscaled image could not be opened.', true);
});

pick.addEventListener('click', () => picker.click());
picker.addEventListener('change', () => {
    selectFile(picker.files[0]);
    picker.value = '';
});
document.addEventListener('dragover', event => event.preventDefault());
document.addEventListener('drop', event => event.preventDefault());
zone.addEventListener('dragover', () => {
    if (!busy) zone.classList.add('dragging');
});
zone.addEventListener('dragleave', event => {
    if (!zone.contains(event.relatedTarget)) zone.classList.remove('dragging');
});
zone.addEventListener('drop', event => {
    zone.classList.remove('dragging');
    selectFile(event.dataTransfer.files[0]);
});

mode.addEventListener('change', () => {
    byId('mode-note').textContent = mode.value === 'local'
        ? 'Processes on this computer using compatible graphics hardware.'
        : 'Sends your image to the DeepAI website. Guest usage limits apply.';
});

form.addEventListener('submit', async event => {
    event.preventDefault();
    if (busy || !file) return;
    resetOutput();
    byId('result-prompt').hidden = true;
    progressPanel.hidden = false;
    runningUpscale = true;
    showProgress('Preparing image');
    setBusy(true);
    showStatus(mode.value === 'local' ? 'Processing locally with Upscayl Lite…' : 'Processing on the DeepAI website…');
    try {
        const response = await window.api.upscale({
            mode: mode.value,
            type: file.type,
            bytes: new Uint8Array(await file.arrayBuffer())
        });
        showPreview(output, 'result-size', new Blob([response.bytes], { type: response.type }));
        byId('result-prompt').hidden = true;
        showStatus('Upscale complete · 100%.');
    } catch (error) {
        resetOutput();
        showStatus(error.message.replace(/^.*?Error: /, ''), true);
    } finally {
        runningUpscale = false;
        progressPanel.hidden = true;
        setBusy(false);
    }
});

save.addEventListener('click', async () => {
    if (busy || output.hidden) return;
    setBusy(true);
    try {
        if (await window.api.saveUpscaledImage(file?.name)) showStatus('Image saved.');
    } catch (error) {
        showStatus(error.message.replace(/^.*?Error: /, ''), true);
    } finally {
        setBusy(false);
    }
});
