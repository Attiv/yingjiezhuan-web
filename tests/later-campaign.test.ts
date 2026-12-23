import { expect, it } from 'vitest';
import { battleGuide, level, restoreBattleControl, SCRIPT } from '../src/data/game';
import { playableTurn } from '../src/battle-save';
import { campaignHints } from '../src/campaign-hints';
import { recordVictory } from '../src/campaign-record';
import { enlist } from '../src/recruitment';
import { SKILL_IDS } from '../src/rules/skills';
import { nextStep, startStory } from '../src/story';
import { tally } from '../src/result';
import { aiStep, canCommand, doWait, endPhase, harvest, newBattle, turnBudget } from '../src/rules/turn';
import type { Battle, Ev } from '../src/rules/types';

const full = ['liu_bei','zhang_fei','liu_feng','mi_zhu','mi_fang','yan_yan','huang_zhong','wei_yan','fa_zheng'];
const start = (id:string, deploy=['liu_bei'], flags={}) => newBattle(level(id)!, 23, {}, {deploy,flags}).b;
const own = (b:Battle,key:string) => b.units.find(u=>u.slot<15 && u.key===key && u.on)!;
const enemy = (b:Battle,key:string) => b.units.find(u=>u.slot>=15 && u.key===key)!;
const bonus = (evs:Ev[]) => evs.filter(e=>e.t==='exp' && e.gain===50);
function turn(b:Battle,n:number) {
  b.round=n-1;
  endPhase(b);
  b.stage='enemy'; b.queue=[];
  return aiStep(b);
}
function wait(b:Battle,key:string,x:number,y:number) {
  const u=own(b,key);
  Object.assign(u,{x,y,acted:false});
  return doWait(b,u.slot);
}
function contact(b:Battle,key:string,who='liu_bei') {
  const t=enemy(b,key);
  expect(t?.on,key).toBe(true);
  for (const [dx,dy] of [[-1,0],[1,0],[0,1],[0,-1]]) {
    const x=t.x+dx,y=t.y+dy;
    if(x>=0 && y>=0 && x<b.w && y<b.h && !b.units.some(u=>u.on && u.x===x && u.y===y))
      return wait(b,who,x,y);
  }
  throw Error(key+' 周围没有空位');
}

