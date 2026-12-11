import { describe, expect, it } from 'vitest';
import game from '../src/data/game.json';
import { castAttack, physical, physicalAttack, upkeep } from '../src/rules/combat';
import { bySlot, maxHp, maxMp, moveBudget, moveCostFor } from '../src/rules/core';
import { canStop, reachField, route } from '../src/rules/move';
import { aiStep, doMove, doWait, harvest, newBattle, undoMove, type Level, type UnitInit } from '../src/rules/turn';
import { activeSkills, canLearnSkill, defaultSkillsFor, learnedSkills, PASSIVE_SKILLS, playerSkillEligible, rollCritical, rollSkillBook, SKILL_IDS, type SkillId } from '../src/rules/skills';
import type { Battle, CombatMode, Ev, Unit } from '../src/rules/types';

const unit = (slot: number, x: number, y: number, cls = 0): UnitInit => ({
  slot, x, y, cls, mode: slot < 15 ? 7 : 1, name: String(slot), face: '', level: 20, lead: 65, str: 60, int: 70,
});
const make = (mode: CombatMode = 'special', units = [unit(0, 2, 2), unit(15, 3, 2)], terrain = Array(100).fill(0)): Battle =>
  newBattle({ id: 'skills-fixture', name: '测试', goal: '', lord: 0, boss: 15, reward: 0, turnLimit: 20,
    w: 10, h: 10, terrain, units, triggers: [] } as Level, 7, {}, { combatMode: mode }).b;
const at = (b: Battle, slot: number) => bySlot(b, slot)!;
const give = (u: Unit, ...ids: SkillId[]) => (u.learnedSkills = ids);
const hit = (events: Ev[]) => events.filter(e => e.t === 'hit');
const procs = (events: Ev[]) => events.flatMap(e => e.t === 'skill' ? [e.skill] : []);
const seedInto = (value: number) => Number((BigInt(value - 1013904223) * 4276115653n) & 0xffffffffn);

