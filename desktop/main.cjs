const { app, BrowserWindow, dialog, net, protocol, shell } = require('electron');
const { join, resolve, sep } = require('node:path');
const { pathToFileURL } = require('node:url');

app.setName('Yingjiezhuan');
// 标准安全源让包内的绝对资源路径、fetch 和加密存档都能工作。
protocol.registerSchemesAsPrivileged([{ scheme: 'app', privileges: {
  standard: true, secure: true, supportFetchAPI: true, stream: true,
} }]);

const openExternal = (url) => {
  if (URL.canParse(url) && new URL(url).protocol === 'https:') shell.openExternal(url).catch(console.error);
};

if (!app.requestSingleInstanceLock()) app.quit();
else app.whenReady().then(async () => {
  const root = join(app.getAppPath(), 'dist');
  protocol.handle('app', async (request) => {
    if (request.method !== 'GET' && request.method !== 'HEAD') return new Response('', { status: 405 });
    try {
      const url = new URL(request.url);
      if (url.host !== 'game') return new Response('', { status: 404 });
      const path = resolve(root, `.${decodeURIComponent(url.pathname === '/' ? '/index.html' : url.pathname)}`);
      if (!path.startsWith(root + sep)) return new Response('', { status: 403 });
      return await net.fetch(pathToFileURL(path).href, { method: request.method, headers: request.headers });
    } catch {
      return new Response('', { status: 404 });
    }
  });
  const window = new BrowserWindow({
    title: '三国志英杰传', width: 1280, height: 960, minWidth: 800, minHeight: 600,
    useContentSize: true, autoHideMenuBar: true, backgroundColor: '#05070f',
    icon: join(root, 'icons/pwa-512.png'),
    webPreferences: { nodeIntegration: false, contextIsolation: true, sandbox: true },
  });
  window.webContents.session.setPermissionRequestHandler((_contents, _permission, callback) => callback(false));
  window.webContents.setWindowOpenHandler(({ url }) => { openExternal(url); return { action: 'deny' }; });
  window.webContents.on('will-navigate', (event, url) => {
    if (!url.startsWith('app://game/')) { event.preventDefault(); openExternal(url); }
  });
  await window.loadURL('app://game/index.html');
}).catch((error) => {
  dialog.showErrorBox('游戏启动失败', error.message);
  app.exit(1);
});

app.on('second-instance', () => {
  const window = BrowserWindow.getAllWindows()[0];
  if (window?.isMinimized()) window.restore();
  window?.focus();
});
app.on('window-all-closed', () => app.quit());
