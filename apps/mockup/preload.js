'use strict';

const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('api', {
    mockup: (action, value) => ipcRenderer.invoke('mockup:request', action, value),
    getSuiteTheme: legacy => ipcRenderer.invoke('suite-theme:get', legacy),
    setSuiteTheme: theme => ipcRenderer.invoke('suite-theme:set', theme),
    onSuiteTheme: callback => ipcRenderer.on('suite-theme:changed', (_event, theme) => callback(theme)),
    switchSection: name => ipcRenderer.send('suite-switch', name),
    checkForUpdate: () => ipcRenderer.send('check-for-update', true),
    startLiveUpdate: () => ipcRenderer.send('start-live-update'),
    onUpdateAvailable: callback => ipcRenderer.on('update-available', (_event, info) => callback(info)),
    onUpdateStatus: callback => ipcRenderer.on('update-status', (_event, info) => callback(info))
});
