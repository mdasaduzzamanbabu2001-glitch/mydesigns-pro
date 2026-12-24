'use strict';

const byId = id => document.getElementById(id);
const tools = byId('tools');
const note = byId('setup-note');
const status = byId('mockup-status');
const request = (action, value) => window.api.mockup(action, value);
let ready = false;
let running = false;
let pending = false;
let timer;
let pasteTone = null;
const pasteButton = tools.querySelector('[data-action="pasteDesign"]');

function selectPasteTarget(panel) {
    pasteTone = panel?.dataset.tone ?? null;
    for (const card of tools.querySelectorAll('[data-tone]')) {
        card.classList.toggle('paste-target', card === panel);
    }
    pasteButton.textContent = pasteTone
        ? 'Paste into ' + pasteTone.charAt(0).toUpperCase() + pasteTone.slice(1)
        : 'Paste Design';
}

function pasteIntoSelected() {
    if (!ready || pending || running) return;
    if (!pasteTone) {
        message('Click a colour section first, then paste your design.');
        return;
    }
    return perform('pasteDesign', pasteTone);
}

function message(text, error = false) {
    status.textContent = text;
    status.toggleAttribute('data-error', error);
}

function items(list, values) {
    list.replaceChildren(...values.map(value => {
        const row = document.createElement('li');
        row.textContent = value;
        return row;
    }));
}

function controls() {
    tools.disabled = !ready || pending;
    for (const input of tools.querySelectorAll('[data-edit]')) input.disabled = running;
    tools.querySelector('[data-action="stop"]').hidden = !running;
}

function showState(data, refreshPreviews = false) {
    running = data.running;
    byId('quality').value = data.quality;
    byId('trim').checked = data.trim;
    byId('output-path').textContent = data.output_dir || 'Choose where to save the JPG mockups.';
    for (const card of tools.querySelectorAll('[data-tone]')) {
        const tone = card.dataset.tone;
        card.querySelector('[data-variant]').value = data.choice[tone];
        const names = data[tone];
        renderMockupPreviews(card.querySelector('ul'), names, card.dataset.tone, request, removeDesign, refreshPreviews);
    }
    controls();
}

async function poll() {
    clearTimeout(timer);
    const data = await request('progress');
    running = data.running;
    byId('progress-panel').hidden = !running && !data.total && !data.summary;
    byId('progress-count').textContent = data.done + ' / ' + data.total;
    const meter = byId('progress');
    meter.max = Math.max(data.total, 1);
    meter.value = data.done;
    byId('summary').textContent = data.summary || data.current;
    items(byId('jobs'), data.items.map(item => item.name + ' · ' + item.status + (item.message ? ' · ' + item.message : '')));
    controls();
    if (running) timer = setTimeout(() => poll().catch(error => {
        message(error.message, true);
    }), 500);
}

async function refresh(refreshPreviews = false) {
    const [data, templates] = await Promise.all([request('state'), request('templates')]);
    showState(data, refreshPreviews);
    for (const template of templates) {
        tools.querySelector('[data-template="' + template.slot + '"] .template-info').textContent = template.msg;
    }
    await poll();
}

async function checkEngine() {
    if (pending) return;
    pending = true;
    controls();
    try {
        const engine = await request('engineStatus');
        ready = engine.ready;
        note.textContent = 'Run SETUP-MOCKUP.bat to install the Mockup engine on this PC.';
        byId('setup-panel').hidden = ready;
        byId('check-engine').hidden = ready;
        if (ready) await refresh();
    } catch (error) {
        note.textContent = error.message;
        byId('check-engine').hidden = false;
    } finally {
        pending = false;
        controls();
    }
}

for (const list of tools.querySelectorAll('[data-tone] ul')) items(list, ['No designs selected']);
byId('check-engine').addEventListener('click', checkEngine);
checkEngine();

function removeDesign(tone, name) {
    return perform('removeDesign', { tone, name });
}

async function perform(action, value) {
    if (!ready || pending) return;
    if (action === 'reset' && !confirm('Clear the selected designs and finished batch history?')) return;
    pending = true;
    controls();
    message('');
    try {
        const result = await request(action, value);
        if (action === 'pasteDesign') {
            if (result) showState(result, true);
        } else {
            await refresh(action === 'designs' && Boolean(result));
        }
    } catch (error) {
        const detail = action === 'pasteDesign'
            ? error.message.replace(/^Error invoking remote method '[^']+': (?:Error: )?/, '')
            : error.message;
        message(detail, true);
    } finally {
        pending = false;
        controls();
    }
}

for (const button of tools.querySelectorAll('[data-action]')) {
    button.addEventListener('click', () => {
        if (button === pasteButton) return pasteIntoSelected();
        return perform(button.dataset.action, button.dataset.value);
    });
}
for (const select of tools.querySelectorAll('[data-variant]')) {
    select.addEventListener('change', () => perform('choice', { tone: select.closest('[data-tone]').dataset.tone, value: select.value }));
}
for (const card of tools.querySelectorAll('[data-tone]')) {
    card.tabIndex = 0;
    card.addEventListener('click', () => {
        if (!card.hidden && ready && !pending && !running) selectPasteTarget(card);
    }, true);
    card.addEventListener('keydown', event => {
        if (event.target !== card || !['Enter', ' '].includes(event.key) || !ready || pending || running) return;
        event.preventDefault();
        selectPasteTarget(card);
    });
}
document.addEventListener('keydown', event => {
    if (event.defaultPrevented || event.repeat || !(event.ctrlKey || event.metaKey) ||
        event.altKey || event.shiftKey || event.key.toLowerCase() !== 'v' ||
        event.target.closest?.('input, textarea, select, [contenteditable="true"]') ||
        document.querySelector('dialog[open]') || !ready || pending || running) return;
    event.preventDefault();
    pasteIntoSelected();
});
byId('settings').addEventListener('submit', event => {
    event.preventDefault();
    perform('settings', { quality: Number(byId('quality').value), trim: byId('trim').checked });
});
