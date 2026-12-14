// npm run dev -- --port 5294; BASE=http://127.0.0.1:5294 node tests/caocao-special.mjs
import assert from 'node:assert/strict';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { open } from '../tools/browser.mjs';

const { browser, page, errors } = await open((process.env.BASE ?? 'http://127.0.0.1:5294') + '/?fast');
try {
  const toggle = page.locator('#screen [data-open-mode]');
  const choose = async mode => { await toggle.click(); await page.click(`[data-mode-choice=${mode}]`); };
  await toggle.waitFor();
  await page.waitForFunction(() => window.__yjz?.scene?.tokens?.size > 0);
  const currentState = () => page.evaluate(() => {
    const { b, scene } = window.__yjz;
    const { combatMode, ...state } = b;
    return { combatMode, state, map: [...scene.tokens.values()].map(u => [u.texture.key, u.x, u.y]), b: b.units[0].slot,
      local: [...scene.tokens.values()].some(u => u.texture.key.startsWith('actor:caocao/')) };
  });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.reload();
  await toggle.waitFor();
  await page.waitForFunction(() => window.__yjz?.scene?.tokens?.size > 0);
  const normal = await currentState();
  const installed = await page.evaluate(() => window.__yjz.scene.textures.exists('actor:caocao/liu-bei-horse'));
  assert.ok(installed, '干净检出也必须包含随仓库提供的素材包');
  {
    assert.equal(normal.combatMode, 'normal');
    assert.equal(normal.local, false, '正常模式不得混入素材包棋子');
    await choose('special');
    const switched = await currentState();
    assert.equal(switched.combatMode, 'special');
    assert.deepEqual(switched.state, normal.state, '切模式不可改当前兵力、回合、单位等数据');
    assert.deepEqual(switched.map.map(t => t.slice(1)), normal.map.map(t => t.slice(1)), '不重排棋子');
    assert.ok(switched.map.every(t => t[0].startsWith('actor:caocao/')), '即便关闭动画也要立即全员换图');
    await choose('normal');
    assert.deepEqual((await currentState()).map, normal.map, '切回正常必须复原既有表情与棋子位置');
    console.log('✓ 标题真实按钮触发关闭动画状态下的即时换图与正常模式复原');

    const { checks, shots } = await page.evaluate(async () => {
      const { battleUnitCalibration } = await import('/src/battle-display.ts');
      const { scene } = window.__yjz, original = scene.b;
      const cam = scene.cameras.main, b = structuredClone(original);
      const fake = (key, cls, slot, x, y = 9) => ({ ...original.units[0], cls, slot, x, y, key, name: key,
        on: true, hp: 1199, acted: false, mode: slot >= 15 ? 1 : 7, facingLeft: slot >= 15 });
      const assert = (ok, why) => { if (!ok) throw new Error(why); };
      scene.canPan = () => false;
      scene.setCameraFollow(false);
      scene.setAnimSpeed(.6);
      for (const [side, color] of ['red', 'green', 'blue'].entries()) for (const start of [0, 10]) {
        b.combatMode = 'special';
        b.units = Array.from({ length: start ? 9 : 10 }, (_, i) => {
          const u = fake('dummy-' + (i + start), i + start, (side === 2 ? 15 : 0) + i, 3 + i, 7);
          return side === 1 ? { ...u, mode: 3 } : u;
        });
        await scene.setBattle(b);
        for (const u of b.units) {
          const token = scene.tokens.get(u.slot);
          const renderSize = 96 * 1.2 * battleUnitCalibration(token.texture.key);
          assert(token.texture.key.startsWith('actor:caocao/') && token.texture.key.endsWith('--' + color),
            `${color}方全兵种 ${u.cls} 运行图色不匹配 ${token.texture.key}`);
          const { box } = scene.standingBounds(u, token);
          const span = Math.max(box.right - box.left, box.bottom - box.top);
          const expected = Math.min(renderSize, 96 * 88 * (.9 + .2 / .35 * .1) / span);
          assert(Math.abs(token.displayWidth - expected) < .01 && Math.abs(token.displayHeight - expected) < .01,
            `${color}方全兵种 ${u.cls} 密集横排没有按不透明轮廓等比避让`);
        }
      }
      b.units = [
        fake('liu_bei', 0, 0, 6), fake('guan_yu', 6, 1, 7), fake('gan_ning', 13, 2, 8),
        fake('lu_bu', 6, 15, 9), fake('fake-cart', 2, 16, 10), fake('fake-stone', 5, 17, 11),
      ];
      await scene.setBattle(b);
      assert(scene.tokens.get(0).texture.key === 'actor:caocao/liu-bei-horse', '刘备短兵仍按指定骑马图显示');
      const setCam = async () => { cam.setScroll(3 * 96, 3 * 96); await new Promise(r => scene.game.events.once('postrender', r)); };
      const snap = () => new Promise(r => scene.game.renderer.snapshotArea(
        Math.round(5.9 * 96 - cam.worldView.x), Math.round(8.2 * 96 - cam.worldView.y), 600, 238, i => r(i.src)));
      await setCam();
      const special = await snap();
      b.combatMode = 'normal'; scene.refreshBattleSprites();
      const normal = await snap();
      b.combatMode = 'special'; scene.refreshBattleSprites();
      const shots = { normal, special };
      {
        const grid = true; // 特殊模式只在现场格子交战
        await setCam();
        let atImpact, impact = 0;
        const hp = scene.hpOf(15);
        await scene.play({ t: 'hit', a: 2, d: 15, dmg: 6, morale: 0, counter: false }, () => {
          impact++;
          const layer = scene.children.list.find(o => o.type === 'Container' && o.depth === 20);
          const sprites = grid
            ? scene.children.list.filter(o => o.name?.startsWith('grid-actor:'))
            : (layer?.list.filter(g => g.type === 'Container').map(g => g.list[0]) ?? []);
          const texture = sprites.map(s => s.texture.key);
          assert(texture.join(' ') === 'actor:caocao/beast-gan-ning actor:caocao/lu-bu-approx', '攻防均需使用素材包对应图: ' + texture);
          assert(scene.hpOf(15) === hp - 6, '兵力应于命中帧更新');
          if (grid) atImpact = snap();
        });
        assert(impact === 1, '只命中一次');
        assert(!scene.children.list.some(o => o.name?.startsWith('grid-actor:') || (o.type === 'Container' && o.depth === 20)), '清理演出对象');
        if (atImpact) shots.impact = await atImpact;
      }
      // 同一头像轮廓在画布上实际展示三阵营，走步和交锋不得退回默认图。
      b.units = [fake('same-sword', 0, 0, 7), fake('same-sword', 0, 15, 8),
        { ...fake('same-sword', 0, 3, 9), mode: 3 }];
      await scene.setBattle(b);
      await setCam();
      shots.uniforms = await snap();
      const travel = b.units[0], foe = b.units[1];
      const walkFrames = [];
      const onWalk = () => {
        if (scene.moving.has(travel.slot)) {
          const t = scene.tokens.get(travel.slot);
          walkFrames.push([t.texture.key, Number(t.frame.name)]);
        }
      };
      scene.events.on('postupdate', onWalk);
      try {
        travel.y = 8;
        await scene.play({ t: 'move', slot: travel.slot, path: [[7,9],[7,8]] });
      } finally { scene.events.off('postupdate', onWalk); }
      assert(walkFrames.some(([key, f]) => key === 'actor:caocao/sword--red' && [2,3].includes(f % 8)),
        '我军走路帧要保持红服');
      assert(walkFrames.every(([key]) => key === 'actor:caocao/sword--red'), '走路不能掉回默认服');
      await setCam();
      let uniformsHit;
      await scene.play({ t: 'hit', a: foe.slot, d: travel.slot, dmg: 5, morale: 0, counter: true }, () => {
        const keys = scene.children.list.filter(o => o.name?.startsWith('grid-actor:')).map(o => o.texture.key);
        assert(keys.join(' ') === 'actor:caocao/sword--blue actor:caocao/sword--red', '反击保持敌蓝与我红');
        uniformsHit = snap();
      });
      if (uniformsHit) shots.uniformsHit = await uniformsHit;
      return { shots, checks: ['我军/友军/敌军各 19 种职业均实装 96×96 红/绿/蓝素材', '特殊模式格子显示甘宁/吕布素材，单次命中并清理', '同轮廓三阵营实画，红色行走及蓝反击红的贴图正确'] };
    });
    for (const label of checks) console.log('✓', label);
    if (process.env.SHOTS) {
      mkdirSync(process.env.SHOTS, { recursive: true });
      for (const [name, src] of Object.entries(shots))
        writeFileSync(join(process.env.SHOTS, name + '.png'), Buffer.from(src.split(',')[1], 'base64'));
    }
  }
  assert.deepEqual(errors, []);
} finally { await browser.close(); }
