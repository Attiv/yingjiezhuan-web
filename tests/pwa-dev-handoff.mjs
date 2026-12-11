// BASE=http://127.0.0.1:5173 MODE_OLD_DIST=... CHROME=... node tests/pwa-dev-handoff.mjs
// Isolated browser/origin: the user's actual Vite base receives read-only requests.
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, resolve, sep } from 'node:path';
import { chromium } from 'playwright-core';
import { encryptSaveText } from '../src/save-crypto.ts';
import { executablePath } from '../tools/browser.mjs';

const live = process.env.BASE ?? 'http://127.0.0.1:5173';
assert.ok(process.env.MODE_OLD_DIST, 'supply the previous built PWA in MODE_OLD_DIST');
const old = resolve(process.env.MODE_OLD_DIST);
const mime = {
  '.html':'text/html; charset=utf-8','.js':'text/javascript; charset=utf-8',
  '.css':'text/css','.png':'image/png','.json':'application/json',
  '.webmanifest':'application/manifest+json','.mp3':'audio/mpeg','.woff2':'font/woff2',
};
let dev = false;
let devWorkerRequests = 0;
const server = createServer(async (req, res) => {
  const pathname = new URL(req.url, 'http://localhost').pathname;
  try {
    if (dev) {
      if (pathname === '/sw.js') devWorkerRequests++;
      const current = await fetch(new URL(req.url, live));
      res.writeHead(current.status, {
        'Content-Type': current.headers.get('content-type') ?? 'application/octet-stream',
        'Cache-Control': 'no-store',
      });
      return res.end(Buffer.from(await current.arrayBuffer()));
    }
    if (pathname === '/src/main.ts') {
      res.writeHead(200, { 'Content-Type': 'text/javascript', 'Cache-Control': 'no-store' });
      return res.end('export const staleDevCache = true;');
    }
    const file = resolve(old, '.' + (pathname === '/' ? '/index.html' : decodeURIComponent(pathname)));
    if (!file.startsWith(old + sep)) throw new Error('out of scope');
    const bytes = await readFile(file);
    res.writeHead(200, { 'Content-Type': mime[extname(file)] ?? 'application/octet-stream' });
    res.end(bytes);
  } catch { if (!res.headersSent) res.writeHead(404); res.end(); }
});
await new Promise((ready, failure) => server.listen(0, '127.0.0.1', ready).once('error', failure));
const base = 'http://127.0.0.1:' + server.address().port;
const browser = await chromium.launch({ executablePath, args: ['--no-sandbox','--use-gl=swiftshader','--enable-unsafe-swiftshader'] });
try {
  const page = await browser.newPage();
  await page.goto(base);
  await page.waitForFunction(() => navigator.serviceWorker.controller, null, { timeout: 30000 });
  const workerCaches = await page.evaluate(() => caches.keys());
  assert.equal(workerCaches.filter(key => key.startsWith('yingjiezhuan-')).length, 1);
  const save = await encryptSaveText(JSON.stringify({
    last: 0, slots: [{
      at: 1234,
      story: { script:'yingjiezhuan', party:['liu_bei','guan_yu','zhang_fei'], roster:{}, flags:{}, bag:[], gold:137,
        resume:{t:'room',id:'c0_s0_story4'} },
    }],
  }));
  await page.evaluate(save => localStorage.setItem('yjz.saves.v1', save), save);
  const browserSource = () => page.evaluate(() => fetch('/src/main.ts',{cache:'no-store'}).then(r=>r.text()));
  assert.match(await browserSource(), /staleDevCache/);
  dev = true;
  assert.match(await (await fetch(base+'/src/main.ts')).text(), /unit-skill/);
  assert.match(await browserSource(), /staleDevCache/, 'the previous Worker still hides fresh dev source');
  // Chromium can defer automatic update checks for a registration just installed moments ago.
  // Observe ordinary reload first. If the browser throttles the check in this isolated test,
  // request its standard Worker update algorithm (no unregister, storage/cache deletion or bypass).
  await page.reload();
  const explicitUpdateInTest = !devWorkerRequests;
  if (explicitUpdateInTest) {
    await page.evaluate(async () => {
      const registration = await navigator.serviceWorker.getRegistration();
      await registration.update();
    });
  }
  assert.ok(devWorkerRequests > 0, 'the browser fetched the /sw.js dev handoff');
  await page.waitForFunction(async () => (await (await fetch('/src/main.ts?probe='+Date.now(), {cache:'no-store'})).text())
    .includes('unit-skill'), null, { timeout: 20000, polling: 300 });
  // The next ordinary reload after activation reads fresh scripts without changing the save.
  await page.reload();
  await page.locator('#screen [data-go="start"]').waitFor();
  assert.match(await browserSource(), /unit-skill/);
  assert.ok(await page.locator('#screen [data-go="load"]').isEnabled());
  assert.equal(await page.evaluate(() => localStorage.getItem('yjz.saves.v1')), save);
  assert.deepEqual(await page.evaluate(() => caches.keys()), workerCaches);
  console.log('✓ 旧离线 Worker 更新接替后，普通刷新读取当前 5173 脚本；原加密存档逐字节相同、旧缓存不删除。' +
    (explicitUpdateInTest ? '隔离测试显式触发了浏览器标准更新检查。' : '浏览器在普通刷新时自行检查了更新。'));
} finally {
  await browser.close();
  server.closeAllConnections();
  await new Promise(resolve => server.close(resolve));
}
