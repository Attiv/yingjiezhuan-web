const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('DesktopWebDav', {
  request: (method, url, authorization, body, credential) => ipcRenderer.invoke('webdav:request', method, url, authorization, body, credential),
  credentialState: (url, username) => ipcRenderer.invoke('webdav:credential-state', url, username),
  forgetCredential: (url, username) => ipcRenderer.invoke('webdav:forget-credential', url, username),
});
