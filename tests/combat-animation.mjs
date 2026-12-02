// 开发服务器启动后运行：CHROME=/path/to/chrome node tests/combat-animation.mjs
import assert from 'node:assert/strict';
import { pathToFileURL } from 'node:url';

export async function verifyCombatAnimation(page) {
  return page.evaluate(async () => {
    const { scene } = window.__yjz;
    const cam = scene.cameras.main;
    const saved = { b: scene.b, speed: scene.speed, follow: scene.isCameraFollowEnabled(), canPan: scene.canPan, scroll: [cam.scrollX, cam.scrollY] };
    const b = structuredClone(scene.b);
    b.units = [0, 15].map((slot, i) => ({ ...b.units[0], slot, x: 5 + i, y: 5, on: true }));
    const checks = [];
    try {
      scene.canPan = () => false;
      await scene.setBattle(b);
      scene.setAnimSpeed(0.15);
      for (const [attackerHp, defenderHp, damage, expected] of [
        [599, 600, 1, [1, 2]],
        [1199, 1200, 1, [2, 3]],
        [1799, 1800, 1, [3, 4]],
        [2399, 2400, 1, [4, 5]],
        [9999, 1, 1, [5, 1]],
      ]) {
        b.units[0].hp = attackerHp;
        b.units[1].hp = defenderHp;
        scene.sync();
        let impactCounts, impactCenter;
        const counts = () => {
          const box = scene.children.list.find(child => child.type === 'Container' && child.depth === 20);
          return box?.list.filter(child => child.type === 'Container').map(group => group.list.length) ?? [];
        };
        const animation = scene.play({ t: 'hit', a: 0, d: 15, dmg: damage, morale: 0, counter: false }, () => {
          impactCounts = counts();
          const box = scene.children.list.find(child => child.type === 'Container' && child.depth === 20);
          impactCenter = box.y + box.list[0].displayHeight / 2;
        });
        await Promise.resolve();
        const initialCounts = counts();
        await animation;
        if (impactCenter !== cam.height / 2) throw new Error('交战特写应在战场画面垂直居中');
        const check = (actual, moment) => {
          if (JSON.stringify(actual) !== JSON.stringify(expected)) throw new Error(
            `${attackerHp}/${defenderHp}兵${moment}应显示${expected}人，实际${JSON.stringify(actual)}`);
        };
        check(initialCounts, '交手前');
        check(impactCounts, '命中时');
        if (scene.children.list.some(child => child.type === 'Container' && child.depth === 20)) throw new Error('特写结束必须销毁双方队形');
        checks.push(`${attackerHp}/${defenderHp}兵显示${expected.join('/')}人，命中与击破不改变本次人数`);
      }
      scene.setAnimSpeed(0.35);
      for (const [cls, defenderCls, counter, label] of [
        [0, 0, false, '步兵'], [6, 0, false, '骑兵'], [0, 5, false, '迎战投石车'],
        [0, 0, true, '反击'], [3, 0, false, '弓兵'], [4, 0, false, '弩兵'], [5, 0, false, '投石车'],
      ]) {
        const [a, d] = counter ? [15, 0] : [0, 15];
        Object.assign(b.units.find(u => u.slot === a), { cls, hp: 2400 });
        Object.assign(b.units.find(u => u.slot === d), { cls: defenderCls, hp: 2400 });
        if (cls < 3 || cls > 5) {
          const approachFrames = [a, d].map(slot => {
            const unit = b.units.find(u => u.slot === slot);
            return { cls: unit.cls, count: scene.actorOf(unit)?.anims.walk?.frames.length ?? 0 };
          });
          if (approachFrames.some(({ cls, count }) => count < (cls === 5 ? 2 : 3)))
            throw new Error(`${label}进身必须使用命中前的跑步动作帧，不能复用待机姿势`);
        }
        await scene.setBattle(b);
        const samples = [];
        const sample = () => {
          const box = scene.children.list.find(child => child.type === 'Container' && child.depth === 20);
          return box?.list.filter(child => child.type === 'Container').map(group => ({
            x: group.x, width: group.list[0].displayWidth, frame: Number(group.list[0].frame.name), anim: group.list[0].anims.currentAnim?.key,
          }));
        };
        const record = () => { const state = sample(); if (state) samples.push(state); };
        let impacts = 0, atImpact, closedAtEnd = false;
        scene.events.on('postupdate', record);
        try {
          await scene.play({ t: 'hit', a, d, dmg: 1, morale: 0, counter }, () => {
            impacts++;
            atImpact = sample();
          }, () => { closedAtEnd = !sample(); });
        } finally { scene.events.off('postupdate', record); }
        if (impacts !== 1 || !closedAtEnd) throw new Error(`${label}必须命中一次并在动画结束时清理特写`);
        const initialGap = samples[0][1].x - samples[0][0].x;
        const attack = samples.find(state => state[0].anim?.endsWith(':attack'));
        const approach = samples.filter(state => state.every(s => s.anim?.endsWith(':walk')));
        if (!attack) throw new Error(`${label}没有出手动画`);
        const attackGap = attack[1].x - attack[0].x;
        if (cls < 3 || cls > 5) {
          if (attackGap >= initialGap * 0.7 || attackGap >= Math.min(...attack.map(s => s.width)))
            throw new Error(`${label}必须先走到近身距离再出手`);
          if (approach.length < 2 || approach.some((state, i) => i > 0 && state[0].x === approach[i - 1][0].x)
            || new Set(approach.map(state => state[0].frame)).size < 2)
            throw new Error(`${label}必须边移动边切换原版跑步姿势`);
          if (Math.abs(atImpact[1].x - atImpact[0].x - attackGap) > 1)
            throw new Error(`${label}必须在碰面位置命中，不能跳回列阵位`);
        } else if (Math.abs(attackGap - initialGap) > 1 || samples.some(state => state.some(s => s.anim?.endsWith(':walk')))) {
          throw new Error(`${label}应保持射击距离`);
        }
        checks.push(`${label}：${cls >= 3 && cls <= 5 ? '保持距离射击' : '行进碰面后交锋'}，命中与清理正常`);
      }
      scene.setAnimSpeed(0);
      let impacts = 0;
      await scene.play({ t: 'hit', a: 0, d: 15, dmg: 1, morale: 0, counter: false }, () => { impacts++; });
      if (impacts !== 1 || scene.children.list.some(child => child.type === 'Container' && child.depth === 20))
        throw new Error('减少动态效果时必须跳过特写并且只结算一次命中');
      checks.push('减少动态效果：跳过行进特写，命中一次');
      return checks;
    } finally {
      scene.setAnimSpeed(saved.speed);
      scene.setCameraFollow(saved.follow);
      scene.canPan = saved.canPan;
      await scene.setBattle(saved.b);
      cam.setScroll(...saved.scroll);
    }
  });
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const { open } = await import('../tools/browser.mjs');
  const { browser, page, errors } = await open(process.env.BASE ?? 'http://127.0.0.1:5273/?fast');
  try {
    await page.waitForFunction(() => window.__yjz?.scene?.tokens?.size > 0);
    for (const check of await verifyCombatAnimation(page)) console.log('✓', check);
    assert.deepEqual(errors, []);
  } finally { await browser.close(); }
}
