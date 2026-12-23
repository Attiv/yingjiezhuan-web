import { campaignStock } from '../camp-shop';
import type { Step } from '../story';
import type { BAction, BattleEvent, Cond, Deploy, Level, UnitInit } from '../rules/turn';

// 坐标从零开始。关卡变体共用同一奖励，瓦口两张地图则分别处理。
const supplies: Record<string, [number, number, number][]> = {
  c0_s0_b7: [[13,10,40]], c1_s0_b4: [[15,6,30]], c1_s0_b15: [[8,21,41]],
  c1_s1_b3: [[13,17,49]], c1_s2_b3: [[10,0,34],[8,8,33]], c1_s2_b4: [[16,12,18]],
  c1_s2_b5: [[7,0,37]], c1_s2_b12: [[2,22,42]], c2_s0_b8: [[20,7,33]],
  c2_s0_b9: [[15,22,18],[4,19,35]], c2_s0_b11: [[7,13,36]], c2_s1_b7: [[28,7,26]],
  c2_s3_b6: [[5,8,42]], c3_s0_b2: [[19,17,16]], c3_s0_b8: [[0,6,46]],
  c3_s0_b9: [[20,3,22]], c3_s0_b10: [[4,7,38]], c3_s0_b13: [[20,17,18]],
  c3_s1_b5: [[14,1,39]], c3_s2_b16: [[8,4,22]], c3_s3_b2_2: [[3,6,42]],
  c3_s3_b4: [[15,5,39],[29,5,29]], c3_s3_b6: [[21,3,1],[23,4,36]],
  c3_s3_b8: [[31,8,53]], c3_s3_b10: [[31,8,53]], c3_s3_b14: [[14,10,17]],
  c3_s4_b0: [[16,14,48],[7,8,48]], c4_s0_b5: [[5,8,17],[16,3,1]],
  c4_s0_b7: [[3,19,51]], c4_s0_b8: [[3,3,39],[10,0,46]],
  c4_s0_b10: [[14,13,46],[17,3,42],[27,17,33]], c4_s0_b11: [[19,12,17],[16,3,18]],
  c4_s1_b2: [[18,3,16]], c4_s1_b3: [[26,2,48]], c4_s1_b5: [[10,8,48]],
  c4_s1_b6: [[2,12,16],[24,8,18]], c4_s2_b2: [[9,2,48]],
  c4_s2_b3: [[0,11,48],[11,10,48],[23,13,51],[6,5,51]],
};
const baseId = (id: string) => id.replace(/_f\d+$/, '');
const losses = new Set(['c3_s4_b0','c3_s4_b6','c4_s1_b2','c4_s1_b3']);
const qiang = ['orig_p234','orig_p235','orig_p236'];
const strike = ['pang_tong','zhao_yun','ma_chao','wei_yan','jian_yong','mi_zhu','mi_fang','yi_ji','liu_feng','fa_zheng'];

