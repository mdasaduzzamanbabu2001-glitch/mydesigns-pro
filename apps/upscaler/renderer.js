'use strict';

const byId = id => document.getElementById(id);
const form = byId('upscale-form');
const picker = byId('image-file');
const pick = byId('pick');
const run = byId('run');
const save = byId('save');
const sendPixelcut = byId('send-to-pixelcut');
const zone = byId('drop-zone');
const original = byId('original-preview');
const output = byId('result-preview');
const status = byId('status');
const mode = byId('mode');
const progressPanel = byId('upscale-progress');
const progressBar = byId('progress-bar');
const progressLabel = byId('progress-label');
const singleMode = byId('single-mode');
const batchMode = byId('batch-mode');
const batchChoose = byId('batch-choose');
const batchStart = byId('batch-start');
const batchOpen = byId('batch-open');
const batchTransferMode = byId('batch-transfer-mode');
const batchProgress = byId('batch-progress');
const batchBar = byId('batch-bar');
const batchStatus = byId('batch-status');
const batchErrors = byId('batch-errors');
const stopSingle = byId('stop-single');
const stopBatch = byId('stop-batch');
const imageTypes = ['image/png', 'image/jpeg', 'image/webp'];

let file;
let busy = false;
let runningUpscale = false;
let runningBatch = false;
let stopRequested = false;
let selectedBatch = null;
let batchOutputReady = false;
let singleSent = false;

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
    if (runningUpscale && !stopRequested) showProgress(stage, percent);
});

function showStatus(message, error = false) {
    status.textContent = message;
    status.toggleAttribute('data-error', error);
}

function setBusy(value) {
    busy = value;
    pick.disabled = value;
    mode.disabled = value;
    singleMode.disabled = value;
    batchMode.disabled = value;
    batchChoose.disabled = value;
    batchTransferMode.disabled = value;
    batchStart.disabled = value || !selectedBatch?.count;
    batchOpen.disabled = value || !batchOutputReady;
    run.disabled = value || !file;
    byId('run-action').hidden = runningUpscale;
    byId('result-actions').hidden = output.hidden;
    stopSingle.hidden = !runningUpscale;
    stopBatch.hidden = !runningBatch;
    stopSingle.disabled = stopRequested;
    stopBatch.disabled = stopRequested;
    save.disabled = value || output.hidden;
    sendPixelcut.disabled = value || output.hidden || singleSent;
}

function clearPreview(image, sizeId) {
    if (image.hasAttribute('src')) URL.revokeObjectURL(image.src);
    image.removeAttribute('src');
    image.hidden = true;
    image.parentElement.classList.remove('has-image');
    byId(sizeId).textContent = '';
}

function showPreview(image, sizeId, blob) {
    image.onload = () => {
        byId(sizeId).textContent = image.naturalWidth + ' × ' + image.naturalHeight;
    };
    image.src = URL.createObjectURL(blob);
    image.hidden = false;
    image.parentElement.classList.add('has-image');
}

