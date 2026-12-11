import { afterEach, describe, expect, it, vi } from 'vitest';
import { forgetWebDavCredential, requestWebDav, webDavArchiveUrl, webDavCredentialState } from '../src/webdav';

afterEach(() => vi.unstubAllGlobals());

describe('WebDAV archive endpoint', () => {
  it('adds a campaign-scoped archive file to an HTTPS directory', () => {
    expect(webDavArchiveUrl('https://dav.example/dav/', 'chapter 1')).toBe(
      'https://dav.example/dav/yingjiezhuan-chapter-1-saves.yjzsave',
    );
  });

  it('rejects insecure endpoints and credentials embedded in the URL', () => {
    expect(() => webDavArchiveUrl('http://dav.example/dav/', 'main')).toThrow(/HTTPS/);
    expect(() => webDavArchiveUrl('https://user:pass@dav.example/dav/', 'main')).toThrow(/分别填写/);
    expect(() => webDavArchiveUrl('https://dav.example/dav/?token=secret', 'main')).toThrow(/查询参数/);
  });

  it('sends encrypted archive data with Basic auth and reads a bounded response', async () => {
    const fetch = vi.fn(async () => new Response('YJZENC1:abc', { status: 200 }));
    vi.stubGlobal('window', {});
    vi.stubGlobal('fetch', fetch);
    const result = await requestWebDav('GET', 'https://dav.example/save.yjzsave', 'user', 'password');
    expect(result).toBe('YJZENC1:abc');
    expect(fetch).toHaveBeenCalledWith('https://dav.example/save.yjzsave', expect.objectContaining({
      method: 'GET',
      headers: { Authorization: `Basic ${btoa('user:password')}` },
      redirect: 'error',
    }));
  });

  it('rejects HTTP errors and archives larger than 10 MB', async () => {
    vi.stubGlobal('window', {});
    vi.stubGlobal('fetch', vi.fn(async () => new Response('denied', { status: 403 })));
    await expect(requestWebDav('PUT', 'https://dav.example/save.yjzsave', '', '', 'archive')).rejects.toThrow(/HTTP 403/);
    vi.stubGlobal('fetch', vi.fn(async () => new Response(new Uint8Array(10 * 1024 * 1024 + 1))));
    await expect(requestWebDav('GET', 'https://dav.example/save.yjzsave', '', '')).rejects.toThrow(/超过 10 MB/);
  });

  it('uses the native APK bridge without making browser fetch requests', async () => {
    const androidWindow = {
      AndroidWebDav: {
        request: (id: string) => queueMicrotask(() => androidWindow.__yjzWebDavResolve?.(id, 201, '', '')),
      },
      __yjzAndroidApp: true,
      __yjzWebDavResolve: undefined as Window['__yjzWebDavResolve'],
    };
    const fetch = vi.fn();
    vi.stubGlobal('window', androidWindow);
    vi.stubGlobal('fetch', fetch);
    expect(await requestWebDav('PUT', 'https://dav.example/save.yjzsave', '', '', 'ciphertext')).toBe('');
    expect(fetch).not.toHaveBeenCalled();
  });

  it('uses the desktop bridge for uploads and downloads without browser fetch', async () => {
    const request = vi.fn()
      .mockResolvedValueOnce({ status: 201, body: '', error: '' })
      .mockResolvedValueOnce({ status: 200, body: 'YJZENC1:abc', error: '' })
      .mockResolvedValueOnce({ status: 0, body: '', error: 'WebDAV 请求超时。' });
    const fetch = vi.fn();
    vi.stubGlobal('window', { DesktopWebDav: { request } });
    vi.stubGlobal('fetch', fetch);
    expect(await requestWebDav('PUT', 'https://dav.example/save.yjzsave', 'user', 'password', 'ciphertext')).toBe('');
    expect(request).toHaveBeenNthCalledWith(1, 'PUT', 'https://dav.example/save.yjzsave', `Basic ${btoa('user:password')}`, 'ciphertext');
    expect(await requestWebDav('GET', 'https://dav.example/save.yjzsave', '', '')).toBe('YJZENC1:abc');
    await expect(requestWebDav('GET', 'https://dav.example/save.yjzsave', '', '')).rejects.toThrow(/超时/);
    expect(fetch).not.toHaveBeenCalled();
  });
});

