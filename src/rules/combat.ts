import { TB, atk, attackTargets, bySlot, def, foes, friendly, idiv, inside, isRain, knownStrategies, maxHp, maxMp, rand, rangeCells, terrainAt, terrainDef, unitAt } from './core';
import type { ItemSpec } from '../data/items';
import { strategySpec } from '../data/strategies';
import { facesLeft } from '../facing';
import type { Battle, Ev, Unit } from './types';
import { hasSkill, PASSIVE_BALANCE as SKILL, rollBlock, rollCritical, rollSkillBook, type SkillId } from './skills';

/** 兵种相克：兵种 ID÷3 的前三组（步兵 0、弓兵 1、骑兵 2）循环相克，0 克 1、1 克 2、2 克 0。 */
function adjustedDef(a: Unit, d: Unit): number {
  const ga = idiv(a.cls, 3);
  const gd = idiv(d.cls, 3);
  let v = def(d);
  if ((ga === 0 && gd === 1) || (ga === 1 && gd === 2) || (ga === 2 && gd === 0)) v -= idiv(v, 4);
  if ((gd === 0 && ga === 1) || (gd === 1 && ga === 2) || (gd === 2 && ga === 0)) v += idiv(v, 4);
  return v;
}

/** 原版物理公式，先不截在守方当前兵力；技能修正需要真实基础伤害。 */
function rawPhysical(b: Battle, a: Unit, d: Unit, counter: boolean): number {
  let dmg = Math.max(0, atk(a) - idiv(adjustedDef(a, d), 2));
  dmg = idiv(dmg * (100 - terrainDef(terrainAt(b, d.x, d.y))), 100);
  return counter ? idiv(dmg, 2) : dmg;
}
const hitMorale = (d: Unit, dmg: number) => dmg === d.hp ? 0 : Math.min(d.morale, Math.max(1, idiv(idiv(dmg, d.level + 5), 3)));

/** 物理伤害的确定部分：没有命中判定、没有暴击。counter = 反击（伤害减半）。 */
export function physical(b: Battle, a: Unit, d: Unit, counter = false) {
  const dmg = Math.min(d.hp, Math.max(1, rawPhysical(b, a, d, counter)));
  return { dmg, morale: hitMorale(d, dmg) };
}

/**
 * 士气设定：下降后不足 30 时 60% 混乱；上升（或设为 100）时，混乱中的部队按 (统御+士气)÷3 % 恢复。
 * 「不足 30」是无符号比较，请求值为负时不触发，照原版保留。
 */
export function setMorale(b: Battle, u: Unit, requested: number, evs: Ev[]): void {
  const old = u.morale;
  u.morale = Math.max(0, Math.min(100, requested));
  if (old > requested && (requested & 0xffff) < 30 && rand(b, 5) < 3 && !u.confused) {
    u.confused = true;
    evs.push({ t: 'confuse', slot: u.slot, on: true });
  }
  if (old <= requested && (old < requested || requested === 100) && u.confused && u.on) {
    if (rand(b, 100) < idiv(u.lead + u.morale, 3)) {
      u.confused = false;
      evs.push({ t: 'confuse', slot: u.slot, on: false });
    }
  }
}

/** 经验：只有我方（槽位 < 15）获得。击破敌方首位（主将）固定 +48。 */
export function expGain(a: Unit, d: Unit, dmg: number): number {
  if (!friendly(a.slot)) return 0;
  const hit = Math.min(16, d.level < a.level ? 4 : 2 * (d.level - a.level + 3));
  if (dmg !== d.hp) return hit;
  if (d.slot === 15) return hit + 48;
  return hit + (d.level > a.level ? 32 : idiv(64, a.level - d.level + 2));
}

/** 满 100 升一级，不补兵力；99 级不再获得。 */
export function addExp(u: Unit, gain: number, evs: Ev[]): void {
  if (gain <= 0 || u.level >= 99) return;
  const before = knownStrategies(u);
  const total = u.exp + gain;
  const levels = idiv(total, 100);
  u.level += levels;
  u.exp = total % 100;
  const learned = levels ? knownStrategies(u).filter((id) => !before.includes(id)) : [];
  evs.push({ t: 'exp', slot: u.slot, gain, levels, learned });
}

