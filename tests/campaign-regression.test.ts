import { campaignHints } from '../src/campaign-hints';
import { it, expect } from 'vitest';
import { SCRIPT, level, defaultDeploy } from '../src/data/game';
import { aiStep, newBattle, doWait, doAttack, endPhase, harvest, script } from '../src/rules/turn';
import type { Battle, Ev } from '../src/rules/types';
import { nextStep, startStory, type StoryApi } from '../src/story';
import { battleLabel, playableTurn } from '../src/battle-save';

const battle = (id: string, deploy = ['liu_bei']) => newBattle(level(id)!, 9, {}, { deploy }).b;
const unit = (b: Battle, key: string) => b.units.find(u => u.key === key)!;
function waitAt(b: Battle, key: string, x: number, y: number) {
  const u = unit(b, key);
  Object.assign(u, { x, y, acted: false });
  return doWait(b, u.slot);
}
function nextRound(b: Battle) {
  endPhase(b);
  b.queue = [];
  aiStep(b);
  b.queue = [];
  return aiStep(b);
}
function joins(b: Battle) {
  const st = startStory(SCRIPT, { party: ['liu_bei'] });
  st.pc = SCRIPT.steps.findIndex(s => s.t === 'battle' && s.level === b.level);
  Object.assign(st.flags, b.vars);
  const ids: string[] = [];
  const api: StoryApi = { join(_, id) { ids.push(id); }, away() {}, level() {} };
  for (let n = 0; n < 500; n++) {
    const s = nextStep(SCRIPT, st, 0, api);
    if (!s || s.t === 'battle') break;
  }
  return ids;
}
it('两种模式的全部战场都能恢复开局并执行相同指令', () => {
  const ids = new Set(SCRIPT.steps.filter(s => s.t === 'battle').map(s => s.level));
  expect(ids.size).toBe(70);
  const invalid: string[] = [];
  for (const id of ids) for (const combatMode of ['normal', 'special'] as const) {
    const lv = level(id)!;
    const deploy = defaultDeploy(id, ['liu_bei','guan_yu','zhang_fei']);
    const { b } = newBattle(lv, 17, {}, { deploy, combatMode });
    const loaded = JSON.parse(JSON.stringify(b));
    if (!playableTurn(loaded, lv)) { invalid.push(id + combatMode); continue; }
    expect(endPhase(b), id).toEqual(endPhase(loaded));
    if (b.stage === 'ally') expect(aiStep(b), id).toEqual(aiStep(loaded));
    expect(JSON.stringify(b), id).toEqual(JSON.stringify(loaded));
  }
  expect(invalid).toEqual([]);
});
it('损坏的地形、落点、重复槽位和未完成的试走不写入存档', () => {
  const lv = level('c3_s2_b10')!;
  const b = battle(lv.id);
  expect(playableTurn(b, lv)).toBe(true);
  expect(playableTurn({ ...b, w: b.h, h: b.w }, lv)).toBe(false);
  expect(playableTurn({ ...b, undo: { slot: 0, x: 0, y: 0 } }, lv)).toBe(false);
  expect(playableTurn({ ...b, units: [...b.units, b.units[0]] }, lv)).toBe(false);
  b.units[0].x = b.w;
  expect(playableTurn(b, lv)).toBe(false);
});
it('雒一坚持至第八回合，保留庞统，不再发出玩家阶段消息', () => {
  const b = battle('c3_s2_b6', ['pang_tong']);
  expect(battleLabel(level(b.level)!)).not.toBe(battleLabel(level('c3_s2_b10')!));
  b.round = 7;
  expect(nextRound(b).at(-1)).toMatchObject({ t: 'end', won: true });
  expect(b.vars.orig_away_pang_tong).toBeUndefined();
  expect(harvest(b).pang_tong).toBeDefined();
});
it('雒一庞统被击退时只触发一次离队结算', () => {
  const b = battle('c3_s2_b6', ['pang_tong', 'liu_bei']);
  const pang = unit(b, 'pang_tong');
  Object.assign(pang, { hp: 0, on: false });
  const liu = unit(b, 'liu_bei'), enemy = b.units.find(u => u.on && u.slot >= 15)!;
  Object.assign(liu, { x: enemy.x + 1, y: enemy.y });
  expect(doAttack(b, liu.slot, enemy.slot).filter(e => e.t === 'end')).toHaveLength(1);
  expect(b.vars).toMatchObject({ orig_f38: 1, orig_away_pang_tong: 1 });
});
it('雒二未出场援军不覆盖成长数据，登场后即使撤退也保留', () => {
  const b = battle('c3_s2_b10');
  expect(harvest(b).zhao_yun).toBeUndefined();
  nextRound(b);
  unit(b, 'zhao_yun').on = false;
  expect(harvest(b).zhao_yun).toBeDefined();
});
for (const [id, who, targets] of [
  ['c3_s2_b10', 'liu_bei', ['wu_yi','wu_lan','lei_tong','li_yan','fei_guan']],
  ['c3_s2_b16', 'liu_bei', ['meng_da','huang_quan','huo_jun','wu_ban','chen_shi','orig_p34']],
  ['c4_s1_b2', 'ma_chao', ['orig_p234','orig_p235','orig_p236']],
] as const) it(id + ' 逐一核验接触、退场、战后入队', () => {
  const b = battle(id, [who]);
  if (id === 'c3_s2_b10') { b.round = 12; nextRound(b); }
  for (const key of targets) {
    const t = unit(b, key);
    if (t.on) waitAt(b, who, t.x - 1, t.y);
    expect(t.on, key).toBe(false);
  }
  const added = joins(b);
  for (const key of targets) expect(added.filter(x => x === key), key).toHaveLength(1);
});
it('徐州不能提前逃离，车胄败退后等待曹操，旧档能恢复第二阶段', () => {
  const b = battle('c1_s4_b15');
  waitAt(b, 'liu_bei', 1, 16);
  expect(b.stage).toBe('player');
  const lv = level(b.level)!;
  const i = lv.events!.findIndex(e => e.trigger.target === 'che_zhou');
  b.flags.push('event:' + i);
  b.units.filter(u => u.slot >= 15).forEach(u => u.on = false);
  waitAt(b, 'liu_bei', 1, 16);
  expect(b.stage).toBe('player');
  expect(waitAt(b, 'liu_bei', 29, 10).some(e => e.t === 'spawn')).toBe(true);
  waitAt(b, 'liu_bei', 1, 16);
  expect(b.stage).toBe('won');
});
it('南阳：标志缺省等同零，另一分支只减士气，第二次击退不重复触发', () => {
  for (const key of ['person_256', 'person_262']) {
    const b = battle('c2_s1_b16');
    const liu = unit(b, 'liu_bei'), cao = unit(b, 'cao_ren'), hp = cao.hp;
    const strike = (key: string) => {
      const t = unit(b, key);
      Object.assign(t, { hp: 1, morale: 1, confused: true });
      Object.assign(liu, { x: t.x - 1, y: t.y, level: 90, acted: false });
      return doAttack(b, liu.slot, t.slot);
    };
    strike(key);
    expect(b.vars.__scriptStage).toBe(1);
    expect(cao.hp).toBe(hp);
    expect(cao.morale).toBe(key === 'person_262' ? 50 : 100);
    expect(strike('person_257').some(e => e.t === 'drama' || e.t === 'morale')).toBe(false);
  }
});
it('道具栏已满时同名物品不能显示取得成功', () => {
  const b = battle('c3_s2_b10'), u = unit(b,'liu_bei'), evs: Ev[] = [];
  u.items = Array(8).fill(6);
  script.item(u, 6, evs);
  expect(evs[0]).toMatchObject({ full: true });
  expect(u.items).toHaveLength(8);
});

