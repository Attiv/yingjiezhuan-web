/**
 * 修改器（作弊面板）的纯逻辑：密码、数值范围、一键装备、战场同步。
 * 界面在 main.ts，这一层不碰 DOM，单测直接调。
 */
import { specOf } from './data/items';
import { officers } from './data/game';
import { maxHp, maxMp, moveCost, unitAt } from './rules/core';
import type { Battle, CombatMode, Roster, Unit } from './rules/types';
import { MAX_BOOK_STACK, canLearnSkill, isSkillId, learnedSkills, type SkillId } from './rules/skills';
import type { Story } from './story';

/** 左上角连点三下后要输入的密码。 */
export const TRAINER_PASSWORD = '1122';

export type EquipSlot = 'weapon' | 'armor' | 'horse';
export const EQUIP_SLOTS: EquipSlot[] = ['weapon', 'armor', 'horse'];

/** 一键装备兜底的最强三件：霸者劍、孫子兵法、赤兎馬（包袱里没有时才发）。 */
export const BEST_OF: Record<EquipSlot, number> = { weapon: 59, armor: 3, horse: 7 };

/** 一键装备顺带补齐的宝物：玉璽（每回合恢复 150～250 兵力及统御÷10＋1～5 士气）。宝物不占三个装备位，可与兵器铠甲马同带。 */
export const BEST_TREASURE = 8;

/** 这件道具算哪个装备位。马是原版的「移动力加成」类饰品（玉璽、勅命書不算）。 */
export function slotOf(id: number): EquipSlot | 'other' {
  const s = specOf(id);
  if (!s) return 'other';
  if (s.kind === 'weapon') return 'weapon';
  if (s.kind === 'armor') return 'armor';
  if (s.kind === 'accessory' && s.move > 0) return 'horse';
  return 'other';
}

/** 同类装备的比较值：兵器比攻击、防具比防御、马比移动。 */
export function equipScore(id: number): number {
  const s = specOf(id);
  if (!s) return 0;
  switch (slotOf(id)) {
    case 'weapon': return s.atk;
    case 'armor': return s.def;
    case 'horse': return s.move;
    default: return 0;
  }
}

export const clampLevel = (n: number) => Math.max(1, Math.min(99, Math.round(Number.isFinite(n) ? n : 1)));
export const clampExp = (n: number) => Math.max(0, Math.min(99, Math.round(Number.isFinite(n) ? n : 0)));
export const clampGold = (n: number) => Math.max(0, Math.min(9_999_999, Math.floor(Number.isFinite(n) ? n : 0)));

/** 修改一名我军武将的三项基础能力。 */
export function maxStats(r: Roster[string]): void {
  r.lead = 100;
  r.str = 100;
  r.int = 100;
}

/** 原武将保留；复制成长入队，战场有空位时在我军附近独立登场。 */
export function recruitOfficer(story: Pick<Story, 'party' | 'roster'>, id: string, battle?: Battle): Unit | undefined {
  const template = officers[id];
  if (!Object.hasOwn(officers, id)) throw new Error('武將不存在。');
  if (story.party.includes(id)) throw new Error('武將已在我方隊伍中。');
  const source = battle?.units.find((u) => u.on && u.key === id);
  const stats = source ?? story.roster[id] ?? template;
  const r: Roster[string] = {
    level: stats.level, exp: 'exp' in stats ? stats.exp : 0, cls: stats.cls ?? template.cls,
    lead: stats.lead ?? template.lead, str: stats.str ?? template.str, int: stats.int ?? template.int,
    items: [...(stats.items ?? [])], trainerCopy: true,
  };
  story.roster[id] = r;
  story.party.push(id);
  if (!battle) return;
  const slot = Array.from({ length: 15 }, (_, i) => i).find((i) => !battle.units.some((u) => u.slot === i));
  const anchor = battle.units.find((u) => u.on && u.slot < 15 && u.mode === 7);
  if (slot === undefined || !anchor) return;
  let at: [number, number] | undefined, distance = Infinity;
  for (let y = 0; y < battle.h; y++) for (let x = 0; x < battle.w; x++) {
    if (unitAt(battle, x, y) || moveCost(r.cls!, battle.terrain[y * battle.w + x]) === 255) continue;
    const d = Math.abs(x - anchor.x) + Math.abs(y - anchor.y);
    if (d < distance) { at = [x, y]; distance = d; }
  }
  if (!at) return;
  const unit: Unit = {
    ...template, ...r, slot, key: id, cls: r.cls!, exp: r.exp, items: [...r.items],
    x: at[0], y: at[1], mode: 7, on: true, moved: false, acted: false,
    hp: source?.hp ?? maxHp(r.cls!, r.level), mp: 0, morale: source?.morale ?? 100,
    confused: false, confusedTurns: 0, target: null, goal: null, commander: false,
  };
  unit.mp = source?.mp ?? maxMp(unit);
  battle.units.push(unit);
  return unit;
}

/** 包袱里该部位最好的一件；没有返回 -1。 */
export function bestInBag(bag: number[], slot: EquipSlot): number {
  let at = -1;
  let best = -1;
  bag.forEach((id, i) => {
    if (slotOf(id) !== slot) return;
    const score = equipScore(id);
    if (score > best) {
      best = score;
      at = i;
    }
  });
  return at;
}

