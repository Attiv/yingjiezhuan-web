const { app, BrowserWindow, dialog, ipcMain, net, protocol, safeStorage, shell } = require('electron');
const { join, resolve, sep } = require('node:path');
const { pathToFileURL } = require('node:url');
const { makeWebDavCredentialVault, webDavCredentialScope, verifyWebDavAuthorization } = require('./webdav-credentials.cjs');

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
    title: '三国志英杰传', width: 1280, height: 960, minWidth: 640, minHeight: 480, resizable: true,
    useContentSize: true, autoHideMenuBar: true, backgroundColor: '#0c1430',
    icon: join(root, 'icons/pwa-512.png'),
    webPreferences: { nodeIntegration: false, contextIsolation: true, sandbox: true, preload: join(__dirname, 'preload.cjs') },
  });
  const vault = makeWebDavCredentialVault(join(app.getPath('userData'), 'webdav-credentials'), safeStorage, process.platform);
  const checkWebDavFrame = event => {
    if (event.senderFrame !== window.webContents.mainFrame || event.senderFrame.url !== 'app://game/index.html') {
      throw new Error('WebDAV 请求来源无效。');
    }
  };
  ipcMain.handle('webdav:credential-state', async (event, address, username) => {
    try { checkWebDavFrame(event); return await vault.state(address, username); }
    catch { return { storage: 'none', saved: false }; }
  });
  ipcMain.handle('webdav:forget-credential', async (event, address, username) => {
    try { checkWebDavFrame(event); return await vault.forget(address, username); }
    catch { return false; }
  });
  ipcMain.handle('webdav:request', async (event, method, address, authorization, body, credential) => {
    const controller = new AbortController();
    let timer;
    try {
      checkWebDavFrame(event);
      if (!['GET', 'PUT'].includes(method) || typeof address !== 'string' || address.length > 2048) {
        throw new Error('WebDAV 请求无效。');
      }
      const url = new URL(address);
      if (url.protocol !== 'https:' || url.username || url.password || url.search || url.hash) {
        throw new Error('请使用不含账号、查询参数或片段的 HTTPS WebDAV 地址。');
      }
      if (typeof authorization !== 'string' || authorization.length > 4096 ||
          (authorization && !/^Basic [A-Za-z0-9+/]+={0,2}$/.test(authorization))) {
        throw new Error('WebDAV 账号信息无效。');
      }
      if (typeof body !== 'string' || (method === 'GET' && body !== '')) throw new Error('WebDAV 请求内容无效。');
      let scope = null;
      let remember = false;
      if (credential !== undefined) {
        if (!credential || typeof credential !== 'object' || typeof credential.remember !== 'boolean') {
          throw new Error('WebDAV 账号信息无效。');
        }
        scope = webDavCredentialScope(url.href, credential.username);
        if (authorization) {
          verifyWebDavAuthorization(authorization, credential.username);
          remember = credential.remember;
        } else authorization = await vault.get(scope, credential.username);
      }
      const maximum = 10 * 1024 * 1024;
      if (Buffer.byteLength(body) > maximum) throw new Error('存档超过 10 MB，无法上传。');
      timer = setTimeout(() => controller.abort(), 30_000);
      const response = await net.fetch(url.href, {
        method, credentials: 'omit', cache: 'no-store', redirect: 'error', signal: controller.signal,
        headers: { ...(authorization ? { Authorization: authorization } : {}),
          ...(method === 'PUT' ? { 'Content-Type': 'application/octet-stream' } : {}) },
        body: method === 'PUT' ? body : undefined,
      });
      let responseBody = '';
      if (response.ok && method === 'GET' && response.body) {
        if (Number(response.headers.get('content-length')) > maximum) {
          await response.body.cancel();
          throw new Error('云端存档超过 10 MB，已拒绝下载。');
        }
        const reader = response.body.getReader();
        const chunks = [];
        let size = 0;
        try {
          while (true) {
            const { done, value } = await reader.read();
            if (done) break;
            size += value.length;
            if (size > maximum) {
              await reader.cancel();
              throw new Error('云端存档超过 10 MB，已拒绝下载。');
            }
            chunks.push(value);
          }
        } finally { reader.releaseLock(); }
        responseBody = Buffer.concat(chunks).toString('utf8');
      } else await response.body?.cancel();
      const result = { status: response.status, body: responseBody, error: '' };
      if (response.ok && scope && remember) {
        try { await vault.save(scope, authorization); }
        catch { result.credentialWarning = '同步已完成，但系统未能保存密码。'; }
      }
      return result;
    } catch (error) {
      return { status: 0, body: '', error: controller.signal.aborted
        ? 'WebDAV 请求超时，请检查网络和服务器地址。' : error.message };
    } finally { clearTimeout(timer); }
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
