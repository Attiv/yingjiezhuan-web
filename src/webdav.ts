const MAX_ARCHIVE_BYTES = 10 * 1024 * 1024;

declare global {
  interface Window {
    DesktopWebDav?: {
      request(method: WebDavMethod, url: string, authorization: string, body: string, credential?: CredentialRequest): Promise<NativeResponse>;
      credentialState?(url: string, username: string): Promise<CredentialState>;
      forgetCredential?(url: string, username: string): Promise<boolean>;
    };
    AndroidWebDavSecure?: {
      postMessage(message: string): void;
      onmessage: ((event: MessageEvent<string>) => void) | null;
    };
    AndroidWebDav?: { request(id: string, method: string, url: string, authorization: string, body: string): void };
    __yjzAndroidApp?: boolean;
    __yjzWebDavResolve?: (id: string, status: number, body: string, error: string) => void;
  }
}

type WebDavMethod = 'GET' | 'PUT';
type NativeResponse = { status: number; body: string; error: string; credentialWarning?: string };
type CredentialRequest = { username: string; remember: boolean };
export type CredentialState = { storage: 'native' | 'session' | 'none'; saved: boolean };
type CredentialOptions = { remember: boolean; onWarning?: (message: string) => void };
const noCredentials: CredentialState = { storage: 'none', saved: false };
// A browser tab does not have the installed app's OS credential store. Never put this
// data in localStorage, sessionStorage, IndexedDB, the save archive, or a service worker.
const browserCredentials = new Map<string, string>();
const pending = new Map<string, (response: NativeResponse) => void>();

export function webDavArchiveUrl(directory: string, campaignId: string): string {
  let url: URL;
  try { url = new URL(directory); }
  catch { throw new Error('请输入有效的 WebDAV 目录地址。'); }
  if (url.protocol !== 'https:') throw new Error('WebDAV 地址必须使用 HTTPS。');
  if (url.username || url.password) throw new Error('用户名和密码请分别填写，不要放在地址里。');
  if (url.hash || url.search) throw new Error('请填写不含查询参数或片段的 WebDAV 目录地址。');
  const name = campaignId.replace(/[^a-z0-9_-]+/gi, '-') || 'campaign';
  url.pathname = `${url.pathname.replace(/\/+$/, '')}/yingjiezhuan-${name}-saves.yjzsave`;
  if (url.href.length > 2048) throw new Error('WebDAV 地址不能超过 2048 个字符。');
  return url.href;
}

function credentialScope(url: string, username: string): string {
  const location = new URL(url);
  if (location.protocol !== 'https:' || location.username || location.password || location.search || location.hash ||
      !/\/yingjiezhuan-[a-z0-9_-]+-saves\.yjzsave$/i.test(location.pathname)) throw new Error('WebDAV 存档地址无效。');
  return JSON.stringify([location.href.slice(0, location.href.lastIndexOf('/') + 1), username]);
}

function secureAndroidCall(action: string, fields: Record<string, unknown>, timeout = 5000): Promise<unknown> {
  const bridge = window.AndroidWebDavSecure;
  if (!bridge) return Promise.reject(new Error('此设备的密码存储不可用。'));
  const id = crypto.randomUUID();
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      securePending.delete(id);
      reject(new Error('WebDAV 操作超时，请重试。'));
    }, timeout);
    securePending.set(id, (result) => { clearTimeout(timer); resolve(result); });
    bridge.onmessage = (event) => {
      try {
        const { id, result } = JSON.parse(event.data) as { id: string; result: unknown };
        const finish = securePending.get(id);
        if (finish) { securePending.delete(id); finish(result); }
      } catch { /* Ignore non-bridge messages. */ }
    };
    try { bridge.postMessage(JSON.stringify({ ...fields, id, action })); }
    catch (error) { securePending.delete(id); clearTimeout(timer); reject(error); }
  });
}
const securePending = new Map<string, (response: unknown) => void>();

export async function webDavCredentialState(url = '', username = ''): Promise<CredentialState> {
  if (window.DesktopWebDav) {
    return (await window.DesktopWebDav.credentialState?.(url, username)) ?? noCredentials;
  }
  if (window.AndroidWebDavSecure) return await secureAndroidCall('state', { url, username }) as CredentialState;
  if (window.__yjzAndroidApp || window.AndroidWebDav) return noCredentials;
  return { storage: 'session', saved: Boolean(url && username && browserCredentials.has(credentialScope(url, username))) };
}

export async function forgetWebDavCredential(url: string, username: string): Promise<boolean> {
  if (window.DesktopWebDav) return (await window.DesktopWebDav.forgetCredential?.(url, username)) ?? false;
  if (window.AndroidWebDavSecure) return await secureAndroidCall('forget', { url, username }) === true;
  if (window.__yjzAndroidApp || window.AndroidWebDav) return false;
  browserCredentials.delete(credentialScope(url, username));
  return true;
}

function authorizationFor(username: string, password: string): string {
  if (!username && !password) return '';
  if (!username || !password || username.includes(':')) throw new Error('用户名和密码需同时填写，且用户名不能包含冒号。');
  const bytes = new TextEncoder().encode(`${username}:${password}`);
  if (bytes.length > 3000) throw new Error('用户名与密码合计不能超过 3000 字节。');
  let binary = '';
  for (let i = 0; i < bytes.length; i++) binary += String.fromCharCode(bytes[i]);
  return `Basic ${btoa(binary)}`;
}