it('雒二满编及增援后吴兰、李严能操控，另三人等战后加入',()=>{
  const b=start('c3_s2_b10',full);
  turn(b,2); turn(b,13);
  expect(harvest(b).wu_lan).toBeUndefined();
  expect(campaignHints(level(b.level)!,b).filter(([,v])=>v.includes('当场转为我军'))).toHaveLength(2);
  for(const key of ['wu_lan','li_yan','lei_tong','wu_yi','fei_guan']) {
    const t=enemy(b,key);
    t.hp=123;
    contact(b,key);
    expect(t.on).toBe(false);
    if (['wu_lan','li_yan'].includes(key)) {
      const u=own(b,key);
      expect(u).toMatchObject({hp:123,x:t.x,y:t.y,level:t.level,items:t.items});
      expect(canCommand(b,u)).toBe(true);
    } else expect(own(b,key)).toBeUndefined();
  }
  expect(playableTurn(b,level(b.level))).toBe(true);
  expect(b.units.filter(u=>u.on && u.slot<15)).toHaveLength(15);
});
it('旧战场补入未触发的降将席位，读档两次也不复活退场武将',()=>{
  const b=start('c3_s2_b10');
  b.units=b.units.filter(u=>!u.group?.startsWith('defect_'));
  enemy(b,'wu_lan').on=false;
  restoreBattleControl(b);restoreBattleControl(b);
  expect(b.units.filter(u=>u.slot<15 && u.key==='wu_lan')).toHaveLength(0);
  turn(b,13);
  contact(b,'li_yan');
  const saved=JSON.parse(JSON.stringify(b));
  restoreBattleControl(saved);
  expect(own(saved,'li_yan')).toBeDefined();
  expect(saved.units).toHaveLength(b.units.length);
  expect(playableTurn(saved,level(b.level))).toBe(true);
});
it('成都六将能立即操作，刘璋投降只给在场部队加经验，战报从归降等级算起',()=>{
  const b=start('c3_s2_b16',full);
  for(const key of ['meng_da','huang_quan','huo_jun','wu_ban','chen_shi','orig_p34']){
    contact(b,key);
    expect(canCommand(b,own(b,key)),key).toBe(true);
  }
  expect(playableTurn(b,level(b.level))).toBe(true);
  const u=own(b,'meng_da'), initial=u.level;
  u.exp=61;
  own(b,'mi_fang').on=false;
  own(b,'mi_zhu').level=99;
  expect(bonus(contact(b,'person_188'))).toHaveLength(13);
  expect(b.stage).toBe('won');
  expect(harvest(b).meng_da).toMatchObject({level:initial+1,exp:11});
  expect(tally(b,{turnLimit:40,reward:0,before:{meng_da:1}}).rows.find(r=>r.key==='meng_da')?.up).toBe(1);
  const st=startStory(SCRIPT);
  recordVictory(st,b,()=>0);
  expect(st.victories?.[0].officers.meng_da.before).toBe(initial);
});
it.each(['c3_s2_b16','c4_s0_b5','c4_s0_b7','c4_s0_b8'])('%s 击退主将不发特殊奖励',id=>{
  const b=start(id);
  for(const u of b.units) if(u.slot>=15 && (u.commander || u.slot===15)) u.on=false;
  expect(bonus(endPhase(b))).toHaveLength(0);
  expect(b.stage).toBe('won');
});
it.each([['c3_s3_b6',42],['c3_s3_b10',45]] as const)('%s 王平归降等级 %i',(id,n)=>{
  const b=start(id);
  if(!enemy(b,'wang_ping').on) turn(b,8);
  contact(b,'wang_ping');
  expect(own(b,'wang_ping')?.level).toBe(n);
  expect(harvest(b).wang_ping.level).toBe(n);
});
it.each(['c4_s1_b2','c4_s1_b2_f38'])('%s 任一羌将触发三人倒戈且马超仅升级一次，姜维可由其他人招降',id=>{
  const three=['orig_p234','orig_p235','orig_p236'];
  for(const first of three) {
    const b=start(id,level(id)!.deploy!.required);
    const ma=own(b,'ma_chao'),initial=ma.level;
    contact(b,first,'ma_chao');
    for(const key of three) {
      expect(canCommand(b,own(b,key)),key).toBe(true);
      const t=own(b,key);
      wait(b,'ma_chao',t.x-1,t.y);
    }
    expect(ma.level).toBe(initial+1);
    contact(b,'jiang_wei','zhao_yun');
    expect(own(b,'jiang_wei')?.level).toBe(50);
  }
});
it.each([['c4_s1_b3',52],['c4_s1_b3_f38',52],['c4_s1_b5',54]] as const)('%s 徐庶回归等级 %i',(id,n)=>{
  const who=level(id)!.deploy!.required[0];
  const b=start(id,[who]);
  contact(b,'xu_shu',who);
  expect(harvest(b).xu_shu?.level).toBe(n);
  expect(canCommand(b,own(b,'xu_shu'))).toBe(true);
});
it('新野取粮与南郡两座鹿砦的奖励仅结算一次，水攻后失效',()=>{
  const b=start('c4_s0_b7');
  expect(bonus(wait(b,'liu_bei',24,14))).toHaveLength(2);
  for(const late of [false,true]) {
    const c=start('c4_s0_b8');
    if(late) turn(c,10);
    expect(bonus(wait(c,'liu_bei',17,17))).toHaveLength(0);
    expect(bonus(wait(c,'liu_bei',16,14))).toHaveLength(late?0:2);
  }
});
it('宛二关羽击破夏侯惇的升级写入后续阵容，未登场则不覆盖',()=>{
  const b=start('c4_s0_b11',['liu_bei'],{orig_f58:1});
  const g=b.units.find(u=>u.key==='guan_yu')!,initial=g.level;
  expect(harvest(b).guan_yu).toBeUndefined();
  wait(b,'liu_bei',11,4);
  expect(harvest(b).guan_yu?.level).toBe(initial+1);
});
it.each(['c4_s2_b3','c4_s2_b3_f218'])('%s 城门关闭，27回合可操作，28回合播放火攻结局',id=>{
  const b=start(id);
  expect(turnBudget(level(id)!,{})).toBe(27);
  const pos=23*b.w+22;
  expect(b.terrain[pos]).toBe(5);
  b.terrain[pos]=0;
  restoreBattleControl(b);
  expect(b.terrain[pos]).toBe(5);
  turn(b,27); expect(b.stage).toBe('player');
  expect(turn(b,28).some(e=>e.t==='drama' && e.scene.includes('_11'))).toBe(true);
  expect(b.stage).toBe('lost');
});
it('邺三已招降的张辽与关羽相邻不触发敌方单挑，未招降仍可单挑',()=>{
  expect(battleGuide('c4_s2_b4')?.duels.some(d=>d.b==='張遼')).toBe(false);
  expect(battleGuide('c4_s2_b4_f218')?.duels.some(d=>d.b==='張遼')).toBe(true);
  const b=start('c4_s2_b4',['liu_bei','guan_yu','zhang_liao'],{orig_join_zhang_liao:1});
  const z=own(b,'zhang_liao'),g=own(b,'guan_yu'),initial=g.level;
  wait(b,'guan_yu',z.x-1,z.y);
  expect(z.on).toBe(true);
  expect(g.level).toBe(initial);
  const c=start('c4_s2_b4_f218',['liu_bei','guan_yu'],{orig_f218:1});
  contact(c,'zhang_liao','guan_yu');
  expect(enemy(c,'zhang_liao').on).toBe(false);
  expect(own(c,'guan_yu').level).toBe(initial+1);
});
it('徐庶归队保留离队前的转职、道具、技能和经验',()=>{
  const lv=level('c4_s1_b5')!;
  const prior={level:30,cls:12,exp:68,items:[6,7],learnedSkills:[SKILL_IDS[0]]};
  const {b}=newBattle(lv,7,{xu_shu:prior},{deploy:['liu_bei']});
  contact(b,'xu_shu');
  expect(harvest(b).xu_shu).toMatchObject({...prior,level:54});
  const old=newBattle(lv,7,{}, {deploy:['liu_bei']}).b;
  restoreBattleControl(old,{xu_shu:prior});
  contact(old,'xu_shu');
  expect(harvest(old).xu_shu).toMatchObject({...prior,level:54});
});
it.each(['c4_s1_b3','c4_s1_b3_f38'])('%s 归降后奇袭超时，徐庶保留旧物品并按长安等级归队',id=>{
  const st=startStory(SCRIPT);
  st.roster.xu_shu={level:30,exp:68,items:[6]};
  Object.assign(st.flags,{orig_join_xu_shu:1,[id+'.lost']:true});
  enlist(st,'xu_shu',()=>{ throw Error('误重置旧档'); });
  expect(st.roster.xu_shu).toEqual({level:52,exp:68,items:[6]});
});
it('襄阳战后神秘人离开对白只在援军实际出场后播放，旧战场也可恢复',()=>{
  for(const alive of [0,1]) for(const entered of [false,true]) {
    const id='c4_s0_b5',b=start(id,['liu_bei'],{orig_f58:alive});
    if(entered) wait(b,'liu_bei',9,10);
    const arrived=!!alive && entered;
    expect(!!b.vars.xiangyangSaviorArrived).toBe(arrived);
    delete b.vars.xiangyangSaviorArrived;
    restoreBattleControl(b);
    const st=startStory(SCRIPT);
    st.pc=SCRIPT.steps.findIndex(s=>s.t==='battle' && s.level===id);
    Object.assign(st.flags,b.vars);
    let seen=false;
    for(let i=0;i<40;i++){
      const s=nextStep(SCRIPT,st,0);
      if(!s || s.t==='battle' || s.t==='choice') break;
      if(s.t==='text' && s.text.includes('神祕武將走了')) seen=true;
    }
    expect(seen).toBe(arrived);
  }
});
