import { describe, expect, it } from 'vitest';
import { campaignProgress, compareEquipment, officerHistory, recallDeploy, recordVictory, restoreCampaignRecords } from '../src/campaign-record';
import { defaultDeploy, level, officers, SCRIPT } from '../src/data/game';
import { harvest, newBattle } from '../src/rules/turn';
import { startStory } from '../src/story';

const first = 'c0_s0_b5', second = 'c0_s0_b7';
const party = ['liu_bei', 'guan_yu', 'zhang_fei'];
const story = () => startStory(SCRIPT, { party });

describe('出征記憶', () => {
  it('保留默认按等级补满，手动沿用遵守必选、离队、禁用、上限和原先次序', () => {
    const members = [...party, 'zhao_yun', 'tao_qian'];
    const last = ['sun_qian', 'tao_qian', 'liu_bei', 'liu_bei', 'zhao_yun'];
    const rules = level(first)!.deploy!;
    expect(defaultDeploy(first, members)).toEqual(['guan_yu', 'zhang_fei', 'zhao_yun']);
    expect(recallDeploy(last, members, rules)).toEqual(['guan_yu', 'zhang_fei', 'liu_bei']);
    expect(recallDeploy(last, members, { ...rules, required: [] })).toEqual(['liu_bei', 'zhao_yun']);
    expect(recallDeploy(last, members, { ...rules, required: [], slots: rules.slots.slice(0, 1) })).toEqual(['liu_bei']);
    expect(recallDeploy(['sun_qian', 'tao_qian'], members, rules)).toEqual([]);
    expect(recallDeploy([], members, rules)).toEqual([]);
  });

  it('正篇各关均保留必选武将，排除禁用武将，遵守出征位上限', () => {
    const all = Object.keys(officers);
    for (const step of SCRIPT.steps) {
      if (step.t !== 'battle') continue;
      const rules = level(step.level)!.deploy!;
      const lineup = recallDeploy(all, all, rules);
      expect(lineup.slice(0, rules.required.length), step.level).toEqual(rules.required);
      expect(lineup.some(id => rules.forbidden.includes(id)), step.level).toBe(false);
      expect(lineup.length, step.level).toBe(rules.max);
    }
  });
});

describe('營地戰績', () => {
  it('从旧档胜负标记列出当前剧本实战关卡，同关先败后胜只计胜', () => {
    const st = story();
    st.flags = { [`${first}.lost`]: true, [`${first}.won`]: true, [`${second}.lost`]: true, 'missing.won': true };
    const old = structuredClone(st);
    restoreCampaignRecords(st, SCRIPT);
    expect(st).toEqual(old);
    expect(campaignProgress(st, SCRIPT)).toEqual({ won: [first], lost: [second] });
    expect(campaignProgress(st, { id: 'other', title: '', steps: [] })).toEqual({ won: [], lost: [] });
    expect(officerHistory(st, 'liu_bei')).toEqual({ rows: [], kills: 0 });
  });

  it('普通和特殊模式胜场按武将 ID 记成长和击退，换槽读档仍可累计', () => {
    const st = story();
    const { b } = newBattle(level(first)!, 1, st.roster, { deploy: defaultDeploy(first, party) });
    const liu = b.units.find(u => u.key === 'liu_bei')!;
    liu.level = 3;
    liu.on = false;
    b.stage = 'lost';
    recordVictory(st, b, () => 8);
    expect(st.victories).toBeUndefined();
    b.stage = 'won';
    recordVictory(st, b, slot => slot === liu.slot ? 2 : 0);
    Object.assign(st.roster, harvest(b));
    const loaded = JSON.parse(JSON.stringify(st));
    restoreCampaignRecords(loaded, SCRIPT);
    const next = newBattle(level(second)!, 1, loaded.roster, { deploy: party, combatMode: 'special' }).b;
    next.units[0].level = 4;
    next.stage = 'won';
    recordVictory(loaded, next, slot => slot === 0 ? 3 : 0);
    expect(officerHistory(loaded, 'liu_bei')).toEqual({ rows: [
      { level: first, before: 1, after: 3, kills: 2 },
      { level: second, before: 3, after: 4, kills: 3 },
    ], kills: 5 });
    expect(officerHistory(loaded, 'guan_yu').kills).toBe(0);
  });

  it('只计实际登场的我方武将，跳过未登场的援军、自动友军和敌方', () => {
    const st = story();
    const { b } = newBattle(level(first)!, 1, {}, { deploy: party });
    b.units[0].group = 'reinforce';
    b.units[1].mode = 1;
    b.units.push({ ...b.units[2], slot: 20, key: 'zhao_yun' });
    b.stage = 'won';
    recordVictory(st, b, () => 0);
    expect(Object.keys(st.victories![0].officers)).toEqual(['zhang_fei']);
    b.vars.__spawned_reinforce = true;
    recordVictory(st, b, () => 0);
    expect(Object.keys(st.victories![1].officers)).toEqual(['liu_bei', 'zhang_fei']);
  });

  it('独立清理损坏字段和未知 ID，保留同场有效行', () => {
    const st = story();
    const row = { before: 1, after: 2, kills: 1 };
    const entry = { level: first, rounds: 3, officers: { liu_bei: row } };
    Object.assign(st, { lastDeploy: ['liu_bei', 'constructor', 8, 'liu_bei', 'missing'], victories: [
      null, { ...entry, level: 'unknown' }, { ...entry, rounds: -1 },
      { ...entry, officers: { liu_bei: { ...row, level: 'extra' }, constructor: row, guan_yu: { ...row, kills: -1 }, zhang_fei: null } },
    ] });
    restoreCampaignRecords(st, SCRIPT);
    expect(st.lastDeploy).toEqual(['liu_bei']);
    expect(st.victories).toEqual([entry]);
    Object.assign(st, { lastDeploy: 'broken', victories: {} });
    restoreCampaignRecords(st, SCRIPT);
    expect(st).toEqual(story());
  });
});

it('装备横向比较只计算同类最高值和新增恢复，跳过消耗品，不动背包和装备', () => {
  const st = story();
  st.roster.liu_bei = { level: 1, exp: 0, items: [15, 5, 55, 30] };
  st.bag = [30, 3, 7, 7, 8, 55, 56];
  const before = structuredClone(st);
  const { atk, def, move, rows } = compareEquipment(st, 'liu_bei');
  expect([atk, def, move]).toEqual([10, 0, 1]);
  expect(rows.find(r => r.owner === 'guan_yu')).toEqual({ owner: 'guan_yu', id: 12, gain: '攻 10→12%' });
  expect(rows.find(r => r.owner === 'zhang_fei')?.gain).toBe('');
  expect(rows.filter(r => r.owner === null).map(r => [r.id, r.gain])).toEqual([
    [3, '防 0→22%'], [7, '移 1→3'], [8, '回兵力'], [55, ''], [56, '回兵力'],
  ]);
  expect(rows.some(r => r.id === 30)).toBe(false);
  expect(st).toEqual(before);
});