describe('WebDAV credential scope', () => {
  it('temporarily remembers only a successful authentication, bound to the directory and account, and can forget it', async () => {
    const url = webDavArchiveUrl('https://dav.example/dav', 'main');
    const anotherCampaign = webDavArchiveUrl('https://dav.example/dav/', 'alt');
    const elseWhere = webDavArchiveUrl('https://dav.example/dav-not/', 'main');
    const otherOrigin = webDavArchiveUrl('https://example.net/dav/', 'main');
    const options = { remember: true };
    const unrelated = vi.fn();
    const fetch = vi.fn()
      .mockResolvedValueOnce(new Response('denied', { status: 401 }))
      .mockResolvedValueOnce(new Response('ok', { status: 200 }))
      .mockResolvedValueOnce(new Response('ok', { status: 200 }))
      .mockResolvedValueOnce(new Response('denied', { status: 401 }));
    vi.stubGlobal('window', {});
    vi.stubGlobal('localStorage', { setItem: unrelated });
    vi.stubGlobal('sessionStorage', { setItem: unrelated });
    vi.stubGlobal('fetch', fetch);
    await expect(requestWebDav('GET', url, 'auth-fixture', 'explicit', '', options)).rejects.toThrow(/HTTP 401/);
    expect(await webDavCredentialState(url, 'auth-fixture')).toEqual({ storage: 'session', saved: false });
    expect(await requestWebDav('GET', url, 'auth-fixture', 'explicit', '', options)).toBe('ok');
    expect(await webDavCredentialState(anotherCampaign, 'auth-fixture')).toEqual({ storage: 'session', saved: true });
    for (const [address, username] of [[elseWhere, 'auth-fixture'], [otherOrigin, 'auth-fixture'], [url, 'another']]) {
      expect(await webDavCredentialState(address, username)).toMatchObject({ saved: false });
      await expect(requestWebDav('GET', address, username, '', '', { remember: false })).rejects.toThrow(/同时填写/);
    }
    expect(fetch).toHaveBeenCalledTimes(2);
    expect(await requestWebDav('GET', anotherCampaign, 'auth-fixture', '', '', { remember: false })).toBe('ok');
    expect(fetch).toHaveBeenNthCalledWith(3, anotherCampaign, expect.objectContaining({
      headers: { Authorization: 'Basic ' + btoa('auth-fixture:explicit') }, credentials: 'omit', redirect: 'error',
    }));
    await expect(requestWebDav('GET', url, 'auth-fixture', '', '', { remember: false })).rejects.toThrow(/已记住.*401/);
    await expect(forgetWebDavCredential(url, 'auth-fixture')).resolves.toBe(true);
    expect(await webDavCredentialState(url, 'auth-fixture')).toMatchObject({ saved: false });
    expect(unrelated).not.toHaveBeenCalled();
  });

  it('uses the secured Android origin-specific message bridge without returning a password', async () => {
    type Message = { id: string; action: string; result: unknown };
    const secure = {
      onmessage: null as ((event: MessageEvent<string>) => void) | null,
      postMessage: vi.fn((command: string) => {
        const message = JSON.parse(command) as Message;
        const result = message.action === 'state' ? { storage: 'native', saved: true } :
          message.action === 'forget' ? true : { status: 200, body: 'protected', error: '' };
        queueMicrotask(() => secure.onmessage?.({ data: JSON.stringify({ id: message.id, result }) } as MessageEvent<string>));
      }),
    };
    const fetch = vi.fn();
    vi.stubGlobal('window', { AndroidWebDavSecure: secure, AndroidWebDav: { request: vi.fn() } });
    vi.stubGlobal('fetch', fetch);
    const url = webDavArchiveUrl('https://dav.example/dav', 'main');
    expect(await webDavCredentialState(url, 'account')).toEqual({ storage: 'native', saved: true });
    expect(await requestWebDav('GET', url, 'account', '', '', { remember: false })).toBe('protected');
    expect(JSON.parse(secure.postMessage.mock.calls[1]![0])).toMatchObject({
      action: 'request', url, authorization: '', credential: { username: 'account', remember: false },
    });
    expect(await forgetWebDavCredential(url, 'account')).toBe(true);
    expect(fetch).not.toHaveBeenCalled();
  });
});
