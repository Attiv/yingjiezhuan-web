// 可传入打包后的 .app 可执行文件路径；使用临时用户目录和无 CORS 的 HTTPS 服务。
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, readdirSync, rmSync } from 'node:fs';
import { createServer } from 'node:https';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { _electron } from 'playwright-core';
import executablePath from 'electron';

const root = fileURLToPath(new URL('../', import.meta.url));
const temporary = mkdtempSync(join(tmpdir(), 'yjz-webdav-'));
const maximum = 10 * 1024 * 1024;
const requests = [];
let archive = 'YJZENC1:fixture';
let desktop;
let server;
try {
  execFileSync('openssl', ['req', '-x509', '-newkey', 'rsa:2048', '-nodes',
    '-keyout', join(temporary, 'key.pem'), '-out', join(temporary, 'cert.pem'),
    '-days', '1', '-subj', '/CN=localhost', '-addext', 'subjectAltName=IP:127.0.0.1'], { stdio: 'ignore' });
  server = createServer({ key: readFileSync(join(temporary, 'key.pem')), cert: readFileSync(join(temporary, 'cert.pem')) }, (request, response) => {
    requests.push({ method: request.method, url: request.url, headers: request.headers });
    if (request.url === '/redirect') { response.writeHead(302, { Location: '/redirected' }).end(); return; }
    if (request.url === '/denied') { response.writeHead(403).end('denied'); return; }
    if (request.url === '/slow') return;
    if (request.url === '/large-header') { response.writeHead(200, { 'Content-Length': maximum + 1 }).end(); return; }
    if (request.url === '/large-stream') { response.writeHead(200).end(Buffer.alloc(maximum + 1)); return; }
    if (request.method === 'PUT') {
      const chunks = [];
      request.on('data', chunk => chunks.push(chunk));
      request.on('end', () => { archive = Buffer.concat(chunks).toString(); response.writeHead(201).end(); });
    } else response.end(archive);
  });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const origin = `https://127.0.0.1:${server.address().port}`;
  const packaged = process.argv[2];
  desktop = await _electron.launch({ executablePath: packaged || executablePath,
    args: [`--user-data-dir=${join(temporary, 'profile')}`, ...(packaged ? [] : [root])] });
  const page = await desktop.firstWindow();
  await page.waitForSelector('[data-go="start"]');
  assert.equal(await page.evaluate(() => typeof window.DesktopWebDav?.request), 'function');
  // 仅测试进程信任回环服务的临时证书，不改变产品的证书校验。
  await desktop.evaluate(({ session }) => {
    session.defaultSession.setCertificateVerifyProc((request, callback) => callback(request.hostname === '127.0.0.1' ? 0 : -3));
  });
  assert.equal(await page.evaluate(async url => {
    try { await fetch(url, { headers: { Authorization: 'Basic dGVzdDp0ZXN0' } }); return 'allowed'; }
    catch { return 'blocked'; }
  }, origin + '/save.yjzsave'), 'blocked');
  const request = (method, path = '/save.yjzsave', authorization = '', body = '', credential) => page.evaluate(
    args => window.DesktopWebDav.request(...args), [method, origin + path, authorization, body, credential]);
  assert.deepEqual(await request('PUT', '/save.yjzsave', 'Basic dGVzdDp0ZXN0', 'YJZENC1:桌面存档'), { status: 201, body: '', error: '' });
  const upload = requests.at(-1);
  assert.equal(upload.headers.authorization, 'Basic dGVzdDp0ZXN0');
  assert.equal(upload.headers['content-type'], 'application/octet-stream');
  assert.deepEqual(await request('GET'), { status: 200, body: 'YJZENC1:桌面存档', error: '' });
  assert.equal((await request('GET', '/denied')).status, 403);
  const redirected = await request('GET', '/redirect');
  assert.ok(redirected.error || redirected.status === 302);
  assert.ok(!requests.some(item => item.url === '/redirected'));
  for (const path of ['/large-header', '/large-stream']) assert.match((await request('GET', path)).error, /10 MB/);
  const before = requests.length;
  for (const args of [
    ['DELETE', origin, '', ''], ['GET', 'http://127.0.0.1/', '', ''], ['GET', 'file:///etc/hosts', '', ''],
    ['GET', origin + '/?token=secret', '', ''], ['GET', origin + '/#fragment', '', ''],
    ['GET', origin.replace('://', '://user:pass@'), '', ''], ['GET', origin, 'Basic bad\r\nInjected: true', ''],
    ['GET', origin, {}, ''], ['PUT', origin, '', 'x'.repeat(maximum + 1)],
  ]) assert.ok((await page.evaluate(args => window.DesktopWebDav.request(...args), args)).error);
  assert.equal(requests.length, before);
  const iframe = await page.evaluateHandle(() => {
    const iframe = document.createElement('iframe');
    iframe.src = 'app://game/index.html';
    document.body.append(iframe);
    return iframe;
  });
  const frame = await iframe.asElement().contentFrame();
  await frame.waitForURL('app://game/index.html');
  assert.equal(await frame.evaluate(() => typeof window.DesktopWebDav), 'undefined');
  await iframe.evaluate(element => element.remove());
  console.log('PASS browser CORS rejection, native HTTPS upload/download, Basic auth, HTTP errors, redirect rejection, size limits, IPC validation and frame isolation');
  if (process.platform === 'darwin' || process.platform === 'win32') {
    // Authentication and file I/O use the real Electron processes. Replace only OS
    // encryption in this disposable test process so no user's keychain is accessed.
    await desktop.evaluate(({ safeStorage }) => {
      safeStorage.isAsyncEncryptionAvailable = async () => true;
      safeStorage.encryptStringAsync = async text => Buffer.from(Buffer.from(text).map(byte => byte ^ 0x5a));
      safeStorage.decryptStringAsync = async bytes => ({ result: Buffer.from(bytes.map(byte => byte ^ 0x5a)).toString('utf8') });
    });
    const credential = { username: 'synthetic-account', remember: true };
    const token = 'Basic ' + Buffer.from('synthetic-account:fixture-secret-1').toString('base64');
    const path = '/scope-a/yingjiezhuan-normal-saves.yjzsave';
    const state = (path, username = credential.username) => page.evaluate(
      ([url, account]) => window.DesktopWebDav.credentialState(url, account), [origin + path, username]);
    assert.deepEqual(await state(path), { storage: 'native', saved: false });
    const mismatch = await request('GET', path, token, '', { ...credential, username: 'other' });
    assert.match(mismatch.error, /账号信息无效/);
    assert.deepEqual(await state(path), { storage: 'native', saved: false });
    assert.equal((await request('PUT', path, token, 'YJZENC1:settings-fixture', credential)).status, 201);
    assert.deepEqual(await state(path), { storage: 'native', saved: true });
    const directory = join(temporary, 'profile', 'webdav-credentials');
    const files = readdirSync(directory);
    assert.equal(files.length, 1);
    const ciphertext = readFileSync(join(directory, files[0]), 'utf8');
    assert.ok(!ciphertext.includes('fixture-secret-1') && !ciphertext.includes(token));
    const isolated = requests.length;
    const wrong = await request('GET', '/scope-b/yingjiezhuan-normal-saves.yjzsave', '', '', credential);
    assert.match(wrong.error, /找不到.*已保存密码/);
    assert.equal(requests.length, isolated);
    const reuse = await request('GET', '/scope-a/yingjiezhuan-alt-saves.yjzsave', '', '', credential);
    assert.equal(reuse.status, 200);
    assert.equal(requests.at(-1).headers.authorization, token);
    assert.ok(!JSON.stringify(reuse).includes(token));
    assert.ok(await page.evaluate(([url, account]) => window.DesktopWebDav.forgetCredential(url, account),
      [origin + path, credential.username]));
    assert.deepEqual(await state(path), { storage: 'native', saved: false });
    assert.deepEqual(readdirSync(directory), []);
    console.log('PASS native credential store: scope, secret never returned, ciphertext, cross-campaign reuse, and delete');
  }
  if (process.env.WEBDAV_SKIP_SLOW !== '1') {
    assert.match((await request('GET', '/slow')).error, /超时/);
    console.log('PASS native request timeout');
  }
} finally {
  await desktop?.close();
  server?.closeAllConnections();
  if (server?.listening) await new Promise(resolve => server.close(resolve));
  rmSync(temporary, { recursive: true, force: true });
}