it('70 关双模式逐回合推进，检查增援落点、存档、AI 与终局', () => {
  const ids = new Set(SCRIPT.steps.filter(s => s.t === 'battle').map(s => s.level));
  const failures: string[] = [];
  for (const id of ids) for (const combatMode of ['normal', 'special'] as const) {
    const lv = level(id)!;
    const deploy = defaultDeploy(id, ['liu_bei','guan_yu','zhang_fei','zhao_yun','jian_yong','sun_qian']);
    const { b } = newBattle(lv, 23, {}, { deploy, combatMode });
    try {
      let remaining = (lv.turnLimit + 1) * 50;
      while (b.stage !== 'lost' && b.stage !== 'won') {
        if (--remaining < 0) throw Error('未能结算');
        if (b.stage === 'player' && !playableTurn(b, lv)) throw Error('无法存档');
        const evs = b.stage === 'player' ? endPhase(b) : aiStep(b);
        if (evs.some((e,i) => e.t === 'end' && i < evs.length - 1)) throw Error('终局后还有事件');
      }
    } catch (e) { failures.push([id, combatMode, b.round, e].join(' ')); }
  }
  expect(failures).toEqual([]);
}, 60000);

it('江夏的卢与长坂青釭剑均交给赵云，攻略按已触发状态更新', () => {
  for (const [id, enemy, item] of [['c2_s1_b7','person_117',6], ['c2_s3_b7_2','person_135',10]] as const) {
    const b = battle(id, ['liu_bei','zhao_yun']), u = unit(b, 'zhao_yun'), t = unit(b, enemy);
    u.items = [];
    expect(campaignHints(level(id)!, b).some(([_,v]) => v.includes(t.name))).toBe(true);
    waitAt(b, 'zhao_yun', t.x - 1, t.y);
    expect(harvest(b).zhao_yun.items).toEqual([item]);
    expect(campaignHints(level(id)!, b).some(([_,v]) => v === '已触发')).toBe(true);
  }
});
it('雒城五人含两名援军，许昌两阶段张辽只显示一次', () => {
  for (const [id, count] of [['c3_s2_b10',5],['c4_s1_b7',1]] as const) {
    const hints = campaignHints(level(id)!, battle(id)).filter(([key]) => key.startsWith('招募'));
    expect(hints.length).toBe(count);
    if (count === 5) expect(hints.filter(([_,v]) => v.includes('尚未登场'))).toHaveLength(2);
  }
});

