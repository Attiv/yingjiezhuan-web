import { MAX_BOOK_STACK, PASSIVE_SKILLS, SKILL_IDS, canLearnSkill, isSkillId, learnedSkills as readLearnedSkills, type SkillBooks, type SkillId } from './rules/skills';
import type { CombatMode } from './rules/types';

/** Optional save fields: reject unknown identifiers, junk types and useful duplicates without rejecting an old save. */
export function readSkillBooks(value: unknown): SkillBooks {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return {};
  const raw = value as Record<string, unknown>;
  return Object.fromEntries(SKILL_IDS.flatMap((id) => {
    if (!Object.prototype.hasOwnProperty.call(raw, id)) return [];
    const n = raw[id];
    return typeof n === 'number' && Number.isSafeInteger(n) && n > 0 ? [[id, Math.min(n, MAX_BOOK_STACK)]] : [];
  }));
}
export { readLearnedSkills };

export function totalBooks(books?: SkillBooks) {
  return SKILL_IDS.reduce((sum, id) => sum + (books?.[id] ?? 0), 0);
}

/** Skills are never ordinary inventory items, and earned books survive mode changes. */
type Purse = { gold: number; skillBooks?: SkillBooks };
export function buySkillBook(mode: CombatMode, purse: Purse, id: SkillId): boolean {
  if (mode !== 'special' || !isSkillId(id)) return false;
  const count = purse.skillBooks?.[id] ?? 0, price = PASSIVE_SKILLS[id].price;
  if (count >= MAX_BOOK_STACK || !Number.isFinite(purse.gold) || purse.gold < price) return false;
  (purse.skillBooks ??= {})[id] = count + 1;
  purse.gold -= price;
  return true;
}
type Learner = Parameters<typeof canLearnSkill>[0];
export function learnSkillBook(mode: CombatMode, purse: Purse, user: Learner, id: SkillId): boolean {
  if (mode !== 'special' || !isSkillId(id)) return false;
  const books = purse.skillBooks, count = books?.[id] ?? 0;
  if (!books || count <= 0 || !canLearnSkill(user, id)) return false;
  if (count === 1) delete books[id];
  else books[id] = count - 1;
  user.learnedSkills = [...readLearnedSkills(user.learnedSkills), id];
  return true;
}

/** Settle victory only; delete the battle's pending reward at the call site before crediting it. */
export function addSkillBookLoot(purse: Purse, loot: SkillBooks) {
  for (const id of SKILL_IDS) {
    const extra = loot[id] ?? 0;
    if (extra > 0) {
      const books = (purse.skillBooks ??= {});
      books[id] = Math.min(MAX_BOOK_STACK, (books[id] ?? 0) + extra);
    }
  }
}
