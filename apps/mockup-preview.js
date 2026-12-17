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

    return (list, names, tone, request, refresh = false) => {
        const key = JSON.stringify(names);
        if (!refresh && lists.get(list) === key) return;
        lists.set(list, key);
        for (const tile of list.children) observer.unobserve(tile);
        list.classList.toggle('design-previews', names.length > 0);
        const tiles = names.map(name => {
            const tile = document.createElement('li');
            tile.title = name;
            const preview = document.createElement('div');
            preview.className = 'design-thumb';
            const image = document.createElement('img');
            image.alt = '';
            image.hidden = true;
            image.decoding = 'async';
            const caption = document.createElement('span');
            caption.textContent = name;
            preview.append(image);
            tile.append(preview, caption);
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