/** 撤退判定：兵力为 0，或混乱且士气为 0。 */
function retire(b: Battle, u: Unit, evs: Ev[], victor?: Unit): void {
  if (!u.on || !(u.hp === 0 || (u.confused && u.morale === 0))) return;
  u.on = false;
  // 以它为目标的「向目标移动」部队改为攻击最近敌人
  for (const o of b.units) if (o.mode === 0 && o.target === u.slot) (o.target = null), (o.mode = 1);
  evs.push({ t: 'retreat', slot: u.slot });
  if (victor) rollSkillBook(b, victor, u, evs);
}

/**
 * 一次物理攻击的完整结算，顺序照原版：
 * 弓兵系演出用随机数 → 伤害 → 反击掷骰 → 写兵力 → 写士气 → 攻方经验 → 反击（递归）→ 撤退判定。
 */
function strike(b: Battle, a: Unit, d: Unit, counter: boolean, evs: Ev[]): void {
  a.facingLeft = facesLeft(b, a, d);
  const sub = counter ? 7 : TB.subtype[a.cls];
  if (!counter && a.cls >= 3 && a.cls <= 5) for (let i = 0; i < 8; i++) rand(b, 16);
  const { dmg, morale } = physical(b, a, d, counter);
  const roll = TB.subtype[d.cls] === 0 ? rand(b, 150) : -1;
  const lethal = dmg === d.hp;
  const mayCounter = !counter && !lethal && roll >= 0 && d.str > roll && [0, 2, 5].includes(sub);
  const gain = expGain(a, d, dmg);
  d.hp -= dmg;
  evs.push({ t: 'hit', a: a.slot, d: d.slot, dmg, morale, counter });
  if (!lethal) setMorale(b, d, d.morale - morale, evs);
  addExp(a, gain, evs);
  if (mayCounter && !d.confused) strike(b, d, a, true, evs);
  retire(b, d, evs);
  retire(b, a, evs);
}

type Extra = 'double' | 'counter-double' | 'assist';
const trigger = (evs: Ev[], slot: number, skill: SkillId) => evs.push({ t: 'skill', slot, skill });

/** 单段命中，绝不调自身；调度层统一控制追加攻击次数和来源。 */
function specialHit(b: Battle, a: Unit, d: Unit, counter: boolean, evs: Ev[], extra?: Extra) {
  a.facingLeft = facesLeft(b, a, d);
  // 原有的弓系起手演出保留 8 次骰；新增出手不是完整回合行动，不再滚演出骰。
  if (!counter && !extra && a.cls >= 3 && a.cls <= 5) for (let i = 0; i < 8; i++) rand(b, 16);
  if (extra) trigger(evs, a.slot, extra);
  if (rollBlock(b, a, d)) {
    evs.push({ t: 'block', a: a.slot, d: d.slot, counter });
    return;
  }
  if (!d.confused && hasSkill('special', a, 'sure-hit')) trigger(evs, a.slot, 'sure-hit');
  let amount = rawPhysical(b, a, d, counter);
  if (extra) {
    const percent = extra === 'double' ? SKILL.doublePct : extra === 'counter-double' ? SKILL.doubleCounterPct : SKILL.assistPct;
    amount = idiv(amount * percent, 100);
  } else if (!counter && a.moved && hasSkill('special', a, 'charge')) {
    amount = idiv(amount * (100 + SKILL.chargeBonus), 100);
    trigger(evs, a.slot, 'charge');
  }
  if (hasSkill('special', d, 'guard')) amount = idiv(amount * (100 - SKILL.guardReduction), 100);
  if (!counter && !extra) {
    // 护卫只处理主动首击，不触发新行动、不改目标、不转嫁伤害。
    const escort = b.units.filter(u => u !== d && u.on && u.hp > 0 && !u.confused && !foes(u, d) &&
      u.skillBodyguardRound !== b.round && Math.abs(u.x - d.x) + Math.abs(u.y - d.y) === 1 &&
      hasSkill(b.combatMode, u, 'bodyguard')).sort((x, y) => x.slot - y.slot)[0];
    if (escort && amount > 1) {
      const lower = Math.max(1, idiv(amount * (100 - SKILL.bodyguardReduction), 100));
      if (lower < amount) {
        escort.skillBodyguardRound = b.round;
        amount = lower;
        trigger(evs, escort.slot, 'bodyguard');
      }
    }
    if (rollCritical(b, a)) {
      amount = Math.max(1, amount) * SKILL.criticalMultiplier;
      trigger(evs, a.slot, 'critical');
    }
  }
  const dmg = Math.min(d.hp, Math.max(1, amount));
  const morale = hitMorale(d, dmg);
  const lethal = dmg === d.hp;
  const gain = !extra || lethal ? expGain(a, d, dmg) : 0;
  d.hp -= dmg;
  evs.push({ t: 'hit', a: a.slot, d: d.slot, dmg, morale, counter });
  if (!lethal) setMorale(b, d, d.morale - morale, evs);
  addExp(a, gain, evs);
  if (!extra && hasSkill('special', a, 'lifesteal')) {
    const cap = maxHp(a.cls, a.level);
    const heal = Math.min(cap - a.hp, idiv(dmg * SKILL.drainPct, 100), idiv(cap * SKILL.drainMaxPct, 100));
    if (heal > 0) {
      a.hp += heal;
      trigger(evs, a.slot, 'lifesteal');
      evs.push({ t: 'recover', slot: a.slot, hp: heal, morale: 0 });
    }
  }
  retire(b, d, evs, a);
}

