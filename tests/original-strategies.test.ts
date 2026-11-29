import { describe, expect, it } from 'vitest';
import samples from './fixtures/original-strategies.json';
import { decide } from '../src/rules/ai';
import { castSupport, strategyHit } from '../src/rules/combat';
import { bySlot, knownStrategies, TB } from '../src/rules/core';
import { newBattle, type UnitInit } from '../src/rules/turn';

type Stats = typeof samples.hits[number]['a'];
const unit = (slot: number, stats: Stats, x: number, y: number): UnitInit => ({
  slot, name: `u${slot}`, face: '', lead: 50, str: 50, mode: 2, ...stats, x, y,
});
function battle(a: Stats, d: Stats, ally: boolean, seed: number) {
  const terrain = new Array(42).fill(9);
  terrain[16] = terrain[17] = terrain[41] = 0;
  const units = [unit(0, a, 2, 2), unit(ally ? 1 : 15, d, 3, 2)];
  if (ally) units.push(unit(15, samples.hits[0].d, 6, 5));
  const { b } = newBattle({ id: 'original-strategies', name: '', goal: '', w: 7, h: 6, terrain,
    turnLimit: 30, units, reward: 0, triggers: [], lord: 0, boss: 15 }, seed);
  Object.assign(bySlot(b, 0)!, a);
  Object.assign(bySlot(b, ally ? 1 : 15)!, d);
  b.rng = seed;
  return b;
}

describe('原版 MAIN.EXE 机器码样本（公式与最终 RNG 状态）', () => {
  for (const [i, row] of samples.hits.entries()) {
    it(`0x2cdbc 命中样本 ${i + 1}`, () => {
      const b = battle(row.a, row.d, false, row.seed);
      expect(strategyHit(b, bySlot(b, 0)!, bySlot(b, 15)!, row.divisor)).toBe(row.ok);
      expect(b.rng).toBe(row.rng);
    });
  }
  for (const [i, row] of samples.support.entries()) {
    it(`0x2e3d6 回复样本 ${i + 1}`, () => {
      const b = battle(row.a, row.d, true, row.seed);
      castSupport(b, bySlot(b, 0)!, bySlot(b, 1)!, row.id, row.item);
      expect([bySlot(b, 1)!.hp, bySlot(b, 1)!.morale, b.rng]).toEqual([row.hp, row.morale, row.rng]);
    });
  }
  for (const [i, row] of samples.choices.entries()) {
    it(`0x2fc10 策略与物理择优样本 ${i + 1}`, () => {
      const b = battle(row.a, row.d, row.ally, row.seed);
      const a = bySlot(b, 0)!;
      expect(knownStrategies(a).filter((id) => TB.strategyMp[id] <= a.mp)).toEqual(row.ids);
      const choice = decide(b, a);
      expect([choice.dest, choice.strategy, choice.attack, b.rng]).toEqual([16, row.strategy, row.target, row.rng]);
    });
  }
});