it('江陵击退陈矫，第八回合前后不能走同一条胜利分支', () => {
  for (const late of [false, true]) {
    const b = battle('c3_s0_b2');
    if (late) { b.round = 7; nextRound(b); }
    const target = unit(b, 'person_171'), liu = unit(b, 'liu_bei');
    Object.assign(liu, { x: target.x - 1, y: target.y, level: 99 });
    Object.assign(target, { hp: 1, confused: true });
    const evs = doAttack(b, liu.slot, target.slot);
    expect(target.on).toBe(false);
    expect(b.stage).toBe(late ? 'player' : 'won');
    expect(evs.filter(e => e.t === 'end')).toHaveLength(late ? 0 : 1);
  }
});
it('南阳守军士气崩溃也算战斗击退', () => {
  const b = battle('c2_s1_b16');
  const liu = unit(b, 'liu_bei'), t = unit(b, 'person_256');
  Object.assign(liu, { x: t.x - 1, y: t.y });
  Object.assign(t, { hp: 5000, morale: 1, confused: true });
  doAttack(b, liu.slot, t.slot);
  expect(t.hp).toBeGreaterThan(0);
  expect(t.on).toBe(false);
  expect(b.vars.__scriptStage).toBe(1);
});
it('同名敌将不继承我方成长、武器与坐骑', () => {
  const lv = level('c0_s0_b7')!;
  const { b } = newBattle(lv, 1, { lu_bu: { level: 99, exp: 87, items: [] } });
  expect(unit(b,'lu_bu').items).toEqual([7,14]);
  expect(unit(b,'lu_bu').exp).toBe(0);
});
