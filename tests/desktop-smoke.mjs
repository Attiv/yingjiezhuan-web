// 先 npm run build，再运行 npm run test:desktop；使用临时存档目录。
import assert from 'node:assert/strict';
import { mkdtempSync, readdirSync, realpathSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { _electron } from 'playwright-core';
import executablePath from 'electron';

const root = fileURLToPath(new URL('../', import.meta.url));
const profile = realpathSync(mkdtempSync(join(tmpdir(), 'yjz-desktop-')));
let desktop;
try {
  const packaged = process.argv[2];
  desktop = await _electron.launch({ executablePath: packaged || executablePath,
    args: [`--user-data-dir=${profile}`, ...(packaged ? [] : [root])] });
  assert.equal(await desktop.evaluate(({ app }) => app.getPath('userData')), profile);
  const page = await desktop.firstWindow();
  const errors = [];
  page.on('pageerror', error => errors.push(String(error)));
  await page.waitForSelector('[data-go="start"]');
  assert.deepEqual(await page.evaluate(() => ({
    secure: isSecureContext, crypto: !!crypto.subtle, node: typeof window.require !== 'undefined',
    debug: typeof window.__yjz !== 'undefined',
  })), { secure: true, crypto: true, node: false, debug: false });
  assert.deepEqual(await desktop.evaluate(({ BrowserWindow }) => {
    const prefs = BrowserWindow.getAllWindows()[0].webContents.getLastWebPreferences();
    return { sandbox: prefs.sandbox, isolated: prefs.contextIsolation, node: prefs.nodeIntegration };
  }), { sandbox: true, isolated: true, node: false });
  const paths = [];
  const walk = directory => { for (const entry of readdirSync(directory, { withFileTypes: true })) {
    const path = join(directory, entry.name);
    if (entry.isDirectory()) walk(path);
    else paths.push('/' + relative(join(root, 'dist'), path).split(/[/\\]/).map(encodeURIComponent).join('/'));
  } };
  walk(join(root, 'dist'));
  assert.deepEqual(await page.evaluate(async paths => {
    const failed = [];
    for (let i = 0; i < paths.length; i += 16) await Promise.all(paths.slice(i, i + 16).map(async path => {
      const response = await fetch(path);
      if (!response.ok) failed.push(path);
      else await response.arrayBuffer();
    }));
    return failed;
  }, paths), []);
  assert.deepEqual(await desktop.evaluate(async ({ net }) => Promise.all([
    ['app://game/..%2fpackage.json', 'GET'], ['app://other/index.html', 'GET'], ['app://game/index.html', 'POST'],
  ].map(async ([url, method]) => (await net.fetch(url, { method })).status))), [403, 404, 405]);
  console.log(`PASS ${paths.length} bundled resources, secure crypto context, renderer isolation, and path restrictions`);
  await page.evaluate(() => localStorage.setItem('yjz.anim-speed', '0'));
  await page.reload();
  await page.waitForSelector('[data-go="start"]');
  await page.click('[data-go="start"]');
  for (let i = 0; i < 1000; i++) {
    const room = await page.evaluate(() => {
      if (document.querySelector('.room-controls')) return true;
      const element = document.querySelector('#screen .chapter')
        ?? document.querySelector('#talk:not([hidden]) .ask button:first-child')
        ?? document.querySelector('#talk:not([hidden])');
      element?.click();
      return false;
    });
    if (room) break;
    await page.waitForTimeout(20);
  }
  await page.waitForSelector('.room-controls');
  await page.keyboard.press('s');
  await page.waitForFunction(() => localStorage.getItem('yjz.saves.v1')?.startsWith('YJZENC1:'));
  const save = await page.evaluate(() => localStorage.getItem('yjz.saves.v1'));
  await page.reload();
  await page.waitForSelector('[data-go="start"]');
  assert.equal(await page.evaluate(() => localStorage.getItem('yjz.saves.v1')), save);
  assert.deepEqual(errors, []);
  console.log('PASS campaign opening, encrypted save, and save persistence after reload');
} finally {
  await desktop?.close();
  rmSync(profile, { recursive: true, force: true });
}