// 以稳定标签修补流程。读档仍按 room/camp/battle 的 id 定位，不依赖行号。
export function campaignSteps(steps: Step[]): Step[] {
  const result: Step[] = [];
  let section = '';
  let persuade = false;
  for (const step of steps) {
    if (step.t === 'stage') section = step.id;
    if (step.t === 'camp') {
      result.push({ ...step, shop:campaignStock(step.battle,step.shop) });
      continue;
    }
    if (step.t === 'battle' && losses.has(baseId(step.level))) {
      result.push({ ...step, lose: baseId(step.level) + '_defeat' });
      continue;
    }
    if (step.t === 'goto' && ['c3_s4_story3~0:ask_3','c3_s4_story5~0:ask_4'].includes(step.label)) {
      result.push({ t: 'goto', label: 'c4_s0_story0' });
      continue;
    }
    if (step.t === 'room' && step.id === 'c3_s2_story9:b9g4') {
      result.push({ ...step, options: step.options?.map(o => o.who === 132 ? { ...o, unless: 'orig_f38' } : o) });
      continue;
    }
    if (section === 'c4_s0_b5_outro' && step.t === 'if' && step.flag === 'orig_f58') {
      result.push({ ...step, flag:'xiangyangSaviorArrived' });
      continue;
    }
    if (section === 'c1_s0_story5' && step.t === 'if' && step.flag === 'orig_f60') {
      // 广川的豆和军资是地图奖励，不能再在战后补发。
      result.push({ t: 'goto', label: 'c1_s0_story5~0:skip_2' });
      continue;
    }
    if (persuade && step.t === 'say') {
      result.push(step, { t:'goto', label:'c3_s3_b14_outro~0:ask_2' }, { t:'label', name:'local:accepted-king' });
      persuade = false;
      continue;
    }
    if (step.t === 'label' && step.name === 'c3_s3_b14_outro~0:after_3') persuade = true;
    if (step.t === 'goto' && step.label === 'c3_s3_b14_outro~0:after_3') {
      result.push({ t:'goto', label:'local:accepted-king' });
      continue;
    }
    // 吴军等级由结盟路线的入队表给出，不能再给尚未入队的模板额外加 11 级。
    if (section === 'c4_s0_story4' && step.t === 'level' && step.n === 11) continue;
    if (step.t === 'choice') {
      result.push({ ...step, options: step.options.map(o => ({ ...o,
        label: o.label.replace('的 뜻을 따른다', '的建議').replace(' 간다', '處拜訪') })) });
      continue;
    }
    result.push(step);
    if (step.t === 'stage' && step.id === 'c4_s1_b6_before') {
      // 奇袭失败后，第十二回合才到达，营地不能提前调遣他们。
      result.push({ t:'if', flag:'orig_f93', is:0, cmp:'ne', goto:'c4_s1_b6_camp' });
    }
    if (step.t === 'stage' && step.id === 'c4_s1_b7_before') {
      result.push({ t:'if', flag:'orig_f114', is:0, goto:'local:after-qiang' },
        ...qiang.map(id => ({ t:'join' as const, id })), { t:'label', name:'local:after-qiang' });
    }
  }
  return result;
}

// 导出器把若干固定友军占用的位置也列成了蓝格。保留既有增援槽号。
const alliedSlots: Record<string, [number,number][]> = {
  c1_s0_b13:[[25,5],[221,6]], c1_s0_b15:[[222,5],[227,6]],
  c1_s1_b3:[[233,6]], c2_s0_b16:[[230,9],[231,10]], c4_s0_b5:[[150,8]],
};

export function campaignDeployment(id: string, data: Deploy): Deploy {
  const key = baseId(id);
  const slots = [...data.slots];
  const required = [...data.required];
  const forbidden = [...data.forbidden];
  if (id === 'c2_s3_b3') {
    // 新野与博望坡是两套不同的出阵表。
    slots.splice(0,slots.length,[7,5],[10,6],[8,7],[6,7],[5,7],[6,4],[4,6],[10,3],[10,5],[9,10],[7,10]);
    required.splice(0,required.length,'liu_bei','zhuge_liang','zhang_fei');
  }
  if (!forbidden.includes('liu_bei') && !required.includes('liu_bei')) required.push('liu_bei');
  const allies = alliedSlots[key];
  if (allies) slots.splice(slots.length - allies.length);
  if (key === 'c4_s1_b3') {
    const group = [...strike.filter(k => k !== 'pang_tong' || !id.endsWith('_f38')), 'jiang_wei', ...qiang];
    return { slots, max: group.length, required: group.slice(0,group.length-4), forbidden, allowed: group, fixed: {} };
  }
  // 导出器已将指定武将的位置前置，其余为自由格。
  const fixed = Object.fromEntries(required.map((k,i) => [k,slots[i]]));
  return { max: slots.length, required, forbidden, slots, fixed };
}

const has = (n: number): Cond => ({ flag: 'orig_f' + n, cmp:'!=', value:0 });
const lacks = (n: number): Cond => ({ flag: 'orig_f' + n, value:0 });

