import game from '../data/game.json';
import tables from '../data/tables.json';
import { isLiMing, isPlaceholderFace, LI_MING_ID, officerFace, officerKey, officerName } from '../officer-identity';
import { toSimplified } from '../zh';
import type { Battle, CombatMode, Ev, Unit } from './types';

/** 特殊模式参数；这些是本项目设计，不是 DOS 或其他作品的数值。 */
export const PASSIVE_BALANCE = {
  bonusMove: 1, drainPct: 20, drainMaxPct: 8, doublePct: 45, doubleCounterPct: 45,
  assistPct: 40, guardReduction: 12, chargeBonus: 15, recoveryPct: 5, focusMp: 3, dropPercent: 1,
  criticalChance: 15, criticalMultiplier: 2, bodyguardReduction: 18, insightReduction: 25,
  blockMin: 5, blockMax: 25, blockLeadDivisor: 4,
} as const;
const book = (name: string, description: string, price: number, requiresAttack = false, playerOnly = false) =>
  ({ name, description, price, requiresAttack, playerOnly });
const CATALOG = {
  march: book('疾行', '移动力 +1。混乱仍不能下令。', 260),
  pathfinder: book('踏险', '树林与山地可走可停；原能通行者不加成本。不能涉水、越墙或过火。', 300),
  lifesteal: book('饮血', '首击或首次反击回复实伤的 20%，最多自身最大兵力的 8%；追加击不吸血。', 360, true),
  double: book('连击', '普通攻击后若敌仍在射程，补一次 45% 伤害；不能再次续击。', 480, true),
  'counter-double': book('反击连击', '合法反击后再补一次，伤害为反击基础值的 45%；不可二次触发反击。', 380, true),
  assist: book('同仇敌忾', '同阵营队友普攻完毕，目标在自己射程时补击 40%。每回合一次；每场交锋最多一人补击。', 460, true),
  guard: book('坚守', '所受物理伤害减少 12%，最低仍受 1 点；不减策略伤害。', 320),
  charge: book('突阵', '本回合实际移动后，主动第一击物理伤害 +15%；不加反击、连击或协击。', 340, true),
  recovery: book('整军', '本方回合开始，未混乱且尚在场时恢复最大兵力的 5%，不超上限。', 340),
  focus: book('凝神', '本方回合开始，未混乱时回复 3 点策略值，不超上限。', 260),
  critical: book('会心一击', `仅我方可操作武将。主动普攻首击有 ${PASSIVE_BALANCE.criticalChance}% 几率造成双倍兵力伤害；不是多打一次。`, 520, true, true),
  breakthrough: book('突击移动', '移动时无视敌军邻格停步，可经过敌军格但不能在占用格停下；移动力与地形限制不变。', 360),
  bodyguard: book('护卫', `上下左右的同阵营队友遭到主动普攻首击时，代为减免 ${PASSIVE_BALANCE.bodyguardReduction}% 伤害，不承伤、不移动。每位护卫每回合一次，单击不叠加。`, 380),
  'sure-hit': book('必中', '自己发动的物理攻击不会被格挡，普通攻击、反击、连击和协击均有效。不改变射程、伤害或策略命中。', 440, true),
  insight: book('洞察', `每回合首次被攻击策略命中时减免 ${PASSIVE_BALANCE.insightReduction}% 伤害，含火药；不影响命中判定。`, 340),
} as const;
export type SkillId = keyof typeof CATALOG;
export type SkillBooks = Partial<Record<SkillId, number>>;
export const SKILL_IDS = Object.keys(CATALOG) as SkillId[];
export const PASSIVE_SKILLS = Object.fromEntries(SKILL_IDS.map(id => [id, { id, ...CATALOG[id] }])) as
  Record<SkillId, Readonly<{ id: SkillId; name: string; description: string; price: number; requiresAttack: boolean; playerOnly: boolean }>>;
export const MAX_LEARNED_SKILLS = 2;
export const MAX_BOOK_STACK = 99;
export const isSkillId = (value: unknown): value is SkillId => typeof value === 'string' && Object.hasOwn(CATALOG, value);
export const learnedSkills = (value: unknown): SkillId[] => Array.isArray(value)
  ? [...new Set(value.filter(isSkillId))].slice(0, MAX_LEARNED_SKILLS) : [];

