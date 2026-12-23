import { expect, it } from 'vitest';
import { campaignStock, purchase, takeFromBag, useClassItem, resalePrice, sellOne, markets, shelves, itemShelf } from '../src/camp-shop';
import { SCRIPT, level } from '../src/data/game';
import { renderShop } from '../src/camp-shop-ui';
import { strategySpec } from '../src/data/strategies';
import { ITEM_SPEC, itemEffect, priceOf, specOf } from '../src/data/items';
import { TB } from '../src/rules/core';
import { harvest, newBattle, doItem, doItemAll, itemTargets } from '../src/rules/turn';
import { currentStep, restoreStoryPosition, startStory, type Story } from '../src/story';
import { stageOf } from '../src/stage';

const first = [19,21,23,25], both = [...first,20,22,24,26];
const camps = SCRIPT.steps.filter(s => s.t === 'camp');
const stock = (key:string) => camps.find(c => c.battle === key)!.shop;
const luo = 'c3_s2_b10';

it('69 个战前营地按章节供货，保留普通补给，互斥版本一致',()=>{
  expect(camps).toHaveLength(69);
  for(const c of camps) {
    const expected = c.battle.startsWith('c0_') ? [] : c.battle.startsWith('c1_') ? first : both;
    expect(c.shop.filter(i=>specOf(i)?.promote),c.battle).toEqual(expected);
    expect(c.shop).toEqual(expect.arrayContaining([27,30,52]));
    expect(c.shop.every(i=>priceOf(i)!==null && specOf(i)?.to===null)).toBe(true);
    expect(campaignStock(c.battle,c.shop)).toEqual(c.shop);
  }
});
it('城镇道具屋和战前营地使用同一解锁规则，不改动原始或独立剧本的货单',()=>{
  const id='c1_s0_story5:b5g4';
  const original=stageOf('c1_s0_story5')!.rooms![id].shop!.items;
  expect(campaignStock(id,original)).toEqual([...original,...first]);
  expect(original).toEqual([27,30,52]);
  expect(campaignStock('demo',original)).toEqual(original);
  const opening=stageOf('c0_s0_story4')!.room!;
  expect(campaignStock(opening.battle,opening.shop)).toEqual([...opening.shop,40]);
  expect(campaignStock('c0_s0_b5',original)).toEqual([...original,40]);
});
it.each([
  [19,300,0,1,15],[20,600,1,2,30],[21,350,3,4,15],[22,700,4,5,30],
  [23,400,6,7,15],[24,800,7,8,30],[25,200,9,10,15],[26,400,10,11,30],
])('道具 %i 验证购买、领用、等级和兵种限制、战后保留',(id,cost,from,to,minimum)=>{
  const st=startStory(SCRIPT,{gold:cost,party:['liu_bei']});
  const u=st.roster.liu_bei={level:minimum-1,exp:82,cls:from,items:[30]};
  expect(itemEffect(id)).toContain('Lv'+minimum);
  expect(purchase(st,stock(luo),id)).toBe(true);
  expect(st.gold).toBe(0);
  expect(purchase(st,stock(luo),id)).toBe(false);
  expect(st.bag).toEqual([id]);
  expect(takeFromBag(st,u,id)).toBe(true);
  expect(takeFromBag(st,u,id)).toBe(false);
  expect(useClassItem(u,from,1)).toBeNull();
  u.level=minimum; u.cls=12;
  expect(useClassItem(u,from,1)).toBeNull();
  expect(u.items).toEqual([30,id]);
  u.cls=from;
  expect(useClassItem(u,from,1)).toBe(to);
  expect(useClassItem(u,from,1)).toBeNull();
  expect(u).toEqual({cls:to,level:minimum,exp:82,items:[30]});
  for(const combatMode of ['normal','special'] as const) {
    const {b}=newBattle(level(luo)!,11,st.roster,{deploy:st.party,combatMode});
    expect(harvest(b).liu_bei).toMatchObject(u);
  }
});
it('旧营地档能买两级道具，包袱和第一次晋升随存档保留，第二次晋升按新兵种判定',()=>{
  const st=startStory(SCRIPT,{gold:1200,party:['liu_bei'],roster:{liu_bei:{level:30,exp:40,items:[]}}});
  st.resume={t:'camp',id:luo};
  expect(restoreStoryPosition(SCRIPT,st)).toBe(true);
  const camp=currentStep(SCRIPT,st);
  if(camp?.t!=='camp') throw Error('旧档未恢复到雒城营地');
  for(const id of [19,20,19]) expect(purchase(st,camp.shop,id)).toBe(true);
  expect(takeFromBag(st,st.roster.liu_bei,19)).toBe(true);
  expect(useClassItem(st.roster.liu_bei,0,0)).toBe(1);
  const loaded: Story=JSON.parse(JSON.stringify(st));
  expect(restoreStoryPosition(SCRIPT,loaded)).toBe(true);
  expect(loaded.bag).toEqual([20,19]);
  expect(takeFromBag(loaded,loaded.roster.liu_bei,20)).toBe(true);
  expect(useClassItem(loaded.roster.liu_bei,0,0)).toBe(2);
  expect(loaded.bag).toEqual([19]);
  expect(loaded.gold).toBe(0);
});
it('未解锁、非卖品和满背包均不误扣军资或物品',()=>{
  const st=startStory(SCRIPT,{gold:5000});
  expect(purchase(st,stock('c1_s0_b4'),20)).toBe(false);
  expect(purchase(st,[16],16)).toBe(false);
  expect(st.gold).toBe(5000);
  expect(purchase(st,stock(luo),24)).toBe(true);
  const u={items:Array(8).fill(30),level:45,exp:10};
  expect(takeFromBag(st,u,24)).toBe(false);
  expect(st.bag).toEqual([24]);
  expect(u.items).toHaveLength(8);
});

