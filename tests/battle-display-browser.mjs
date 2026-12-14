// Real title → old-save import → same special-mode battle, with a controlled combat fixture.
import assert from 'node:assert/strict';
import { open } from '../tools/browser.mjs';
import { boardPoint } from './board-point.mjs';
const base=process.env.BASE ?? 'http://127.0.0.1:5340';
const {browser,page,errors}=await open(base+'/?fast');
const attr='yjz.special-unit-scale';
async function more(p,scope){
  if(scope==='#sys' && await p.locator('#touch-system').isVisible()) await p.click('#touch-system');
  await p.locator(scope+(scope==='#sys'?' .more-toggle':' [data-go="more"]')).click();
  await p.locator('#battle-unit-size').waitFor();
}
async function closeMore(p){await p.keyboard.press('Escape');await p.locator('#more').waitFor({state:'hidden'});}
async function mode(p,value,scope='#screen'){
  if(scope==='#sys' && await p.locator('#touch-system').isVisible()) await p.click('#touch-system');
  await p.click(scope+' [data-open-mode]');
  await p.click(`[data-mode-choice="${value}"]`);
  await p.locator('#mode-picker').waitFor({state:'hidden'});
}
const pickPoint=(p,name)=>p.evaluate(name=>{
  const u=window.__yjz.b.units.find(u=>u.key===name && u.on);
  return [u.x,u.y];
},name);
async function selectUnit(p,name,phone=false){
  const target=await boardPoint(p,...await pickPoint(p,name));
  if(phone) await p.touchscreen.tap(target.x,target.y); else await p.mouse.click(target.x,target.y);
}
async function openingBattle(p){
  await mode(p,'special');
  await p.click('[data-go="start"]');await p.waitForSelector('.room-controls');
  await p.click('.actor[data-who="1"]');await p.click('#talk .ask button:first-child');
  await p.click('[data-go="deploy"]');await p.click('[data-go="auto"]');await p.click('[data-go="battle"]');
  await p.waitForFunction(()=>window.__yjz.mode==='idle' && document.querySelector('#screen').hidden);
}
async function screenshotFixture(p,reload=false){
  await p.evaluate(async()=>{
    const {b,story,scene,saveStorage}=window.__yjz;
    const guan=b.units.find(u=>u.key==='guan_yu');
    // Screenshot inventory order/quantity; condition only changes disposable test data.
    Object.assign(guan,{items:[33,20,59,3,7,8,19,19],lead:88,cls:15,level:8});
    for(const u of b.units) delete u.learnedSkills;
    delete story.skillBooks;
    for(const row of Object.values(story.roster)) delete row.learnedSkills;
    await saveStorage.setItem('yjz.saves.v1',JSON.stringify({slots:[{story,battle:b,at:Date.now()}],last:0}));
    await scene.setBattle(b);
  });
  if (!reload) return;
  await p.reload();await p.click('[data-go="load"]');
  await p.click('#save-list [data-slot="0"][data-act="read"]');
  await p.waitForFunction(()=>window.__yjz.mode==='idle');
}
const pose=p=>p.evaluate(async()=>{
  const {battleUnitCalibration}=await import('/src/battle-display.ts');
  const {b,scene}=window.__yjz;const u=b.units.find(u=>u.key==='guan_yu'),s=scene.tokens.get(u.slot);
  // Keep the exact nominal-size/footing check and independently sample dense formations.
  const actual=s.scaleX, others=[...scene.tokens.values()].filter(t=>t!==s&&t.visible);
  try {
    for(const t of others)t.setVisible(false);
    scene.refreshFormation();
    return {b,actual,scale:s.scaleX,size:s.scaleX / battleUnitCalibration(s.texture.key),y:s.y,x:s.x,
      foot:s.y+(0.86-s.originY)*s.displayHeight,view:[scene.cameras.main.scrollX,scene.cameras.main.scrollY],key:s.texture.key};
  } finally { for(const t of others)t.setVisible(true);scene.refreshFormation(); }
});
const near=(actual,expected)=>assert.ok(Math.abs(actual-expected)<.001, JSON.stringify({actual,expected}));
async function scrolledSkills(p,phone=false){
  await selectUnit(p,'guan_yu',phone);
  const chip=p.locator('#unit [data-unit-skill="counter-double"]');
  await chip.waitFor();
  assert.match(await p.locator('#unit .unit-block').innerText(),/格挡 22%/);
  const measured=await p.locator('#unit').evaluate(el=>{
    el.scrollTop=el.scrollHeight;
    const unit=el.getBoundingClientRect(),dock=el.querySelector('.unit-skill-actions').getBoundingClientRect();
    const notes=[...el.querySelectorAll('.note')].map(n=>[n.textContent,n.getBoundingClientRect().bottom,n.getBoundingClientRect().top]);
    return {scroll:el.scrollTop,sticky:Math.abs(dock.y-unit.y)<2,unitY:unit.y,dockBottom:dock.bottom,bottom:unit.bottom,notes};
  });
  assert.ok(measured.scroll>0 && measured.sticky,JSON.stringify(measured));
  assert.ok(measured.notes.some(([value,bottom,top])=>/策略/.test(value) && bottom>measured.dockBottom && top<measured.bottom),JSON.stringify(measured));
  if(phone) await chip.tap();else await chip.click();
  assert.match(await p.locator('#unit-skill-description').innerText(),/45%/);
  await p.getByRole('button',{name:'关闭技能说明'}).click();
  assert.match(await p.locator('#unit h2').innerText(),/关羽/);
}
try{
  await more(page,'#screen');
  assert.equal(await page.locator('#battle-unit-size').inputValue(),'1.2');
  await closeMore(page);
  await openingBattle(page);
  const old=await pose(page);
  near(old.size,1.2);assert.ok(old.scale>1.2);
  await more(page,'#sys');
  await page.selectOption('#battle-unit-size','1.35');
  const large=await pose(page);
  near(large.size,1.35);
  assert.ok(large.actual>old.actual && large.actual<=large.scale,'相邻时仍随设置放大，但不越过原始偏好');
  assert.deepEqual(large.b,old.b);
  assert.deepEqual([large.x,large.y,large.view], [old.x,old.y,old.view]);
  assert.ok(Math.abs(old.foot-large.foot)<.001);
  await closeMore(page);
  await mode(page,'normal','#sys');
  assert.equal((await pose(page)).scale,1);
  assert.equal(await page.locator('#unit .unit-skill-actions').count(),0);
  await more(page,'#sys');
  assert.equal(await page.locator('#battle-unit-size').inputValue(),'1.35');
  await page.selectOption('#battle-unit-size','1');
  assert.equal((await pose(page)).scale,1,'正常模式不得接入缩放');
  await page.selectOption('#battle-unit-size','1.35');
  await closeMore(page);await mode(page,'special','#sys');
  near((await pose(page)).size,1.35);
  await screenshotFixture(page,true);
  assert.equal(await page.evaluate(key=>localStorage.getItem(key),attr),'1.35');
  near((await pose(page)).size,1.35);
  await scrolledSkills(page);
  // No-passive generic troops still have an explicit label and no fake skill button.
  const generic=await page.evaluate(async()=>{
    const {b}=window.__yjz;
    const {defaultSkillsFor}=await import('/src/rules/skills.ts');
    const u=b.units.find(u=>u.on && u.slot>=15 && defaultSkillsFor(u).length===0);
    return u && [u.x,u.y];
  });
  assert.ok(generic,'找得到对方没有天赋的普通部队');
  let p=await boardPoint(page,...generic);await page.mouse.click(p.x,p.y);
  assert.match(await page.locator('#unit .unit-skill-empty').innerText(),/没有被动技能/);
  assert.equal(await page.locator('#unit [data-unit-skill]').count(),0);
  console.log('✓ 真实更多设置、三档即时缩放、普通 1×、保存重读与滚动面板技能保持可用');

  const sampled=await page.evaluate(async()=>{
    const {battleUnitCalibration}=await import('/src/battle-display.ts');
    const {b,scene}=window.__yjz;
    const guan=b.units.find(u=>u.key==='guan_yu'), enemy=b.units.find(u=>u.key==='hua_xiong');
    scene.setAnimSpeed(.25);
    const positions=[guan.x,guan.y,enemy.x,enemy.y];
    [guan.x,guan.y,enemy.x,enemy.y]=[6,5,10,5];
    scene.sync();
    for(const [slot,t] of scene.tokens) if(slot!==guan.slot && slot!==enemy.slot)t.setVisible(false);
    scene.refreshFormation(); // Sample open ground, not the crowded deployment formation.
    const facts=[], hold=(sprite,x,y)=>{
      const dx=((sprite.flipX ? sprite.width-x : x)-sprite.displayOriginX)*sprite.scaleX;
      const dy=(y-sprite.displayOriginY)*sprite.scaleY;
      const c=Math.cos(sprite.rotation), s=Math.sin(sprite.rotation);
      return [sprite.x+c*dx-s*dy,sprite.y+s*dx+c*dy];
    }, record=()=>{
      const token=scene.tokens.get(guan.slot);
      if(scene.moving.has(guan.slot)) facts.push(['move',token.scaleX,battleUnitCalibration(token.texture.key),Math.abs((.86-token.originY)*token.scaleX-.36)]);
      for(const u of [guan,enemy]){
        const obj=scene.children.getByName('grid-actor:'+u.slot);
        if(!obj)continue;
        const {box}=scene.standingBounds(u,obj);
        const x=(box.left+box.right)/2, y=box.bottom-3;
        const before=hold(scene.tokens.get(u.slot),x,y), after=hold(obj,x,y);
        facts.push(['hit',obj.scaleX,battleUnitCalibration(obj.texture.key),Math.hypot(before[0]-after[0],before[1]-after[1])]);
      }
    };
    scene.events.on('postupdate',record);
    try{
      const x=guan.x+1;
      // The live grid animation renderer receives a one-cell fixture and one physical impact,
      // allowing per-frame sampling while not changing the user's saved game.
      await scene.play({t:'move',slot:guan.slot,path:[[guan.x,guan.y],[x,guan.y]]});
      await scene.play({t:'hit',a:guan.slot,d:enemy.slot,dmg:3,morale:0,counter:false});
    } finally{
      scene.events.off('postupdate',record);
      [guan.x,guan.y,enemy.x,enemy.y]=positions;
      scene.sync();
    }
    return facts;
  });
  assert.ok(sampled.some(([name])=>name==='move') && sampled.some(([name])=>name==='hit'));
  for(const [mode,scale,calibration,footDrift] of sampled){
    near(scale/calibration,1.35);
    assert.ok(footDrift<.001, JSON.stringify({mode,footDrift}));
  }
  console.log('✓ 真实 Phaser 逐帧行走与格子攻击保持 135% 同一脚点');
  for(const [width,height] of [[390,744],[844,390]]){
    const p=await browser.newPage({viewport:{width,height},hasTouch:true,isMobile:true,deviceScaleFactor:2});
    p.on('pageerror',e=>errors.push(String(e)));
    await p.goto(base+'/?fast');await openingBattle(p);await screenshotFixture(p);
    await more(p,'#sys');await p.selectOption('#battle-unit-size','1.35');
    await p.getByRole('button',{name:'关闭更多选项'}).tap();
    await scrolledSkills(p,true);
    console.log(`✓ ${width}×${height} 战中更多和长滚动角色面板可触按，技能不随原截图位置滚出`);
    await p.close();
  }
  assert.deepEqual(errors,[]);
}finally{await browser.close();}
