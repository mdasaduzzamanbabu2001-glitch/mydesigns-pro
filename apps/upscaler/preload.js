'use strict';

const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('api', {
    switchSection: name => ipcRenderer.send('suite-switch', name),
    upscale: request => ipcRenderer.invoke('upscaler:run', request),
    onUpscaleProgress: callback => {
        ipcRenderer.on('upscaler:progress', (_event, progress) => callback(progress));
    },
    selectBatchFolder: () => ipcRenderer.invoke('upscaler:batch-select'),
    runBatch: () => ipcRenderer.invoke('upscaler:batch-run'),
    openBatchOutput: () => ipcRenderer.invoke('upscaler:batch-open'),
    onBatchProgress: callback => {
        ipcRenderer.on('upscaler:batch-progress', (_event, progress) => callback(progress));
    },
    saveUpscaledImage: name => ipcRenderer.invoke('upscaler:save', name)
});
