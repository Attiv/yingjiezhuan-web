import { describe, expect, it } from 'vitest';
import { campaignHints } from '../src/campaign-hints';
import { SCRIPT, defaultDeploy, level, officers, restoreBattleControl, scene } from '../src/data/game';
import { currentStep, nextStep, startStory, type StoryApi } from '../src/story';
import { aiStep, arrange, doWait, endPhase, newBattle, turnBudget } from '../src/rules/turn';
import type { Battle, Ev, Flag } from '../src/rules/types';
import { playableTurn } from '../src/battle-save';
import { allyProfiles, enlist } from '../src/recruitment';

const ids = SCRIPT.steps.flatMap(s => s.t === 'battle' ? [s.level] : []);
function start(id: string, flags: Record<string,Flag>={}) {
  const lv = level(id)!;
  return newBattle(lv, 11, {}, { deploy: lv.deploy!.required, flags });
}
function wait(b: Battle, x: number, y: number) {
  const u = b.units.find(t => t.mode === 7 && t.on)!;
  Object.assign(u, { x,y,acted:false });
  return doWait(b,u.slot);
}
function round(b: Battle, n: number) {
  b.round = n-1;
  endPhase(b);
  b.stage = 'enemy'; b.queue = [];
  return aiStep(b);
}
const dramas = (evs: Ev[]) => evs.flatMap(e => e.t === 'drama' ? [e.scene] : []);
const speakers = (evs: Ev[]) => dramas(evs).flatMap(id => scene(id).flatMap(s => s.t === 'say' ? [s.who] : []));

describe('部署与地图奖励', () => {
  it('全部关卡满编时固定格不被占用，沿用错误位置也不重叠', () => {
    for (const id of ids) {
      const lv=level(id)!, d=lv.deploy!;
      const deploy=defaultDeploy(id,Object.keys(officers));
      const slots=Object.fromEntries(deploy.map(k => [k,d.slots[0]]));
      const {b}=newBattle(lv,42,{}, {deploy,slots});
      expect(playableTurn(b,lv),id).toBe(true);
      for(const [k,at] of Object.entries(d.fixed!)){
        const u=b.units.find(t => t.key===k && t.mode===7)!;
        expect([u.x,u.y],id+k).toEqual(at);
      }
      expect(b.units.filter(u => u.mode===7 && u.on).length,id).toBeGreaterThanOrEqual(d.max);
    }
  });
  it('雒一刘备庞统不可调换，法正可手动配置到自由格',()=>{
    const lv=level('c3_s2_b6')!, d=lv.deploy!;
    expect(arrange(d,['liu_bei','pang_tong','fa_zheng'],{liu_bei:[23,17],pang_tong:[5,17],fa_zheng:[4,19]}))
      .toEqual({liu_bei:[5,17],pang_tong:[23,17],fa_zheng:[4,19]});
  });
  it.each([['c3_s3_b6',13],['c3_s3_b12',13],['c3_s3_b14',14],['c3_s4_b6',15],['c4_s2_b4',15],
    ['c1_s0_b13',5],['c1_s0_b15',5],['c1_s1_b3',6],['c2_s0_b16',9],['c2_s3_b3',11]] as const)('%s 出阵上限',(id,n)=>{
    expect(level(id)!.deploy!.max).toBe(n);
  });
  it('逐格检查宝物库，实际待命取物，存读档后不能再领',()=>{
    let n=0;
    for(const id of ids){
      const lv=level(id)!;
      const points=lv.treasures!;
      const keys=new Set(points.map(t=>t.y*lv.w+t.x));
      expect(keys.size,id).toBe(points.length);
      lv.terrain.forEach((t,i)=>{ if(t===16) expect(keys.has(i),id+' '+i).toBe(true); });
      for(const t of points){
        const {b}=start(id),u=b.units.find(u=>u.mode===7)!;
        u.items=[];
        const ev=wait(b,t.x,t.y);
        expect(ev.filter(e=>e.t==='gain'),id).toHaveLength(1);
        if(t.item!==null)expect(u.items,id).toContain(t.item);
        else expect(b.gold,id).toBeGreaterThanOrEqual(t.gold);
        const restored=JSON.parse(JSON.stringify(b));
        expect(wait(restored,t.x,t.y).some(e=>e.t==='gain'),id).toBe(false);
        n++;
      }
    }
    expect(n).toBe(112);
  });
  it('广川战后不再无条件发宝物，保留过关赏金',()=>{
    const st=startStory(SCRIPT);st.pc=SCRIPT.steps.findIndex(s=>s.t==='battle'&&s.level==='c1_s0_b4');
    const items:string[]=[];
    for(let i=0;i<120;i++){
      const s=nextStep(SCRIPT,st,0,{item:(_,id)=>items.push(id)});
      if(s?.t==='choice'||s?.t==='battle')break;
    }
    expect(items).toEqual([]);expect(st.gold).toBe(200);
  });
});