describe('专项：技能书与默认技能', () => {
  it('所有原版具名武将各一招；泛兵无默认，专属固定且只在特殊模式生效', () => {
    const units = new Map(Object.entries(game.officers).map(([key, u]) => [key, { key, ...u }]));
    const generic = new Set(['？？？','步兵隊','弓兵隊','騎兵隊','賊兵','武術家','民眾','猛獸師','異民族','軍樂隊','運輸隊']);
    const named = new Set(units.keys());
    let noPortrait = 0;
    for (const b of Object.values(game.battles)) for (const u of [...b.units, ...Object.values(b.groups).flat()]) {
      if (generic.has(u.name)) expect(defaultSkillsFor(u), u.name + ' ' + u.key).toEqual([]);
      else {
        expect(defaultSkillsFor(u), u.name + ' ' + u.key).toHaveLength(1);
        named.add(u.key);
        if (!u.face.startsWith('faces/')) noPortrait++;
      }
    }
    expect(named.size).toBeGreaterThan(200);
    expect(noPortrait).toBeGreaterThan(0);
    expect(units.size).toBe(129);
    for (const [id, u] of units) {
      expect(defaultSkillsFor(u), id).toHaveLength(1);
      expect(activeSkills('normal', u)).toEqual([]);
    }
    expect(defaultSkillsFor(units.get('zhao_yun')!)).toEqual(['march']);
    expect(defaultSkillsFor(units.get('guan_yu')!)).toEqual(['counter-double']);
    expect(defaultSkillsFor({ ...units.get('guan_yu')!, cls: 0 })).toEqual(['counter-double']);
    expect(SKILL_IDS.map(id => PASSIVE_SKILLS[id].price).every(n => n >= 200 && n <= 520)).toBe(true);
  });
  it('旧档缺 key 仍识别原名武将、不把普通兵或明确不同肖像套成实名', () => {
    const li = game.officers.orig_p375;
    const guan = game.officers.guan_yu;
    const innate = defaultSkillsFor({ ...li, key: 'orig_p375' });
    for (const identity of [
      { name: li.name, face: li.face, cls: 13 },
      { name: ' 李 明 ', face: 'cls13', cls: 13 },
      { name: li.name, face: 'portraits/_unknown', cls: 13, key: 'old-copy' },
    ]) expect(defaultSkillsFor(identity)).toEqual(innate);
    expect(defaultSkillsFor({ ...guan, name: '关羽' })).toEqual(['counter-double']);
    expect(defaultSkillsFor({ name: '猛兽师', face: 'cls13', cls: 13 })).toEqual([]);
    expect(defaultSkillsFor({ ...li, key: undefined, face: 'faces/175' })).toEqual([]);
    expect(activeSkills('normal', {name:li.name,face:'cls13',cls:13})).toEqual([]);
  });
  it('每人两本，拒绝先天/已学重复与不能物理攻击的兵种', () => {
    const guan = { key: 'guan_yu', cls: 6, learnedSkills: ['guard'] as SkillId[] };
    expect(canLearnSkill(guan, 'counter-double')).toBe(false);
    expect(canLearnSkill(guan, 'guard')).toBe(false);
    expect(canLearnSkill(guan, 'march')).toBe(true);
    expect(canLearnSkill({ ...guan, learnedSkills: ['guard', 'march'] }, 'charge')).toBe(false);
    expect(canLearnSkill({ cls: 17 }, 'double')).toBe(false);
    expect(canLearnSkill({ cls: 17 }, 'march')).toBe(true);
    expect(learnedSkills(['guard', 'garbage', 'guard', 'march', 'double'])).toEqual(['guard', 'march']);
  });
  it('成长状态保存及跨战携带，敌方同名不会捡到我方学过的书', () => {
    const ally = { ...unit(0,2,2), key: 'liu_bei' };
    const enemy = { ...unit(15,7,8), key: 'liu_bei' };
    const initial = make('special', [ally, enemy]);
    const snapshot = JSON.parse(JSON.stringify(initial)) as Battle;
    give(at(snapshot, 0), 'guard', 'march');
    const next = newBattle({ id:'passive-round-trip',name:'测试',goal:'',turnLimit:20,w:10,h:10,
      terrain:Array(100).fill(0),units:[ally,enemy],triggers:[],lord:0,boss:15,reward:0 }, 7, harvest(snapshot)).b;
    expect(at(next,0).learnedSkills).toEqual(['guard','march']);
    expect(at(next,15).learnedSkills).toBeUndefined();
    expect(activeSkills('normal', at(next,0))).toEqual([]);
    expect(activeSkills('special', at(next,0))).toEqual(['assist','guard','march']);
  });
});