/**
 * 一键装备：身上每个部位留最好的一件，其余装备放回包袱；
 * 再从包袱里挑更好的换上，包袱里没有这一部位就发最强的那件；
 * 顺带补齐玉璽（只留一件，多出来的回包袱）。
 * 已经穿着最好的装备时不会重复发（连点两次不会刷出一堆霸者劍）。
 */
export function equipBest(items: number[], bag: number[]): number[] {
  const keep: number[] = [];
  const worn: Partial<Record<EquipSlot, number>> = {};
  let seal = false;
  for (const id of items) {
    if (id === BEST_TREASURE) {
      if (seal) bag.push(id); // 多的玉璽回包袱，留着给别人
      seal = true;
      continue;
    }
    const slot = slotOf(id);
    if (slot === 'other') {
      keep.push(id);
      continue;
    }
    const cur = worn[slot];
    if (cur === undefined || equipScore(id) > equipScore(cur)) {
      if (cur !== undefined) bag.push(cur);
      worn[slot] = id;
    } else {
      bag.push(id);
    }
  }
  for (const slot of EQUIP_SLOTS) {
    const at = bestInBag(bag, slot);
    const fromBag = at >= 0 ? equipScore(bag[at]) : -1;
    const now = worn[slot] === undefined ? -1 : equipScore(worn[slot]!);
    if (now >= fromBag && now >= 0) continue;
    if (at >= 0) {
      if (worn[slot] !== undefined) bag.push(worn[slot]!); // 换下来的旧装备回包袱
      worn[slot] = bag.splice(at, 1)[0];
    } else {
      worn[slot] = BEST_OF[slot];
    }
  }
  // 玉璽不占装备位：包袱里有就拿来，没有就发一件（同一件宝物只带一次）
  if (!seal) {
    const at = bag.indexOf(BEST_TREASURE);
    if (at >= 0) bag.splice(at, 1);
  }
  return [...keep, ...EQUIP_SLOTS.map((s) => worn[s]).filter((v): v is number => v !== undefined), BEST_TREASURE];
}

/** 往包袱里塞 n 个同类道具（1–99）。 */
export function giveItem(bag: number[], id: number, n = 1): void {
  const k = Math.max(1, Math.min(99, Math.floor(n) || 1));
  for (let i = 0; i < k; i++) bag.push(id);
}

/**
 * 把修改后的成长同步到战场上这支部队：等级、兵种、经验、道具，
 * 兵力与策略值按新的上限补满（修改器不讲究「慢慢养」）。
 */
export function syncUnit(u: Unit, r: Roster[string]): void {
  u.level = r.level;
  u.exp = r.exp;
  if (r.cls !== undefined) u.cls = r.cls;
  u.lead = r.lead ?? u.lead;
  u.str = r.str ?? u.str;
  u.int = r.int ?? u.int;
  u.items = [...r.items];
  u.hp = maxHp(u.cls, u.level);
  u.mp = maxMp(u);
}

/** Skill edits are separate from heals, equipment granting and ordinary bag changes. */
export function setTrainerSkillBook(mode: CombatMode, story: Pick<Story, 'skillBooks'>, id: unknown, count: number): boolean {
  if (mode !== 'special' || !isSkillId(id) || !Number.isInteger(count) || count < 0 || count > MAX_BOOK_STACK) return false;
  if (count === 0) {
    if (story.skillBooks) delete story.skillBooks[id];
  } else (story.skillBooks ??= {})[id] = count;
  return true;
}

type PartyState = Pick<Story, 'party' | 'roster'>;

function trainerControlledUnits(story: PartyState, id: string, battle?: Battle) {
  return battle?.units.filter((u) => u.key === id && u.slot >= 0 && u.slot < 15 && u.mode === 7
    && (!story.roster[id]?.trainerCopy || u.trainerCopy)) ?? [];
}

/** The player-owned roster and controlled battlefield copy are distinct from same-name enemy or scripted ally units. */
export function trainerSkillLearner(story: PartyState, id: string, battle?: Battle) {
  if (!Object.hasOwn(officers, id) || !story.party.includes(id)) return;
  const o = officers[id], r = story.roster[id], units = trainerControlledUnits(story, id, battle);
  const u = units.find((unit) => unit.on) ?? units[0];
  return { key: id, name: o.name, face: o.face, cls: u?.cls ?? r?.cls ?? o.cls,
    learnedSkills: learnedSkills(u?.learnedSkills ?? r?.learnedSkills), isPlayer: true,
    ...(u ? { slot: u.slot, mode: u.mode } : {}) };
}

export function editTrainerSkill(
  mode: CombatMode, story: PartyState, officer: string, id: SkillId, action: 'grant' | 'forget', battle?: Battle,
): boolean {
  if (mode !== 'special' || (battle && battle.combatMode !== 'special') || !isSkillId(id)) return false;
  const learner = trainerSkillLearner(story, officer, battle);
  if (!learner) return false; // no NPC or enemy can be targeted via injected IDs
  const current = learner.learnedSkills;
  if (action === 'grant' ? !canLearnSkill(learner, id) : !current.includes(id)) return false;
  const o = officers[officer];
  const r = (story.roster[officer] ??= { level: o.level, exp: 0, items: [...(o.items ?? [])] });
  const next = action === 'grant' ? [...current, id] : current.filter((skill) => skill !== id);
  r.learnedSkills = next;
  for (const u of trainerControlledUnits(story, officer, battle)) {
    u.learnedSkills = [...next]; // avoid aliasing roster or replenishing HP/MP
  }
  return true;
}