describe('战场事件按条件互斥',()=>{
  it('雒二埋伏、第二片区域和定时援军只播放一次',()=>{
    const {b}=start('c3_s2_b10');
    expect(wait(b,14,6).some(e=>e.t==='spawn')).toBe(true);
    expect(dramas(wait(b,20,9))).toEqual([]);
    expect(dramas(round(b,13))).toEqual([]);
  });
  it('雒二第八回合后东侧过期，仍可等到第十三回合',()=>{
    const {b}=start('c3_s2_b10');
    round(b,8);
    expect(dramas(wait(b,20,9))).toEqual([]);
    expect(round(b,13).some(e=>e.t==='spawn')).toBe(true);
  });
  it.each([[[16,14],[17,17]],[[17,17],[16,14]]] as const)('南郡必须先后占领两座鹿砦 %s',(p,q)=>{
    const {b}=start('c4_s0_b8');
    wait(b,p[0],p[1]);expect(b.stage).toBe('player');
    wait(b,q[0],q[1]);expect(b.stage).toBe('won');
  });
  it('水攻后再占城不能提前胜利',()=>{
    const {b}=start('c4_s0_b8');round(b,10);wait(b,16,14);wait(b,17,17);
    expect(b.stage).toBe('player');
  });
  it('公安四座鹿砦缺一不可',()=>{
    const {b}=start('c3_s1_b5');
    for(const [x,y] of [[37,21],[25,1],[17,21]]){wait(b,x,y);expect(b.stage).toBe('player');}
    wait(b,37,2);expect(b.stage).toBe('won');
  });
  it('界桥分支对白二选一',()=>{
    for(const f of [0,1]){
      const {b}=start('c1_s0_b15',{orig_f133:f});
      expect(dramas(wait(b,10,17))).toEqual([f?'orig_c1_s0_b15_5_2':'orig_c1_s0_b15_5']);
    }
  });
  it('庞统阵亡时议事厅仅可与黄忠交谈，读档和点击走同一编号',()=>{
    const st=startStory(SCRIPT);st.flags.orig_f38=1;
    st.pc=SCRIPT.steps.findIndex(s=>s.t==='room'&&s.id==='c3_s2_story9:b9g4');
    expect(currentStep(SCRIPT,st)).toMatchObject({options:[{who:169}]});
    expect(nextStep(SCRIPT,st,0)).toMatchObject({t:'say',who:'huang_zhong'});
  });
  it('下邳缺一将不能开门，补齐条件后开门且不再播另一段对白',()=>{
    const {b}=start('c1_s3_b4',{orig_f17:1,orig_f18:1});
    const liu=b.units.find(u=>u.key==='liu_bei')!;
    Object.assign(liu,{x:12,y:12});
    const blocked=doWait(b,liu.slot);
    expect(blocked.some(e=>e.t==='terrain')).toBe(false);
    expect(dramas(blocked)).toHaveLength(1);
    b.vars.orig_f19=1;liu.acted=false;
    expect(doWait(b,liu.slot).some(e=>e.t==='terrain')).toBe(true);
    const other=start('c1_s3_b4',{orig_f17:1,orig_f18:1,orig_f19:1}).b;
    const first=other.units.find(u=>u.key==='liu_bei')!;
    Object.assign(first,{x:12,y:12});
    expect(dramas(doWait(other,first.slot))).not.toContain(dramas(blocked)[0]);
  });
  it.each(['normal','special'] as const)('许昌二 %s 开门前后均须曹丕撤离后才能招降张辽', combatMode => {
    const lv = level('c4_s1_b7')!;
    const { b } = newBattle(lv,7,{}, { deploy:['guan_yu'], combatMode });
    const opening = JSON.stringify(b);
    endPhase(b);
    while (b.stage === 'ally' || b.stage === 'enemy') aiStep(b);
    expect(b.vars.orig_f173).toBe(1);
    expect(b.units.find(u => u.key === 'person_212')!.on).toBe(false);
    for (const saved of [opening, JSON.stringify(b)]) for (const stage of [0,1]) {
      const loaded: Battle = JSON.parse(saved);
      restoreBattleControl(loaded);
      if (stage) {
        const liu = loaded.units.find(u => u.key === 'liu_bei')!;
        Object.assign(liu, {x:13,y:10});
        doWait(loaded,liu.slot);
        expect(loaded.vars.__scriptStage).toBe(1);
      }
      const guan = loaded.units.find(u => u.key === 'guan_yu')!;
      const zhang = loaded.units.find(u => u.key === 'zhang_liao')!;
      const hint = () => campaignHints(lv,loaded).find(([k]) => k.includes(zhang.name))?.[1];
      const before = guan.level;
      Object.assign(guan,{x:zhang.x-1,y:zhang.y});
      expect(playableTurn(loaded,lv)).toBe(true);
      if (!loaded.vars.orig_f173) {
        expect(hint()).toContain('曹丕');
        expect(dramas(doWait(loaded,guan.slot))).toHaveLength(0);
        expect(loaded.vars.orig_join_zhang_liao).toBeFalsy();
        expect(zhang.on).toBe(true);
        expect(guan.level).toBe(before);
        // 未满足条件的接触不能消耗一次性事件。
        loaded.vars.orig_f173=1;
        guan.acted=false;
      }
      expect(hint()).toContain('战后加入');
      expect(dramas(doWait(loaded,guan.slot))).toContain('orig_c4_s1_b7_' + (stage ? 9 : 4));
      expect(loaded.vars).toMatchObject({orig_join_zhang_liao:1,orig_f218:0});
      expect(zhang.on).toBe(false);
      expect(guan.level).toBe(before+1);
      expect(hint()).toBe('已触发');
    }
  });
  it('麦城关羽到达脱离点与被击退分别进入生还和战败出口',()=>{
    const {b}=start('c3_s4_b0');
    wait(b,0,3);
    expect(b.stage).toBe('won');expect(b.vars.orig_f58).toBe(1);
    const other=start('c3_s4_b0').b;
    other.units.find(u=>u.key==='guan_yu')!.on=false;
    endPhase(other);
    expect(other.stage).toBe('lost');expect(other.vars.orig_f58).toBeFalsy();
  });
  it('宛二时限取决于是否跳过宛一',()=>{
    const lv=level('c4_s0_b11')!;
    expect(turnBudget(lv,{})).toBe(30);expect(turnBudget(lv,{orig_f90:1})).toBe(50);
    const {b}=start(lv.id,{orig_f90:1});round(b,31);
    expect(playableTurn(b,lv)).toBe(true);
  });
});

