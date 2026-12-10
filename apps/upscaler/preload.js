'use strict';

const { contextBridge, ipcRenderer, webUtils } = require('electron');

contextBridge.exposeInMainWorld('api', {
    sendSuiteDrop: (target, items) => ipcRenderer.invoke('suite-drop:send', target, items),
    onSuiteDrop: callback => ipcRenderer.on('suite-drop:receive', (_event, items) => callback(items)),
    readClipboardImage: () => ipcRenderer.invoke('suite-image:clipboard'),
    getSuiteTheme: legacyTheme => ipcRenderer.invoke('suite-theme:get', legacyTheme),
    setSuiteTheme: theme => ipcRenderer.invoke('suite-theme:set', theme),
    onSuiteTheme: callback => ipcRenderer.on('suite-theme:changed', (_event, theme) => callback(theme)),
    switchSection: name => ipcRenderer.send('suite-switch', name),
    checkForUpdate: () => ipcRenderer.send('check-for-update', true),
    startLiveUpdate: () => ipcRenderer.send('start-live-update'),
    onUpdateAvailable: callback => ipcRenderer.on('update-available', (_event, info) => callback(info)),
    onUpdateStatus: callback => ipcRenderer.on('update-status', (_event, status) => callback(status)),
    getHistory: () => ipcRenderer.invoke('upscaler:history'),
    upscale: request => ipcRenderer.invoke('upscaler:run', request),
    resetUpscaler: mode => ipcRenderer.invoke('upscaler:reset', mode),
    stopUpscale: () => ipcRenderer.invoke('upscaler:stop'),
    onUpscaleProgress: callback => {
        ipcRenderer.on('upscaler:progress', (_event, progress) => callback(progress));
    },
    getFilePath: file => webUtils?.getPathForFile?.(file) || '',
    selectBatchFolder: scale => ipcRenderer.invoke('upscaler:batch-select', scale),
    selectBatchOutput: () => ipcRenderer.invoke('upscaler:batch-output-select'),
    runBatch: options => ipcRenderer.invoke('upscaler:batch-run', options),
    openBatchOutput: () => ipcRenderer.invoke('upscaler:batch-open'),
    onBatchProgress: callback => {
        ipcRenderer.on('upscaler:batch-progress', (_event, progress) => callback(progress));
    },
    sendToPixelcut: name => ipcRenderer.invoke('upscaler:send-to-pixelcut', name),
    saveUpscaledImage: name => ipcRenderer.invoke('upscaler:save', name)
});
