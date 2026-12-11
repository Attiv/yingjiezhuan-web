import { describe, expect, it } from 'vitest';
import { castAttack, physicalAttack } from '../src/rules/combat';
import { bySlot } from '../src/rules/core';
import { blockChance, canLearnSkill, defaultSkillsFor, PASSIVE_SKILLS, rollBlock } from '../src/rules/skills';
import { newBattle, type UnitInit } from '../src/rules/turn';
import type { Battle, CombatMode } from '../src/rules/types';

const unit = (slot: number, x: number, y: number, cls = 0): UnitInit => ({
  slot, x, y, cls, mode: slot < 15 ? 7 : 1, name: String(slot), face: '', level: 20, lead: 100, str: 60, int: 70,
});
const setup = (units: UnitInit[], combatMode: CombatMode = 'special') => newBattle({
  id: 'controlled-block', name: '格挡', goal: '', lord: 0, boss: 15, reward: 0, turnLimit: 20,
  w: 10, h: 10, terrain: Array(100).fill(0), units, triggers: [],
}, 7, {}, { combatMode }).b;
const at = (b: Battle, slot: number) => bySlot(b, slot)!;
const next = (s: number) => (Math.imul(s, 1664525) + 1013904223) >>> 0;
const seedInto = (value: number) => Number((BigInt(value - 1013904223) * 4276115653n) & 0xffffffffn);
const clone = (b: Battle) => JSON.parse(JSON.stringify(b)) as Battle;

