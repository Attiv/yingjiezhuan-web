const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('DesktopWebDav', {
  request: (method, url, authorization, body) => ipcRenderer.invoke('webdav:request', method, url, authorization, body),
});
