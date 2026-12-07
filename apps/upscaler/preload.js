'use strict';

const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('api', {
    switchSection: name => ipcRenderer.send('suite-switch', name),
    getHistory: () => ipcRenderer.invoke('upscaler:history'),
    upscale: request => ipcRenderer.invoke('upscaler:run', request),
    stopUpscale: () => ipcRenderer.invoke('upscaler:stop'),
    onUpscaleProgress: callback => {
        ipcRenderer.on('upscaler:progress', (_event, progress) => callback(progress));
    },
    selectBatchFolder: () => ipcRenderer.invoke('upscaler:batch-select'),
    runBatch: mode => ipcRenderer.invoke('upscaler:batch-run', mode),
    openBatchOutput: () => ipcRenderer.invoke('upscaler:batch-open'),
    onBatchProgress: callback => {
        ipcRenderer.on('upscaler:batch-progress', (_event, progress) => callback(progress));
    },
    sendToPixelcut: name => ipcRenderer.invoke('upscaler:send-to-pixelcut', name),
    saveUpscaledImage: name => ipcRenderer.invoke('upscaler:save', name)
});
