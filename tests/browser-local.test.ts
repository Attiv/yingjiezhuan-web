import { expect, it } from 'vitest';
import { chromium } from 'playwright-core';
import { level } from '../src/data/game';

// 和有界面的 Chrome 共用同一套操作、断言及发布版导出流程，见 docs/campaign-regression.md。
it.runIf(import.meta.env.VITE_LOCAL_SMOKE === 'yes')('发布版战中档跨版本实战、刷新读档和后期定点回归', async () => {
  const browser = await chromium.launch({ channel: 'chrome', headless: true, chromiumSandbox: true });
  try {
    const page = await browser.newPage({ serviceWorkers: 'block' });
    const errors: string[] = [];
    const maps = new Set<string>();
    page.on('pageerror', err => errors.push(err.message));
    page.on('response', r => { if (r.ok()) maps.add(new URL(r.url()).pathname); });
    const base = import.meta.env.VITE_SMOKE_URL ?? 'http://127.0.0.1:41389/';
    await page.goto(new URL('/tests/browser-local.html', base).href);
    const result = page.locator('#results[data-status]');
    await result.waitFor({ timeout: 210000 });
    const details = await result.innerText();
    expect(await result.getAttribute('data-status'), details).toBe('pass');
    expect(errors).toEqual([]);
    for (const id of ['c0_s0_b5', 'c4_s1_b3', 'c4_s1_b3_f38', 'c4_s1_b7', 'c4_s0_b5'])
      expect(maps.has('/assets/' + level(id)!.map), id).toBe(true);
  } finally { await browser.close(); }
}, 225000);
