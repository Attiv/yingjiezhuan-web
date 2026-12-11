// BASE=http://127.0.0.1:5326 CHROME=... node tests/passive-effects-browser.mjs
import assert from 'node:assert/strict';
import { open } from '../tools/browser.mjs';
import { boardPoint } from './board-point.mjs';

const { browser, page, errors } = await open((process.env.BASE ?? 'http://127.0.0.1:5326') + '/?seed=401&fast');
async function mode(where, name) {
  await page.click(where + ' [data-open-mode]');
  await page.click('#mode-picker [data-mode-choice="' + name + '"]');
  await page.locator('#mode-picker').waitFor({ state: 'hidden' });
}
async function clickCell(x, y) {
  const p = await boardPoint(page, x, y);
  await page.mouse.click(p.x, p.y);
}
const read = () => page.evaluate(() => window.__passiveCheck);
const position = () => page.evaluate(() => {
  const u=window.__yjz.b.units.find(x=>x.slot===0);
  return [u.x,u.y];
});
async function fixture(corridor, high, block = false, sureHit = false) {
  await page.evaluate(async ({ corridor, high, block, sureHit }) => {
    const { b, scene }=window.__yjz;
    const a=b.units.find(x=>x.slot===0),d=b.units.find(x=>x.slot===15);
    const reserve=b.units.find(x=>x.slot===1);
    const seedInto = value => Number((BigInt(value - 1013904223) * 4276115653n) & 0xffffffffn);
    for(const unit of b.units) unit.on=[a,d,reserve].includes(unit);
    const y=corridor?8:5,x0=5;
    b.terrain.fill(corridor?5:0);
    for(let x=x0;x<x0+7;x++)b.terrain[y*b.w+x]=0;
    [a,d,reserve].forEach((u,i)=>Object.assign(u,{on:true,x:i===0?x0:i===1?x0+(corridor?2:1):x0+6,y,
      cls:i===1?17:0,key:'test-unit-'+i,name:i===0?'试验短兵':i===1?'试验敌兵':'试验友军',
      face:'cls0',str:70,int:60,lead:50,hp:3000,morale:100,confused:false,moved:false,acted:false,trainerCopy:true,
      learnedSkills:i===0?[corridor?'breakthrough':sureHit?'sure-hit':'critical']:[], mode:i===1?1:7}));
    // The live campaign fails immediately if its named lord is absent: preserve Liu Bei's real identity.
    Object.assign(a,{key:'liu_bei',name:'劉備',trainerCopy:false});
    b.stage='player';
    b.skillCritRng=seedInto(high?0:99);
    b.skillBlockRng=seedInto(block?0:99);
    window.__passiveCheck={ moves:[], hits:[], blocks:[], floats:[], skills:[], mark:[], seed:b.skillCritRng };
    if(!scene.__passiveHook) {
      scene.__passiveHook=true;
      const play=scene.play,mark=scene.mark,float=scene.float;
      scene.float=function(u,text,...args) {
        window.__passiveCheck.floats.push([u.slot,text]);
        return float.call(this,u,text,...args);
      };
      scene.play=function(ev,...args){
        const results=window.__passiveCheck;
        if(ev.t==='skill')results.skills.push(ev.skill);
        if(ev.t==='hit')results.hits.push([ev.a,ev.d,ev.dmg]);
        if(ev.t==='block')results.blocks.push([ev.a,ev.d,ev.counter]);
        if(ev.t==='move')results.moves.push(ev.path);
        return play.call(this,ev,...args);
      };
      scene.mark=function(cells,kind,...args) {
        if(kind==='move')window.__passiveCheck.mark=cells;
        return mark.call(this,cells,kind,...args);
      };
    }
    await scene.setBattle(b);
    scene.setCameraFollow(false);
    scene.setAnimSpeed(block ? .3 : 0);
  },{ corridor, high, block, sureHit });
}

