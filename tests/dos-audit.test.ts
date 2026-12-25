import { execFileSync } from 'node:child_process';
import { expect, it } from 'vitest';
import { level, restoreBattleControl, defaultDeploy } from '../src/data/game';
import raw from '../src/data/game.json';
import { specOf } from '../src/data/items';
import { attackForecast } from '../src/battle-forecast';
import { bySlot } from '../src/rules/core';
import { castAttack, physicalAttack, useItem } from '../src/rules/combat';
import { aiStep, newBattle, doWait } from '../src/rules/turn';
import { decide } from '../src/rules/ai';
import type { Ev } from '../src/rules/types';

type Original = { contacts:[string|null,string][]; positions:[number,number,string|null][]; orders: Record<string,number>; loot: [number,number,number|null,number][] };
const source = process.env.YJZ_DOS_DIR;
it.runIf(!!source)('本机 DOS 实际文件与网页运行关卡逐格、逐槽对比',()=>{
  const data=JSON.parse(execFileSync('python3',['-B','scripts/audit-dos.py',source!],{encoding:'utf8'}));
  expect(data.tables).toBe(18);
  expect(data.persons).toBe(384);
  expect(data.cameos).toHaveLength(6);
  expect(Object.keys(data.battles)).toHaveLength(70);
  let count=0,points=0;
  const differences:string[]=[];
  for(const [id,ref] of Object.entries(data.battles as Record<string,Original>)){
    const lv=level(id)!;
    const name=(key?:string)=>key ? lv.units.find(u=>u.key===key)?.name ?? lv.candidates![key]?.name ?? key : null;
    const pairs=lv.events!.flatMap(e=>e.trigger.type==='adjacent' && e.actions.length
      ? [[name(e.trigger.a),name(e.trigger.b)]] : []);
    expect(pairs,id).toEqual(ref.contacts);
    const fixed=Object.entries(lv.deploy!.fixed??{});
    const positions=lv.deploy!.slots.map(([x,y])=>{
      const actor=fixed.find(([,pt])=>pt[0]===x&&pt[1]===y)?.[0];
      return [x,y,actor?lv.candidates![actor].name:null];
    });
    for(const u of lv.units) if(u.slot<15)positions.push([u.x,u.y,u.name]);
    expect(positions.sort(),id).toEqual(ref.positions.sort());
    const loot=lv.treasures!.map(t=>[t.x,t.y,t.item,t.gold]);
    expect(loot.sort(),id).toEqual(ref.loot.sort());
    points+=loot.length;
    for(const [slot,mode] of Object.entries(ref.orders)){
      if(lv.units.find(u=>u.slot===Number(slot))?.mode!==mode)differences.push(id+'#'+slot);
      count++;
    }
  }
  expect([points,count]).toEqual([112,1428]);
  expect(differences.slice(0,8)).toEqual([]);
},30000);

it('指定追击按实际编队绑定，含待命增援，读档不覆盖后续命令',()=>{
  let count=0;
  for(const [id,row] of Object.entries(raw.battles)){
    const lv=level(id)!;
    const deploy=defaultDeploy(id,['zhang_fei','liu_bei','guan_yu']);
    const {b}=newBattle(lv,7,{}, {deploy});
    for(const src of [...row.units,...Object.values(row.groups).flat()].filter(u=>u.target)){
      const slot=lv.units.find(u=>u.key===src.key&&u.x===src.x&&u.y===src.y)!.slot;
      const actor=bySlot(b,slot)!;
      const goal=b.units.find(u=>u.key===src.target&&!u.trainerCopy);
      expect(goal,id).toBeDefined();
      expect(actor.target,id+':'+src.key).toBe(goal!.slot);
      expect(actor.mode).toBe(['person_372','xu_shu'].includes(src.key)?4:0);
      actor.mode=1;actor.target=null;
      restoreBattleControl(b);
      expect(actor.target).toBeNull();
      count++;
    }
  }
  expect(count).toBe(68);
});

