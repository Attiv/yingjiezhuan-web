const MAX_ARCHIVE_BYTES = 10 * 1024 * 1024;

declare global {
  interface Window {
    DesktopWebDav?: { request(method: WebDavMethod, url: string, authorization: string, body: string): Promise<NativeResponse> };
    AndroidWebDav?: { request(id: string, method: string, url: string, authorization: string, body: string): void };
    __yjzAndroidApp?: boolean;
    __yjzWebDavResolve?: (id: string, status: number, body: string, error: string) => void;
  }
}

type WebDavMethod = 'GET' | 'PUT';
type NativeResponse = { status: number; body: string; error: string };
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
): Promise<string> {
  if (typeof window === 'undefined') throw new Error('WebDAV 只能在浏览器或 APK 中使用。');
  const authorization = authorizationFor(username, password);
  if (method === 'PUT' && new TextEncoder().encode(body).length > MAX_ARCHIVE_BYTES) throw new Error('存档超过 10 MB，无法上传。');

  let status: number;
  let responseBody = '';
  let error = '';
  if (window.DesktopWebDav) {
    ({ status, body: responseBody, error } = await window.DesktopWebDav.request(method, url, authorization, body));
  } else if (window.__yjzAndroidApp) {
    ({ status, body: responseBody, error } = await nativeRequest(method, url, authorization, body));
  } else {
    const response = await fetch(url, {
      method,
      headers: { ...(authorization ? { Authorization: authorization } : {}), ...(method === 'PUT' ? { 'Content-Type': 'application/octet-stream' } : {}) },
      body: method === 'PUT' ? body : undefined,
      cache: 'no-store',
      redirect: 'error',
    });
    status = response.status;
    if (response.ok && method === 'GET') responseBody = await readLimited(response);
  }
  if (error) throw new Error(error);
  if (status < 200 || status >= 300) throw new Error(`WebDAV 请求失败（HTTP ${status}），请检查地址、账号和服务器权限。`);
  if (method === 'GET' && new TextEncoder().encode(responseBody).length > MAX_ARCHIVE_BYTES) throw new Error('云端存档超过 10 MB，已拒绝下载。');
  return responseBody;
}