const priced = Object.keys(ITEM_SPEC).map(Number).filter(id=>priceOf(id)!==null);
const finalCamp = 'c4_s2_b4';
it('全部可售品都能买到，货单无重复且每个营地有对应城市',()=>{
  expect(priced).toHaveLength(36);
  for (const {battle,shop} of camps) {
    expect(markets(battle).length,battle).toBeGreaterThan(0);
    expect(shop,battle).toHaveLength(new Set(shop).size);
    expect(shop.every(id=>priced.includes(id))).toBe(true);
  }
  expect(stock(luo)).toHaveLength(30);
  expect(stock(luo)).toEqual(expect.arrayContaining([29,32,33,35,38,41,43,44,47,50,53,54]));
  expect(stock('c4_s0_b5')).toHaveLength(33);
  expect(stock('c4_s0_b8')).toHaveLength(34);
  expect(stock('c4_s1_b2')).toHaveLength(35);
  for(const id of [finalCamp,finalCamp+'_f218']) expect([...stock(id)].sort((a,b)=>a-b)).toEqual(priced);
  expect(stock('c1_s1_b3')).not.toContain(33);
  expect(stock('c1_s1_b5')).toContain(33);
  expect(stock('c1_s1_b7')).toContain(46);
  expect(stock('c2_s0_b16')).toContain(41);
  expect(stock('c2_s1_b16')).toContain(44);
});
it('售价只按单件计算，重复售出不能刷钱，非卖品不动',()=>{
  const st=startStory(SCRIPT,{gold:10000});
  for(const id of priced){
    const before=st.gold;
    expect(purchase(st,stock(finalCamp),id)).toBe(true);
    expect(sellOne(st,id)).toBe(true);
    expect(st.gold).toBe(before-priceOf(id)!+Math.floor(priceOf(id)!*0.75/10)*10);
    expect(sellOne(st,id)).toBe(false);
  }
  st.bag=[30,30,16,7];
  const prior=st.gold;
  expect(resalePrice(30)).toBe(70);
  expect(sellOne(st,30)).toBe(true);
  expect(sellOne(st,16)).toBe(false);
  expect(sellOne(st,7)).toBe(false);
  expect(st.gold).toBe(prior+70);
  expect(st.bag).toEqual([30,16,7]);
});
it('五栏界面显示实际价格、库存及出售确认，普通和特殊模式分开',()=>{
  const props={stock:stock(finalCamp),available:[...shelves],cities:markets(finalCamp),
    bag:[7,16,33,33],gold:499,officer:{cls:0,level:30},notice:'',skillBooks:'',selling:null};
  const shown:number[]=[];
  for(const shelf of shelves){
    const html=renderShop({...props,shelf},String);
    const ids=[...html.matchAll(/data-buy="(\d+)"/g)].map(m=>Number(m[1]));
    expect(ids.every(id=>itemShelf(id)===shelf)).toBe(true);
    shown.push(...ids);
    expect(html).not.toContain('技能书');
    if(shelf==='攻擊') expect(html).toMatch(/data-buy="33"[^>]*disabled>500 金/);
    if(shelf==='輔助') expect(html).toContain('十字混亂');
    if(shelf==='晉升') expect(html).toContain('可晉升');
    if(shelf==='出售'){
      expect(html).toContain('包袱 ×2');
      expect(html).not.toContain('data-confirm-sale');
      expect([...html.matchAll(/data-sell="(\d+)"/g)].map(m=>m[1])).toEqual(['33']);
    }
  }
  expect(shown.sort((a,b)=>a-b)).toEqual(priced);
  const confirm=renderShop({...props,shelf:'出售',selling:33,skillBooks:'技能书'},String);
  expect(confirm).toContain('data-confirm-sale="33"');
  expect(confirm).toContain('cancel-sale');
  expect(confirm).toContain('技能书');
});
const consumables = priced.filter(id=>!specOf(id)!.promote);
it.each(consumables)('购买道具 %i 后读档出阵，使用消耗一件、不扣策略值，战后保留余量',id=>{
  for(const combatMode of ['normal','special'] as const) {
    const st=startStory(SCRIPT,{gold:5000,party:['liu_bei'],roster:{liu_bei:{level:40,exp:0,items:[]}}});
    for(let i=0;i<2;i++) {
      expect(purchase(st,stock(finalCamp),id)).toBe(true);
      expect(takeFromBag(st,st.roster.liu_bei,id)).toBe(true);
    }
    const saved:Story=JSON.parse(JSON.stringify(st));
    const {b}=newBattle(level(finalCamp)!,23,saved.roster,{deploy:st.party,combatMode});
    const u=b.units.find(t=>t.key==='liu_bei')!;
    const foe=b.units.find(t=>t.slot>15 && t.on)!;
    const sid=specOf(id)?.strategyId;
    const spell=sid==null?null:strategySpec(sid);
    Object.assign(u,{mp:0,hp:1,morale:10,x:3,y:3});
    Object.assign(foe,{x:4,y:3,int:20,hp:5000,confused:false});
    b.weather=0;
    b.terrain[3*b.w+4]=sid!=null && sid<15 ? TB.strategyTerrain[Math.floor(sid/5)][0] : 0;
    const target=spell?.target==='enemy'?foe:u;
    expect(itemTargets(b,u,id)).toContain(target);
    if(spell?.area==='all_in_range') doItemAll(b,u.slot,id);
    else doItem(b,u.slot,id,target.slot);
    if(spell?.kind==='attack') expect(foe.hp).toBeLessThan(5000);
    else if(spell?.target==='enemy') expect(foe.confused).toBe(true);
    else expect(u.hp>1 || u.morale>10).toBe(true);
    expect(u.mp).toBe(0);
    expect(harvest(b).liu_bei.items).toEqual([id]);
  }
});
