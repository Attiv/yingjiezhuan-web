import { describe, expect, it } from 'vitest';
import { SCRIPT, officers, level } from '../src/data/game';
import { enlist, recruitProfile, repairRecruits, allyProfiles } from '../src/recruitment';
import { RECRUIT_MIGRATION_VERSION, startStory, nextStep } from '../src/story';
import { newBattle, harvest } from '../src/rules/turn';
import { maxHp, maxMp } from '../src/rules/core';

const initial = (id: string) => ({ level: officers[id].level, exp: 0, items: [] as number[] });
describe('归附时的等级和兵种', () => {
  it.each([
    ['orig_p223',12,9],['orig_p228',12,9],['orig_p375',12,13],['gong_zhi',31,5],
    ['huang_zhong',33,2],['wei_yan',33,14],['wu_yi',37,5],['wu_lan',37,8],
    ['lei_tong',37,8],['li_yan',36,5],['fei_guan',36,2],['ma_chao',41,8],['ma_dai',40,8],
    ['meng_da',37,2],['huang_quan',38,2],['huo_jun',37,13],['wu_ban',36,5],['chen_shi',36,14],['orig_p34',37,16],
    ['jiang_wei',50,8],['orig_p234',48,16],['orig_p235',49,16],['orig_p236',48,16],['zhang_liao',62,2],
  ] as const)('%s 首次归附，离队再入队不重置', (id, rank, cls) => {
    const st = startStory(SCRIPT);
    enlist(st,id,()=>initial(id));
    expect(st.roster[id]).toMatchObject({level:rank,cls,exp:0});
    st.party = [];
    Object.assign(st.roster[id], {level:55, exp:74, cls:4, items:[7]});
    enlist(st,id,()=>initial(id));
    expect(st.party).toEqual([id]);
    expect(st.roster[id]).toMatchObject({level:55,exp:74,cls:4,items:[7]});
  });
  it('长沙战后通过真实脚本入队，按战车和武术家再出阵', () => {
    const st = startStory(SCRIPT);
    st.pc = SCRIPT.steps.findIndex(s=>s.t==='battle' && s.level==='c3_s0_b13');
    for(let i=0; i<250 && !st.roster.huang_zhong; i++) nextStep(SCRIPT, st, 0, {
      join(s,id) { enlist(s,id,()=>initial(id)); },
    });
    const { b } = newBattle(level('c3_s1_b5')!, 1, st.roster, {deploy:['huang_zhong','wei_yan']});
    expect(harvest(b)).toMatchObject({huang_zhong:{level:33,cls:2},wei_yan:{level:33,cls:14}});
  });
  it('王平按定军山或天荡山入队，未知路线不猜等级', () => {
    expect(recruitProfile('wang_ping',{'c3_s3_b6.won':true})).toEqual({level:42,cls:2});
    expect(recruitProfile('wang_ping',{'c3_s3_b10.won':true})).toEqual({level:45,cls:2});
    expect(recruitProfile('wang_ping',{})).toBeUndefined();
  });
  it('东吴盟军按结盟路线参战，不提前入队', () => {
    const st = startStory(SCRIPT);
    for (const [route, xu, ding] of [['orig_f132',39,38],['orig_f136',50,49],['c3_s4_b6.won',53,52]] as const) {
      st.flags = {[route]:1};
      const r = allyProfiles(st,'c4_s0_b5');
      expect(r.xu_sheng).toMatchObject({level:xu,cls:2});
      expect(r.ding_feng).toMatchObject({level:ding,cls:2});
      expect(st.roster).toEqual({});
    }
  });
  it('正常剧情武将和独立剧本不调整',()=>{
    const st = startStory(SCRIPT);
    enlist(st,'pang_tong',()=>initial('pang_tong'));
    expect(st.roster.pang_tong.level).toBe(34);
    st.script='custom';
    enlist(st,'huang_zhong',()=>initial('huang_zhong'));
    expect(st.roster.huang_zhong.level).toBe(7);
    expect(repairRecruits({story:st})).toEqual([]);
  });
});

it('补偿旧档保留升级、物品、转职、已行动状态、损耗和撤退，重复读取不叠加', () => {
  const story = startStory(SCRIPT,{party:['huang_zhong','wei_yan'],roster:{
    huang_zhong:{level:9,cls:0,exp:20,items:[15,30,30]},wei_yan:{level:6,cls:4,exp:22,items:[7]},
    orig_p375:{level:29,cls:13,exp:53,items:[30]},ma_chao:{level:90,cls:7,exp:3,items:[]},
    ma_dai:{level:7,cls:6,trainerCopy:true,exp:0,items:[]},
  }});
  delete story.recruitMigrationVersion;
  const { b }=newBattle(level('c3_s2_b6')!,10,story.roster,{deploy:story.party});
  const [huang,wei]=b.units;
  huang.acted=true; huang.level++; huang.hp=maxHp(huang.cls,huang.level)/2; huang.mp=Math.floor(maxMp(huang)/2);
  const ratio=huang.mp/maxMp(huang);
  wei.on=false;wei.hp=0;
  expect(repairRecruits({story,battle:b})).toEqual(['huang_zhong','wei_yan']);
  expect(story.roster.huang_zhong).toMatchObject({level:35,cls:2,exp:20,items:[15,30,30]});
  expect(huang).toMatchObject({level:36,cls:2,acted:true,exp:20,items:[15,30,30]});
  expect(huang.hp).toBe(maxHp(2,36)/2);
  expect(huang.mp).toBe(Math.round(maxMp(huang)*ratio));
  expect(wei).toMatchObject({level:34,cls:4,exp:22,items:[7],hp:0,on:false});
  const prior=JSON.stringify({story,b});
  expect(repairRecruits({story,battle:b})).toEqual([]);
  expect(JSON.stringify({story,b})).toEqual(prior);
});

it.each(['fresh', 'upgraded', 'unchanged', 'future'])('%s 档的真实黄忠调到 Lv10 后跨读档保留', kind => {
  const story = startStory(SCRIPT);
  enlist(story, 'huang_zhong', () => initial('huang_zhong'));
  const r = story.roster.huang_zhong;
  expect(r.trainerCopy).toBeFalsy();
  if (kind === 'upgraded' || kind === 'unchanged') {
    delete story.recruitMigrationVersion;
    if (kind === 'upgraded') r.level = 7;
    expect(repairRecruits({ story })).toEqual(kind === 'upgraded' ? ['huang_zhong'] : []);
  }
  expect(story.recruitMigrationVersion).toBe(RECRUIT_MIGRATION_VERSION);
  if (kind === 'future') story.recruitMigrationVersion = RECRUIT_MIGRATION_VERSION + 1;
  r.level = 10;
  const { b: battle } = newBattle(level('c3_s2_b6')!, 10, story.roster, { deploy: story.party });
  const saved = JSON.stringify({ story, battle });
  const loaded = JSON.parse(saved);
  expect(repairRecruits(loaded)).toEqual([]);
  expect(JSON.stringify(loaded)).toBe(saved);
  expect(loaded.story.roster.huang_zhong.level).toBe(10);
});