const canFollow = (b: Battle, a: Unit, d: Unit) =>
  a.on && d.on && a.hp > 0 && d.hp > 0 && !a.confused && inside(b, a.x, a.y) && attackTargets(b, a).includes(d);

/** 主攻 → 连击 → 守方反击 → 反击连击 → 同队支援；最多 5 段。后者都不能发起新交锋。 */
function specialAttack(b: Battle, a: Unit, d: Unit, evs: Ev[]) {
  specialHit(b, a, d, false, evs);
  if (hasSkill('special', a, 'double') && canFollow(b, a, d)) specialHit(b, a, d, false, evs, 'double');
  if (canFollow(b, d, a)) {
    specialHit(b, d, a, true, evs);
    if (hasSkill('special', d, 'counter-double') && canFollow(b, d, a)) specialHit(b, d, a, true, evs, 'counter-double');
  }
  if (!a.on || !d.on) return;
  const helper = b.units.filter(u => u !== a && !foes(u, a) && u.skillAssistRound !== b.round &&
    hasSkill('special', u, 'assist') && canFollow(b, u, d)).sort((x, y) => x.slot - y.slot)[0];
  if (helper) {
    helper.skillAssistRound = b.round;
    specialHit(b, helper, d, false, evs, 'assist');
  }
}

export function physicalAttack(b: Battle, a: Unit, d: Unit): Ev[] {
  const evs: Ev[] = [];
  if (b.combatMode === 'special') specialAttack(b, a, d, evs);
  else strike(b, a, d, false, evs);
  return evs;
}

const BLAST = 36; // 爆彈专用策略（strategies.json 里的「爆發」）

/** 策略能否对该格的敌军使用：攻击系（0–14）受地形限制，火系雨天不可用；爆彈不看地形天气。 */
export function strategyUsable(b: Battle, id: number, d: Unit): boolean {
  if (id === BLAST) return true;
  if (id > 14) return false; // 混乱/士气/回复系不受地形限制
  const family = idiv(id, 5);
  if (family === 0 && isRain(b.weather)) return false;
  return TB.strategyTerrain[family].includes(terrainAt(b, d.x, d.y));
}

/** 策略的作用范围：单体只有目标，十字是目标 + 上下左右，群体是自己周围一圈。 */
export function strategyArea(b: Battle, a: Unit, id: number, center?: Unit): Unit[] {
  const spec = strategySpec(id);
  if (!spec) return [];
  const side = (u: Unit) => (spec.target === 'ally' ? !foes(a, u) : foes(a, u));
  let cells: [number, number][];
  if (spec.area === 'single') cells = center ? [[center.x, center.y]] : [];
  else if (spec.area === 'cross') {
    cells = center ? [[center.x, center.y], ...TB.cardinal.map(([dx, dy]) => [center.x + dx, center.y + dy] as [number, number])] : [];
  } else cells = [[a.x, a.y], ...rangeCells(b, a.x, a.y, spec.range | 0x80)];
  const out: Unit[] = [];
  for (const [x, y] of cells) {
    const u = unitAt(b, x, y);
    if (u?.on && side(u) && !out.includes(u)) out.push(u);
  }
  return out;
}