describe('战败分流和奇袭',()=>{
  it.each(['c3_s4_b0','c3_s4_b6','c4_s1_b2','c4_s1_b2_f38','c4_s1_b3','c4_s1_b3_f38'])('%s 有战败出口',id=>{
    const st=startStory(SCRIPT);
    st.pc=SCRIPT.steps.findIndex(s=>s.t==='battle'&&s.level===id);
    nextStep(SCRIPT,st,1);
    expect(st.section).toBe(id.replace('_f38','')+'_defeat');
  });
  it.each(['c4_s1_b2','c4_s1_b2_f38','c4_s1_b3','c4_s1_b3_f38'])('%s 主将与超时',id=>{
    const {b,evs}=start(id,{raidRounds:21});
    const leader=id.endsWith('_f38')?'zhao_yun':'pang_tong';
    const limit=id.startsWith('c4_s1_b2')?29:38;
    expect(speakers(evs).filter(k=>k==='zhao_yun'||k==='pang_tong')).toEqual([leader]);
    round(b,limit);expect(b.stage).toBe('player');
    expect(speakers(round(b,limit+1))).toEqual([leader]);
    expect(b.stage).toBe('lost');expect(b.vars.orig_f93).toBe(1);
  });
  it('陈仓胜利用时进入长安，不能调主力军',()=>{
    const {b}=start('c4_s1_b2');
    b.round=19;b.units.find(u=>u.commander)!.on=false;endPhase(b);
    expect(b.stage).toBe('won');expect(b.vars.raidRounds).toBe(19);
    expect(turnBudget(level('c4_s1_b3')!,b.vars)).toBe(40);
    const d=defaultDeploy('c4_s1_b3',['liu_bei','zhuge_liang','guan_yu','jiang_wei','orig_p235']);
    expect(d).toContain('jiang_wei');expect(d).toContain('orig_p235');
    expect(d).not.toContain('guan_yu');expect(d).not.toContain('zhuge_liang');
  });
  it.each([[0,0,0,0,0],[1,0,0,0,0],[1,1,0,1,5],[1,1,1,0,3]])('许昌援军 %i/%i/%i/%i',(raid,failed,dead,recruited,n)=>{
    const {b}=start('c4_s1_b6',{orig_f89:raid,orig_f93:failed,orig_f38:dead,orig_f94:recruited});
    const evs=round(b,12);
    expect(dramas(evs).length).toBe(n?1:0);
    expect(b.units.filter(u=>u.group==='raid'&&u.on)).toHaveLength(n);
    expect(playableTurn(b,level(b.level))).toBe(true);
  });
});