function resetOutput() {
    clearPreview(output, 'result-size');
    byId('result-prompt').hidden = false;
    byId('result-message').textContent = file ? 'Ready to upscale' : 'Choose an image to get started';
    byId('run-label').textContent = 'Upscale Image';
    byId('result-actions').hidden = true;
    save.disabled = true;
    singleSent = false;
    sendPixelcut.disabled = true;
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
    resetOutput();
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
    stopRequested = false;
    runningUpscale = true;
    showProgress('Preparing image');
    setBusy(true);
    showStatus(mode.value === 'local' ? 'Processing locally with Upscayl Lite…' : 'Processing on the DeepAI website…');
    try {
        const bytes = new Uint8Array(await file.arrayBuffer());
        if (stopRequested) {
            resetOutput();
            showStatus('Upscaling stopped.');
            return;
        }
        const response = await window.api.upscale({ mode: mode.value, type: file.type, bytes });
        if (response.stopped) {
            resetOutput();
            showStatus('Upscaling stopped.');
            return;
        }
        showPreview(output, 'result-size', new Blob([response.bytes], { type: response.type }));
        byId('result-prompt').hidden = true;
        byId('run-label').textContent = 'Upscale Again';
        showStatus('Upscale complete · 100%.');
    } catch (error) {
        resetOutput();
        showStatus(error.message.replace(/^.*?Error: /, ''), true);
    } finally {
        runningUpscale = false;
        stopRequested = false;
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

sendPixelcut.addEventListener('click', async () => {
    if (busy || output.hidden || singleSent) return;
    setBusy(true);
    showStatus('Sending to Pixelcut…');
    try {
        if (!await window.api.sendToPixelcut(file?.name)) throw new Error('Create an upscaled image first.');
        singleSent = true;
        showStatus('Queued in Pixelcut.');
    } catch (error) {
        showStatus(error.message.replace(/^.*?Error: /, ''), true);
    } finally {
        setBusy(false);
    }
});

function showBatchMode(enabled) {
    form.hidden = enabled;
    byId('batch-panel').hidden = !enabled;
    singleMode.setAttribute('aria-pressed', String(!enabled));
    batchMode.setAttribute('aria-pressed', String(enabled));
}

function showBatchStatus(message, error = false) {
    batchStatus.textContent = message;
    batchStatus.toggleAttribute('data-error', error);
}

singleMode.addEventListener('click', () => showBatchMode(false));
batchMode.addEventListener('click', () => showBatchMode(true));

batchChoose.addEventListener('click', async () => {
    setBusy(true);
    try {
        const selection = await window.api.selectBatchFolder();
        if (!selection) return;
        selectedBatch = selection;
        batchOutputReady = false;
        byId('batch-input').textContent = selection.input;
        byId('batch-output').textContent = selection.output;
        batchProgress.hidden = true;
        batchErrors.hidden = true;
        showBatchStatus(selection.count ? selection.count + ' images ready.' : 'No supported images found.');
    } catch (error) {
        showBatchStatus(error.message.replace(/^.*?Error: /, ''), true);
    } finally {
        setBusy(false);
    }
});

window.api.onBatchProgress(({ file, stage, completed, failed, total, percent }) => {
    if (!runningBatch || stopRequested) return;
    batchBar.value = percent;
    showBatchStatus(`${completed + failed}/${total} processed · ${percent}% · ${stage}: ${file}`);
});

batchStart.addEventListener('click', async () => {
    if (busy || !selectedBatch?.count) return;
    stopRequested = false;
    runningBatch = true;
    setBusy(true);
    batchErrors.hidden = true;
    batchProgress.hidden = false;
    batchBar.value = 0;
    showBatchStatus('Preparing batch…');
    try {
        const summary = await window.api.runBatch(batchTransferMode.value);
        if (summary.stopped) batchProgress.hidden = true;
        else batchBar.value = 100;
        batchOutputReady = Boolean(summary.output);
        const skipped = summary.failed ? ` · ${summary.failed} failed` : '';
        const prefix = summary.stopped ? 'Batch stopped. ' : '';
        const sent = summary.transferred ? ` · ${summary.transferred} queued in Pixelcut` : '';
        showBatchStatus(`${prefix}Saved ${summary.completed}/${summary.total} PNG images${skipped}${sent}.`,
            summary.failed > 0 || Boolean(summary.transferIssue));
        const errors = [...summary.failureDetails];
        if (summary.transferIssue) errors.push('Pixelcut transfer: ' + summary.transferIssue);
        batchErrors.replaceChildren(...errors.map(message => {
            const item = document.createElement('li');
            item.textContent = message;
            return item;
        }));
        batchErrors.hidden = !errors.length;
    } catch (error) {
        batchProgress.hidden = true;
        showBatchStatus(error.message.replace(/^.*?Error: /, ''), true);
    } finally {
        runningBatch = false;
        stopRequested = false;
        setBusy(false);
    }
});

async function requestStop() {
    if (stopRequested || (!runningUpscale && !runningBatch)) return;
    stopRequested = true;
    setBusy(true);
    const show = runningBatch ? showBatchStatus : showStatus;
    show('Stopping…');
    try {
        await window.api.stopUpscale();
    } catch (error) {
        if (!runningUpscale && !runningBatch) return;
        stopRequested = false;
        setBusy(true);
        show(error.message.replace(/^.*?Error: /, ''), true);
    }
}

stopSingle.addEventListener('click', requestStop);
stopBatch.addEventListener('click', requestStop);

batchOpen.addEventListener('click', async () => {
    try {
        await window.api.openBatchOutput();
    } catch (error) {
        showBatchStatus(error.message.replace(/^.*?Error: /, ''), true);
    }
});