/** MAIN.EXE 0x2cdbc：混乱除以 2，降士气除以 4；AI 的混乱预估用 0x82。 */
export function strategyHit(b: Battle, a: Unit, d: Unit, divisor: number): boolean {
  const v1 = a.int + idiv(a.level * a.int, 100);
  let threshold = idiv(d.int + idiv(d.level * d.int, 100), divisor);
  if ([12, 15, 18].includes(d.cls)) threshold *= 2;
  return rand(b, v1) > threshold;
}

/** 洞察只消耗在真正成功的策略伤害，原版命中/伤害骰已经照常掷出。 */
function strategyDamage(b: Battle, d: Unit, damage: number, evs: Ev[]): number {
  if (damage <= 1 || d.skillInsightRound === b.round || !hasSkill(b.combatMode, d, 'insight')) return damage;
  d.skillInsightRound = b.round;
  trigger(evs, d.slot, 'insight');
  return Math.max(1, idiv(damage * (100 - SKILL.insightReduction), 100));
}

/**
 * 攻击系策略的单次结算：成功判定 rand(施计方策略力) > 受计方策略力÷4（军乐队、妖术师、运输队加倍并伤害减半），
 * 伤害 = 基础威力 + 2×(智 + 等级×智÷50) − (对方智 + 对方等级×对方智÷50)，树林里的火计、雨天的水计 +25%，再加 0..伤害÷50 的随机值。
 */
function attackOne(b: Battle, a: Unit, d: Unit, id: number, evs: Ev[], fromItem: boolean): void {
  if (id === BLAST) {
    // 火药：不看智力、地形、天气，固定威力，必定命中
    const amount = Math.min(d.hp, strategyDamage(b, d, (90 + rand(b, 21)) * 15, evs));
    const lethal = amount === d.hp;
    const morale = lethal ? 0 : Math.min(d.morale, 30 + rand(b, 10));
    d.hp -= amount;
    evs.push({ t: 'cast', a: a.slot, d: d.slot, id, ok: true, dmg: amount, morale });
    if (!lethal) setMorale(b, d, d.morale - morale, evs);
    retire(b, d, evs, a);
    return;
  }
  const family = idiv(id, 5);
  const tier = TB.strategyCategory[id];
  const bound = a.int + idiv(a.level * a.int, 100);
  let threshold = idiv(d.int + idiv(d.level * d.int, 100), 4);
  const base = (4 * tier + family + 2) * 100 - (d.int + idiv(d.level * d.int, 50));
  // 道具没有施计者加成。防御超过威力时，负数不能回绕为数万点伤害。
  let dmg = fromItem ? Math.max(1,base) : (base + 2 * (a.int + idiv(a.level * a.int, 50))) & 0xffff;
  if ([12, 15, 18].includes(d.cls)) (threshold = (threshold * 2) & 0xffff), (dmg = idiv(dmg, 2));
  if ((family === 0 && terrainAt(b, d.x, d.y) === 1) || (family === 1 && isRain(b.weather))) dmg += idiv(dmg, 4);
  const roll = rand(b, bound) & 0xff;
  const ok = fromItem || roll > threshold;
  const jitter = rand(b, idiv(dmg & 0xffff, 50)); // 失败也照样消耗这次随机数
  const amount = ok ? Math.min(d.hp, strategyDamage(b, d, dmg + jitter, evs)) : 0;
  const lethal = amount === d.hp;
  const morale = lethal ? 0 : Math.min(d.morale, amount === 0 ? 0 : Math.max(1, idiv(amount, 100)));
  const gain = ok ? expGain(a, d, amount) : 0;
  d.hp -= amount;
  evs.push({ t: 'cast', a: a.slot, d: d.slot, id, ok, dmg: amount, morale });
  // 零伤害不属于补给，不应触发满士气的恢复判定。
  if (ok && !lethal && morale > 0) setMorale(b, d, d.morale - morale, evs);
  addExp(a, gain, evs);
  retire(b, d, evs, a);
}

