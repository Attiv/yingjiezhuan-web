
// BASE=http://127.0.0.1:5350 CHROME=... node tests/battle-viewport-options.mjs
import assert from 'node:assert/strict';
import { open } from '../tools/browser.mjs';
import { boardPoint } from './board-point.mjs';

const base = process.env.BASE ?? 'http://127.0.0.1:5350';
const { browser, page, errors } = await open(base + '/?fast');
const views = [[1440, 900], [2400, 760], [3440, 1000], [800, 600], [800, 1050]];
const frame = p => p.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
const menu = p => p.locator('#menu:not([hidden])');
async function selectMode(p, where, m) {
  if (where === '#sys' && await p.locator('#touch-system').isVisible()) await p.click('#touch-system');
  await p.click(where + ' [data-open-mode]');
  await p.click('#mode-picker [data-mode-choice="' + m + '"]');
  await p.locator('#mode-picker').waitFor({ state: 'hidden' });
}
async function more(p, where, choices) {
  if (where === '#sys' && await p.locator('#touch-system').isVisible()) await p.click('#touch-system');
  await p.click(where === '#sys' ? '#sys .more-toggle' : '#screen [data-go=more]');
  for (const [id, value] of Object.entries(choices)) await p.selectOption('#battle-' + id, value);
  await p.getByRole('button', { name: '关闭更多选项' }).click();
}
async function start(p) {
  await selectMode(p, '#screen', 'special');
  await p.click('[data-go=start]'); await p.waitForSelector('.room-controls');
  await p.click('.actor[data-who="1"]'); await p.click('#talk .ask button:first-child');
  await p.click('[data-go=deploy]'); await p.click('[data-go=auto]'); await p.click('[data-go=battle]');
  await p.waitForFunction(() => window.__yjz?.mode === 'idle' && document.querySelector('#screen').hidden);
}
const ui = p => p.evaluate(() => {
  const q = id => document.querySelector(id)?.getBoundingClientRect().toJSON();
  const { scene } = window.__yjz;
  const cv = document.querySelector('#map canvas'), cam = scene.cameras.main;
  return {
    stage: q('#stage'), map: q('#map'), cv: q('#map canvas'), side: q('#side'),
    card: q('#screen .title-card'), menu: q('#menu:not([hidden])'),
    view: [cam.width, cam.height], buffer: [cv.width, cv.height],
    look: [cam.scrollX, cam.scrollY], world: scene.b ? [scene.b.w * 96, scene.b.h * 96] : null,
    portrait: document.body.classList.contains('portrait-battle'), touch: document.body.classList.contains('touch'),
    canvasBg: getComputedStyle(cv.parentElement).backgroundImage,
    buttons: [...document.querySelectorAll('#screen .title-card button')].map(e => ({ rect: e.getBoundingClientRect().toJSON(), clip: e.scrollWidth - e.clientWidth })),
  };
});
function assertViewport(data, width, height, title = false) {
  const { stage, map, cv, side, view, buffer, touch, buttons, card } = data;
  assert.ok(Math.abs(stage.width - width) < .65, JSON.stringify(data));
  if (!touch) assert.ok(Math.abs(stage.height - height) < .65, JSON.stringify(data));
  assert.ok(Math.abs(cv.width - map.width) < .65 && Math.abs(cv.height - map.height) < .65);
  assert.deepEqual(view, buffer);
  assert.ok(Math.abs(cv.width / view[0] - cv.height / view[1]) < .0007, 'pixel-aspect unchanged');
  assert.match(data.canvasBg, /blue\.png/);
  assert.ok(side.width > 0 && side.height > 0 && side.left >= -1 && side.right <= width + 1);
  if (title) for (const { rect, clip } of buttons) {
    assert.ok(clip <= 1 && rect.left >= card.left && rect.right <= card.right && rect.top >= card.top && rect.bottom <= card.bottom);
  }
}
const hpPositions = (p, slots) => p.evaluate(async slots => {
  const { scene, b } = window.__yjz;
  const { maxHp } = await import('/src/rules/core.ts');
  const { HP_RIM, meterCapacity } = await import('/src/battle-meter.ts');
  const g = scene.children.getByName('board-officer-marks');
  const fills = [];
  function record() {
    const q = g.commandBuffer;
    for (let i = 0; i < q.length;) {
      assertStyle(q[i++] === 7);
      const [color, alpha, rect, x, y, w, h] = q.slice(i, i += 7);
      assertStyle(rect === 3, 'no diamond/triangle commands on the board');
      fills.push({ color, alpha, x, y, w, h });
    }
  }
  function assertStyle(x,message = 'expected Phaser graphics command'){ if(!x) throw Error(message); }
  record();
  return slots.map(slot => {
    const u = b.units.find(u => u.slot === slot), token = scene.tokens.get(slot);
    const x = token.x, y = token.y;
    const color = slot >= 15 ? 0x79c6ff : u.mode === 7 ? 0xff7078 : 0x74d99a;
    const i = fills.findIndex(q => q.color === color);
    const track = fills.slice(0,i).findLast(rect => rect.color === HP_RIM), bar = fills[i];
    const idle = token.texture.key.startsWith('actor:caocao/')
      ? token.texture.get(Math.floor(Number(token.frame.name) / 8) * 8) : token.frame;
    const cv = document.createElement('canvas'); cv.width = idle.cutWidth; cv.height = idle.cutHeight;
    const c = cv.getContext('2d');
    c.drawImage(idle.source.image, idle.cutX, idle.cutY, idle.cutWidth, idle.cutHeight, 0, 0, cv.width, cv.height);
    const data = c.getImageData(0, 0, cv.width, cv.height).data;
    const opaque = [];
    for (let j = 3; j < data.length; j += 4) if (data[j] >= 128) opaque.push(((j - 3) / 4) % cv.width);
    const first = Math.min(...opaque), last = Math.max(...opaque);
    const silhouette = Math.round((last - first + 1) * token.scaleX);
    const opaqueCenter = (first + last + 1) / 2;
    const estimatedCenter = x + ((token.flipX ? cv.width - opaqueCenter : opaqueCenter) - token.displayOriginX) * token.scaleX;
    return { x, y, track, bar, silhouette, capacity: meterCapacity(silhouette), estimatedCenter, hp: scene.hpOf(slot), total: maxHp(u.cls, u.level), on: token.visible };
  });
}, slots);
const getSlots = p => p.evaluate(() => {
  const { b } = window.__yjz;
  return [b.units.find(u => u.slot === 0).slot, b.units.find(u => u.slot === 1).slot, b.units.find(u => u.slot === 15).slot];
});
try {
  await page.locator('#screen [data-go=more]').waitFor();
  for (const [width, height] of views) {
    await page.setViewportSize({ width, height }); await frame(page);
    assertViewport(await ui(page), width, height, true);
  }
  await page.setViewportSize({ width: 1440, height: 900 });
  await more(page, '#screen', {});
  assert.deepEqual(await page.locator('#battle-attack-rate').inputValue(), '1');
  assert.deepEqual(await page.locator('#battle-hp-placement').inputValue(), 'below');
  await start(page);
  const content = await page.evaluate(() => JSON.stringify(window.__yjz.b));
  const originalView = (await ui(page)).view[0];
  for (const [width, height] of views) {
    await page.setViewportSize({ width, height }); await frame(page);
    const d = await ui(page);
    assertViewport(d, width, height);
    assert.ok(d.view[0] <= d.world[0] && d.view[1] <= d.world[1], 'render extent must not extend past loaded map');
    if (width >= 2400) assert.ok(d.view[0] > originalView * 1.5 && d.view[0] === d.world[0], 'ultrawide shows the whole real map horizontally and never shows empty world');
    if (height > width) assert.ok(d.portrait, 'portrait desktop uses a stacked map');
    assert.equal(await page.evaluate(() => JSON.stringify(window.__yjz.b)), content);
  }
  await page.setViewportSize({ width: 1440, height: 900 });
  const g = await page.evaluate(() => window.__yjz.b.units.find(u => u.key === 'guan_yu' && u.on));
  const cell = await boardPoint(page, g.x, g.y);
  await page.mouse.move(cell.x-1, cell.y-1); await page.mouse.move(cell.x, cell.y);
  await page.waitForFunction(() => /关羽|關羽/.test(document.querySelector('#unit h2')?.textContent ?? ''));
  await page.mouse.click(cell.x, cell.y);
  await page.mouse.click(cell.x, cell.y);
  await menu(page).waitFor();
  await page.setViewportSize({ width: 800, height: 600 }); await frame(page);
  const boxes = await ui(page);
  assert.ok(boxes.menu.left >= boxes.map.left && boxes.menu.right <= boxes.map.right + 1
     && boxes.menu.bottom <= boxes.map.bottom + 1);
  await page.keyboard.press('Escape'); await page.keyboard.press('Escape');
  console.log('✓ title, rendered world and menu fit 1440×900, 2400×760, 3440×1000, 800×600, 800×1050; real map expands, hover and click stay aligned');

  await page.setViewportSize({ width: 1440, height: 900 });
  const slots = await getSlots(page);
  await page.evaluate(async slots => {
    const { b, scene } = window.__yjz, core = await import('/src/rules/core.ts');
    const xy = [[5, 4], [7, 5], [6, 4]];
    for (const u of b.units) {
      const idx = slots.indexOf(u.slot); u.on = idx >= 0;
      if (idx >= 0) {
        [u.x, u.y] = xy[idx]; u.hp = Math.round(core.maxHp(u.cls, u.level) * (idx === 0 ? 1 : idx === 1 ? .72 : .50));
        if (idx === 1) u.mode = 6;
      }
    }
    await scene.setBattle(b);
    await scene.focus(6, 4, true);
  }, slots);
  await frame(page);
  const below = await hpPositions(page, slots);
  assert.deepEqual(below.map(u => u.bar?.color), [0xff7078, 0x74d99a, 0x79c6ff]);
  for (const u of below) {
    assert.ok(u.track?.y > u.y);
    assert.equal(u.track?.w, u.silhouette);
    assert.ok(Math.abs(u.track.x + u.track.w / 2 - u.estimatedCenter) < .6);
    assert.equal(u.bar?.w, Math.round(u.capacity * u.hp / u.total));
  }
  let last;
  for (const size of ['1','1.2','1.35']) {
    await more(page, '#sys', { 'hp-placement': 'above', 'unit-size': size }); await frame(page);
    const above = await hpPositions(page, slots);
    assert.ok(above.every(u => u.track?.y < u.y && u.track?.w === u.silhouette
      && Math.abs(u.track.x + u.track.w / 2 - u.estimatedCenter) < .6
      && u.bar.w === Math.round(u.capacity * u.hp / u.total)), JSON.stringify(above));
    if (last) assert.ok(above.every((u,i) => u.track.y < last[i].track.y && u.track.w > last[i].track.w));
    last=above;
  }
  const edge = await page.evaluate(async slots => {
    const { b, scene } = window.__yjz;
    const u = b.units.find(u => u.slot === slots[0]);
    const [x, y] = [u.x, u.y];
    Object.assign(u,{x:0,y:0}); scene.sync(); scene.panTo(0,0); scene.drawOfficerMarks();
    const commands = scene.children.getByName('board-officer-marks').commandBuffer;
    const start = commands.indexOf(0x0b1525);
    const top = commands[start+4], left = commands[start+3];
    Object.assign(u,{x,y}); scene.sync(); await scene.focus(6,4,true);
    const safe = Math.ceil(8 / scene.game.scale.zoom + 2);
    return { top, left, safe };
  }, slots);
  assert.ok(edge.top >= edge.safe && edge.top < 48 && edge.left >= edge.safe, JSON.stringify(edge));
  const snap = await page.evaluate(async slots => {
    const { b, scene } = window.__yjz;
    const d = b.units.find(u => u.slot === slots[2]), a = b.units.find(u => u.slot === slots[0]);
    scene.setAnimSpeed(0);
    const tags = () => scene.children.getByName('board-officer-marks').commandBuffer.length;
    const base = scene.hpOf(d.slot);
    const states = { base, start: tags() };
    await scene.play({t: 'block', a: a.slot, d: d.slot, counter: false});
    states.block = scene.hpOf(d.slot);
    await scene.play({t: 'hit', a: a.slot, d: d.slot, counter: true, dmg: 70, morale: 0});
    states.hit = scene.hpOf(d.slot);
    await scene.play({t: 'recover', slot: d.slot, hp: 18, morale: 0});
    states.heal = scene.hpOf(d.slot);
    await scene.play({t: 'retreat', slot: d.slot}); scene.drawOfficerMarks();
    states.hidden = tags();
    await scene.play({t: 'spawn', slots: [d.slot]}); scene.drawOfficerMarks();
    states.appeared = tags(); states.restored = scene.hpOf(d.slot);
    return states;
  }, slots);
  assert.equal(snap.block, snap.base);
  assert.equal(snap.hit, snap.base - 70);
  assert.equal(snap.heal, snap.base - 52);
  assert.ok(snap.hidden < snap.start && snap.appeared === snap.start);
  assert.equal(snap.restored, snap.base);
  console.log('✓ red/green/blue true HP bar: below and above at 100/120/135%, attack/blocked/heal/retreat/reinforcement updates');

  const times = [];
  for (const rate of ['1','1.5','2']) {
    await more(page, '#sys', { 'attack-rate': rate });
    const result = await page.evaluate(async slots => {
      const { b, scene } = window.__yjz;
      const a = b.units.find(u => u.slot === slots[0]), d = b.units.find(u => u.slot === slots[2]);
      scene.setAnimSpeed(1); scene.sync();
      const speed = [], samples = [], logical = JSON.stringify(b);
      const record = () => {
        const obj = scene.children.getByName('grid-actor:' + a.slot);
        if (obj) { speed.push(obj.anims.timeScale); samples.push(obj.anims.getFrameName()); }
      };
      const before = scene.hpOf(d.slot), begin = performance.now();
      let impact;
      scene.events.on('postupdate', record);
      await scene.play({t: 'hit', a: a.slot, d: d.slot, counter: false, dmg: 50, morale: 0},
        () => { impact = performance.now() - begin; });
      scene.events.off('postupdate', record);
      return { impact, elapsed: performance.now() - begin, hp: scene.hpOf(d.slot), before, rate: [...new Set(speed)],
        frames: new Set(samples).size, invariant: logical === JSON.stringify(b) };
    }, slots);
    assert.deepEqual(result.rate, [Number(rate)]);
    assert.ok(result.frames >= 3 && result.hp === result.before - 50 && result.invariant);
    times.push(result.elapsed);
  }
  assert.ok(times[1] < times[0] * .83 && times[2] < times[1] * .87, JSON.stringify(times));
  const flight = await page.evaluate(async slots => {
    const { b, scene } = window.__yjz;
    const a = b.units.find(u => u.slot === slots[0]), d = b.units.find(u => u.slot === slots[2]);
    const original = a.cls;
    a.cls = 3; scene.sync(); scene.setAnimSpeed(1); scene.setBattleAttackRate(2);
    const before = scene.hpOf(d.slot);
    let changed = false, arrow = false, impact = 0;
    const rates = new Set();
    const sample = () => {
      const actor = scene.children.getByName('grid-actor:' + a.slot);
      if (!actor) return;
      rates.add(actor.anims.timeScale);
      if (scene.children.getByName('grid-flight:arrow')?.visible) arrow = true;
      if (!changed) { changed = true; scene.setBattleAttackRate(1); }
    };
    scene.events.on('postupdate', sample);
    await scene.play({t:'block', a:a.slot, d:d.slot, counter:true}, () => impact++);
    scene.events.off('postupdate', sample);
    const still = scene.hpOf(d.slot);
    a.cls = original; scene.sync();
    scene.setAnimSpeed(0);
    const start = performance.now();
    await scene.play({t:'hit', a:a.slot, d:d.slot, dmg:21, morale:0, counter:false}, () => impact++);
    const reduced = scene.hpOf(d.slot);
    scene.setAnimSpeed(1); scene.setBattleAttackRate(2); scene.sync();
    return { arrow, changed, rates:[...rates], impact, before, still, reduced, reduceMs:performance.now()-start };
  }, slots);
  assert.ok(flight.arrow && flight.changed && flight.rates.length === 1 && flight.rates[0] === 2
    && flight.impact === 2 && flight.before === flight.still && flight.reduced === flight.before - 21 && flight.reduceMs < 120,
    JSON.stringify(flight));
  console.log('✓ ranged counter-block flight stays synchronized across live speed change; reduced-motion impact renders without animation');

  await selectMode(page, '#sys', 'normal'); await frame(page);
  const def = await page.evaluate(() => {
    const { scene, b }=window.__yjz;
    return [scene.children.getByName('board-officer-marks').commandBuffer.length, b.combatMode, scene.getAnimSpeed()];
  });
  assert.deepEqual(def, [0, 'normal', 1]);
  await selectMode(page, '#sys', 'special');
  await page.evaluate(() => {
    const { b, story, saveStorage } = window.__yjz;
    delete b.skillBlockRng; delete b.skillCritRng;
    return saveStorage.setItem('yjz.saves.v1', JSON.stringify({slots:[{story,battle:b,at:Date.now()}],last:0}));
  });
  await page.reload(); await page.click('[data-go=load]');
  await page.click('#save-list [data-slot="0"][data-act="read"]');
  await page.waitForFunction(() => window.__yjz?.mode === 'idle');
  assert.deepEqual(await page.evaluate(() => ['yjz.special-attack-rate','yjz.special-hp-placement','yjz.special-unit-scale'].map(k => localStorage.getItem(k))),
    ['2','above','1.35']);
  console.log('✓ same animation elapsed at 1×/1.5×/2×:', times.map(t => Math.round(t)).join('/'), 'ms; normal immediately restored and old save/preferences reload');

  const phone = await browser.newPage({ viewport: { width:390, height:750 }, hasTouch:true, isMobile:true, deviceScaleFactor:2 });
  phone.on('pageerror', error => errors.push(String(error)));
  await phone.goto(base+'/?fast'); await start(phone);
  await frame(phone);
  assertViewport(await ui(phone), 390, 750);
  await more(phone, '#sys', { 'attack-rate':'2', 'hp-placement':'above' });
  await phone.setViewportSize({width:844,height:390}); await frame(phone);
  assertViewport(await ui(phone), 844, 390);
  await more(phone, '#sys', { 'attack-rate':'1.5', 'hp-placement':'below' });
  await phone.close();
  assert.deepEqual(errors, []);
  console.log('✓ same 2× retina phone: 390×750 → 844×390, no clipped map/UI, preferences accessible in system menu');
} finally { await browser.close(); }
