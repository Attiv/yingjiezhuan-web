import { bySlot, friendly, maxHp } from './rules/core';
import type { Level } from './rules/turn';
import type { Battle, Ev, Unit } from './rules/types';

export interface ReportLine {
  round: number;
  text: string;
  kill?: number;
  loss?: number;
  important?: boolean;
}

export function readReport(raw: unknown, round: number): ReportLine[] {
  if (!Array.isArray(raw)) return [];
  const lines: ReportLine[] = [];
  for (const row of raw) {
    if (!row || typeof row.text !== 'string' || !row.text || row.text.length > 4096 ||
        !Number.isInteger(row.round) || row.round < 1 || row.round > round) continue;
    const line: ReportLine = { round: row.round, text: row.text };
    if (row.important === true) line.important = true;
    if (Number.isInteger(row.kill) && row.kill >= 0 && row.kill < 15) line.kill = row.kill;
    if (Number.isInteger(row.loss) && row.loss > 0 && row.loss <= 65535) line.loss = row.loss;
    lines.push(line);
  }
  return lines;
}

/** 归属只在本次行动内有效，反击、支援与多目标策略各按最后一击计。 */
export function reportBatch(b: Battle, events: Ev[], describe: (ev: Ev) => string): ReportLine[] {
  const attackers = new Map<number, number>();
  const lines: ReportLine[] = [];
  for (const ev of events) {
    const text = describe(ev);
    if (!text) continue;
    const line: ReportLine = { round: b.round, text };
    if (ev.t === 'hit' || ev.t === 'cast' || ev.t === 'aid') {
      if (ev.t === 'hit' || ev.ok) {
        if (friendly(ev.a) && !friendly(ev.d)) attackers.set(ev.d, ev.a);
        if (ev.t !== 'aid' && !friendly(ev.a) && friendly(ev.d) && ev.dmg) line.loss = ev.dmg;
      }
    } else if (ev.t === 'retreat') {
      const u = bySlot(b, ev.slot), attacker = attackers.get(ev.slot);
      if (attacker !== undefined && u && (!u.hp || (u.confused && !u.morale))) line.kill = attacker;
      attackers.delete(ev.slot);
    }
    if (['skill', 'skill-book', 'block', 'objective', 'retreat', 'end'].includes(ev.t)) line.important = true;
    lines.push(line);
  }
  return lines;
}

export function unitWarnings(lv: Level, u: Unit): string[] {
  if (!u.on) return ['已撤退'];
  const tags: string[] = [];
  const matches = (key: string) => !u.trainerCopy && (key === u.key || key === u.name);
  if (lv.lord === u.slot || lv.defeat?.some(c => c.kind === 'unit' && matches(c.target))) tags.push('须保护');
  if (u.commander || lv.boss === u.slot) tags.push('敌军主将');
  else if (lv.victory?.some(c => c.kind === 'unit' && matches(c.target))) tags.push('胜利目标');
  if (u.hp * 4 <= maxHp(u.cls, u.level)) tags.push('兵力危急');
  if (u.confused) tags.push('混乱中');
  else if (u.morale < 30) tags.push('士气低落');
  return tags;
}
