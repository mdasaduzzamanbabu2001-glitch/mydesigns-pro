const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('api', {
    sendSuiteDrop: (target, items) => ipcRenderer.invoke('suite-drop:send', target, items),
    onSuiteDrop: callback => ipcRenderer.on('suite-drop:receive', (_event, items) => callback(items)),
    readClipboardImage: () => ipcRenderer.invoke('suite-image:clipboard'),
    takeSuiteTransfer: () => ipcRenderer.invoke('pixelcut:take-transfer'),
    runSuiteTransfer: id => ipcRenderer.invoke('pixelcut:run-transfer', id),
    finishSuiteTransfer: id => ipcRenderer.invoke('pixelcut:finish-transfer', id),
    onSuiteTransferReady: callback => ipcRenderer.on('pixelcut:transfer-ready', () => callback()),
    startTask: (fileData) => ipcRenderer.send('start-automation', fileData),
    startBatchTask: (filesArray) => ipcRenderer.send('start-batch-automation', filesArray),
    startReset: () => ipcRenderer.send('start-reset'),
    stopTask: () => ipcRenderer.send('stop-automation'),
    getSuiteTheme: legacyTheme => ipcRenderer.invoke('suite-theme:get', legacyTheme),
    setSuiteTheme: theme => ipcRenderer.invoke('suite-theme:set', theme),
    onSuiteTheme: callback => ipcRenderer.on('suite-theme:changed', (_event, theme) => callback(theme)),
    switchSection: (name) => ipcRenderer.send('suite-switch', name),
    toggleView: (show) => ipcRenderer.send('toggle-view', show),
    refreshGallery: () => ipcRenderer.send('refresh-gallery'),
    clearGallery: (urls) => ipcRenderer.send('clear-gallery', urls),
    onGalleryCleared: (callback) => ipcRenderer.on('gallery-cleared', (_event, data) => callback(data)),
    openFileLocation: (filePath) => ipcRenderer.send('open-file-location', filePath),
    onGalleryData: (callback) => ipcRenderer.on('gallery-data', (_event, data) => callback(data)),
    onStatusUpdate: (callback) => ipcRenderer.on('status-update', (_event, message) => callback(message)),
    onProgressUpdate: (callback) => ipcRenderer.on('progress-update', (_event, data) => callback(data)),

    // 🚀 Live Online Auto-Update Bridges
    checkForUpdate: (isManual = false) => ipcRenderer.send('check-for-update', isManual),
    startLiveUpdate: () => ipcRenderer.send('start-live-update'),
    onAppVersion: (callback) => ipcRenderer.on('app-version', (_event, version) => callback(version)),
    onUpdateAvailable: (callback) => ipcRenderer.on('update-available', (_event, info) => callback(info)),
    onUpdateStatus: (callback) => ipcRenderer.on('update-status', (_event, status) => callback(status))
});