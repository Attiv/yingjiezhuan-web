import { afterEach, describe, expect, it, vi } from 'vitest';
import { requestWebDav, webDavArchiveUrl } from '../src/webdav';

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