try {
  await page.locator('#screen [data-open-mode]').waitFor();
  await mode('#screen','special');
  await page.click('[data-go=start]');
  await page.waitForSelector('.actor[data-who="374"]');
  await page.click('.actor[data-who="374"]');
  await page.click('[data-go="camp-go"]');
  await page.waitForSelector('.room-controls');
  await page.click('.actor[data-who="1"]');
  await page.click('#talk .ask button:first-child');
  await page.click('[data-go="deploy"]');
  await page.click('[data-go="auto"]');
  await page.click('[data-go="battle"]');
  await page.waitForFunction(()=>window.__yjz?.mode==='idle');
  await fixture(true,false);
  await clickCell(5,8);
  const hue=(x,y)=>read().then(r=>r.mark.some(([cx,cy])=>[cx,cy].join(':')===[x,y].join(':')));
  assert.equal(await hue(9,8),true,'the empty destination after the enemy should be lit');
  assert.equal(await hue(7,8),false,'occupied enemy cell can only be traversed, not highlighted for stopping');
  await clickCell(9,8);
  await page.waitForSelector('#menu:not([hidden])');
  assert.deepEqual(await position(),[9,8]);
  assert.deepEqual((await read()).moves[0],[[5,8],[6,8],[7,8],[8,8],[9,8]]);
  assert.deepEqual((await read()).skills,['breakthrough']);
  await page.keyboard.press('Escape');
  await page.keyboard.press('Escape');
  await page.waitForFunction(()=>window.__yjz.mode==='idle');
  assert.deepEqual(await position(),[5,8]);
  await mode('#sys','normal');
  await clickCell(5,8);
  assert.equal(await hue(9,8),false);
  await clickCell(9,8);
  assert.deepEqual(await position(),[5,8]);
  await mode('#sys','special');
  console.log('✓ 突击移动：蓝格标出敌位后空地、不允许停敌格；真实鼠标跨过敌格，Esc 能撤销，正常模式不通');
  const attack = async (high, block = false, sure = false) => {
    await fixture(false,high,block,sure);
    await clickCell(5,5);
    await clickCell(5,5);
    await page.click('#menu button:first-child');
    await clickCell(6,5);
    await page.waitForFunction(()=>window.__yjz.mode==='idle',{},{timeout:8000}).catch(async error=>{
      console.error(await page.evaluate(()=>({mode:window.__yjz.mode,hits:window.__passiveCheck.hits,
        skills:window.__passiveCheck.skills,log:document.querySelector('#log').textContent,
        turn:document.querySelector('#turn').textContent,talk:document.querySelector('#talk:not([hidden])')?.textContent,
        units:window.__yjz.b.units.filter(u=>u.on).map(u=>[u.slot,u.x,u.y,u.hp,u.acted])})),errors);
      throw error;
    });
    return read();
  };
  const base=await attack(false), doubled=await attack(true);
  assert.equal(base.hits.length,1);
  assert.deepEqual(doubled.skills,['critical']);
  assert.deepEqual(doubled.hits,[[0,15,base.hits[0][2]*2]]);
  assert.match(await page.locator('#log').textContent(),/会心一击/);
  assert.deepEqual(errors,[]);
  console.log('✓ 真实攻击：受控 99 槽保持原伤害，0 槽只命中一次且兵力伤害正好翻倍');
  const blocked=await attack(true,true);
  assert.deepEqual(blocked.blocks,[[0,15,false]]);
  assert.deepEqual(blocked.hits,[]);
  assert.deepEqual(blocked.skills,[]);
  assert.deepEqual(blocked.floats,[[15,'格挡']]);
  assert.match(await page.locator('#log').textContent(),/格挡了/);
  assert.equal(await page.evaluate(()=>window.__yjz.scene.hpOf(15)),3000);
  const bypass=await attack(false,true,true);
  assert.deepEqual(bypass.blocks,[]);
  assert.deepEqual(bypass.hits,base.hits);
  assert.deepEqual(bypass.skills,['sure-hit']);
  assert.match(await page.locator('#log').textContent(),/必中/);
  assert.deepEqual(errors,[]);
  console.log('✓ 实机鼠标攻击：同一个可格挡骰，格挡只飘字不掉兵；学必中则正常伤害一次，不改变伤害数值');
} finally { await browser.close(); }