it('指定对象未出阵时改为自主行动，不能错误追逐左上角',()=>{
  const lv=structuredClone(level('c3_s2_b14')!);
  lv.id='audit-absent-target';
  lv.deploy!.required=['liu_bei'];
  const {b}=newBattle(lv,1,{}, {deploy:['liu_bei']});
  const ma=b.units.find(u=>u.key==='ma_chao')!;
  expect(b.units.some(u=>u.key==='zhang_fei')).toBe(false);
  expect(ma).toMatchObject({mode:1,target:null});
});

it('护送队只走不打，走到终点也不能补一次攻击',()=>{
  const {b}=newBattle(level('c2_s3_b7')!,7);
  const u=b.units.find(x=>x.key==='person_344')!;
  expect(u.mode).toBe(4);
  const enemy=bySlot(b,15)!;
  b.terrain.fill(0);
  Object.assign(u,{x:2,y:2,goal:[3,2]});
  Object.assign(enemy,{x:4,y:2});
  b.stage='ally';b.queue=[u.slot];
  const hp=enemy.hp;
  expect(decide(b,u).dest).toBe(2*b.w+3);
  aiStep(b);
  expect(enemy.hp).toBe(hp);
  expect(u.mode).toBe(3);
});

it('混乱且士气耗尽时，战前预览与实际撤退一致',()=>{
  const {b}=newBattle(level('c0_s0_b5')!,7);
  const a=bySlot(b,0)!,d=bySlot(b,15)!;
  Object.assign(d,{confused:true,morale:1});
  expect(attackForecast(b,a,d)).toContain('溃退');
  physicalAttack(b,a,d);
  expect(d.on).toBe(false);
});

it('零伤害攻击不解除混乱，满士气用酒明确显示恢复或未恢复',()=>{
  const {b}=newBattle(level('c0_s0_b5')!,7);
  const a=bySlot(b,0)!,d=bySlot(b,15)!;
  Object.assign(d,{cls:15,level:99,int:100,lead:90});
  b.terrain.fill(0); b.weather=1;
  const states=new Set<boolean>();
  for(let seed=1;seed<=32;seed++){
    b.rng=seed;d.confused=true;
    expect(castAttack(b,a,d,0,true)).toContainEqual(expect.objectContaining({t:'cast',d:15,dmg:0}));
    expect(d.confused).toBe(true);
    const evs:Ev[]=[];
    useItem(b,d,specOf(raw.items.wine)!,evs);
    expect(evs.some(e=>e.t==='recover'&&!e.hp&&!e.morale&&!e.stillConfused)).toBe(false);
    expect(evs.some(e=>e.t==='confuse'&&!e.on||e.t==='recover'&&e.stillConfused)).toBe(true);
    states.add(d.confused);
  }
  expect(states.size).toBe(2);
});

it.each(['c1_s0_b15','c1_s0_b15_f133'])('%s 界桥开场结束后陈蒋退场、赵云和文丑归位',id=>{
  const {b}=newBattle(level(id)!,1);
  expect(b.units.find(u=>u.key==='person_227')?.on).toBe(false);
  expect(b.units.find(u=>u.key==='zhao_yun')).toMatchObject({on:true,x:3,y:16});
  expect(b.units.find(u=>u.key==='wen_chou')).toMatchObject({on:true,x:15,y:22});
});

it('第一回合旧档按当前出阵恢复追击命令，中途旧档保留战局',()=>{
  const {b}=newBattle(level('c2_s0_b8')!,7);
  const a=b.units.find(u=>u.slot>=15&&u.target!=null)!;
  const target=a.target;
  delete b.armyOrdersVersion;
  a.mode=1;a.target=null;
  const later=structuredClone(b);
  later.round=3;
  restoreBattleControl(b);
  expect(a).toMatchObject({mode:0,target});
  restoreBattleControl(later);
  expect(bySlot(later,a.slot)).toMatchObject({mode:1,target:null});
});