// 标记为倒戈的武将当场换阵营。许昌的张辽和雒城的三名降将仅战后入队。
const defections = new Set(['c3_s2_b10','c3_s2_b16','c3_s3_b6','c3_s3_b10','c4_s1_b2','c4_s1_b3','c4_s1_b5']);

// 条件分支内也有命令。南阳的两种援军行动和襄阳的神秘援军由内层条件决定。
function orders(key: string, t: BattleEvent['trigger'], actions: BAction[]): BAction[] {
  return actions.map(a => {
    if (a.op === 'when') return { ...a, actions:orders(key,t,a.actions) };
    if (a.op !== 'ai') return a;
    if ((key === 'c2_s1_b16' && a.goal) || (key === 'c4_s0_b5' && a.target === 'person_372'))
      return { ...a, mode:4 };
    if (a.prefer) return { ...a, mode:0 };
    if (key === 'c2_s3_b2' && t.type === 'turn_start' && t.turn === 15 && a.mode === 2)
      return { ...a, mode:3 };
    return a;
  });
}

export function campaignEvents(id: string, source: BattleEvent[]) {
  const key = baseId(id);
  // 不增删或重排事件。旧档用 event:序号 记录已播放的事件。
  return source.map((event, i): BattleEvent => {
    const e = { ...event };
    const t = e.trigger;
    // 未招降的版本才有敌军张辽。保留事件编号，避免误把我军张辽当作敌方单挑目标。
    if (id === 'c4_s2_b4' && t.type === 'adjacent' && t.b === 'zhang_liao') e.actions = [];
    // SNR4D 两段相邻事件都先检查 173 已触发。曹丕到达出口才置位。
    if (key === 'c4_s1_b7' && t.type === 'adjacent' && t.a === 'guan_yu' && t.b === 'zhang_liao')
      e.when = [has(173)];
    e.actions = orders(key,t,e.actions);
    if (key === 'c1_s0_b15' && i === 0) {
      e.actions.splice(1,0,{op:'retreat',target:'person_227'});
      e.actions.push({op:'position',target:'zhao_yun',x:3,y:16},
                     {op:'position',target:'wen_chou',x:15,y:22});
    }
    if (key === 'c4_s0_b5' && i === 1) {
      e.actions = e.actions.map(a => a.op === 'when'
        ? { ...a, actions:[...a.actions,{op:'flag',flag:'xiangyangSaviorArrived',value:1}] } : a);
    }
    if (defections.has(key) && t.type === 'adjacent') {
      const joins = new Set(e.actions.flatMap(a => a.op === 'flag' && a.flag.startsWith('orig_join_')
        ? [a.flag.slice('orig_join_'.length)] : []));
      if (joins.size) {
        e.actions = e.actions.map(a => a.op === 'retreat' && joins.has(a.target)
          ? { op:'defect', target:a.target } : a);
        if (key === 'c4_s1_b2' && t.a === 'ma_chao') e.when = [lacks(114)];
      }
    }
    // 只在指定的取胜事件中发奖，直接击退主将不触发。
    if ((key === 'c3_s2_b16' && t.b === 'person_188') ||
        (key === 'c4_s0_b5' && t.a === 'person_372' && t.b === 'cao_ren') ||
        (key === 'c4_s0_b7' && t.type === 'reach') ||
        (key === 'c4_s0_b8' && t.type === 'reach' && e.actions.some(a => a.op === 'victory'))) {
      e.actions = e.actions.filter(a => a.op !== 'victory');
      e.actions.push({ op:'armyExp', n:50 }, { op:'victory' });
    }
    if (key === 'c1_s0_b15' && i >= 2 && i <= 5)
      e.when = [i % 2 ? has(133) : lacks(133), lacks(148), ...(i < 4 ? [lacks(213)] : [])];
    if (key === 'c1_s3_b4' && (i === 6 || i === 7))
      e.when = i === 6 ? [17,18,19].map(has) : [{ flag:'__scriptStage', value:0 }];
    if (key === 'c3_s0_b9' && i >= 2 && i <= 7)
      e.when = [i === 4 || i === 6 ? has(141) : lacks(141)];
    if (key === 'c3_s1_b5' && [3,5,7,9].includes(i)) e.when = [34,35,36,37].map(has);
    if (key === 'c3_s2_b10' && i >= 4 && i <= 6)
      e.when = [lacks(158), ...(i === 6 ? [lacks(161)] : [])];
    if (key === 'c4_s0_b8' && (i === 3 || i === 5)) e.when = [has(105),has(106),lacks(110)];
    if (key === 'c4_s0_b8' && (i === 2 || i === 4)) e.when = [lacks(110)];
    if (key === 'c4_s1_b2' || key === 'c4_s1_b3') {
      if (e.trigger.type === 'turn_start') {
        const line = e.actions[0];
        const deadline = key === 'c4_s1_b2' ? 30 : 60;
        const exit = key === 'c4_s1_b2' ? '11' : '7';
        if (line?.op === 'drama') {
          const scene = line.scene.slice(('orig_' + key + '_').length);
          if (scene === '2_2' || scene === exit) e.when = [lacks(38)];
          if (scene === '2_3' || scene === exit + '_2') e.when = [has(38)];
        } else if (e.trigger.turn === deadline)
          e.actions = [{ op:'flag', flag:'orig_f93', value:1 }, { op:'defeat', reason:'奇袭超时，全军撤退' }];
      }
    }
    if (key === 'c4_s1_b6' && e.trigger.type === 'turn_start' && e.trigger.turn === 12) {
      e.when = [has(89),has(93)];
      if (i === 2) e.actions = [{ op:'spawn', group:'raid' },...e.actions];
    }
    return e;
  });
}

