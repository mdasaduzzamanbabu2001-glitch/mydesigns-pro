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
const resultArea = output.parentElement;
const status = byId('status');
const singleReset = byId('single-reset');
const batchReset = byId('batch-reset');
const singleScale = byId('single-scale');
const batchScale = byId('batch-scale');
const pasteImage = document.querySelector('[data-paste-image]');
const chooseBatchOutput = byId('batch-output-choose');
const resetBatchOutput = byId('batch-output-default');
const progressPanel = byId('upscale-progress');
const progressBar = byId('progress-bar');
const progressLabel = byId('progress-label');
const progressPercent = byId('progress-percent');
const singleMode = byId('single-mode');
const batchMode = byId('batch-mode');
const batchChoose = byId('batch-choose');
const batchStart = byId('batch-start');
const batchOpen = byId('batch-open');
const batchTransferMode = byId('batch-transfer-mode');
const batchProgress = byId('batch-progress');
const batchFlow = byId('batch-flow');
const batchBar = byId('batch-bar');
const batchStatus = byId('batch-status');
const batchErrors = byId('batch-errors');
const stopSingle = byId('stop-single');
const stopBatch = byId('stop-batch');
const imageTypes = ['image/png', 'image/jpeg', 'image/webp'];
const lens = byId('comparison-lens');
const lensCanvas = byId('comparison-canvas');
const lensContext = lensCanvas.getContext('2d');
const lensZoomLabel = byId('lens-zoom');
const compareHint = byId('compare-hint');
const historyButton = byId('history-button');
const checkUpdate = byId('checkUpdateBtn');
const historyPanel = byId('history-panel');
const defaultZoom = 2;
let lensZoom = defaultZoom;
let lensFrame = 0;
let lensPoint = null;


let file;
let busy = false;
let runningUpscale = false;
let runningBatch = false;
let stopRequested = false;
let selectedBatch = null;
let customBatchOutput = null;
let batchOutputReady = false;
let singleSent = false;