describe('专项：普攻与续击', () => {
  it('同时触发也只有五击，每人每回合最多同仇一次；补击无需移动也不消耗行动', () => {
    const b = make('special', [unit(0,2,2),unit(1,3,1),unit(2,3,3),unit(15,3,2)]);
    const [a,c1,c2,d] = b.units;
    give(a,'double','assist'); give(c1,'assist','double'); give(c2,'assist','counter-double'); give(d,'counter-double','double');
    a.hp=d.hp=3000;
    const evs = physicalAttack(b,a,d);
    expect(hit(evs).map(e=>[e.a,e.counter])).toEqual([[0,false],[0,false],[15,true],[15,true],[1,false]]);
    expect(procs(evs)).toEqual(['double','counter-double','assist']);
    expect(c1.skillAssistRound).toBe(b.round); expect(c1.acted).toBe(false); expect(c1.moved).toBe(false);
    expect(c2.skillAssistRound).toBeUndefined();
    expect(hit(physicalAttack(b,a,d)).at(-1)?.a).toBe(2);
    expect(hit(physicalAttack(b,a,d))).toHaveLength(4);
  });
  it('检查支援自己的弓兵贴身盲区，也不让混乱者支援', () => {
    const b = make('special', [unit(0,2,2),unit(1,3,1,3),unit(2,3,4,3),unit(15,3,2)]);
    const [a,blind,far,d] = b.units;
    give(blind,'assist'); give(far,'assist'); far.confused=true;
    expect(procs(physicalAttack(b,a,d))).not.toContain('assist');
    far.confused=false;
    expect(hit(physicalAttack(b,a,d)).at(-1)?.a).toBe(far.slot);
  });
  it('死亡即停止后续，远程守军射程外不反击，追加命中不额外吸血', () => {
    const b = make('special', [unit(0,2,2),unit(15,3,2,3)]);
    const [a,d] = b.units;
    give(a,'double','lifesteal'); give(d,'counter-double','assist');
    a.hp=600;
    const evs=physicalAttack(b,a,d);
    expect(hit(evs).map(x=>x.a)).toEqual([0,0]);
    expect(procs(evs).filter(id=>id==='lifesteal')).toHaveLength(1);
    expect(a.hp-600).toBe(Math.min(Math.floor(hit(evs)[0]!.dmg*.20),Math.floor(maxHp(a.cls,a.level)*.08)));
    d.hp=1;
    expect(hit(physicalAttack(b,a,d))).toHaveLength(1);
  });
  it('坚守只减物理；突阵只提升移动后的主动首击', () => {
    const b = make();
    const [a,d] = b.units;
    give(a,'charge','double'); give(d,'guard');
    a.moved=true;
    a.hp=d.hp=3000;
    const base=physical(b,a,d).dmg;
    const evs=physicalAttack(b,a,d), strikes=hit(evs);
    expect(strikes[0]?.dmg).toBe(Math.floor(Math.floor(base*1.15)*.88));
    expect(strikes[1]?.dmg).toBeLessThan(strikes[0]!.dmg*.54);
    expect(procs(evs)).toContain('charge');
    const without=make(), withGuard=make();
    give(at(withGuard,15),'guard');
    expect(castAttack(without,at(without,0),at(without,15),36)).toEqual(castAttack(withGuard,at(withGuard,0),at(withGuard,15),36));
  });
  it('普通模式即使携带完整被动，状态/伤害/原始 RNG 消耗也不变', () => {
    const b = make('normal', [unit(0,2,2,3),unit(15,4,2,9)]);
    const same=structuredClone(b);
    const [a,d]=same.units;
    give(a,'march','lifesteal'); give(d,'counter-double','guard');
    expect(physicalAttack(same,a,d)).toEqual(physicalAttack(b,...b.units as [Unit,Unit]));
    expect(same.rng).toBe(b.rng);
    expect(same.skillLootRng).toBeUndefined();
    expect(same.units.map(u=>u.hp)).toEqual(b.units.map(u=>u.hp));
    expect(moveBudget(a,same)).toBe(moveBudget(b.units[0]));
  });
  it('整军、凝神不超上限；混乱不触发；原版天地骰不变', () => {
    const none=make(), b=make(), a=at(b,0);
    const cap=maxHp(a.cls,a.level);
    give(a,'focus','recovery'); a.mp=maxMp(a)-1; a.hp=cap-5;
    const evs: Ev[]=[]; upkeep(b,0,evs); upkeep(none,0,[]);
    expect(a.hp).toBe(cap); expect(a.mp).toBe(maxMp(a));
    expect(new Set(procs(evs))).toEqual(new Set(['recovery','focus']));
    expect(none.rng).toBe(b.rng);
    a.confused=true; a.mp=0;a.hp=500;
    const again: Ev[]=[];upkeep(b,0,again);
    expect(procs(again)).toEqual([]); expect(a.hp).toBe(500);expect(a.mp).toBe(0);
  });
});

