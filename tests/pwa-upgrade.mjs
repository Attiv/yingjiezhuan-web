// Optional local upgrade regression: MODE_OLD_ASAR=... CHROME=... node tests/pwa-upgrade.mjs
// Serve only packaged game assets on a disposable loopback origin; never open an existing browser profile.
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { readFileSync } from 'node:fs';
import { extname } from 'node:path';
import * as asar from '@electron/asar';
import { chromium } from 'playwright-core';
import { executablePath } from '../tools/browser.mjs';
const archive = process.env.MODE_OLD_ASAR;
if (!archive) throw Error('MODE_OLD_ASAR must name an existing local prior release');
const entries = new Set(asar.listPackage(archive));
const mime = {'.html':'text/html','.js':'text/javascript','.css':'text/css','.json':'application/json','.png':'image/png','.webmanifest':'application/manifest+json','.woff2':'font/woff2','.mp3':'audio/mpeg','.wav':'audio/wav'};
let legacy = true;
const server = createServer((req, res) => {
  try {
    let key = decodeURIComponent(new URL(req.url, 'http://127.0.0.1').pathname);
    if (key === '/') key = '/index.html';
    if (!/^\/[\w/%.+-]+$/.test(key) || key.includes('..')) throw Error();
    if (legacy && !entries.has('/dist' + key)) throw Error();
    const data = legacy ? asar.extractFile(archive, 'dist' + key) : readFileSync(new URL('../dist' + key, import.meta.url));
    res.setHeader('content-type', mime[extname(key)] ?? 'application/octet-stream');
    res.setHeader('cache-control', 'no-cache');
    res.end(data);
  } catch { if (process.env.DEBUG_UPGRADE) console.warn('not found',req.url); res.statusCode = 404; res.end(); }
});
await new Promise(r => server.listen(0, '127.0.0.1', r));
const origin = 'http://127.0.0.1:' + server.address().port;
let browser;
try {
  browser = await chromium.launch({ executablePath, args: ['--no-sandbox','--use-gl=swiftshader','--enable-unsafe-swiftshader'] });
  const page = await browser.newPage();
  page.on('pageerror', e => console.log('pageerror', String(e)));
  page.on('requestfailed', req => { if (req.resourceType()==='document'||req.resourceType()==='script') console.warn('failed',req.resourceType(), req.url(), req.failure()); });
  await page.goto(origin); await page.locator('[data-go=start]').waitFor();
  await page.waitForFunction(() => !!navigator.serviceWorker.controller);
  const before = await page.evaluate(() => caches.keys());
  assert.equal(await page.locator('#mode-picker').count(), 0);
  await page.evaluate(() => { localStorage.setItem('yjz.battle-mode','grid'); localStorage.setItem('yjz.migration-test','synthetic'); });
  legacy = false;
  await page.reload(); await page.click('#screen [data-open-mode]');
  await page.waitForSelector('#mode-picker [data-mode-choice=special][aria-pressed=true]');
  await page.click('#mode-picker [data-mode-choice=normal]');
  console.log('旧缓存首次在线导航成功；只有旧格子设置时映射为特殊，明确选择正常后保存。');
  await page.evaluate(async () => { await (await navigator.serviceWorker.ready).update(); });
  const expected = 'yingjiezhuan-' + readFileSync(new URL('../dist/sw.js',import.meta.url),'utf8').match(/yingjiezhuan-([a-f0-9]{16})/)[1];
  let state;
  const deadline = Date.now() + 90000;
  for (;;) {
    state = await page.evaluate(async ([oldKeys, newKey]) => {
      const keys = await caches.keys(), reg = await navigator.serviceWorker.getRegistration();
      const state = {keys, active:reg.active?.state, installing:reg.installing?.state, waiting:reg.waiting?.state, count:0, current:false};
      if (!keys.includes(newKey)) return state;
      const cache = await caches.open(newKey), res = await cache.match('/index.html');
      state.count = (await cache.keys()).length;
      state.current = !!res && (await res.text()).includes('id="mode-picker"') && !keys.some(k=>oldKeys.includes(k));
      return state;
    }, [before, expected]);
    if (state.current && state.count > 500 && !state.installing && !state.waiting && state.active==='activated') break;
    if (Date.now() >= deadline) throw Error('未完成版本升级: '+JSON.stringify(state));
    await page.waitForTimeout(150);
  }
  // A completed online navigation lets a browser which was still running the old JS adopt the new worker.
  await page.reload(); await page.locator('#screen [data-open-mode]').waitFor();
  await page.context().setOffline(true); const offline = await page.reload();
  if (process.env.DEBUG_UPGRADE) {
    await page.waitForTimeout(3000);
    console.log('offline', offline.status(), await page.evaluate(async () => ({
      url: location.href, body:document.body.innerText.slice(0,400), frame:document.querySelector('#screen')?.outerHTML.slice(0,200), picker: !!document.querySelector('#mode-picker'),
      worker: navigator.serviceWorker.controller?.state, cacheKeys: await caches.keys(), js:[...document.scripts].map(s=>s.src), loaded:performance.getEntriesByType('resource').map(o=>o.name).slice(-10),
      cached: await Promise.all((await caches.keys()).map(async key=>{const c=await caches.open(key);const html=await(await c.match('/index.html'))?.text();return [key,html?.match(/src="[^"]+index-[^"]+/)?.[0]];}))
    })));
  }
  await page.click('#screen [data-open-mode]'); await page.waitForSelector('#mode-picker [data-mode-choice=normal][aria-pressed=true]');
  assert.equal(await page.evaluate(() => localStorage.getItem('yjz.migration-test')),'synthetic');
  console.log('新版缓存、正常模式偏好和同源数据在离线冷重开后保留。');
} finally { if (browser) await browser.close(); server.closeAllConnections(); await new Promise(r=>server.close(r)); }