type SkillUnit = { key?: string; name?: string; face?: string; cls: number; lead?: number; str?: number; int?: number; learnedSkills?: readonly SkillId[]; slot?: number; mode?: number; isPlayer?: boolean };
const specialties: Partial<Record<string, SkillId>> = {
  liu_bei: 'assist', guan_yu: 'counter-double', zhang_fei: 'double', zhao_yun: 'march',
  zhuge_liang: 'focus', pang_tong: 'focus', ma_chao: 'charge', huang_zhong: 'sure-hit',
  wei_yan: 'lifesteal', zhou_cang: 'pathfinder', cao_cao: 'guard', lu_bu: 'double',
  hua_xiong: 'guard', diao_chan: 'assist', guo_jia: 'focus', zhang_liao: 'guard',
  xiahou_dun: 'counter-double', sun_shangxiang: 'assist', gan_ning: 'pathfinder',
};
const canon = game.officers as Record<string, SkillUnit>;
const canonNames = new Map(Object.entries(canon).map(([key, u]) => [u.name, key]));
const genericNames = new Set([...tables.classNames, '步兵隊', '步兵队', '弓兵隊', '弓兵队', '騎兵隊', '骑兵队',
  '軍樂隊', '军乐队', '賊兵', '贼兵', '武術家', '猛獸師', '猛兽师', '運輸隊', '异民族', '異民族', '民眾']);