describe('专项：移动与随机掉落', () => {
  it('踏险允许林与山，禁入河、墙、悬崖、栅栏和火；正常仅可从曾停留的禁格安全撤出', () => {
    const terrain=Array(100).fill(0);terrain[23]=2;terrain[21]=1;terrain[32]=18;
    const b=make('special',[unit(0,2,2,6),unit(15,8,8)],terrain),u=at(b,0);
    give(u,'march','pathfinder');
    expect(moveBudget(u,b)).toBe(moveBudget(u)+1);
    expect(moveCostFor(b,u,1)).toBe(2);
    expect(moveCostFor(b,u,2)).toBe(3);
    for(const v of [3,5,9,10,12,17,18,19]) expect(moveCostFor(b,u,v)).toBe(255);
    expect(canStop(b,u,reachField(b,u),3,2)).toBe(true);
    doMove(b,0,3,2);expect(u.skillTerrainStop).toEqual([3,2]);
    expect(undoMove(b)).toBe(true);expect(u.skillTerrainStop).toBeUndefined();
    doMove(b,0,3,2);doWait(b,0);
    b.combatMode='normal'; u.moved=false;u.acted=false;
    expect(moveBudget(u,b)).toBe(moveBudget(u));
    expect(canStop(b,u,reachField(b,u),2,2)).toBe(true);
    expect(canStop(b,u,reachField(b,u),1,2)).toBe(false);
    doMove(b,0,2,2);expect(u.skillTerrainStop).toBeUndefined();
  });
  it('1% 恰好 100 个等概率槽中一个；存读档/同槽位不能再掷，不影响原 RNG', () => {
    let total=0;
    for(let outcome=0;outcome<100;outcome++){
      const b=make(),[a,d]=b.units;
      b.skillLootRng=seedInto(outcome);
      d.on=false;d.hp=0;
      const originalRng=b.rng;
      const evs: Ev[]=[];
      rollSkillBook(b,a,d,evs);
      expect(evs.length).toBe(outcome===0 ? 1 : 0);
      total+=evs.length;
      expect(b.skillLootChecked).toEqual([d.slot]);
      const saved=JSON.parse(JSON.stringify(b)) as Battle, state=saved.skillLootRng;
      rollSkillBook(saved,at(saved,0),at(saved,15),evs);
      expect(evs.length).toBe(outcome===0 ? 1 : 0);
      expect(saved.skillLootRng).toBe(state);
      expect(saved.rng).toBe(originalRng);
    }
    expect(total).toBe(1);
  });
  it('补击/策略击破只各掷一次，普通模式、非击破撤退、敌军击破我方都不掷', () => {
    const magic=make();
    magic.skillLootRng=seedInto(0);at(magic,15).hp=1;
    expect(castAttack(magic,at(magic,0),at(magic,15),36).filter(x=>x.t==='skill-book')).toHaveLength(1);
    const normal=make('normal');at(normal,15).hp=1;
    expect(physicalAttack(normal,at(normal,0),at(normal,15)).some(x=>x.t==='skill-book')).toBe(false);
    const victim=make();at(victim,0).hp=1;
    expect(physicalAttack(victim,at(victim,15),at(victim,0)).some(x=>x.t==='skill-book')).toBe(false);
    const flee=make();at(flee,15).on=false;
    rollSkillBook(flee,at(flee,0),at(flee,15),[]);
    expect(flee.skillLootRng).toBeUndefined();
  });
});

