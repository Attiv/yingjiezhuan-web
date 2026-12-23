import { officers } from './data/game';
import { isEquipment, specOf } from './data/items';
import { friendly } from './rules/core';
import type { Deploy } from './rules/turn';
import type { Battle } from './rules/types';
import type { Script, Story } from './story';

const knownOfficer = (id: unknown): id is string => typeof id === 'string' && Object.hasOwn(officers, id);

/** 和默认编成一样，关卡指定的武将优先。沿用时保留空位，留给玩家自己补。 */
export function recallDeploy(last: string[], party: string[], rules: Deploy): string[] {
  const ids = [...rules.required, ...last.filter(id => party.includes(id))];
  const lineup = [...new Set(ids)].filter(id => knownOfficer(id) && (!rules.allowed || rules.allowed.includes(id)) && !rules.forbidden.includes(id))
    .slice(0, Math.min(rules.max, rules.slots.length));
  return lineup.some(id => last.includes(id)) ? lineup : [];
}

/** 在 harvest 写回成长前结算。撤退的也记，尚未入场的增援不记。 */
export function recordVictory(st: Story, b: Battle, kills: (slot: number) => number) {
  if (b.stage !== 'won') return;
  const members: NonNullable<Story['victories']>[number]['officers'] = {};
  for (const u of b.units) {
    const id = u.key ?? u.name;
    if (u.mode !== 7 || !friendly(u.slot) || !knownOfficer(id)) continue;
    if (u.group && !b.vars[`__spawned_${u.group}`]) continue;
    const before = u.joinedAtLevel ?? st.roster[id]?.level ?? officers[id].level;
    members[id] = { before, after: u.level, kills: kills(u.slot) };
  }
  if (Object.keys(members).length) (st.victories ??= []).push({ level: b.level, rounds: b.round, officers: members });
}

const battleIds = (script: Script) => new Set(script.steps.flatMap(s => s.t === 'battle' ? [s.level] : []));

/** 读档只清理新增的可选字段，旧档和无战斗的独立剧本不需要迁移。 */
export function restoreCampaignRecords(st: Story, script: Script) {
  if (st.lastDeploy !== undefined) {
    if (Array.isArray(st.lastDeploy)) st.lastDeploy = [...new Set(st.lastDeploy.filter(knownOfficer))].slice(0, 15);
    else delete st.lastDeploy;
  }
  if (st.victories === undefined) return;
  if (!Array.isArray(st.victories)) { delete st.victories; return; }
  const levels = battleIds(script);
  const positive = (n: number) => Number.isSafeInteger(n) && n > 0;
  st.victories = st.victories.flatMap(v => {
    if (!v || !levels.has(v.level) || !positive(v.rounds) || !v.officers || typeof v.officers !== 'object') return [];
    const members: typeof v.officers = {};
    for (const [id, r] of Object.entries(v.officers)) {
      if (!knownOfficer(id) || !r || !positive(r.before) || !positive(r.after)) continue;
      if (!Number.isSafeInteger(r.kills) || r.kills < 0 || r.kills > 30) continue;
      members[id] = { before: r.before, after: r.after, kills: r.kills };
    }
    return Object.keys(members).length ? [{ level: v.level, rounds: v.rounds, officers: members }] : [];
  });
}

/** 从本剧本已经历的关卡归纳进度，不把互斥分支算作玩家还要打的关卡。 */
export function campaignProgress(st: Story, script: Script) {
  const won: string[] = [], lost: string[] = [];
  for (const id of battleIds(script)) {
    if (st.flags[`${id}.won`] === true) won.push(id);
    else if (st.flags[`${id}.lost`] === true) lost.push(id);
  }
  return { won, lost };
}

export function officerHistory(st: Story, id: string) {
  const rows = (st.victories ?? []).flatMap(v => v.officers[id] ? [{ level: v.level, ...v.officers[id] }] : []);
  return { rows, kills: rows.reduce((n, r) => n + r.kills, 0) };
}

/** 比较随身和包袱、同伴的装备。各项只取最高值，回复效果按有无计。 */
export function compareEquipment(st: Story, pick: string) {
  const carried = (id: string) => st.roster[id]?.items ?? officers[id]?.items ?? [];
  const current = carried(pick).filter(isEquipment).map(id => specOf(id)!);
  const best = (stat: 'atk' | 'def' | 'move') => Math.max(0, ...current.map(s => s[stat]));
  const atk = best('atk'), def = best('def'), move = best('move');
  const sources = [pick, null, ...st.party.filter(id => id !== pick && knownOfficer(id))];
  const rows = sources.flatMap(owner => {
    const items = owner === null ? st.bag : carried(owner);
    return [...new Set(items.filter(isEquipment))].map(id => {
      const spec = specOf(id)!;
      const gains: string[] = [];
      if (spec.atk > atk) gains.push(`攻 ${atk}→${spec.atk}%`);
      if (spec.def > def) gains.push(`防 ${def}→${spec.def}%`);
      if (spec.move > move) gains.push(`移 ${move}→${spec.move}`);
      if (spec.regenHp && !current.some(s => s.regenHp)) gains.push('回兵力');
      if (spec.regenMorale && !current.some(s => s.regenMorale)) gains.push('回士氣');
      return { owner, id, gain: gains.join('、') };
    });
  });
  return { atk, def, move, rows };
}