const namedIdentity = (u: SkillUnit) => Boolean(u.key && u.name && !genericNames.has(u.name) && !/^[？?]+$/.test(u.name));
/** 独立槽位 key（如 person_257）不代表实名；反之，有名字的原作-编号武将可能共用兵种头像。 */
const namedInLevels = new Map<string, SkillUnit>();
for (const b of Object.values(game.battles)) {
  for (const u of [...b.units, ...Object.values(b.groups).flat()]) {
    if (u.key && namedIdentity(u) && !namedInLevels.has(u.key)) namedInLevels.set(u.key, u);
  }
}
// 用确定的实名资料填补旧档缺 key 的漏洞。发音、职业名或任意同名自订头像不足以认定。
const nameLookup = (name?: string) => toSimplified(officerName(name));
const namedByNormalizedName = new Map<string, Map<string, SkillUnit>>();
for (const [key, source] of [...Object.entries(canon), ...namedInLevels]) {
  const name = nameLookup(source.name);
  if (!name || genericNames.has(name)) continue;
  const entries = namedByNormalizedName.get(name) ?? new Map<string, SkillUnit>();
  if (!entries.has(key)) entries.set(key, source);
  namedByNormalizedName.set(name, entries);
}
function originalNamedKey(u: SkillUnit): string | undefined {
  const key = officerKey(u.key);
  if (isLiMing(u)) return LI_MING_ID;
  if (Object.hasOwn(canon, key)) return key;
  const rawName = officerName(u.name);
  const canonKey = canonNames.get(rawName);
  // 已有资料 key 的常规路径不变；李明另用上面带头像校验的分支。
  if (key && canonKey && canonKey !== LI_MING_ID) return canonKey;
  if (key && namedInLevels.has(key)) return key;
  const options = namedByNormalizedName.get(nameLookup(rawName));
  if (!options) return;
  const face = officerFace(u.face);
  const candidates = [...options].filter(([id, source]) => id !== LI_MING_ID && (
    isPlaceholderFace(face) ? u.cls === source.cls : officerFace(source.face) === face
  ));
  const canonical = candidates.filter(([id]) => Object.hasOwn(canon, id));
  if (canonical.length === 1) return canonical[0][0];
  return candidates.length === 1 ? candidates[0][0] : undefined;
}
const cannotAttack = (cls: number) => (tables.range[cls] ?? 255) === 255;
const keyChoice = (key: string, pool: readonly SkillId[]) => {
  let index = 0;
  for (const c of key) index = (Math.imul(index, 33) + c.charCodeAt(0)) >>> 0;
  return pool[index % pool.length];
};
/** 一名武将一项本领。同一真人的备用关卡 ID、转职不洗掉熟悉的默认技。 */
function defaultSkillFor(u: SkillUnit): SkillId | undefined {
  const key = originalNamedKey(u) ?? officerKey(u.key);
  if (!key) return;
  const original = (Object.hasOwn(canon, key) ? canon[key] : namedInLevels.get(key)) ??
    (namedIdentity(u) && /^faces\//.test(officerFace(u.face)) ? u : undefined);
  if (!original) return;
  const cls = original.cls;
  const named = Object.hasOwn(specialties, key) ? specialties[key] : undefined;
  if (named && !(PASSIVE_SKILLS[named].requiresAttack && cannotAttack(cls))) return named;
  const identity = original.name ?? key;
  if (cannotAttack(cls)) return keyChoice(identity, ['guard', 'march', 'recovery']);
  if ([12, 15, 18].includes(cls) || (original.int ?? 0) >= 88) return keyChoice(identity, ['focus', 'recovery', 'guard']);
  if (cls >= 3 && cls <= 5) return keyChoice(identity, ['assist', 'guard', 'focus']);
  if (cls >= 6 && cls <= 8) return keyChoice(identity, ['march', 'charge', 'guard']);
  if ([9, 10, 11, 13, 16].includes(cls)) return keyChoice(identity, ['pathfinder', 'recovery', 'guard']);
  return keyChoice(identity, ['guard', 'recovery', 'charge']);
}
export function defaultSkillsFor(u: SkillUnit): SkillId[] {
  const id = defaultSkillFor(u);
  return id ? [id] : [];
}
/** 战场身份由槽位及真实手动指挥状态判定；营地仅在明确属于我军名册时可授权。 */
export function playerSkillEligible(u: SkillUnit): boolean {
  if (u.slot !== undefined || u.mode !== undefined) {
    return Number.isInteger(u.slot) && u.slot! >= 0 && u.slot! < 15 && u.mode === 7;
  }
  return u.isPlayer === true;
}
const skillAllowed = (u: SkillUnit, id: SkillId) =>
  !(PASSIVE_SKILLS[id].playerOnly && !playerSkillEligible(u)) && !(PASSIVE_SKILLS[id].requiresAttack && cannotAttack(u.cls));
export function canLearnSkill(u: SkillUnit, id: SkillId): boolean {
  if (!isSkillId(id) || !skillAllowed(u, id)) return false;
  const learned = learnedSkills(u.learnedSkills);
  return learned.length < MAX_LEARNED_SKILLS && !learned.includes(id) && !defaultSkillsFor(u).includes(id);
}
export function activeSkills(mode: CombatMode, u: SkillUnit): SkillId[] {
  return mode !== 'special' ? [] : [...new Set([...defaultSkillsFor(u), ...learnedSkills(u.learnedSkills)])]
    .filter(id => skillAllowed(u, id));
}
export const hasSkill = (mode: CombatMode, u: SkillUnit, id: SkillId): boolean =>
  mode === 'special' && skillAllowed(u, id) &&
  (defaultSkillFor(u) === id || (u.learnedSkills?.includes(id) === true && learnedSkills(u.learnedSkills).includes(id)));

/** 角色面板和实际规则共用一个概率；混乱时无法格挡。 */
export function blockChance(lead: number, confused = false): number {
  if (confused) return 0;
  return Math.max(PASSIVE_BALANCE.blockMin, Math.min(PASSIVE_BALANCE.blockMax,
    Math.floor((Number.isFinite(lead) ? lead : 0) / PASSIVE_BALANCE.blockLeadDivisor)));
}

const nextPercent = (seed: number) => {
  const ceiling = Math.floor(0x100000000 / 100) * 100;
  do { seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0; } while (seed >= ceiling);
  return seed;
};

/** 15 个等概率槽独立于普通命中骰、格挡和技能书奖品流。 */
export function rollCritical(b: Battle, u: Unit): boolean {
  if (b.combatMode !== 'special' || !u.on || u.hp <= 0 || u.confused || !hasSkill(b.combatMode, u, 'critical')) return false;
  const seed = b.skillCritRng = nextPercent(b.skillCritRng ?? ((b.rng ^ 0x7e5b923d) >>> 0));
  return seed % 100 < PASSIVE_BALANCE.criticalChance;
}

/** 防守方每段真正攻来的物理攻击至多判定一次，流随战斗保存。 */
export function rollBlock(b: Battle, a: Unit, d: Unit): boolean {
  if (b.combatMode !== 'special' || !d.on || d.hp <= 0 || hasSkill(b.combatMode, a, 'sure-hit')) return false;
  const chance = blockChance(d.lead, d.confused);
  if (!chance) return false;
  const seed = b.skillBlockRng = nextPercent(b.skillBlockRng ?? ((b.rng ^ 0x4ad6907f) >>> 0));
  return seed % 100 < chance;
}

export const pathfinderTerrain = (terrain: number) => terrain === 1 || terrain === 2;

/** 单独的奖品随机流，拒绝余数区间，不吃原版战斗骰。 */
function lootRandom(b: Battle, bound: number, highBits = false): number {
  let seed = b.skillLootRng ?? ((b.rng ^ 0xa671bd11) >>> 0);
  const ceiling = Math.floor((highBits ? 0x1000000 : 0x100000000) / bound) * bound;
  const sample = () => highBits ? seed >>> 8 : seed;
  do { seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0; } while (sample() >= ceiling);
  b.skillLootRng = seed;
  return sample() % bound;
}

export function rollSkillBook(b: Battle, victor: Unit, defeated: Unit, evs: Ev[]): void {
  if (b.combatMode !== 'special' || victor.slot >= 15 || defeated.slot < 15 || defeated.hp !== 0 || defeated.on ||
      b.skillLootChecked?.includes(defeated.slot) || b.flags.includes(`dead:${defeated.slot}`)) return;
  (b.skillLootChecked ??= []).push(defeated.slot);
  if (lootRandom(b, 100) >= PASSIVE_BALANCE.dropPercent) return;
  // Choose the table entry from higher bits. An independent unbiased roll avoids
  // correlations from using consecutive low bits of the power-of-two RNG.
  const skill = SKILL_IDS[lootRandom(b, SKILL_IDS.length, true)];
  const books = (b.skillBookLoot ??= {});
  const count = books[skill] ?? 0;
  if (count >= MAX_BOOK_STACK) return;
  books[skill] = count + 1;
  evs.push({ t: 'skill-book', slot: victor.slot, skill });
}
