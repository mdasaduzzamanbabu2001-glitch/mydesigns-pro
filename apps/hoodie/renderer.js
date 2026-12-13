'use strict';

const byId = id => document.getElementById(id);
const accessForm = byId('unlock');
const tools = byId('tools');
const note = byId('setup-note');
const status = byId('hoodie-status');
const request = (action, value) => window.api.hoodie(action, value);
let unlocked = false;
let configured = false;
let revision = 0;
let running = false;
let pending = false;
let timer;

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
    tools.disabled = !unlocked || pending;
    for (const input of tools.querySelectorAll('[data-edit]')) input.disabled = running;
    tools.querySelector('[data-action="stop"]').hidden = !running;
}

function locked() {
    revision++;
    unlocked = running = false;
    clearTimeout(timer);
    accessForm.hidden = !configured;
    note.hidden = configured;
    accessForm.reset();
    byId('lock').hidden = true;
    byId('output-path').textContent = 'Choose where to save the JPG mockups.';
    byId('template-info').textContent = 'Hoodie Flat Data';
    byId('quality').value = 95;
    byId('trim').checked = true;
    for (const list of tools.querySelectorAll('[data-tone] ul')) items(list, ['No designs selected']);
    byId('progress-panel').hidden = true;
    byId('progress-count').textContent = '';
    byId('summary').textContent = '';
    byId('progress').value = 0;
    items(byId('jobs'), []);
    message('');
    controls();
}

function showState(data) {
    running = data.running;
    byId('quality').value = data.quality;
    byId('trim').checked = data.trim;
    byId('output-path').textContent = data.output_dir || 'Choose where to save the JPG mockups.';
    for (const card of tools.querySelectorAll('[data-tone]')) {
        const names = data[card.dataset.tone];
        items(card.querySelector('ul'), names.length ? names : ['No designs selected']);
    }
    controls();
}

async function poll(session) {
    clearTimeout(timer);
    const data = await request('progress');
    if (revision !== session) return;
    running = data.running;
    byId('progress-panel').hidden = !running && !data.total && !data.summary;
    byId('progress-count').textContent = data.done + ' / ' + data.total;
    const meter = byId('progress');
    meter.max = Math.max(data.total, 1);
    meter.value = data.done;
    byId('summary').textContent = data.summary || data.current;
    items(byId('jobs'), data.items.map(item => item.name + ' · ' + item.status + (item.message ? ' · ' + item.message : '')));
    controls();
    if (running) timer = setTimeout(() => poll(session).catch(error => {
        if (revision === session) message(error.message, true);
    }), 500);
}

async function refresh(session) {
    const [data, templates] = await Promise.all([request('state'), request('templates')]);
    if (revision !== session) return;
    showState(data);
    byId('template-info').textContent = templates[0].msg;
    await poll(session);
}

window.api.onHoodieLocked(locked);
request('access').then(access => {
    configured = access.configured;
    note.textContent = 'Hoodie Studio is view-only on this account. The private admin setup enables access.';
    locked();
    note.hidden = configured;
}).catch(error => { note.textContent = error.message; });

accessForm.addEventListener('submit', async event => {
    event.preventDefault();
    const button = accessForm.querySelector('button');
    button.disabled = true;
    const session = revision;
    try {
        await request('unlock', byId('password').value);
        if (revision !== session) return;
        accessForm.reset();
        accessForm.hidden = true;
        byId('lock').hidden = false;
        unlocked = true;
        pending = true;
        controls();
        await refresh(session);
        if (revision === session) message('Studio unlocked.');
    } catch (error) {
        accessForm.reset();
        if (revision === session) message(error.message, true);
    } finally {
        button.disabled = false;
        pending = false;
        controls();
    }
});

byId('lock').addEventListener('click', () => request('lock').catch(error => message(error.message, true)));

async function perform(action, value) {
    if (!unlocked || pending) return;
    const session = revision;
    if (action === 'reset' && !confirm('Clear the selected designs and finished batch history?')) return;
    pending = true;
    controls();
    message('');
    try {
        await request(action, value);
        if (revision === session) await refresh(session);
    } catch (error) {
        if (revision === session) message(error.message, true);
    } finally {
        pending = false;
        controls();
    }
}

for (const button of tools.querySelectorAll('[data-action]')) {
    button.addEventListener('click', () => perform(button.dataset.action, button.dataset.value));
}
byId('settings').addEventListener('submit', event => {
    event.preventDefault();
    perform('settings', { quality: Number(byId('quality').value), trim: byId('trim').checked });
});
