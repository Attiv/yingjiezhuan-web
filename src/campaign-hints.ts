import { itemId, nameOf, officers } from './data/game';
import { itemName } from './rules/core';
import type { Level } from './rules/turn';
import type { Battle } from './rules/types';

export function campaignHints(lv: Level, battle?: Battle) {
  const rows = new Map<string, string>();
  const name = (key: string) => lv.units.find(u => u.key === key)?.name ?? officers[key]?.name ?? nameOf(key);
  const actor = (key: string) => battle?.units.find(u => !u.trainerCopy && u.key === key);
  if (lv.id === 'c3_s2_b6') rows.set('庞统', '保护到第 8 回合开始。若提前被击退，本关也会结束，但庞统将离队。');
  if (lv.id === 'c3_s2_b10') rows.set('雒城援军', '赵云等四人第 2 回合到达。李严、费观可由我军进入埋伏区引出，也会在第 13 回合出现。');
  const bonus = {
    c3_s2_b16: '刘备与刘璋相邻，立即结束战斗。先完成其他招降。',
    c4_s0_b5: '神秘援军与曹仁相邻。',
    c4_s0_b7: '我军占领粮仓（24，14）。',
    c4_s0_b8: '第 10 回合水攻前占领两座鹿砦（16，14）和（17，17）。',
  }[lv.id];
  if (bonus && !(battle && lv.id === 'c4_s0_b5' && !battle.vars.orig_f58))
    rows.set('全军经验 +50', lv.id === 'c4_s0_b8' && battle?.vars.orig_f110 ? '水攻已发动，无法再获得' : bonus);
  for (const t of lv.treasures ?? []) {
    const title = t.item == null ? t.gold + ' 金' : itemName(t.item);
    const used = battle?.flags.includes('loot:' + t.x + ',' + t.y);
    rows.set(title + '（' + t.x + '，' + t.y + '）', used ? '已触发' : '在此格结束行动' + (t.item == null ? '' : '，预留一个道具空位'));
  }
  for (const [index, e] of (lv.events ?? []).entries()) {
    const t = e.trigger;
    if (t.type !== 'adjacent' || !t.b) continue;
    const target = actor(t.b);
    const done = battle?.flags.includes('event:' + index);
    const contact = (t.a ? name(t.a) : '任意我军') + '与' + name(t.b) + '相邻';
    let state = '';
    if (target && !target.on) state = target.group && !battle?.vars['__spawned_' + target.group] ? ' · 尚未登场' : ' · 已离场';
    for (const a of e.actions) {
      if (a.op !== 'item') continue;
      const id = typeof a.item === 'number' ? a.item : itemId(a.item);
      if (id === undefined) continue;
      const full = a.target && actor(a.target)?.items.length === 8;
      rows.set(itemName(id), done ? '已触发' : contact + state + (full ? ' · 道具已满' : ' · 预留一个道具空位'));
    }
    const flags = e.actions.filter(a => a.op === 'flag' && (a.flag.startsWith('orig_join_') ||
      (lv.id === 'c3_s2_b10' && /^orig_f(39|41|43)$/.test(a.flag))));
    if (!flags.length) continue;
    const joined = flags.some(a => a.op === 'flag' && battle?.vars[a.flag]);
    const label = '招募 · ' + name(t.b);
    if (joined || done) rows.set(label, '已触发');
    else if (lv.id === 'c4_s1_b7' && t.b === 'zhang_liao' && !state)
      rows.set(label, battle?.vars.orig_f173 ? '关羽与张辽上下左右相邻后待命 · 战后加入'
        : '先让曹丕从北面出口撤离，再让关羽与张辽上下左右相邻后待命 · 战后加入');
    else if (!rows.has(label)) {
      const timing = e.actions.some(a => a.op === 'defect')
        ? (flags.length > 1 ? ' · 三将一同转为我军' : ' · 当场转为我军')
        : ' · 战后加入';
      rows.set(label, contact + state + timing);
    }
  }
  return [...rows];
}