const api:StoryApi={
  join(s,id){enlist(s,id,()=>({level:officers[id].level,exp:0,items:[]}));},
  away(s,id){s.party=s.party.filter(v=>v!==id);},
  level(s,id,n){const r=s.roster[id]??={level:officers[id].level,exp:0,items:[]}; r.level+=n;},
};
it('麦城至许昌三种结盟结局、奇袭胜败及归队',()=>{
  for(const pact of [0,1,2])for(const raid of ['none','won','lost'])for(const dead of [0,1]){
    const st=startStory(SCRIPT,{party:['liu_bei','zhang_fei']});
    st.pc=SCRIPT.steps.findIndex(s=>s.t==='battle'&&s.level==='c3_s4_b0');
    Object.assign(st.flags,{orig_f38:dead,orig_f58:1,orig_c3_s4_b0_ended:1});
    const seen:string[]=[],gifts:string[]=[];
    let answer=0,asked=0;
    for(let i=0;i<1800;i++){
      const s=nextStep(SCRIPT,st,answer,{...api,item:(_,id)=>gifts.push(id)});answer=0;
      if(!s)break;
      if(s.t==='choice'){
        if(s.options[0].label==='結盟')answer=asked++===pact?0:1;
        if(s.options[0].label==='派遣奇襲隊')answer=Number(raid==='none');
      }
      if(s.t!=='battle')continue;
      seen.push(s.level);st.flags[s.level+'.won']=true;
      if(s.level==='c4_s0_b5'){
        const allies=allyProfiles(st,s.level);
        expect(allies.xu_sheng.level).toBe([39,50,53][pact]);
        expect(allies.person_150.level).toBe([47,53,56][pact]);
      }
      if(s.level.startsWith('c4_s1_b2')){
        Object.assign(st.flags,{orig_f114:1,orig_join_orig_p234:1,orig_join_orig_p235:1,orig_join_orig_p236:1});
        answer=Number(raid==='lost');
      }
      if(s.level==='c4_s1_b6'&&raid==='lost')expect(st.party).not.toContain('ma_chao');
      if(s.level==='c4_s1_b7')break;
    }
    expect(seen.at(-1)).toBe('c4_s1_b7');
    expect(asked).toBe(Math.min(2,pact+1));
    expect(gifts).toEqual(pact===2?[]:[pact?'wuzi':'sunzi']);
    expect(seen.includes('c3_s4_b4')).toBe(pact>0);
    expect(seen.includes('c3_s4_b6')).toBe(pact===2);
    expect(seen.includes('c4_s1_b6')).toBe(raid!=='won');
    expect(seen.includes('c4_s1_b5')).toBe(raid==='none');
    expect(st.party.includes('gan_ning')).toBe(pact===0);
    expect(st.party.includes('orig_p166')).toBe(pact!==2);
    expect(st.party.includes('pang_tong')).toBe(!dead);
    if(raid!=='none')expect(st.party).toEqual(expect.arrayContaining(['orig_p234','orig_p235','orig_p236']));
  }
});
