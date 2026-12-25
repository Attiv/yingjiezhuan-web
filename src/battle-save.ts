import { turnBudget, type Level } from './rules/turn';
import type { Battle } from './rules/types';

/** 只接受可继续操作的我军回合。增援和已撤退部队可以与在场部队共用坐标。 */
export function playableTurn(b: Battle, lv: Level | undefined): boolean {
  if (!lv || b.level !== lv.id || b.w !== lv.w || b.h !== lv.h ||
    b.stage !== 'player' || b.undo != null || !Number.isInteger(b.round) || b.round < 1 || b.round > Math.max(lv.turnLimit,turnBudget(lv,b.vars ?? {})) ||
    !Number.isInteger(b.rng) || b.rng < 0 || b.rng > 0xffffffff ||
    !b.vars || typeof b.vars !== 'object' || Array.isArray(b.vars) ||
    !Array.isArray(b.flags) || !b.flags.every(f => typeof f === 'string') ||
    !Array.isArray(b.terrain) || b.terrain.length !== lv.w * lv.h || !b.terrain.every(Number.isInteger) ||
    !Array.isArray(b.units) || !b.units.length) return false;
  const slots = new Set<number>(), cells = new Set<number>();
  for (const u of b.units) {
    if (!u || !Number.isInteger(u.slot) || u.slot < 0 || u.slot > 44 || slots.has(u.slot) ||
      typeof u.on !== 'boolean' || typeof u.name !== 'string' || !Array.isArray(u.items) ||
      !u.items.every(Number.isInteger) || !Number.isInteger(u.cls) || u.cls < 0 || u.cls > 18 ||
      ![u.hp, u.mp, u.level, u.morale, u.exp, u.mode].every(Number.isFinite)) return false;
    slots.add(u.slot);
    if (!u.on) continue;
    const cell = u.y * b.w + u.x;
    if (![u.x, u.y].every(Number.isInteger) || u.x < 0 || u.x >= b.w || u.y < 0 || u.y >= b.h || cells.has(cell)) return false;
    cells.add(cell);
  }
  return true;
}

export function battleLabel(lv: Level) {
  if (lv.id === 'c3_s2_b6') return '雒之戰（一）· 龐統遇伏';
  if (lv.id === 'c3_s2_b10') return '雒之戰（二）· 再攻雒城';
  return lv.name;
}