export function finishCampaignLevel(lv: Level, templates: Record<string,UnitInit>, person: (id:number) => UnitInit, slots: Deploy['slots']) {
  const key = baseId(lv.id);
  lv.treasures = [...(lv.treasures ?? []), ...(supplies[key] ?? []).map(([x,y,item]) => ({ x,y,item,gold:0 }))];
  if (key === 'c1_s0_b4') {
    lv.treasures.push({ x:5,y:9,item:null,gold:100 });
    // 广川的接触事件在下一脚本块开头。追加以保持旧存档的事件序号。
    lv.events!.push({stage:0,once:true,trigger:{type:'adjacent',a:'guan_yu',b:'feng_ji'},
      actions:[{op:'drama',scene:'local_guangchuan_duel'},{op:'level',target:'guan_yu',n:1},
               {op:'retreat',target:'feng_ji'}]});
  }
  if (key === 'c4_s1_b6') lv.goal = '擊退司馬懿，或派我軍突入許昌城內（19,0 至 24,4）。';
  if (key === 'c4_s2_b3') {
    lv.turnLimit = 27;
    lv.goal = '在第 28 回合火勢失控前擊退司馬懿。';
  }
  if (key === 'c3_s2_b6') lv.goal = '保護龐統至第八回合開始，或擊退劉貴。龐統陣亡會失去此武將。';
  if (key === 'c4_s0_b8') lv.goal = '擊退徐晃，或在第十回合水攻前佔領南北兩座鹿砦。';
  for (const [uid,slot] of alliedSlots[key] ?? []) {
    const [x,y] = slots[slot];
    lv.units.push({ ...person(uid), slot, x, y, mode:1 });
  }
  if (key === 'c4_s1_b6') {
    const positions = [[1,3],[2,2],[2,4],[0,2],[0,4]];
    ['pang_tong','zhao_yun','ma_chao','wei_yan','jiang_wei'].forEach((id,i) => {
      const [x,y] = positions[i];
      lv.units.push({ ...templates[id], slot:10+i, x,y, group:'raid', off:true,
        when: [has(89),has(93), ...(i === 0 ? [lacks(38)] : i === 4 ? [has(94)] : [])] });
    });
  }
}