it('嵌套条件下的南阳撤兵和襄阳救援均应只行军',()=>{
  for(const [id,want] of [['c2_s1_b16',48],['c4_s0_b5',1]] as const){
    const moves=level(id)!.events!.flatMap(e=>e.actions.flatMap(a=>a.op==='when'
      ? a.actions.filter(x=>x.op==='ai'&&x.mode===4) : []));
    expect(moves.length,id).toBe(want);
  }
});

it('广川只在关羽正交相邻时触发，读档后升一级并击退敌将',()=>{
  const lv=level('c1_s0_b4')!;
  const {b}=newBattle(lv,7,{}, {deploy:['liu_bei','guan_yu']});
  for(const [key,dy,win] of [['liu_bei',0,false],['guan_yu',1,false],['guan_yu',0,true]] as const) {
    const trial=JSON.parse(JSON.stringify(b));
    restoreBattleControl(trial);
    const u=trial.units.find((v:{key:string})=>v.key===key);
    const foe=bySlot(trial,15)!;
    const before=u.level;
    Object.assign(u,{x:foe.x+1,y:foe.y+dy});
    const evs=doWait(trial,u.slot);
    expect(evs.some(e=>e.t==='drama'&&e.scene==='local_guangchuan_duel')).toBe(win);
    expect(u.level).toBe(before+Number(win));
    expect(foe.on).toBe(!win);
    expect(trial.stage).toBe(win?'won':'player');
  }
});

it('全部接触事件逐对验证正交、斜角与读档，襄阳神秘援军另用真实 AI 测试',()=>{
  let count=0;
  for(const id of Object.keys(raw.battles)){
    const lv=level(id)!;
    for(const [index,e] of lv.events!.entries()){
      const t=e.trigger;
      if(t.type!=='adjacent'||!e.actions.length||t.a==='person_372')continue;
      // 夷陵由敌军发起单挑，玩家控制的是沙摩可。
      const reverse=id==='c3_s4_b6'&&t.b==='orig_p34';
      const who=reverse?t.b:t.a, opponent=reverse?t.a:t.b;
      const {b}=newBattle(lv,123,{}, {deploy:[who??'liu_bei','liu_bei','guan_yu','zhang_fei','zhao_yun'],
        flags:{orig_f58:1,orig_f89:1,orig_f93:1,orig_f94:1}});
      const actor=b.units.find(u=>who?u.key===who:u.mode===7)!;
      const target=b.units.find(u=>u.key===opponent && u.group!=='defect_'+opponent)!;
      expect(actor.mode,id).toBe(7);
      // 单独验证事件匹配，不替代自然行军和增援出场的测试。
      actor.on=target.on=true;
      b.vars.__scriptStage=e.stage??0;
      for(const c of e.when??[])b.vars[c.flag]=c.cmp==='!='?1:c.value??1;
      const spot=b.terrain.findIndex((_,i)=>{
        const x=i%b.w,y=Math.floor(i/b.w);
        return x>0&&y>0&&x+2<b.w&&y+2<b.h&&!b.units.some(u=>u.on&&Math.abs(u.x-x)<=2&&Math.abs(u.y-y)<=2);
      });
      expect(spot,id).toBeGreaterThan(0);
      actor.x=spot%b.w;actor.y=Math.floor(spot/b.w);
      target.x=actor.x+1;target.y=actor.y;
      for(const diagonal of [true,false]){
        const trial=JSON.parse(JSON.stringify(b)) as typeof b;
        restoreBattleControl(trial);
        if(diagonal)bySlot(trial,target.slot)!.y++;
        doWait(trial,actor.slot);
        expect(trial.flags.includes('event:'+index),id+' #'+index).toBe(!diagonal);
      }
      count++;
    }
  }
  expect(count).toBe(111);
});