describe('特殊模式统御格挡和必中', () => {
  it('由守方统御计算，5%–25%，混乱 0%，统一采用 100 个等概率槽', () => {
    expect([0,20,65,72,99,100,130].map(x => blockChance(x))).toEqual([5,5,16,18,24,25,25]);
    expect(blockChance(100,true)).toBe(0);
    const b = setup([unit(0,2,2),unit(15,3,2)]);
    const a = at(b,0), d = at(b,15);
    for (const lead of [5,65,100]) {
      d.lead=lead;
      let blocked=0;
      for (let roll=0;roll<100;roll++) {
        b.skillBlockRng=seedInto(roll);
        blocked+=Number(rollBlock(b,a,d));
        expect(b.skillBlockRng).toBe(roll);
      }
      expect(blocked).toBe(blockChance(lead));
    }
    d.confused=true; b.skillBlockRng=seedInto(0);
    expect(rollBlock(b,a,d)).toBe(false);
    expect(b.skillBlockRng).toBe(seedInto(0));
  });
  it('被格挡发独立事件，不扣兵力士气、不发经验、吸血、护卫、会心或掉落', () => {
    const b=setup([unit(0,2,2),unit(15,3,2,3),unit(16,3,3)]);
    const a=at(b,0),d=at(b,15),escort=at(b,16);
    a.hp=600; d.hp=12; a.learnedSkills=['critical','lifesteal']; escort.learnedSkills=['bodyguard'];
    b.skillBlockRng=seedInto(0); b.skillCritRng=seedInto(14); b.skillLootRng=seedInto(0);
    const rng=b.rng, morale=d.morale, exp=a.exp;
    expect(physicalAttack(b,a,d)).toEqual([{t:'block',a:0,d:15,counter:false}]);
    expect([a.hp,d.hp,d.morale,a.exp,d.on,b.rng,escort.skillBodyguardRound]).toEqual([600,12,morale,exp,true,rng,undefined]);
    expect([b.skillCritRng,b.skillLootRng,b.skillLootChecked]).toEqual([seedInto(14),seedInto(0),undefined]);
  });
  it('五个合法段各掷一次，格挡后仍可合法反击/补击，但不递归、不重复抽取', () => {
    const b=setup([unit(0,2,2),unit(15,3,2),unit(1,3,3)]);
    const a=at(b,0),d=at(b,15),helper=at(b,1);
    a.learnedSkills=['double']; d.learnedSkills=['counter-double']; helper.learnedSkills=['assist'];
    b.skillBlockRng=2751; // 固定 2、13、20、23、10，全在 25% 内。
    const snapshot=clone(b);
    const events=physicalAttack(b,a,d);
    expect(events.filter(e=>e.t==='block').map(e=>[e.a,e.d,e.counter])).toEqual([
      [0,15,false],[0,15,false],[15,0,true],[15,0,true],[1,15,false],
    ]);
    expect(events.filter(e=>e.t==='hit')).toHaveLength(0);
    expect(b.skillBlockRng).toBe([0,0,0,0,0].reduce(n=>next(n),2751));
    expect(helper.skillAssistRound).toBe(b.round);
    expect(physicalAttack(snapshot,at(snapshot,0),at(snapshot,15))).toEqual(events);
    expect(clone(b)).toEqual(snapshot);
  });
  it('必中由战斗/反击/协击出手者判定，免掷格挡，不额外攻击或修改伤害', () => {
    const b = setup([unit(0,2,2),unit(15,3,2),unit(1,3,3)]);
    const a=at(b,0),d=at(b,15),helper=at(b,1);
    a.learnedSkills=['double','sure-hit']; d.learnedSkills=['counter-double','sure-hit']; helper.learnedSkills=['assist','sure-hit'];
    b.skillBlockRng=2751;
    const control=clone(b);
    for (const u of control.units) u.learnedSkills=u.learnedSkills?.filter(id=>id!=='sure-hit');
    control.skillBlockRng=1; // 固定 48、67、38、65、32，不会格挡。
    const damage = physicalAttack(control,at(control,0),at(control,15)).filter(e=>e.t==='hit').map(e=>e.dmg);
    const evs=physicalAttack(b,a,d);
    expect(evs.filter(e=>e.t==='block')).toHaveLength(0);
    expect(evs.filter(e=>e.t==='hit').map(e=>[e.a,e.counter])).toEqual([
      [0,false],[0,false],[15,true],[15,true],[1,false],
    ]);
    expect(evs.filter(e=>e.t==='hit').map(e=>e.dmg)).toEqual(damage);
    expect(evs.filter(e=>e.t==='skill' && e.skill==='sure-hit')).toHaveLength(5);
    expect(b.skillBlockRng).toBe(2751);
    expect(defaultSkillsFor({key:'huang_zhong',cls:3})).toEqual(['sure-hit']);
    expect(canLearnSkill({cls:17},'sure-hit')).toBe(false);
    expect(PASSIVE_SKILLS['sure-hit'].price).toBe(440);
  });
  it('正常模式与策略不会读取格挡流，旧档首次判定与重读可复现', () => {
    const b = setup([unit(0,2,2),unit(15,3,2,3)],'normal');
    const save=clone(b);
    b.skillBlockRng=seedInto(0); at(b,0).learnedSkills=['sure-hit'];
    expect(physicalAttack(b,at(b,0),at(b,15))).toEqual(physicalAttack(save,at(save,0),at(save,15)));
    expect([b.rng,b.skillBlockRng]).toEqual([save.rng,seedInto(0)]);
    const magic=setup([unit(0,2,2,15),unit(15,3,2)]);
    const control=clone(magic);
    magic.skillBlockRng=seedInto(0); at(magic,0).learnedSkills=['sure-hit'];
    expect(castAttack(magic,at(magic,0),at(magic,15),36)).toEqual(castAttack(control,at(control,0),at(control,15),36));
    expect(magic.skillBlockRng).toBe(seedInto(0));
    const old=setup([unit(0,2,2),unit(15,3,2)]);
    expect(old.skillBlockRng).toBeUndefined();
    const oldReload=clone(old);
    expect(physicalAttack(old,at(old,0),at(old,15))).toEqual(physicalAttack(oldReload,at(oldReload,0),at(oldReload,15)));
    expect(old.skillBlockRng).toBe(oldReload.skillBlockRng);
  });
});