function resolveNativeRequest(id: string, status: number, body: string, error: string) {
  const resolve = pending.get(id);
  if (!resolve) return;
  pending.delete(id);
  resolve({ status, body, error });
}

function nativeRequest(method: WebDavMethod, url: string, authorization: string, body: string): Promise<NativeResponse> {
  const bridge = window.AndroidWebDav;
  if (!bridge) return Promise.reject(new Error('当前 APK 的 WebView 不支持 WebDAV，请先更新应用。'));
  window.__yjzWebDavResolve = resolveNativeRequest;
  const id = `${Date.now()}-${Math.random().toString(36).slice(2)}`;
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      pending.delete(id);
      reject(new Error('WebDAV 请求超时，请检查网络和服务器地址。'));
    }, 35_000);
    pending.set(id, (response) => {
      clearTimeout(timer);
      resolve(response);
    });
    try { bridge.request(id, method, url, authorization, body); }
    catch (error) {
      pending.delete(id);
      clearTimeout(timer);
      reject(error);
    }
  });
}

async function readLimited(response: Response): Promise<string> {
  const length = Number(response.headers.get('content-length'));
  if (Number.isFinite(length) && length > MAX_ARCHIVE_BYTES) throw new Error('云端存档超过 10 MB，已拒绝下载。');
  if (!response.body) {
    const text = await response.text();
    if (new TextEncoder().encode(text).length > MAX_ARCHIVE_BYTES) throw new Error('云端存档超过 10 MB，已拒绝下载。');
    return text;
  }
  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.length;
      if (size > MAX_ARCHIVE_BYTES) {
        await reader.cancel();
        throw new Error('云端存档超过 10 MB，已拒绝下载。');
      }
      chunks.push(value);
    }
  } finally { reader.releaseLock(); }
  const bytes = new Uint8Array(size);
  let offset = 0;
  for (const chunk of chunks) { bytes.set(chunk, offset); offset += chunk.length; }
  return new TextDecoder().decode(bytes);
}

export async function requestWebDav(
  method: WebDavMethod,
  url: string,
  username: string,
  password: string,
  body = '',
  options?: CredentialOptions,
): Promise<string> {
  if (typeof window === 'undefined') throw new Error('WebDAV 只能在浏览器或 APK 中使用。');
  const secureAndroid = window.AndroidWebDavSecure;
  const desktop = window.DesktopWebDav;
  const hasNativeScope = Boolean(desktop?.credentialState || secureAndroid);
  const isBrowser = !desktop && !secureAndroid && !window.__yjzAndroidApp && !window.AndroidWebDav;
  const scope = isBrowser && options && username && (options.remember || !password) ? credentialScope(url, username) : '';
  const storedInTab = !password && scope ? browserCredentials.get(scope) : undefined;
  const credential = hasNativeScope && options && username && (options.remember || !password)
    ? { username, remember: options.remember } : undefined;
  const authorization = credential && !password ? '' : storedInTab ?? authorizationFor(username, password);
  if (method === 'PUT' && new TextEncoder().encode(body).length > MAX_ARCHIVE_BYTES) throw new Error('存档超过 10 MB，无法上传。');

  let status: number;
  let responseBody = '';
  let error = '';
  let credentialWarning: string | undefined;
  if (desktop) {
    ({ status, body: responseBody, error, credentialWarning } = await (credential
      ? desktop.request(method, url, authorization, body, credential)
      : desktop.request(method, url, authorization, body)));
  } else if (secureAndroid) {
    ({ status, body: responseBody, error, credentialWarning } = await secureAndroidCall(
      'request', { method, url, authorization, body, credential }, 36_000) as NativeResponse);
  } else if (window.__yjzAndroidApp || window.AndroidWebDav) {
    ({ status, body: responseBody, error } = await nativeRequest(method, url, authorization, body));
  } else {
    const response = await fetch(url, {
      method,
      headers: { ...(authorization ? { Authorization: authorization } : {}), ...(method === 'PUT' ? { 'Content-Type': 'application/octet-stream' } : {}) },
      body: method === 'PUT' ? body : undefined,
      cache: 'no-store',
      credentials: 'omit',
      redirect: 'error',
    });
    status = response.status;
    if (response.ok && method === 'GET') responseBody = await readLimited(response);
  }
  if (error) throw new Error(error);
  if (status === 401 && username && !password) throw new Error('已记住的密码未通过验证（HTTP 401）。请重新输入密码，或清除已保存密码。');
  if (status < 200 || status >= 300) throw new Error(`WebDAV 请求失败（HTTP ${status}），请检查地址、账号和服务器权限。`);
  if (method === 'GET' && new TextEncoder().encode(responseBody).length > MAX_ARCHIVE_BYTES) throw new Error('云端存档超过 10 MB，已拒绝下载。');
  if (scope && options?.remember && password) {
    if (!browserCredentials.has(scope) && browserCredentials.size >= 16) {
      browserCredentials.delete(browserCredentials.keys().next().value!);
    }
    browserCredentials.set(scope, authorization);
  }
  if (credentialWarning) options?.onWarning?.(credentialWarning);
  return responseBody;
}
