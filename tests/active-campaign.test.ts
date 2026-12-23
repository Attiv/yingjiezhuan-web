import { expect, it } from 'vitest';
import { playableTurn } from '../src/battle-save';
import { defaultDeploy, level, restoreBattleControl, SCRIPT } from '../src/data/game';
import { attackTargets, foes } from '../src/rules/core';
import { canStop, reachField } from '../src/rules/move';
import { aiStep, autoPhase, canCommand, doAttack, doMove, doWait, endPhase, newBattle } from '../src/rules/turn';
import type { Battle, Unit } from '../src/rules/types';

// 与纯结束回合的回归互补。优先站上可攻击格，否则靠近最近的敌人。
// 队伍按敌方首将等级生成，只检查合法行动、读档与结算，不为关卡难度背书。
function playUnit(b: Battle, u: Unit) {
  const f = reachField(b,u);
  const enemies = b.units.filter(v => v.on && foes(u,v));
  let best = Infinity, x = u.x, y = u.y;
  for (const idx of f.order) {
    const xx = idx % b.w, yy = Math.floor(idx / b.w);
    if ((xx !== u.x || yy !== u.y) && !canStop(b,u,f,xx,yy)) continue;
    const cost = attackTargets(b,u,xx,yy).length ? -1 :
      Math.min(...enemies.map(e => Math.abs(e.x - xx) + Math.abs(e.y - yy)));
    if (cost < best) {
      best = cost;
      x = xx;
      y = yy;
    }
  }
  const moved = x !== u.x || y !== u.y;
  if (moved) doMove(b,u.slot,x,y);
  const d = attackTargets(b,u)[0];
  if (d) doAttack(b,u.slot,d.slot);
  else doWait(b,u.slot);
  return { moved, attacked: !!d };
}

it('70 个战役节点双模式主动行军、交战，每轮读档直到胜败结算', () => {
  const ids = new Set(SCRIPT.steps.flatMap(s => s.t === 'battle' ? [s.level] : []));
  const party = ['liu_bei','guan_yu','zhang_fei','zhao_yun','jian_yong','sun_qian','ma_chao','zhuge_liang','huang_zhong','wei_yan'];
  const stats = { won:0, lost:0, orders:0, attacks:0, moves:0, reads:0 };
  for (const id of ids) for (const combatMode of ['normal','special'] as const) {
    const lv = level(id)!;
    const deploy = defaultDeploy(id,party);
    const rank = lv.units.find(u => u.slot === 15)!.level;
    const roster = Object.fromEntries(deploy.map(k => [k,{level:rank,exp:0,items:[]}]));
    let { b } = newBattle(lv,23,roster,{ deploy,combatMode });
    for (let i=0; i<105 && b.stage==='player'; i++) {
      expect(playableTurn(b,lv),id+' '+b.round).toBe(true);
      b = JSON.parse(JSON.stringify(b));
      restoreBattleControl(b,roster);
      stats.reads++;
      for (const u of b.units.filter(x => x.mode === 7)) {
        if (!canCommand(b,u)) continue;
        const { moved, attacked } = playUnit(b,u);
        stats.attacks += Number(attacked);
        stats.moves += Number(moved);
        stats.orders++;
      }
      if (b.stage === 'player') endPhase(b);
      for (let j=0; autoPhase(b) && j<150; j++) aiStep(b);
    }
    expect(['won','lost'],id+' '+combatMode).toContain(b.stage);
    if (b.stage === 'won') stats.won++;
    if (b.stage === 'lost') stats.lost++;
  }
  expect(stats.won + stats.lost).toBe(140);
  for (const count of Object.values(stats)) expect(count).toBeGreaterThan(0);
  console.info('主动行军回归',stats);
},60000);