/** 攻击系策略：按范围（单体 / 十字）依次结算。策略值由调用方扣，道具施放不扣。 */
export function castAttack(b: Battle, a: Unit, d: Unit, id: number, fromItem = false): Ev[] {
  const evs: Ev[] = [];
  const targets = strategyArea(b, a, id, d);
  if (targets.length) {
    a.facingLeft = facesLeft(b, a, d);
    evs.push({ t: 'castbegin', slot: a.slot, id });
  }
  for (const t of targets) if (strategyUsable(b, id, t)) attackOne(b, a, t, id, evs, fromItem);
  return evs;
}

/** MAIN.EXE 0x2e3d6：道具不带施计者加成；满兵时仍消耗回复骰。 */
const healPower = (b: Battle, a: Unit | undefined, base: number) => {
  const v = base + (a ? idiv(a.int * a.level, 20) : 0);
  return v + rand(b, Math.max(1, idiv(v, 10)));
};

/** 士气回复量：基本威力 + 等级÷10，再加 0–10% 的随机值。 */
const moralePower = (b: Battle, a: Unit | undefined, base: number) => {
  const v = base + (a ? idiv(a.level, 10) : 0);
  return v + rand(b, Math.max(1, idiv(v, 10)));
};

/**
 * 回复 / 混乱 / 士气系的结算。
 * - 我方：回复兵力、士气（士气上升可能解除混乱），不需要判定；
 * - 敌方：混乱 / 降士气分别判定，失败则「识破」；
 * - 十字与群体策略对范围内每个部队各判定一次。
 * 单体回复系在没有东西可回复时不能选它（由 castTargets 过滤），群体策略则随时可放。
 */
export function castSupport(b: Battle, a: Unit, d: Unit | undefined, id: number, fromItem = false): Ev[] {
  const spec = strategySpec(id);
  const evs: Ev[] = [];
  if (!spec) return evs;
  const targets = strategyArea(b, a, id, d);
  if (targets.length) {
    if (d) a.facingLeft = facesLeft(b, a, d);
    evs.push({ t: 'castbegin', slot: a.slot, id });
  }
  for (const t of targets) {
    const enemy = foes(a, t);
    const needsRoll = enemy && spec.effects.some((e) => e.type === 'status' || (e.type === 'morale' && (e.amount ?? 0) < 0));
    const ok = fromItem || !needsRoll || strategyHit(b, a, t, id <= 17 ? 2 : 4);
    const hp0 = t.hp;
    const m0 = t.morale;
    if (ok) {
      for (const e of spec.effects) {
        if (e.type === 'heal') {
          t.hp = Math.min(maxHp(t.cls, t.level), t.hp + healPower(b, fromItem ? undefined : a, e.power ?? 0));
        } else if (e.type === 'morale') {
          const amount = e.amount ?? 0;
          const delta = amount < 0
            ? Math.min(t.morale, Math.abs(amount) + idiv(a.level, 10) - idiv(t.level, 10))
            : Math.min(100 - t.morale, moralePower(b, fromItem ? undefined : a, amount));
          setMorale(b, t, t.morale + (amount < 0 ? -delta : delta), evs);
        } else if (e.type === 'status' && e.status === 'confused' && !t.confused) {
          t.confused = true;
          evs.push({ t: 'confuse', slot: t.slot, on: true });
        }
      }
    }
    evs.push({ t: 'aid', a: a.slot, d: t.slot, id, ok, hp: t.hp - hp0, morale: t.morale - m0 });
    retire(b, t, evs);
  }
  // MAIN.EXE 0x2e370：被识破也得经验；回复道具没有这笔经验。
  if (targets.length && !fromItem && friendly(a.slot)) addExp(a, spec.area === 'single' && id >= 21 && [12, 18].includes(a.cls) ? 12 : 8, evs);
  return evs;
}

