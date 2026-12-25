import { strategySpec } from './data/strategies';
import { physical, strategyArea, strategyUsable } from './rules/combat';
import { TB, attackTargets, isRain } from './rules/core';
import { blockChance, hasSkill } from './rules/skills';
import type { Battle, Unit } from './rules/types';

/** 只读基础值。格挡、会心、追击等判定留到确认行动之后。 */
export function attackForecast(b: Battle, a: Unit, d: Unit) {
  const { dmg, morale } = physical(b, a, d);
  const special = b.combatMode === 'special';
  const counter = !d.confused && (special ? attackTargets(b, d).includes(a)
    : dmg < d.hp && d.str > 0 && TB.subtype[d.cls] === 0 && [0, 2, 5].includes(TB.subtype[a.cls]));
  const block = special && !hasSkill(b.combatMode, a, 'sure-hit') ? blockChance(d.lead, d.confused) : 0;
  const result = special ? `格挡 ${block}% · 技能另计` : dmg === d.hp ? '可击退'
    : d.confused && morale >= d.morale ? '士气耗尽，混乱溃退'
    : morale >= d.morale ? '士气耗尽，可能混乱溃退' : `剩余兵力 ${d.hp - dmg}`;
  return `${d.name} · 基础伤害 ${dmg}\n士气 −${morale} · ${counter ? '可能反击' : '无反击'}\n${result}`;
}

export function castReason(b: Battle, a: Unit, id: number) {
  const spec = strategySpec(id);
  if (!spec) return '未习得';
  if (a.mp < spec.mp) return '策略值不足';
  if (id < 5 && isRain(b.weather)) return '雨天禁火';
  if (spec.target === 'ally') return '无人需恢复';
  return spec.kind === 'attack' ? '射程或地形不符' : '射程内无敌军';
}

export function strategyForecast(b: Battle, a: Unit, id: number, center?: Unit, item = false) {
  const spec = strategySpec(id)!;
  const units = strategyArea(b, a, id, center).filter(t => spec.kind !== 'attack' || strategyUsable(b, id, t));
  const area = { single: '单体', cross: '十字', all_in_range: '群体' }[spec.area];
  const effect = spec.effects.map(e => e.type === 'damage' ? '伤害' : e.type === 'status' ? '混乱'
    : e.type === 'heal' ? '恢复兵力' : (e.amount ?? 0) < 0 ? '降低士气' : '鼓舞士气').join('、');
  const cost = item ? '消耗道具' : `策略值 −${spec.mp}`;
  const text = `${spec.name} · ${cost}\n${area}${effect} · ${units.length} 队${spec.target === 'enemy' && !item ? '，可能被识破' : ''}\n${units.map(t => t.name).join('、')}`;
  return { units, text };
}
