'use strict';

const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('api', {
    switchSection: name => ipcRenderer.send('suite-switch', name),
    upscale: request => ipcRenderer.invoke('upscaler:run', request),
    saveUpscaledImage: name => ipcRenderer.invoke('upscaler:save', name)
});