describe('扩展被动：会心、突击、护卫和洞察', () => {
  it('会心精确 15/100，独立于原战斗/掉落 RNG，读档同一首击仍是双倍而非额外出手', () => {
    let count = 0;
    for (let outcome = 0; outcome < 100; outcome++) {
      const b=make(),a=at(b,0),previous=b.rng;
      give(a,'critical'); b.skillLootRng=123; b.skillCritRng=seedInto(outcome);
      count+=Number(rollCritical(b,a));
      expect(b.skillCritRng).toBe(outcome);
      expect(b.skillLootRng).toBe(123);
      expect(b.rng).toBe(previous);
    }
    expect(count).toBe(15);
    const b=make('special',[unit(0,2,2),unit(15,3,2,3)]);
    const [a,d]=b.units;
    a.hp=d.hp=3000; give(a,'critical');
    const base=physical(b,a,d).dmg; b.skillCritRng=seedInto(0);
    const reload=JSON.parse(JSON.stringify(b)) as Battle;
    const evs=physicalAttack(b,a,d);
    expect(physicalAttack(reload,at(reload,0),at(reload,15))).toEqual(evs);
    expect(procs(evs)).toEqual(['critical']);
    expect(hit(evs).map(e=>e.dmg)).toEqual([base*2]);
    expect(b.skillCritRng).toBe(0);
  });

  it('我方模式才允许学会心，敌军/盟军和失去手动控制的单位伪造属性也不生效', () => {
    expect(canLearnSkill({cls:0,isPlayer:true},'critical')).toBe(true);
    expect(canLearnSkill({cls:0},'critical')).toBe(false);
    expect(canLearnSkill({cls:0,slot:2,mode:1,isPlayer:true},'critical')).toBe(false);
    expect(canLearnSkill({cls:0,slot:17,mode:7,isPlayer:true},'critical')).toBe(false);
    expect(playerSkillEligible({cls:0,slot:0,mode:7})).toBe(true);
    for(const [mode,slot,command] of [['normal',0,7],['special',0,1],['special',15,7]] as const){
      const b=make(mode);const u=at(b,slot),target=at(b,slot===0?15:0);
      u.mode=command;give(u,'critical');(u as Unit & {isPlayer:boolean}).isPlayer=true;
      b.skillCritRng=seedInto(0);
      expect(activeSkills(mode,u)).not.toContain('critical');
      expect(procs(physicalAttack(b,u,target))).not.toContain('critical');
      expect(b.skillCritRng).toBe(seedInto(0));
    }
  });

  it('首次反击、反击连击、协击完全不掷会心；同时有连击只给主动第一击双倍', () => {
    const b=make('special',[unit(0,2,2),unit(1,3,1),unit(15,3,2)]);
    const [player,helper,enemy]=b.units;player.hp=helper.hp=enemy.hp=3000;
    give(player,'critical','counter-double'); give(helper,'critical','assist');
    b.skillCritRng=seedInto(0);
    const defense=physicalAttack(b,enemy,player);
    expect(procs(defense)).toEqual(['counter-double']);
    expect(b.skillCritRng).toBe(seedInto(0));
    const teammate=unit(2,3,3);
    const friendTemplate=make('special',[unit(0,1,1),teammate,unit(15,3,2)]);
    const friend=at(friendTemplate,2); friend.hp=3000;
    b.units.push(friend);
    const assist=physicalAttack(b,friend,enemy);
    expect(procs(assist)).toContain('assist');expect(procs(assist)).not.toContain('critical');
    expect(b.skillCritRng).toBe(seedInto(0));
    give(player,'critical','double');
    const offense=physicalAttack(b,player,enemy);
    expect(procs(offense).filter(s=>s==='critical')).toHaveLength(1);
    expect(procs(offense)).toContain('double');
    expect(b.skillCritRng).toBe(0);
  });

  it('突击可通过一格敌兵和其控制区；不得停敌兵格、超预算、越墙、穿水；可取消移动', () => {
    const terrain=Array(100).fill(5);for(let x=1;x<9;x++) terrain[20+x]=0;
    const b=make('special',[unit(0,1,2),unit(15,3,2)],terrain),u=at(b,0);
    const f0=reachField(b,u);
    expect(canStop(b,u,f0,5,2)).toBe(false);
    give(u,'breakthrough');
    const f=reachField(b,u);
    expect(canStop(b,u,f,5,2)).toBe(true);
    expect(canStop(b,u,f,3,2)).toBe(false);
    expect(canStop(b,u,f,8,2)).toBe(false);
    expect(canStop(b,u,f,4,1)).toBe(false);
    expect(route(b,u,f,3,2)).toBeNull();
    expect(route(b,u,f,5,2)).toEqual([[1,2],[2,2],[3,2],[4,2],[5,2]]);
    const events=doMove(b,0,5,2);
    expect(procs(events)).toEqual(['breakthrough']);
    expect([u.x,u.y]).toEqual([5,2]);
    expect([at(b,15).x,at(b,15).y]).toEqual([3,2]);
    expect(undoMove(b)).toBe(true);
    expect([u.x,u.y]).toEqual([1,2]);
    b.terrain[24]=19;
    expect(canStop(b,u,reachField(b,u),5,2)).toBe(false);
    b.terrain[24]=0; b.combatMode='normal';
    expect(canStop(b,u,reachField(b,u),5,2)).toBe(false);
  });

  it('突击与踏险可以分开，也可以一起使用；AI 也只停在空格', () => {
    const terrain=Array(100).fill(5);for(let x=1;x<9;x++) terrain[20+x]=0; terrain[24]=2;
    const b=make('special',[unit(0,3,2),{...unit(15,1,2,6),mode:4,goal:[5,2]}],terrain),u=at(b,15);
    give(u,'breakthrough');
    expect(canStop(b,u,reachField(b,u),5,2)).toBe(false);
    give(u,'breakthrough','pathfinder');
    expect(canStop(b,u,reachField(b,u),5,2)).toBe(true);
    b.stage='enemy';b.queue=[15];
    const events=aiStep(b);
    expect(events).toContainEqual({t:'skill',slot:15,skill:'breakthrough'});
    expect([u.x,u.y]).toEqual([5,2]);
    expect([at(b,0).x,at(b,0).y]).toEqual([3,2]);
  });

  it('护卫须四邻，取一人且仅每回合一次；不接走伤害或产生额外攻击', () => {
    const b=make('special',[unit(0,2,2),unit(15,3,2),unit(16,3,1),unit(17,4,2)]);
    const [a,d,guard,second]=b.units;
    a.hp=d.hp=3000; give(guard,'bodyguard');give(second,'bodyguard');
    const guardHp=guard.hp,first=physical(b,a,d).dmg,evs=physicalAttack(b,a,d);
    expect(procs(evs)).toEqual(['bodyguard']);expect(guard.hp).toBe(guardHp);
    expect(hit(evs)[0]?.dmg).toBe(Math.floor(first*.82));
    expect(hit(evs)).toHaveLength(2);
    expect(guard.skillBodyguardRound).toBe(b.round);
    expect(second.skillBodyguardRound).toBeUndefined();
    expect(procs(physicalAttack(b,a,d))).toEqual(['bodyguard']);
    expect(procs(physicalAttack(b,a,d))).toEqual([]);
    guard.x=2;guard.y=1;second.confused=true;b.round++;
    expect(procs(physicalAttack(b,a,d)), '斜角和混乱不护卫').toEqual([]);
  });

  it('洞察每回合仅抵挡一次成功的攻击策略，保留原判定，不影响物理和辅助策略', () => {
    const b=make(), plain=structuredClone(b);
    const [a,d]=b.units;d.hp=at(plain,15).hp=3000;give(d,'insight');
    const e=castAttack(b,a,d,36),unprotected=castAttack(plain,at(plain,0),at(plain,15),36);
    const damage = (events:Ev[]) => events.find(x=>x.t==='cast')?.dmg;
    expect(damage(e)).toBe(Math.floor(damage(unprotected)!*.75));
    expect(procs(e)).toEqual(['insight']);expect(d.skillInsightRound).toBe(b.round);
    expect(b.rng).toBe(plain.rng);
    d.hp=3000;expect(procs(castAttack(b,a,d,36))).toEqual([]);
    d.hp=3000; a.int=0; b.weather=1; b.round++;
    expect(procs(castAttack(b,a,d,0))).toEqual([]);
    expect(d.skillInsightRound, '策略被识破不消耗').toBe(b.round-1);
    expect(procs(physicalAttack(b,a,d))).not.toContain('insight');
    expect(procs(castAttack(b,a,d,36))).toEqual(['insight']);
  });
});
