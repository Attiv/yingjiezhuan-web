// 生产构建冒烟：先 npm run build && npm run preview -- --port 5274，再 node tests/prod-smoke.mjs
// 生产包里没有调试钩子，所以这里只用画面上看得见的东西判断。
import assert from 'node:assert/strict';
import { pathToFileURL } from 'node:url';
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';

export async function verifyProduction(page, base = 'http://127.0.0.1:5274') {
const exists = selector => page.evaluate(s => !!document.querySelector(s), selector);
const text = selector => page.evaluate(s => document.querySelector(s)?.textContent ?? '', selector);
// 固定待机姿态；下面比较的是完整游戏实际画布，不读取生产环境的调试对象。
await page.emulateMedia({ reducedMotion: 'reduce' });
await page.goto(`${base}/?seed=3`);
await page.waitForSelector('[data-go="start"]');
const pwa = await page.evaluate(async () => {
  const manifest = await (await fetch('/manifest.webmanifest')).json();
  await navigator.serviceWorker.ready;
  return { display: manifest.display, icons: manifest.icons.map(icon => icon.sizes), hasWorker: !!navigator.serviceWorker.controller };
});
assert.equal(pwa.display, 'standalone', '应用 manifest 应声明独立窗口模式');
assert.ok(pwa.icons.includes('192x192') && pwa.icons.includes('512x512'), '应提供安装所需图标尺寸');
await page.waitForFunction(() => !!navigator.serviceWorker.controller, null, { timeout: 60000 });
// 安装后直接断网，避免在线重载提前填充模块、字体等运行时缓存。
const cachedAssets = await page.evaluate(async () => {
  const keys = await caches.keys();
  const cache = await caches.open(keys.find(key => key.startsWith('yingjiezhuan-')));
  return {
    shell: !!await cache.match('/index.html'),
    title: !!await cache.match('/assets/title.png'),
    music: !!await cache.match('/assets/bgm/title.mp3'),
  };
});
assert.deepEqual(cachedAssets, { shell: true, title: true, music: true }, '离线缓存应包含应用壳、游戏图像和音乐');
await page.context().setOffline(true);
await page.reload();
await page.waitForSelector('[data-go="start"]');
assert.match(await text('#screen h1'), /三国志英杰传/);
// 主流程按原版繁体断言；默认简体与切换另由 e2e 覆盖。
await page.evaluate(() => localStorage.setItem('yjz.script', 'hant'));
await page.reload();
await page.waitForSelector('[data-go="start"]');
assert.equal(await page.evaluate(() => typeof window.__yjz), 'undefined', '生产包不应带调试钩子');
assert.match(await text('#screen h1'), /三國志英傑傳/);
const verifyPassives = process.env.REQUIRE_PASSIVE_SKILLS === '1';
if (verifyPassives) {
  await page.click('#screen [data-open-mode]');
  await page.click('#mode-picker [data-mode-choice="special"]');
}


await page.click('[data-go="start"]');
await page.waitForSelector('#screen .title-card', { state: 'hidden' });
// 点完自动开场，停在原版自由交谈房间。
for (let i = 0; i < 5000; i++) {
  if (await exists('#screen .chapter')) { await page.click('#screen'); continue; }
  if (await exists('.room-controls')) break;
  if (await exists('#talk .ask')) { await page.click('#talk .ask button:first-child'); continue; }
  if (await exists('#talk:not([hidden])')) { await page.click('#talk'); continue; }
  await page.waitForTimeout(20);
}
await page.waitForSelector('.room-controls');
assert.equal(await page.evaluate(() => document.querySelectorAll('.actor').length), 10, '自由房间保留原始十名人物');
await page.click('.actor[data-who="1"]');
await page.waitForSelector('#talk .ask');
assert.match(await text('#talk'), /準備好了嗎？/);
await page.click('#talk .ask button:last-child');
await page.waitForSelector('.room-controls');
await page.click('.actor[data-who="374"]');
await page.waitForSelector('[data-go="camp-go"]');
assert.match(await text('#screen .card'), /汜水關之戰 — 出兵準備/);
assert.match(await text('#screen .card'), /軍資 500 金/); // 曹操在序章拨的那 500
await page.click('[data-buy="30"]'); // 买一袋豆（原版 100 金），看看商店与军资
assert.match(await text('#screen .card'), /軍資 400 金/);
if (verifyPassives) {
  await page.click('[data-go="skill-books"]');
  assert.equal(await page.locator('#skill-books [data-book]').count(), 15);
  await page.click('[data-skill-tab="guide"]');
  assert.match(await text('#skill-books [data-book="critical"]'), /15%/);
  assert.match(await text('#skill-books [data-book="breakthrough"]'), /地形/);
  assert.equal(await page.locator('#skill-books [data-skill-action]').count(), 0);
  await page.click('[data-skill-tab="buy"]');
  await page.click('[data-key="march"][data-skill-action="buy"]');
  await page.click('[data-skill-tab="learn"]');
  await page.selectOption('#skill-learner', 'guan_yu');
  await page.click('[data-key="march"][data-skill-action="learn"]');
  assert.match(await text('#skill-books-status'), /[关關]羽已研[习習]/);
  await page.keyboard.press('Escape');
  // Native dialog closes immediately; camp re-renders its gold in the queued close event.
  await page.waitForFunction(() => /軍資 140 金/.test(document.querySelector('#screen .card')?.textContent ?? ''));
}

await page.click('[data-go="camp-go"]');
await page.waitForSelector('.room-controls');
await page.click('.actor[data-who="1"]');
await page.waitForSelector('#talk .ask');
await page.click('#talk .ask button:first-child');
await page.waitForSelector('#talk:not([hidden])');
assert.match(await text('#talk'), /出征！/);
await page.click('#talk');

await page.waitForSelector('[data-go="deploy"]');
assert.match(await text('#screen .card'), /汜水關之戰/);
await page.click('[data-go="deploy"]');
await page.waitForSelector('[data-go="battle"]');
assert.match(await text('#screen .card'), /部隊配置/);
await page.click('[data-go="auto"]'); // 按原版出兵位摆好
await page.click('[data-go="battle"]');
// 开场插剧要点几下
for (let i = 0; i < 300; i++) {
  if (await exists('#talk .ask')) { await page.click('#talk .ask button:first-child'); continue; }
  if (await exists('#talk:not([hidden])')) { await page.click('#talk'); continue; }
  if ((await text('#log')).includes('目标')) break;
  await page.waitForTimeout(20);
}
assert.match(await text('#turn'), /第1回合/);
assert.match(await text('#log'), /目标：一、殲滅華雄/);
assert.equal(await page.evaluate(() => navigator.onLine), false, '剧情、营地、部署和战场均应在离线时加载');
await page.context().setOffline(false);
console.log('✓ 离线重载后从标题进入剧情、营地、部署与第一回合');
if (verifyPassives) {
  // Reach the officer using only mouse movement on the real canvas; production exposes no game-state hook.
  const box = await page.locator('#map canvas').boundingBox();
  assert.ok(box);
  let found = false;
  for (const x of [.50, .58, .42, .65, .34, .72, .25]) {
    for (const y of [.45, .53, .61, .37, .69, .29, .77]) {
      await page.mouse.move(box.x + box.width * x, box.y + box.height * y);
      if ((await text('#unit h2')).includes('關羽')) { found = true; break; }
    }
    if (found) break;
  }
  assert.ok(found, 'first battle should show Guan Yu');
  assert.match(await text('#unit .unit-skill-actions'), /反[击擊][连連][击擊].*疾行/s);
  await page.click('#unit [data-unit-skill="march"]');
  assert.match(await text('#unit-skill-name'), /疾行/);
  assert.match(await text('#unit-skill-description'), /移[动動]力 \+1/);
  await page.keyboard.press('Escape');
  await page.click('#skill-guide-toggle');
  assert.equal(await page.locator('#skill-books [data-book]').count(), 15);
  assert.equal(await page.locator('#skill-books [data-skill-action]').count(), 0);
  await page.keyboard.press('Escape');
  console.log('生产技能书：15 项说明、真实买书扣军资、关羽研习、出战显示天赋及已学技能');
}

await page.waitForFunction(() => localStorage.getItem('yjz.autosave.v1')?.startsWith('YJZENC1:'));
const autoStart = await page.evaluate(() => localStorage.getItem('yjz.autosave.v1'));
assert.ok(autoStart?.startsWith('YJZENC1:'), '生产版自动档应以 AES-GCM 密文保存');

// 用汜水关真正可操作的系统菜单来回切，比较同一场面的实际屏幕像素（没有 __yjz、没重载）。
const pictures = process.env.MODE_SHOTS;
if (pictures) mkdirSync(pictures, { recursive: true });
const selectMode = async (mode, shot) => {
  await page.click('#sys [data-open-mode]');
  await page.click(`#mode-picker [data-mode-choice="${mode}"]`);
  await page.waitForSelector('#mode-picker', { state: 'hidden' });
  await page.locator('#turn').hover(); // 不把指针停在地图左上角的卷屏热区。
  await page.evaluate(() => new Promise(done => requestAnimationFrame(() => requestAnimationFrame(done))));
  assert.equal(await text('#turn'), originalTurn, '原战场回合不变');
  assert.equal(await page.evaluate(() => localStorage.getItem('yjz.autosave.v1')), autoStart, '没有重开或重写自动档');
  return await page.locator('#map canvas').screenshot(pictures ? { path: join(pictures, shot + '.png') } : {});
};
const originalTurn = await text('#turn');
const normal = await selectMode('normal', 'normal'), special = await selectMode('special', 'special');
await page.click('#sys .more-toggle');
assert.equal(await page.locator('#battle-unit-size').inputValue(), '1.2');
await page.selectOption('#battle-unit-size', '1.35');
await page.getByRole('button', { name: /关[闭閉]更多[选選][项項]/ }).click();
await page.locator('#turn').hover();
await page.evaluate(() => new Promise(done => requestAnimationFrame(() => requestAnimationFrame(done))));
const enlarged = await page.locator('#map canvas').screenshot(pictures ? { path: join(pictures, 'special-135.png') } : {});
assert.ok(!enlarged.equals(special), '正式包 135% 要真正改变同一特殊战场的像素');
assert.equal(await text('#turn'), originalTurn);
assert.equal(await page.evaluate(() => localStorage.getItem('yjz.special-unit-scale')), '1.35');
const restored = await selectMode('normal', 'normal-restored');
const diff = await page.evaluate(async (images) => {
  const [a,b,c] = await Promise.all(images.map(async (image) => {
    const img = await createImageBitmap(await (await fetch('data:image/png;base64,' + image)).blob());
    const ctx = new OffscreenCanvas(img.width,img.height).getContext('2d');
    ctx.drawImage(img, 0, 0);
    return new Uint32Array(ctx.getImageData(0,0,img.width,img.height).data.buffer);
  }));
  return [b,c].map(frame => a.reduce((num,p,i) => num + (p !== frame[i]),0));
}, [normal,special,restored].map(img=>img.toString('base64')));
if (process.env.REQUIRE_LOCAL_CAOCAO) assert.ok(diff[0] > 300, '本机人物包必须改变实际地图像素，不只是改菜单');
assert.equal(diff[1], 0, '切回正常即逐像素复原，不能残留曹操传造型或脚标');
console.log('汜水关实画正常 → 特殊 → 正常：', diff[0], '像素变化，切回后', diff[1], '像素差异');

// 结束回合：先确认（还有部队没行动），敌军行动完进入第 2 回合
await page.click('#sys button:has-text("回合结束")');
if (await exists('#talk .ask')) await page.click('#talk .ask button:first-child');
await page.waitForFunction((previous) => {
  const current = localStorage.getItem('yjz.autosave.v1');
  return document.getElementById('turn').textContent.includes('第2回合') && current?.startsWith('YJZENC1:') && current !== previous;
}, autoStart, { timeout: 90000 });
const autoNext = await page.evaluate(() => localStorage.getItem('yjz.autosave.v1'));
assert.ok(autoNext?.startsWith('YJZENC1:'), '新回合自动档应继续以密文保存');
assert.notEqual(autoNext, autoStart, '新回合应更新随机向量和密文');
await page.screenshot({ path: process.env.PROD_SHOT ?? new URL('../docs/screenshots/13-production-build.png', import.meta.url).pathname });

// 生产包里 21 个音效都在（运行时不依赖开发态调试对象）
const keys = ['cursor', 'confirm', 'cancel', 'error', 'step', 'hit', 'hit_heavy', 'arrow', 'fire', 'water', 'rock',
  'heal', 'morale_up', 'morale_down', 'confuse', 'levelup', 'retreat', 'treasure', 'phase', 'victory', 'defeat'];
const codes = await page.evaluate(async (ks) => Promise.all(ks.map(async (k) => (await fetch(`/assets/sfx/${k}.wav`)).status)), keys);
assert.deepEqual([...new Set(codes)], [200], '21 个音效都在生产包里');

// 四张章节行军图也都在
const maps = await page.evaluate(async () => Promise.all(['000', '001', '002', '003']
  .map(async (n) => (await fetch(`/assets/maps/campaign/${n}.png`)).status)));
assert.deepEqual([...new Set(maps)], [200], '4 张行军图都在生产包里');

// 10 首原版 BGM 也都在（战斗曲 / 敌将曲 / 单挑曲都靠它们）
const bgm = await page.evaluate(async (ks) => Promise.all(ks.map(async (k) => (await fetch(`/assets/bgm/${k}.mp3`)).status)),
  ['title', 'peace', 'camp', 'battle', 'boss', 'enemy', 'tension', 'sad', 'defeat', 'ending']);
assert.deepEqual([...new Set(bgm)], [200], '10 首 BGM 都在生产包里');

// 剧情舞台用的宫殿图与野外地平：23 + 5 张，一张不缺
const story = await page.evaluate(async () => {
  const files = [...Array(23)].map((_, i) => `pmap-${String(i).padStart(3, '0')}.png`)
    .concat([...Array(5)].map((_, i) => `field-${String(i).padStart(2, '0')}.png`));
  return Promise.all(files.map(async (f) => (await fetch(`/assets/story/${f}`)).status));
});
assert.deepEqual([...new Set(story)], [200], '28 张剧情场景图都在生产包里');

return '生产构建冒烟通过：标题 → 序章动作 → 自由交谈 → 商店购买并返回 → 关羽确认出征 → 汜水關之戰 → 第 2 回合；' +
  '独立自动档从第 1 回合更新至第 2 回合；21 个音效、10 首 BGM、4 张行军图与 28 张剧情场景图可加载';
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const { open } = await import('../tools/browser.mjs');
  const base = process.env.BASE ?? 'http://127.0.0.1:5274';
  const { browser, page, errors } = await open(base);
  try {
    console.log(await verifyProduction(page, base));
    assert.deepEqual(errors, []);
  } finally { await browser.close(); }
}