function showProgress(stage, percent) {
    const measured = Number.isFinite(percent);
    progressLabel.textContent = stage;
    progressPercent.hidden = !measured;
    if (measured) {
        progressBar.value = percent;
        progressPercent.textContent = percent + '%';
    } else {
        progressBar.removeAttribute('value');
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
    if (value) hideLens();
    pick.disabled = value;
    pasteImage.disabled = value;
    singleScale.disabled = value;
    batchScale.disabled = value;
    chooseBatchOutput.disabled = value || !selectedBatch;
    resetBatchOutput.disabled = value;
    singleReset.disabled = value || !file;
    batchReset.disabled = value || !selectedBatch;
    singleMode.disabled = value;
    batchMode.disabled = value;
    historyButton.disabled = value;
    checkUpdate.disabled = value;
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
    image.onload = null;
    if (image.hasAttribute('src')) URL.revokeObjectURL(image.src);
    image.removeAttribute('src');
    image.hidden = true;
    image.parentElement.classList.remove('has-image');
    byId(sizeId).textContent = '';
}

function showPreview(image, sizeId, blob) {
    image.onload = () => {
        byId(sizeId).textContent = image.naturalWidth + ' × ' + image.naturalHeight;
        if (image === output) {
            compareHint.hidden = false;
            resultArea.classList.add('result-reveal');
        }
    };
    image.src = URL.createObjectURL(blob);
    image.hidden = false;
    image.parentElement.classList.add('has-image');
}

function hideLens() {
    if (lensFrame) cancelAnimationFrame(lensFrame);
    lensFrame = 0;
    lensPoint = null;
    lens.hidden = true;
}

function comparisonPoint(event) {
    if (!lensContext || busy || output.hidden || !output.naturalWidth || !original.naturalWidth) return null;
    const bounds = output.getBoundingClientRect();
    const fit = Math.min(bounds.width / output.naturalWidth, bounds.height / output.naturalHeight);
    const width = output.naturalWidth * fit;
    const height = output.naturalHeight * fit;
    const x = event.clientX - bounds.left - (bounds.width - width) / 2;
    const y = event.clientY - bounds.top - (bounds.height - height) / 2;
    if (x < 0 || x > width || y < 0 || y > height || !width || !height) return null;
    return { cursorX: event.clientX, cursorY: event.clientY, u: x / width, v: y / height, width, height };
}

function drawLens() {
    lensFrame = 0;
    if (!lensPoint) return;
    const { cursorX, cursorY, u, v, width, height } = lensPoint;
    lens.hidden = false;
    const size = lens.clientWidth;
    const lensWidth = lens.offsetWidth;
    const lensHeight = lens.offsetHeight;
    const gap = 16;
    const margin = 8;
    const navBottom = byId('suite-nav')?.getBoundingClientRect().bottom || 0;
    const topLimit = navBottom + margin;
    const bottomLimit = innerHeight - lensHeight - margin;
    const rightLimit = innerWidth - lensWidth - margin;
    const above = cursorY - lensHeight - gap;
    const below = cursorY + gap;
    let left = cursorX - lensWidth / 2;
    let top = above >= topLimit ? above : below;
    if (above < topLimit && below > bottomLimit) {
        left = cursorX + gap <= rightLimit ? cursorX + gap : cursorX - lensWidth - gap;
        top = cursorY - lensHeight / 2;
    }
    left = Math.max(margin, Math.min(rightLimit, left));
    top = Math.max(topLimit, Math.min(bottomLimit, top));
    lens.style.left = left + 'px';
    lens.style.top = top + 'px';

    const pixels = Math.round(size * (window.devicePixelRatio || 1));
    if (lensCanvas.width !== pixels || lensCanvas.height !== pixels) {
        lensCanvas.width = pixels;
        lensCanvas.height = pixels;
    }
    lensContext.setTransform(pixels / size, 0, 0, pixels / size, 0, 0);
    lensContext.clearRect(0, 0, size, size);
    lensContext.imageSmoothingQuality = 'high';
    const scaledWidth = width * lensZoom;
    const scaledHeight = height * lensZoom;
    for (const [index, image] of [original, output].entries()) {
        const half = size / 2;
        lensContext.save();
        lensContext.beginPath();
        lensContext.rect(index * half, 0, half, size);
        lensContext.clip();
        lensContext.drawImage(image, index * half + half / 2 - u * scaledWidth,
            size / 2 - v * scaledHeight, scaledWidth, scaledHeight);
        lensContext.restore();
    }
    lensZoomLabel.textContent = lensZoom.toFixed(1) + '×';
}

function positionLens(point) {
    if (!point) {
        hideLens();
        return;
    }
    lensPoint = point;
    if (!lensFrame) lensFrame = requestAnimationFrame(drawLens);
}

output.addEventListener('pointermove', (event) => {
    if (event.pointerType !== 'touch') positionLens(comparisonPoint(event));
});
output.addEventListener('pointerleave', hideLens);
output.addEventListener('wheel', (event) => {
    const point = comparisonPoint(event);
    if (!point || !event.deltaY || event.ctrlKey) return;
    event.preventDefault();
    const multiplier = event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? 100 : 1;
    const delta = Math.max(-120, Math.min(120, event.deltaY * multiplier));
    lensZoom = Math.max(1, Math.min(8, lensZoom * Math.exp(-delta / 400)));
    positionLens(point);
}, { passive: false });
window.addEventListener('blur', hideLens);
window.addEventListener('scroll', hideLens, { passive: true });
window.addEventListener('resize', hideLens);

function resetOutput() {
    hideLens();
    lensZoom = defaultZoom;
    compareHint.hidden = true;
    resultArea.classList.remove('result-reveal');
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
    singleReset.disabled = true;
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

window.addEventListener('suite-image-paste', ({ detail }) => {
    if (busy) return;
    if (detail.fromStudioDrop) showBatchMode(false);
    if (form.hidden) return;
    if (detail.error) { showStatus(detail.error, true); return; }
    selectFile(detail.files[0]);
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
    showStatus('Processing locally with Upscayl Lite…');
    try {
        const bytes = new Uint8Array(await file.arrayBuffer());
        if (stopRequested) {
            resetOutput();
            showStatus('Upscaling stopped.');
            return;
        }
        let sourcePath = file.path || '';
        if (!sourcePath) {
            try { sourcePath = window.api.getFilePath(file); } catch (_) {}
        }
        const response = await window.api.upscale({
            type: file.type, name: file.name, bytes,
            sourcePath, scale: Number(singleScale.value)
        });
        if (response.stopped) {
            resetOutput();
            showStatus('Upscaling stopped.');
            return;
        }
        showPreview(output, 'result-size', new Blob([response.bytes], { type: response.type }));
        byId('result-prompt').hidden = true;
        byId('run-label').textContent = 'Upscale Again';
        if (response.saveIssue) showStatus('Automatic save failed. ' + response.saveIssue, true);
        else showStatus(response.savedName ? 'Saved ' + response.savedName : 'Upscale complete · 100%.');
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
    hideLens();
    historyPanel.hidden = true;
    historyButton.setAttribute('aria-expanded', 'false');
    form.hidden = enabled;
    byId('batch-panel').hidden = !enabled;
    singleMode.setAttribute('aria-pressed', String(!enabled));
    batchMode.setAttribute('aria-pressed', String(enabled));
}

function showBatchStatus(message, error = false) {
    batchStatus.textContent = message;
    batchStatus.toggleAttribute('data-error', error);
}

function renderHistory({ totals, recent }) {
    const latest = recent[0];
    const imageCount = totals.singleImages + totals.batchImages;
    const duration = ms => (ms / 1000).toLocaleString(undefined, { maximumFractionDigits: 1 }) + ' s';
    const datetime = new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' });
    byId('stat-total').textContent = imageCount.toLocaleString();
    byId('stat-single').textContent = totals.singleImages.toLocaleString();
    byId('stat-batch-images').textContent = totals.batchImages.toLocaleString();
    byId('stat-batches').textContent = totals.batches.toLocaleString();
    byId('stat-average').textContent = imageCount ? duration(totals.imageDurationMs / imageCount) : '—';
    byId('stat-duration').textContent = latest ? duration(latest.durationMs) : '—';
    byId('stat-last').textContent = latest ? datetime.format(new Date(latest.at)) : '—';
    byId('history-empty').textContent = recent.length ? '' : 'Your upscales will appear here.';
    const model = { batch: 'Batch · Upscayl Lite', local: 'Upscayl Lite', online: 'Online (legacy)' };
    const statusLabel = { completed: 'Completed', partial: 'Partial', failed: 'Failed', stopped: 'Stopped' };
    byId('history-list').replaceChildren(...recent.map(entry => {
        const item = document.createElement('li');
        const filename = document.createElement('strong');
        filename.textContent = entry.name;
        const details = document.createElement('span');
        const count = entry.mode === 'batch' ? ` · ${entry.completed}/${entry.total} saved` : '';
        details.textContent = model[entry.mode] + count + ' · ' + duration(entry.durationMs) + ' · ' + datetime.format(new Date(entry.at));
        const status = document.createElement('span');
        status.className = 'history-status';
        status.dataset.status = entry.status;
        status.textContent = statusLabel[entry.status];
        item.append(filename, details, status);
        return item;
    }));
}

function closeHistory() {
    showBatchMode(batchMode.getAttribute('aria-pressed') === 'true');
}

historyButton.addEventListener('click', async () => {
    if (!historyPanel.hidden) {
        closeHistory();
        return;
    }
    hideLens();
    form.hidden = true;
    byId('batch-panel').hidden = true;
    historyPanel.hidden = false;
    historyButton.setAttribute('aria-expanded', 'true');
    byId('history-empty').textContent = 'Loading history…';
    try {
        renderHistory(await window.api.getHistory());
    } catch (_) {
        byId('history-empty').textContent = 'Could not load upscale history.';
    }
});
byId('close-history').addEventListener('click', closeHistory);

singleMode.addEventListener('click', () => showBatchMode(false));
batchMode.addEventListener('click', () => showBatchMode(true));

batchChoose.addEventListener('click', async () => {
    setBusy(true);
    try {
        const selection = await window.api.selectBatchFolder(Number(batchScale.value));
        if (!selection) return;
        selectedBatch = selection;
        batchOutputReady = false;
        byId('batch-input').textContent = selection.input;
        customBatchOutput = null;
        showBatchDestination();
        batchProgress.hidden = true;
        batchErrors.hidden = true;
        showBatchStatus(selection.count ? selection.count + ' images ready.' : 'No supported images found.');
    } catch (error) {
        showBatchStatus(error.message.replace(/^.*?Error: /, ''), true);
    } finally {
        setBusy(false);
    }
});

function showBatchDestination() {
    const label = batchScale.value + 'x Output Folder';
    byId('batch-output').textContent = customBatchOutput || (selectedBatch
        ? selectedBatch.output.replace(/\d+x Output Folder$/, label)
        : label + ', beside the input folder');
    resetBatchOutput.hidden = !customBatchOutput;
}

function updateScale(control) {
    const value = Number(control.value);
    control.style.setProperty('--scale-fill', ((value - 1) / 3 * 100) + '%');
    control.parentElement.querySelector('output').textContent = value + '×';
    control.setAttribute('aria-valuetext', value + '×' + (value === 3 ? ', recommended' : ''));
}

for (const control of [singleScale, batchScale]) {
    control.addEventListener('input', () => updateScale(control));
    updateScale(control);
}

singleReset.addEventListener('click', async () => {
    if (busy || !file) return;
    setBusy(true);
    try {
        if (!await window.api.resetUpscaler('single')) return;
        file = undefined;
        picker.value = '';
        singleScale.value = '3';
        updateScale(singleScale);
        clearPreview(original, 'original-size');
        byId('choose-prompt').hidden = false;
        byId('file-name').textContent = 'No image selected';
        byId('file-name').title = '';
        resetOutput();
        showStatus('');
    } catch (error) {
        showStatus(error.message, true);
    } finally {
        setBusy(false);
        if (!file) pick.focus();
    }
});

batchReset.addEventListener('click', async () => {
    if (busy || !selectedBatch) return;
    setBusy(true);
    try {
        if (!await window.api.resetUpscaler('batch')) return;
        selectedBatch = null;
        customBatchOutput = null;
        batchOutputReady = false;
        batchScale.value = '3';
        updateScale(batchScale);
        batchTransferMode.value = 'none';
        byId('batch-input').textContent = 'No folder selected';
        showBatchDestination();
        batchBar.value = 0;
        batchProgress.hidden = true;
        batchErrors.replaceChildren();
        batchErrors.hidden = true;
        showBatchStatus('');
    } catch (error) {
        showBatchStatus(error.message, true);
    } finally {
        setBusy(false);
        if (!selectedBatch) batchChoose.focus();
    }
});

batchScale.addEventListener('input', showBatchDestination);
resetBatchOutput.addEventListener('click', () => {
    customBatchOutput = null;
    showBatchDestination();
});
chooseBatchOutput.addEventListener('click', async () => {
    if (busy || !selectedBatch) return;
    setBusy(true);
    try {
        const folder = await window.api.selectBatchOutput();
        if (!folder) return;
        customBatchOutput = folder;
        showBatchDestination();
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
    batchFlow.hidden = false;
    batchBar.value = 0;
    showBatchStatus('Preparing batch…');
    try {
        const summary = await window.api.runBatch({
            transferMode: batchTransferMode.value, scale: Number(batchScale.value), useCustom: Boolean(customBatchOutput)
        });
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
        batchFlow.hidden = true;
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
