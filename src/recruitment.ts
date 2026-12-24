import { level, officers, SCRIPT } from './data/game';
import { maxHp, maxMp, moveCostFor } from './rules/core';
import type { Battle, Flag, Roster, Unit } from './rules/types';
import { RECRUIT_MIGRATION_VERSION, type Story } from './story';

type Profile = { level: number; cls: number };

// 只在首次归附时取对应关卡的编制。同一武将此前可能在多关担任敌将。
const sources: Record<string, string[]> = {
  c1_s2_b3: ['orig_p375'], c1_s2_b4: ['orig_p223'], c1_s2_b5: ['orig_p228'],
  c3_s0_b9: ['gong_zhi'], c3_s0_b13: ['huang_zhong', 'wei_yan'],
  c3_s2_b10: ['wu_yi', 'wu_lan', 'lei_tong', 'li_yan', 'fei_guan'],
  c3_s2_b14: ['ma_chao', 'ma_dai'],
  c3_s2_b16: ['meng_da', 'huang_quan', 'huo_jun', 'wu_ban', 'chen_shi', 'orig_p34'],
  c4_s1_b2: ['jiang_wei', 'orig_p234', 'orig_p235', 'orig_p236'],
  c4_s1_b7: ['zhang_liao'],
};
const recruitmentBattle = new Map(Object.entries(sources).flatMap(([battle, ids]) =>
  ids.map(id => [id, battle] as const)));

// 襄阳的友军数据仅有初始模板。三列分别是立即结盟、西陵后结盟、夷陵后结盟。
// https://www.xycq.org.cn/forum/thread-12663-1-43.html
const wu: Record<string, [number, number, number, number]> = {
  person_150: [15, 47, 53, 56], gan_ning: [13, 40, 51, 53], orig_p166: [8, 40, 51, 53],
  xu_sheng: [2, 39, 50, 53], ding_feng: [2, 38, 49, 52],
};

export function recruitProfile(id: string, flags: Record<string, Flag>): Profile | undefined {
  if (Object.hasOwn(wu, id)) {
    const [cls, early, middle, late] = wu[id];
    const rank = flags.orig_f132 ? early : flags.orig_f136 ? middle :
      flags['c3_s4_b6.won'] ? late : flags['c3_s4_b4.won'] ? middle : early;
    return { level: rank, cls };
  }
  let battle = recruitmentBattle.get(id);
  if (id === 'wang_ping') {
    if (flags['c3_s3_b10.won']) battle = 'c3_s3_b10';
    else if (flags['c3_s3_b6.won']) battle = 'c3_s3_b6';
    else if (flags.orig_route_c3_s3_b5 === 2) battle = 'c3_s3_b10';
    else if (flags.orig_route_c3_s3_b5 === 1) battle = 'c3_s3_b6';
  }
  if (battle === 'c4_s1_b2' && (flags['c4_s1_b2_f38.won'] || flags['c4_s1_b2_f38.lost'])) battle += '_f38';
  if (!battle) return;
  const unit = level(battle)?.units.find(u => u.slot >= 15 && u.key === id);
  if (unit) return { level: unit.level, cls: unit.cls };
}

export function enlist(st: Story, id: string, initial: () => Roster[string]) {
  if (!st.party.includes(id)) st.party.push(id);
  // 长安失利仍会走归队剧情，但战败不会写回整支部队的成长。
  if (id === 'xu_shu' && st.script === SCRIPT.id && st.flags.orig_join_xu_shu &&
      (st.flags['c4_s1_b3.lost'] || st.flags['c4_s1_b3_f38.lost'])) {
    const enemy = level('c4_s1_b3')?.units.find(u => u.key === id && u.slot >= 15);
    const prev = st.roster[id] ??= initial();
    if (enemy && prev.level < enemy.level) prev.level = enemy.level;
  }
  if (st.roster[id]) return;
  const profile = st.script === SCRIPT.id ? recruitProfile(id, st.flags) : undefined;
  st.roster[id] = { ...initial(), ...profile };
}

// 旧战斗中按原有比例保留兵力、策略值，撤退部队不复活。
function updateUnit(b: Battle, u: Unit, profile: Profile, gain: number) {
  const hp = maxHp(u.cls, u.level), mp = maxMp(u);
  const oldClass = u.cls;
  u.level = Math.min(99, u.level + gain);
  if (u.cls === officers[u.key!].cls) u.cls = profile.cls;
  const scale = (v: number, from: number, to: number) =>
    v <= 0 || !to ? 0 : Math.max(1, Math.min(to, Math.round(v * to / Math.max(1, from))));
  u.hp = scale(u.hp, hp, maxHp(u.cls, u.level));
  u.mp = scale(u.mp, mp, maxMp(u));
  if (u.on && oldClass !== u.cls && moveCostFor(b, u, b.terrain[u.y * b.w + u.x]) === 255)
    u.skillTerrainStop = [u.x, u.y];
}

export function repairRecruits({ story: st, battle }: { story: Story; battle?: Battle }): string[] {
  if (st.script !== SCRIPT.id || !st.roster || !st.flags ||
      (st.recruitMigrationVersion ?? 0) >= RECRUIT_MIGRATION_VERSION) return [];
  const changed: string[] = [];
  for (const [id, r] of Object.entries(st.roster)) {
    const base = officers[id];
    if (!base || !r || r.trainerCopy || !Number.isInteger(r.level) || r.level < base.level) continue;
    const target = recruitProfile(id, st.flags);
    // 只补低于应有入队等级的旧档。高等级、手动转职和重复读档都不会被重置。
    if (!target || r.level >= target.level) continue;
    const gain = target.level - base.level;
    r.level = Math.min(99, r.level + gain);
    if (r.cls === undefined || r.cls === base.cls) r.cls = target.cls;
    if (battle) for (const u of battle.units) {
      if (u.slot < 15 && u.mode === 7 && !u.trainerCopy && u.key === id) updateUnit(battle, u, target, gain);
    }
    changed.push(id);
  }
  if (battle?.level === 'c4_s0_b5') for (const u of battle.units) {
    if (!u.key || !Object.hasOwn(wu, u.key) || u.slot >= 15 || u.trainerCopy) continue;
    const target = recruitProfile(u.key, st.flags)!;
    if (!officers[u.key] || u.level !== officers[u.key].level) continue;
    updateUnit(battle, u, target, target.level - u.level);
    changed.push(u.key);
  }
  // 即使本次无人需要补偿，也不能在玩家之后调级时重新迁移。
  st.recruitMigrationVersion = RECRUIT_MIGRATION_VERSION;
  return changed;
}

export function allyProfiles(st: Story, battleId: string): Roster {
  if (st.script !== SCRIPT.id || battleId !== 'c4_s0_b5') return st.roster;
  const roster = { ...st.roster };
  for (const id of Object.keys(wu)) {
    const target = recruitProfile(id, st.flags)!;
    const prior = roster[id];
    const items = prior?.items ?? officers[id]?.items ?? level(battleId)?.units.find(u => u.key === id)?.items ?? [];
    if (!prior || prior.level < target.level) roster[id] = { ...prior, ...target, exp:prior?.exp ?? 0, items:[...items] };
  }
  return roster;
}
