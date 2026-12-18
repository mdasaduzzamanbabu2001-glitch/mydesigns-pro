'use strict';

const renderMockupPreviews = (() => {
    const lists = new WeakMap();
    const requests = new WeakMap();
    const queue = [];
    let active = 0;

    function pump() {
        while (active < 2 && queue.length) {
            const tile = queue.shift();
            if (!tile.isConnected) continue;
            const load = requests.get(tile);
            if (!load) continue;
            active++;
            Promise.resolve().then(load).then(url => {
                if (tile.isConnected && typeof url === 'string' && url.startsWith('data:image/')) {
                    const image = tile.querySelector('img');
                    image.src = url;
                    image.hidden = false;
                }
            }).catch(() => {}).finally(() => {
                active--;
                pump();
            });
        }
    }

    const observer = new IntersectionObserver(entries => {
        for (const entry of entries) {
            if (!entry.isIntersecting) continue;
            observer.unobserve(entry.target);
            queue.push(entry.target);
        }
        pump();
    });

    const dialog = document.createElement('dialog');
    dialog.className = 'design-preview-dialog';
    dialog.setAttribute('aria-labelledby', 'design-preview-title');
    dialog.innerHTML = '<div class="design-preview-header"><h2 id="design-preview-title"></h2><button type="button" aria-label="Close preview" autofocus>×</button></div>' +
        '<img alt="" hidden><p role="status"></p>';
    document.body.append(dialog);
    const heading = dialog.querySelector('h2');
    const largeImage = dialog.querySelector('img');
    const status = dialog.querySelector('p');
    let previewRequest = 0;
    dialog.querySelector('button').addEventListener('click', () => dialog.close());
    dialog.addEventListener('click', event => {
        if (event.target === dialog) dialog.close();
    });
    dialog.addEventListener('close', () => {
        previewRequest++;
        largeImage.removeAttribute('src');
    });

    async function openPreview(name, tone, request, image) {
        const current = ++previewRequest;
        heading.textContent = name;
        largeImage.alt = name;
        largeImage.hidden = image.hidden;
        if (!image.hidden) largeImage.src = image.src;
        status.hidden = false;
        status.textContent = 'Loading preview…';
        if (!dialog.open) dialog.showModal();
        try {
            const url = await request('preview', { tone, name });
            if (!dialog.open || current !== previewRequest) return;
            if (typeof url === 'string' && url.startsWith('data:image/')) {
                largeImage.src = url;
                largeImage.hidden = false;
                status.hidden = true;
            } else {
                status.textContent = largeImage.hidden ? 'Preview unavailable for this design.' : 'Showing the thumbnail.';
            }
        } catch (_) {
            if (dialog.open && current === previewRequest) status.textContent = 'Could not load the preview.';
        }
    }

    return (list, names, tone, request, removeDesign, refresh = false) => {
        const key = JSON.stringify(names);
        if (!refresh && lists.get(list) === key) return;
        lists.set(list, key);
        for (const tile of list.children) observer.unobserve(tile);
        list.classList.toggle('design-previews', names.length > 0);
        const tiles = names.map(name => {
            const tile = document.createElement('li');
            tile.title = name;
            const preview = document.createElement('button');
            preview.type = 'button';
            preview.className = 'design-thumb';
            preview.setAttribute('aria-label', 'Preview ' + name);
            const image = document.createElement('img');
            image.alt = '';
            image.hidden = true;
            image.decoding = 'async';
            const caption = document.createElement('span');
            caption.textContent = name;
            preview.append(image);
            preview.addEventListener('click', () => openPreview(name, tone, request, image));
            const remove = document.createElement('button');
            remove.type = 'button';
            remove.className = 'design-remove';
            remove.dataset.edit = '';
            remove.textContent = '×';
            remove.title = 'Remove from selection';
            remove.setAttribute('aria-label', 'Remove ' + name + ' from selection');
            remove.addEventListener('click', () => removeDesign(tone, name));
            tile.append(preview, remove, caption);
            requests.set(tile, () => request('thumbnail', { tone, name }));
            return tile;
        });
        if (!tiles.length) {
            const empty = document.createElement('li');
            empty.textContent = 'No designs selected';
            tiles.push(empty);
        }
        list.replaceChildren(...tiles);
        for (const tile of tiles) if (requests.has(tile)) observer.observe(tile);
    };
})();