/** 原版 MAIN.EXE 0x2a7d0：地形和宝物只启用恢复位，不累加恢复量。
 * 村庄/鹿砦、玉玺启用兵力与士气，兵营/援军报告只启用兵力，勅命书只启用士气。
 * 两次随机数无论是否在场都会消耗；同类宝物或恢复地形不叠加。 */
export function upkeep(b: Battle, slot: number, evs: Ev[]): void {
  const troopRoll = rand(b, 11);
  const moraleRoll = rand(b, 5);
  const u = bySlot(b, slot);
  if (!u || !u.on) return;
  const max = maxHp(u.cls, u.level);
  let hpGain = 0;
  let moraleGain = 0;
  const terrain = terrainAt(b, u.x, u.y);
  let flags = terrain === 8 || terrain === 13 ? 3 : terrain === 14 ? 1 : 0;
  for (const id of u.items) {
    if (id === 55) flags |= 2; // 勅命书
    if (id === 56) flags |= 1; // 援军报告
    if (id === 8) flags |= 3; // 玉玺；原版 0x2a8c6..0x2a8e0 的道具立即数
  }
  if (flags & 1) {
    let gain = (troopRoll + 15) * 10;
    // 回完只差不到 10 就直接补满
    if (max > u.hp + gain && u.hp + gain + 10 > max) gain = max - u.hp;
    hpGain += gain;
  }
  if (flags & 2) {
    let gain = idiv(u.lead, 10) + moraleRoll + 1;
    if (u.morale + gain < 100 && u.morale + gain + 10 > 100) gain = 100 - u.morale;
    moraleGain += gain;
  }
  if (!u.confused && u.hp > 0) {
    if (hasSkill(b.combatMode, u, 'recovery') && max > u.hp + hpGain) {
      hpGain += idiv(max * SKILL.recoveryPct, 100);
      trigger(evs, u.slot, 'recovery');
    }
    if (hasSkill(b.combatMode, u, 'focus') && u.mp < maxMp(u)) {
      u.mp = Math.min(maxMp(u), u.mp + SKILL.focusMp);
      trigger(evs, u.slot, 'focus');
    }
  }
  if (!hpGain && !moraleGain) return;
  const hp0 = u.hp;
  const m0 = u.morale;
  if (hpGain) u.hp = Math.min(max, u.hp + hpGain);
  if (moraleGain) setMorale(b, u, u.morale + moraleGain, evs);
  if (u.hp !== hp0 || u.morale !== m0) evs.push({ t: 'recover', slot, hp: u.hp - hp0, morale: u.morale - m0 });
}

/** MAIN.EXE 0x2ac38：两种来源的混乱都只按 (统御 + 士气)÷3 掷骰，没有必定恢复的时限。 */
export function conditionRecovery(b: Battle, slot: number, evs: Ev[]): void {
  const u = bySlot(b, slot);
  if (!u || !u.on || !u.confused) return;
  if (rand(b, 100) < idiv(u.lead + u.morale, 3)) {
    u.confused = false;
    evs.push({ t: 'confuse', slot, on: false });
  }
}

/** 回复道具：数值照原版道具表（豆 600、麦 1200、米 1800、酒 30 / 特级酒 40、伤药 600+30…），
 * 没有施计者加成，另加一成以内的随机数。 */
export function useItem(b: Battle, d: Unit, spec: ItemSpec, evs: Ev[]): void {
  const hp0 = d.hp;
  const m0 = d.morale;
  if (spec.heal) {
    const max = maxHp(d.cls, d.level);
    d.hp = Math.min(max, d.hp + Math.min(spec.heal + rand(b, idiv(spec.heal, 10)), max - d.hp));
  }
  if (spec.morale) {
    setMorale(b, d, d.morale + Math.min(100 - d.morale, spec.morale + rand(b, idiv(spec.morale, 10))), evs);
  }
  if (d.hp !== hp0 || d.morale !== m0)
    evs.push({ t: 'recover', slot: d.slot, hp: d.hp - hp0, morale: d.morale - m0 });
  else if (d.confused && spec.morale)
    evs.push({ t: 'recover', slot: d.slot, hp: 0, morale: 0, stillConfused: true });
}
