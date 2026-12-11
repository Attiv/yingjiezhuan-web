// 开发服务器启动后运行：BASE=http://127.0.0.1:5273 node tests/combat-mode.mjs
import assert from 'node:assert/strict';
import { boardPoint } from './board-point.mjs';
import { pathToFileURL } from 'node:url';

export async function verifyCombatMode(page) {
  const checks = [];
  const state = () => page.evaluate(() => ({
    mode: window.__yjz.combatMode, battle: window.__yjz.b.combatMode,
    label: document.querySelector('[data-mode-choice][aria-pressed=true] b')?.textContent.trim(),
    pressed: document.querySelector('[data-mode-choice=special]')?.getAttribute('aria-pressed'),
    stored: localStorage.getItem('yjz.combat-mode'),
    presentation: window.__yjz.battlePresentation, storedPresentation: localStorage.getItem('yjz.battle-mode'),
  }));
  const setMode = async mode => {
    await page.click('#sys [data-open-mode]');
    await page.click(`[data-mode-choice=${mode}]`);
    const now = await state();
    assert.equal(now.battle, mode, '规则偏好与当前战斗同步');
    assert.equal(now.label, mode === 'special' ? '特殊模式' : '正常模式', '模式名称精确显示简体字形');
    assert.equal(now.pressed, String(mode === 'special'));
  };
  const waitIdle = async () => {
    for (let i = 0; i < 100; i++) {
      await page.waitForFunction(() => window.__yjz.mode === 'idle' || !document.getElementById('talk').hidden);
      const next = await page.evaluate(() => window.__yjz.mode === 'idle' ? null
        : document.querySelector('#talk .ask button') ? '#talk .ask button:first-child' : '#talk');
      if (!next) return;
      await page.click(next);
    }
    throw new Error('战斗开场未回到待命');
  };
  const openLoad = async () => {
    const selector = await page.evaluate(() => {
      const i = [...document.querySelectorAll('#sys button')].findIndex(b => /^(读档|讀檔)$/.test(b.textContent.trim()));
      if (i < 0) throw new Error('找不到系统读档按钮');
      return `#sys button:nth-child(${i + 1})`;
    });
    await page.click(selector);
    await page.waitForSelector('#save-list:not([hidden])');
  };
  const loadSlot = async slot => {
    await openLoad();
    await page.click(`#save-list [data-slot="${slot}"][data-act="read"]`);
    await waitIdle();
  };
  const clickCell = async (x, y) => {
    const point = await boardPoint(page, x, y);
    await page.mouse.click(point.x, point.y);
  };
  await page.waitForFunction(() => window.__yjz?.mode === 'idle');
  await page.evaluate(() => {
    const { b, story, scene, saveStorage } = window.__yjz;
    window.__combatCheck = {
      b: structuredClone(b), story: structuredClone(story), speed: scene.speed, play: scene.play,
      follow: scene.isCameraFollowEnabled(), scroll: [scene.cameras.main.scrollX, scene.cameras.main.scrollY],
      mode: window.__yjz.combatMode, presentation: window.__yjz.battlePresentation,
      storedMode: localStorage.getItem('yjz.combat-mode'), storedPresentation: localStorage.getItem('yjz.battle-mode'),
      keys: ['yjz.saves.v1', 'yjz.save.v3', 'yjz.autosave.v1'].map(key => [key, saveStorage.getItem(key)]), hits: [],
    };
    scene.play = function (ev, impact, ...args) {
      const saved = window.__combatCheck;
      if (ev.t === 'hit') {
        saved.hits.push(structuredClone(ev));
        if (saved.sampleOverlays) {
          const read = () => {
            const clash = document.getElementById('clash');
            return {
              visible: !clash.hidden,
              // A closed, cached special/normal overlay is not shown during grid battle.
              bars: clash.hidden ? 0 : clash.querySelectorAll('.bar.hp').length,
              hp: clash.hidden ? null : Number(clash.querySelector('.r .n').textContent),
              fill: clash.hidden ? null : clash.querySelector('.r .bar.hp i')?.style.width ?? null,
            };
          };
          const record = { before: read(), after: null, counter: ev.counter };
          saved.sampleOverlays.push(record);
          // Do not inject an impact callback into the grid path; its presence can change the animation.
          if (impact) {
            const original = impact;
            impact = () => { original(); record.after = read(); };
          }
        }
      }
      return saved.play.call(this, ev, impact, ...args);
    };
    scene.setAnimSpeed(0);
  });
  const fixture = async ({ cls = 0, defenderCls = 0, distance = 1, confused = false, seed = 1 } = {}) =>
    page.evaluate(async opts => {
      const { b, scene } = window.__yjz, saved = window.__combatCheck;
      scene.onCancel(); scene.onCancel(); scene.onCancel();
      const mode = window.__yjz.combatMode;
      Object.assign(b, structuredClone(saved.b), { combatMode: mode, terrain: Array(b.w * b.h).fill(0), rng: opts.seed, undo: null });
      // Tests of the base counter rule also need known non-blocking rolls (48/67).
      // Separate passive-effects/special-block fixtures assert the actual block path.
      if (mode === 'special') b.skillBlockRng = 1;
      // These assertions isolate the two base counter rules. The passive-specific
      // fixtures cover named specialties, and real campaign units keep their names.
      for (const u of b.units) {
        u.name = '规则测试部队 ' + u.slot;
        u.key = u.name;
        u.face = 'cls' + u.cls;
        delete u.learnedSkills;
      }
      const a = b.units.find(u => u.on && u.mode === 7), d = b.units.find(u => u.on && u.slot >= 15);
      // Keep the level's other units for scripts, but keep fixture cells unoccupied.
      for (const u of b.units) if (u !== a && u !== d && u.y === 5 && (u.x === 5 || u.x === 5 + opts.distance)) u.on = false;
      Object.assign(a, { cls: opts.cls, x: 5, y: 5, level: 20, exp: 0, hp: 3000, morale: 100,
        str: 50, lead: 80, moved: false, acted: false, confused: false, items: [], trainerCopy: true });
      Object.assign(d, { cls: opts.defenderCls, x: 5 + opts.distance, y: 5, level: 20, exp: 0,
        hp: 3000, morale: 100, str: 50, lead: 80, confused: opts.confused, items: [], trainerCopy: true });
      const { attackTargets, rand } = await import('/src/rules/core.ts');
      const { physical } = await import('/src/rules/combat.ts');
      const primary = physical(b, a, d);
      const copy = structuredClone(b), ca = copy.units.find(u => u.slot === a.slot), cd = copy.units.find(u => u.slot === d.slot);
      cd.hp -= primary.dmg; cd.morale -= primary.morale;
      const fullCounter = physical(copy, cd, ca).dmg, counter = physical(copy, cd, ca, true).dmg;
      if (a.cls >= 3 && a.cls <= 5) for (let i = 0; i < 8; i++) rand(copy, 16);
      saved.hits = [];
      await scene.setBattle(b);
      return { a: a.slot, d: d.slot, primary: primary.dmg, counter, fullCounter,
        inRange: attackTargets(b, d).includes(a), rng: copy.rng };
    }, { cls, defenderCls, distance, confused, seed });
  try {
    const before = await state();
    await setMode(before.mode === 'special' ? 'normal' : 'special');
    const changed = await state();
    assert.equal(changed.stored, changed.mode);
    assert.equal(changed.presentation, changed.mode === 'normal' ? 'cutin' : 'grid');
    assert.equal(await page.locator('#sys [data-open-mode]').textContent(), '模式');
    assert.equal(await page.locator('#sys [data-battle-style]').count(), 0);
    checks.push('单一模式选择同步规则、画面和存储，无第二个演出开关');

    for (const test of [
      { mode: 'normal', counter: false, label: '正常模式短兵沿用 DOS 规则，不反击' },
      { mode: 'special', counter: true, seed: 1, label: '特殊模式短兵必定反击一次' },
      { mode: 'special', counter: true, seed: 987654, label: '特殊模式更换种子仍反击且不掷反击骰' },
      { mode: 'special', counter: true, defenderCls: 9, label: '特殊模式山贼守方也跳过原版反击概率骰' },
      { mode: 'special', counter: true, cls: 3, defenderCls: 3, distance: 2, label: '两格外弓兵对射：守方按自己的弓兵射程反击' },
      { mode: 'special', counter: false, inRange: false, cls: 3, distance: 2, label: '弓兵远攻短兵，守方射程外不反击' },
      { mode: 'special', counter: false, inRange: false, defenderCls: 3, label: '守方弓兵贴身盲区不反击' },
      { mode: 'special', counter: false, confused: true, label: '混乱守方不反击' },
    ]) {
      await setMode(test.mode);
      const expected = await fixture(test);
      assert.equal(expected.inRange, test.inRange ?? true, '回归局面按守方自身射程判断反击');
      await clickCell(5, 5);
      assert.equal(await page.evaluate(() => window.__yjz.mode), 'unit', test.label + '：点击选择攻击者');
      await clickCell(5, 5);
      assert.equal(await page.evaluate(() => window.__yjz.mode), 'menu', test.label + '：再次点击打开行动菜单');
      await page.click('#menu button:first-child');
      await page.waitForFunction(() => window.__yjz.mode === 'target');
      await clickCell(5 + (test.distance ?? 1), 5);
      await waitIdle();
      const result = await page.evaluate(() => ({ hits: window.__combatCheck.hits, rng: window.__yjz.b.rng,
        hp: Object.fromEntries(window.__yjz.b.units.map(u => [u.slot, u.hp])) }));
      assert.deepEqual(result.hits.map(h => [h.a, h.d, h.counter, h.dmg]), [
        [expected.a, expected.d, false, expected.primary],
        ...(test.counter ? [[expected.d, expected.a, true, expected.counter]] : []),
      ], test.label);
      assert.equal(result.hp[expected.d], 3000 - expected.primary, '攻击只扣一次兵力');
      assert.equal(result.hp[expected.a], 3000 - (test.counter ? expected.counter : 0), '反击只扣对应兵力');
      if (test.counter) assert.equal(expected.counter, Math.max(1, Math.floor(expected.fullCounter / 2)), '反击伤害减半');
      assert.equal(result.rng, expected.rng, '特殊反击不额外消耗 RNG；弓兵保留原有八次演出骰');
      checks.push(test.label);
    }

    const sidebar = () => page.evaluate(() => {
      const panel = document.getElementById('unit');
      return { bars: panel.querySelectorAll('.bar.hp').length, other: panel.querySelectorAll('.bar:not(.hp)').length,
        hp: panel.querySelector('dd')?.textContent.trim() };
    });
    for (const { mode, presentation } of [
      { mode: 'normal', presentation: 'cutin' },
      { mode: 'special', presentation: 'grid' },
    ]) {
      await setMode(mode);
      assert.equal((await state()).presentation, presentation);
      const expected = await fixture({});
      const target = await boardPoint(page, 5, 5);
      await page.mouse.move(target.x, target.y);
      await page.waitForFunction(() => document.querySelector('#unit dd')?.textContent.startsWith('3000/'));
      const bars = mode === 'normal' ? 1 : 0;
      const panel = await sidebar();
      assert.equal(panel.bars, bars, '状态栏仅在正常模式显示兵力条');
      assert.equal(panel.other, 2, '士气和策略条不变');
      assert.match(panel.hp, /^3000\/\d+$/, '保留兵力数值');
      // Switch twice while inspecting the same unit; the panel must update without reselecting it.
      await setMode(mode === 'special' ? 'normal' : 'special');
      assert.equal((await sidebar()).bars, 1 - bars, '切换时已打开的状态栏立刻更新');
      await setMode(mode);
      assert.equal((await sidebar()).bars, bars, '切回时已打开的状态栏立刻恢复');

      await page.evaluate(() => {
        window.__combatCheck.sampleOverlays = [];
        window.__yjz.scene.setAnimSpeed(0.25);
      });
      await clickCell(5, 5); await clickCell(5, 5);
      await page.click('#menu button:first-child');
      await clickCell(6, 5);
      await waitIdle();
      const snapshots = await page.evaluate(() => {
        const saved = window.__combatCheck;
        const samples = saved.sampleOverlays;
        saved.sampleOverlays = null;
        window.__yjz.scene.setAnimSpeed(0);
        return samples;
      });
      assert.equal(snapshots.length, mode === 'special' ? 2 : 1, '攻击与反击的实际演出');
      for (const sample of snapshots) {
        assert.equal(sample.before.visible, presentation === 'cutin');
        assert.equal(sample.before.bars, presentation === 'cutin' ? bars * 2 : 0, '演出开始不得露出特殊模式血条');
        if (presentation === 'cutin') {
          assert.equal(sample.after.bars, bars * 2, '命中时不得重新生成特殊模式血条');
          assert.equal(sample.after.hp, 3000 - (sample.counter ? expected.counter : expected.primary), '命中时兵力数值仍更新');
          if (bars) assert.notEqual(sample.after.fill, sample.before.fill, '正常模式血条仍随命中缩短');
        }
      }
      assert.equal((await sidebar()).bars, bars, '演出结束后状态栏仍按模式显示');
      checks.push(`${mode === 'special' ? '特殊' : '正常'}模式：${presentation === 'cutin' ? '特写' : '格子'}演出与兵力显示`);
    }
    await setMode(before.mode);

    await page.evaluate(async () => {
      const { b, scene } = window.__yjz;
      scene.onCancel();
      Object.assign(b, structuredClone(window.__combatCheck.b), { combatMode: window.__yjz.combatMode });
      await scene.setBattle(b);
    });
    await setMode('special');
    await page.keyboard.press('s');
    await page.waitForFunction(() => JSON.parse(window.__yjz.saveStorage.getItem('yjz.save.v3') ?? 'null')?.battle?.combatMode === 'special');
    await setMode('normal');
    await loadSlot(0);
    assert.equal((await state()).mode, 'special', '战斗档的特殊模式覆盖当前正常选择');
    assert.equal((await state()).battle, 'special');
    assert.equal((await state()).stored, 'special', '读档同步后续新战斗偏好');
    checks.push('真实快速存档写入 combatMode，读取战斗档覆盖当前选择并同步偏好');

    await page.evaluate(async () => {
      const api = window.__yjz, saved = window.__combatCheck;
      const entry = { story: structuredClone(saved.story), battle: structuredClone(saved.b), at: Date.now() };
      delete entry.battle.combatMode;
      const bad = structuredClone(entry); bad.battle.combatMode = 'invalid';
      const nil = structuredClone(entry); nil.battle.combatMode = null;
      await api.saveStorage.setItem('yjz.saves.v1', JSON.stringify({ slots: [null, entry, bad, nil,
        { story: structuredClone(saved.story), at: Date.now() }], last: 1 }));
    });
    await loadSlot(1);
    const legacy = await state();
    assert.equal(legacy.mode, 'normal', '缺字段的旧档回归正常模式');
    assert.equal(legacy.battle, 'normal');
    assert.equal(legacy.label, '正常模式');
    assert.equal(legacy.pressed, 'false');
    await openLoad();
    assert.deepEqual(await page.evaluate(() => [2, 3].map(i => document.querySelector(`#save-list [data-slot="${i}"][data-act="read"]`).disabled)), [true, true], '非法字符串和 null 模式均按坏档禁用读取');
    await page.click('#save-list [data-act="close"]');
    checks.push('旧档缺字段恢复正常模式；非法字符串和 null 模式拒收');

    await setMode('special');
    await openLoad();
    await page.click('#save-list [data-slot="4"][data-act="read"]');
    await page.waitForSelector('[data-go="deploy"]');
    await page.click('[data-go="deploy"]');
    await page.click('[data-go="auto"]');
    await page.click('[data-go="battle"]');
    await waitIdle();
    const fresh = await state();
    assert.equal(fresh.battle, 'special', '通过战前说明和布阵开启的新战斗继承偏好');
    assert.equal(fresh.mode, 'special');
    assert.equal(fresh.presentation, 'grid', '新开战保留特殊模式的格子表现');
    checks.push('流程档重新布阵开战继承特殊模式偏好，场景同步显示特殊模式');
    return checks;
  } finally {
    await page.evaluate(async () => {
      const api = window.__yjz, saved = window.__combatCheck;
      api.scene.play = saved.play;
      api.scene.onCancel(); api.scene.onCancel(); api.scene.onCancel();
      const modal = document.getElementById('save-list');
      if (modal) modal.hidden = true;
      await api.saveStorage.setItem('yjz.saves.v1', JSON.stringify({ slots: [
        { story: saved.story, battle: saved.b, at: Date.now() }], last: 0 }));
    });
    await loadSlot(0);
    await setMode(await page.evaluate(() => window.__combatCheck.mode));
    await page.evaluate(async () => {
      const api = window.__yjz, saved = window.__combatCheck;
      for (const [key, value] of saved.keys) {
        if (value === null) await api.saveStorage.removeItem(key);
        else await api.saveStorage.setItem(key, value);
      }
      for (const [key, value] of [['yjz.combat-mode', saved.storedMode], ['yjz.battle-mode', saved.storedPresentation]]) {
        if (value === null) localStorage.removeItem(key); else localStorage.setItem(key, value);
      }
      api.scene.setAnimSpeed(saved.speed);
      api.scene.setCameraFollow(saved.follow);
      api.scene.cameras.main.setScroll(...saved.scroll);
      delete window.__combatCheck;
    });
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const { open } = await import('../tools/browser.mjs');
  const { browser, page, errors } = await open(`${process.env.BASE ?? 'http://127.0.0.1:5273'}/?fast`);
  try {
    await page.waitForSelector('[data-go="start"]');
    await page.click('[data-go="start"]');
    for (let i = 0; i < 1000; i++) {
      const action = await page.evaluate(() => {
        if (window.__yjz.mode === 'idle') return 'done';
        if (document.querySelector('#screen:not([hidden]) .chapter')) return '#screen';
        const dialogue = ['#talk:not([hidden]) .ask button:first-child', '#talk:not([hidden])']
          .find(selector => document.querySelector(selector));
        if (dialogue) return dialogue;
        if (document.querySelector('.room-controls')) return document.querySelector('[data-room="continue"]')
          ? '[data-room="continue"]' : '.actor[data-who="1"]';
        return ['[data-go="camp-go"]', '[data-go="deploy"]', '[data-go="battle"]:not(:disabled)', '[data-go="auto"]']
          .find(selector => document.querySelector(selector)) ?? null;
      });
      if (action === 'done') break;
      if (action) await page.click(action);
      else await page.waitForTimeout(20);
    }
    for (const check of await verifyCombatMode(page)) console.log('✓', check);
    assert.deepEqual(errors, []);
  } finally { await browser.close(); }
}
