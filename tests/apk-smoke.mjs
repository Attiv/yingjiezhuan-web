// 专用模拟器先安装并启动调试 APK，关闭 Wi-Fi／移动数据，再运行本脚本。
// ANDROID_SERIAL=emulator-5554 node tests/apk-smoke.mjs
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readdirSync } from 'node:fs';
import { join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { setTimeout as delay } from 'node:timers/promises';

const serial = process.env.ANDROID_SERIAL;
assert.ok(serial?.startsWith('emulator-'), 'Use a dedicated Android emulator and set ANDROID_SERIAL.');
const adb = (...args) => execFileSync('adb', ['-s', serial, ...args], { encoding: 'utf8' }).trim();
assert.equal(adb('shell', 'settings', 'get', 'global', 'wifi_on'), '0', 'Disable emulator Wi-Fi first.');
assert.equal(adb('shell', 'settings', 'get', 'global', 'mobile_data'), '0', 'Disable emulator mobile data first.');
let pid = '';
for (let i = 0; i < 50 && !pid; i++) {
  try { pid = adb('shell', 'pidof', 'dev.vitta.yingjiezhuan.debug'); }
  catch { await delay(200); }
}
assert.match(pid, /^\d+$/);
adb('forward', 'tcp:9223', `localabstract:webview_devtools_remote_${pid}`);
const targets = await (await fetch('http://127.0.0.1:9223/json/list')).json();
const target = targets.find(page => page.url.startsWith('https://appassets.androidplatform.net/'));
assert.ok(target, 'The offline game WebView must be open.');
const socket = new WebSocket(target.webSocketDebuggerUrl);
await new Promise((resolve, reject) => {
  socket.addEventListener('open', resolve, { once: true });
  socket.addEventListener('error', reject, { once: true });
});
let nextId = 0;
const pending = new Map();
socket.addEventListener('message', event => {
  const message = JSON.parse(event.data), entry = pending.get(message.id);
  if (!entry) return;
  pending.delete(message.id);
  clearTimeout(entry.timer);
  if (message.error) entry.reject(new Error(JSON.stringify(message.error)));
  else entry.resolve(message.result);
});
const send = (method, params = {}) => new Promise((resolve, reject) => {
  const id = ++nextId;
  const timer = setTimeout(() => { pending.delete(id); reject(new Error(`Timed out: ${method}`)); }, 20000);
  pending.set(id, { resolve, reject, timer });
  socket.send(JSON.stringify({ id, method, params }));
});
const evaluate = async (fn, value) => {
  const result = await send('Runtime.evaluate', { expression: `(${fn.toString()})(${JSON.stringify(value) ?? ''})`, awaitPromise: true, returnByValue: true });
  if (result.exceptionDetails) throw new Error(JSON.stringify(result.exceptionDetails));
  return result.result.value;
};
const wait = async fn => {
  for (let i = 0; i < 300; i++) { if (await evaluate(fn)) return; await delay(100); }
  throw new Error(`WebView condition timed out: ${fn}`);
};
const tap = async (selector, hold = 0) => {
  const point = await evaluate(s => {
    const element = document.querySelector(s);
    if (!element?.getClientRects().length) return null;
    element.scrollIntoView({ block: 'nearest' });
    const r = element.getBoundingClientRect();
    return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
  }, selector);
  if (!point) return;
  await send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [point] });
  if (hold) await delay(hold);
  await send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
};
try {
  const capabilities = await evaluate(() => ({ secure: isSecureContext, crypto: !!crypto.subtle, files: !!window.AndroidFiles }));
  assert.deepEqual(capabilities, { secure: true, crypto: true, files: true });
  const tokenSize = await evaluate(async () => {
    const image = new Image();
    image.src = '/assets/tokens.png';
    await image.decode();
    return [image.naturalWidth, image.naturalHeight];
  });
  assert.ok(Math.max(...tokenSize) <= 4096, `Battlefield sprites exceed a 4096 px GPU texture limit: ${tokenSize.join('×')}`);
  const dist = fileURLToPath(new URL('../dist/', import.meta.url));
  const files = [];
  const walk = path => { for (const entry of readdirSync(path, { withFileTypes: true })) {
    const full = join(path, entry.name);
    if (entry.isDirectory()) walk(full); else files.push('/' + relative(dist, full).split('/').map(encodeURIComponent).join('/'));
  } };
  walk(dist);
  const missing = await evaluate(async paths => {
    const failed = [];
    for (let i = 0; i < paths.length; i += 16) await Promise.all(paths.slice(i, i + 16).map(async path => {
      try { const response = await fetch(path); if (!response.ok) failed.push(path); else await response.arrayBuffer(); }
      catch { failed.push(path); }
    }));
    return failed;
  }, files);
  assert.deepEqual(missing, [], 'Every bundled resource must load without a network.');
  console.log(`✓ ${files.length} bundled resources loaded with Wi-Fi and mobile data disabled`);
  await evaluate(() => { localStorage.setItem('yjz.anim-speed', '0'); });
  await send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] });
  await send('Page.reload');
  await wait(() => !!document.querySelector('[data-go="start"]'));
  await tap('[data-go="support"]');
  await wait(() => document.querySelector('#support').open);
  await tap('#support-intro', 750);
  const press = await evaluate(() => {
    const text = document.querySelector('#support-intro');
    return {
      selection: getComputedStyle(text).userSelect,
      selected: String(getSelection()),
      contextMenuCanceled: !text.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true })),
    };
  });
  assert.deepEqual(press, { selection: 'none', selected: '', contextMenuCanceled: true });
  await tap('#support form button');
  await tap('[data-go="start"]');
  let battle = false;
  const battleDeadline = Date.now() + 300_000;
  while (Date.now() < battleDeadline) {
    const next = await evaluate(() => {
      const visible = selector => { const e = document.querySelector(selector); return e && e.getClientRects().length ? selector : null; };
      if (document.querySelector('#screen').hidden && document.querySelector('#talk').hidden && document.querySelector('#sys button:not([data-sfx]):not(:disabled)')) return 'battle';
      return ['#screen .chapter', '#talk .ask button:first-child', '#talk:not([hidden])', '[data-go="camp-go"]', '[data-go="deploy"]', '[data-go="battle"]:enabled', '[data-go="auto"]', '.actor[data-who="1"]'].map(visible).find(Boolean);
    });
    if (next === 'battle') { battle = true; break; }
    if (next) await tap(next);
    await delay(70);
  }
  assert.ok(battle, 'The bundled campaign must reach its first playable battle.');
  await wait(() => localStorage.getItem('yjz.autosave.v1')?.startsWith('YJZENC1:'));
  await tap('#touch-system');
  await evaluate(() => [...document.querySelectorAll('#sys button')].find(button => /^存[档檔]$/.test(button.textContent)).click());
  await wait(() => !!document.querySelector('[data-slot="0"][data-act="write"]'));
  await tap('[data-slot="0"][data-act="write"]');
  await wait(() => document.querySelector('#save-list').hidden);
  assert.ok(await evaluate(() => localStorage.getItem('yjz.saves.v1')?.startsWith('YJZENC1:')));
  console.log('✓ Offline campaign start, playable battle, and encrypted automatic/manual saves');
  assert.equal(await evaluate(async () => (await navigator.serviceWorker.getRegistrations()).length), 0, 'APK uses packaged assets directly.');
} finally {
  socket.close();
  adb('forward', '--remove', 'tcp:9223');
}
