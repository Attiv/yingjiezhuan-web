import { describe, expect, it } from 'vitest';
import { defaultDeploy, level, officers, scene } from '../src/data/game';
import { atk } from '../src/rules/core';
import { aiStep, doWait, newBattle } from '../src/rules/turn';
import { nextStep, startStory, type Script } from '../src/story';

describe('原版随身装备与取得事件', () => {
  it('正篇首战实际携带青龙刀与蛇矛并计算攻击加成', () => {
    const lv = level('c0_s0_b5')!;
    const { b } = newBattle(lv, 1, {}, { deploy: defaultDeploy(lv.id, ['liu_bei', 'guan_yu', 'zhang_fei']) });
    for (const [key, item, bonus] of [['guan_yu', 12, 12], ['zhang_fei', 15, 10]] as const) {
      const u = b.units.find(u => u.key === key)!;
      expect(u.items, key).toContain(item);
      const base = atk({ ...u, items: [] });
      expect(atk(u)).toBe(base + Math.trunc(base * bonus / 100));
    }
    expect(officers.liu_bei.items).toEqual([]);
  });

  it('敌将、增援保留原始随身装备，存档中的换装与空手优先', () => {
    const lv = level('c0_s0_b7')!;
    const { b } = newBattle(lv, 1, {
      guan_yu: { level: 5, exp: 3, items: [] },
      zhang_fei: { level: 5, exp: 4, items: [57] },
    }, { deploy: ['guan_yu', 'zhang_fei'] });
    expect(b.units.find(u => u.key === 'lu_bu')!.items).toEqual([7, 14]);
    expect(b.units.find(u => u.key === 'guan_yu')!.items).toEqual([]);
    expect(b.units.find(u => u.key === 'zhang_fei')!.items).toEqual([57]);
    b.units.find(u => u.key === 'lu_bu')!.items.pop();
    expect(newBattle(lv, 1).b.units.find(u => u.key === 'lu_bu')!.items).toEqual([7, 14]);
  });

  it.each([
    ['c1_s3_b4', 6, 0, 7], ['c1_s4_b13', 18, 7, 11], ['c2_s3_b6', 16, 3, 9],
    ['c3_s0_b13', 28, 4, 58], ['c3_s3_b2_2', 15, 11, 55],
    ['c4_s2_b2', 26, 2, 59], ['c4_s2_b2_f218', 26, 2, 59],
  ])('%s 的原版宝物可实际取得且只发放一次', (id, x, y, item) => {
    const lv = level(id)!;
    const { b } = newBattle(lv, 1, {}, { deploy: ['liu_bei'] });
    const u = b.units.find(u => u.mode === 7)!;
    u.x = x; u.y = y;
    expect(doWait(b, u.slot).some(e => e.t === 'gain')).toBe(true);
    expect(u.items).toContain(item);
    u.acted = false;
    doWait(b, u.slot);
    expect(u.items.filter(i => i === item)).toHaveLength(1);
  });

  it.each(['player', 'enemy'] as const)('%s 方行动触发赵云单挑夏侯恩，青釭剑都归赵云', (side) => {
    const { b } = newBattle(level('c2_s3_b7_2')!, 1, {
      zhao_yun: { level: 99, exp: 0, items: [] },
    }, { deploy: ['liu_bei', 'zhao_yun'] });
    const zhao = b.units.find(u => u.key === 'zhao_yun')!;
    const enemy = b.units.find(u => u.key === 'person_135')!;
    zhao.x = enemy.x - 1; zhao.y = enemy.y;
    const carried = [...enemy.items];
    if (side === 'player') doWait(b, zhao.slot);
    else {
      b.stage = 'enemy'; b.queue = [enemy.slot]; enemy.mode = 2;
      aiStep(b);
    }
    expect(zhao.items).toContain(10);
    expect(enemy.items).toEqual(carried);
    expect(enemy.on).toBe(false);
  });

  it.each([
    ['c3_s2_story15', '交給馬超辦', 'yellow_flash'],
    ['c3_s4_story3', '結盟', 'sunzi'],
    ['c3_s4_story5', '結盟', 'wuzi'],
  ])('%s 的赠礼只在接受分支发放一次', (id, label, item) => {
    const script: Script = { id, title: id, steps: scene(id) };
    for (const accept of [true, false]) {
      const st = startStory(script);
      st.pc = script.steps.findIndex(s => s.t === 'choice' && s.options[0].label === label);
      expect(st.pc).toBeGreaterThanOrEqual(0);
      const given: string[] = [];
      let shown = nextStep(script, st, accept ? 0 : 1, { item: (_, id) => given.push(id) });
      let n = 0;
      while (shown && shown.t !== 'choice' && n++ < 300) {
        shown = nextStep(script, st, 0, { item: (_, id) => given.push(id) });
      }
      expect(n).toBeLessThan(300);
      expect(given).toEqual(accept ? [item] : []);
    }
  });
});
