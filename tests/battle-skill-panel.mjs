// CHROME=<installed Chromium> BASE=http://127.0.0.1:5330 node tests/battle-skill-panel.mjs
import assert from 'node:assert/strict';
import { open } from '../tools/browser.mjs';
import { boardPoint } from './board-point.mjs';
const base=process.env.BASE ?? 'http://127.0.0.1:5330';
const {browser,page,errors}=await open(base+'/?fast');
const direct=(p,id)=>p.locator(`#unit [data-unit-skill="${id}"]`);
const text=(p,sel)=>p.locator(sel).innerText();
async function mode(p,value,scope='#screen') {
  await p.click(scope+' [data-open-mode]');
  await p.click(`[data-mode-choice="${value}"]`);
  await p.waitForSelector('#mode-picker',{state:'hidden'});
}
async function beginBattle(p) {
  await mode(p,'special');
  await p.click('[data-go="start"]');
  await p.waitForSelector('.room-controls');
  await p.click('.actor[data-who="1"]');
  await p.click('#talk .ask button:first-child');
  await p.click('[data-go="deploy"]');await p.click('[data-go="auto"]');await p.click('[data-go="battle"]');
  await p.waitForFunction(()=>window.__yjz.mode==='idle' && document.querySelector('#screen').hidden);
}
async function point(p,id) {
  const cell=await p.evaluate(id=>{
    const u=window.__yjz.b.units.find(u=>u.key===id && u.on);
    return [u.x,u.y];
  },id);
  return boardPoint(p,...cell);
}
const derived=(p)=>p.evaluate(()=>({map:window.__yjz.b,mode:window.__yjz.mode,
  inspected:document.querySelector('#unit h2').textContent,menu:document.querySelector('#menu').hidden,
  cam:[window.__yjz.scene.cameras.main.scrollX,window.__yjz.scene.cameras.main.scrollY]}));
async function teach(p) {
  const tap=await p.evaluate(()=>{const r=document.querySelector('#stage').getBoundingClientRect();return [r.left+8,r.top+8]});
  for(let i=0;i<3;i++) await p.mouse.click(...tap);
  await p.fill('#gate-pass','1122');await p.keyboard.press('Enter');
  await p.locator('.tr-skills > summary').click();
  await p.selectOption('#tr-skill-officer','guan_yu');
  await p.selectOption('#tr-skill-id','critical');await p.click('[data-tr="skill-grant"]');
  await p.click('[data-tr="close"]');
}
try{
  await beginBattle(page);
  await teach(page);
  let p=await point(page,'guan_yu');
  await page.mouse.click(p.x,p.y);
  assert.equal(await page.evaluate(()=>window.__yjz.mode),'unit');
  assert.match(await direct(page,'counter-double').innerText(),/天赋/);
  assert.match(await direct(page,'critical').innerText(),/已学/);
  assert.equal(await page.locator('#unit-skill').isVisible(),false);
  const initial=await derived(page);
  await direct(page,'critical').focus();
  await direct(page,'critical').press('Enter');
  assert.equal(await page.getByRole('dialog',{name:'会心一击'}).isVisible(),true);
  assert.match(await text(page,'#unit-skill-owner'),/关羽 · 我军/);
  assert.match(await text(page,'#unit-skill-labels'),/已学[\s\S]*我军限定/);
  assert.match(await text(page,'#unit-skill-description'),/首击.*15%.*双倍/);
  await page.keyboard.press('ArrowRight');
  await page.keyboard.press('Escape');
  await page.waitForFunction(()=>document.activeElement?.dataset.unitSkill==='critical');
  assert.deepEqual(await derived(page),initial,'读技能不应移动镜头、下令、取消选择或修改战斗数据');
  await direct(page,'counter-double').click();
  assert.equal(await page.getByRole('dialog',{name:'反击连击'}).isVisible(),true);
  assert.match(await text(page,'#unit-skill-description'),/45%/);
  await page.getByRole('button',{name:'关闭技能说明'}).click();
  assert.deepEqual(await derived(page),initial);
  p=await point(page,'hua_xiong');
  await page.mouse.move(p.x,p.y);
  assert.equal(await text(page,'#unit h2'),'关羽','在特殊模式点选后，鼠标划过另一武将不应盖掉正在查看的资料');
  await page.mouse.click(p.x,p.y);
  assert.equal(await text(page,'#unit h2'),'华雄');
  const enemy=await derived(page);
  await direct(page,'guard').click();
  assert.equal(await page.getByRole('dialog',{name:'坚守'}).isVisible(),true);
  assert.match(await text(page,'#unit-skill-owner'),/华雄 · 敌军/);
  assert.match(await text(page,'#unit-skill-description'),/12%.*不减策略/);
  await page.keyboard.press('Escape');
  assert.deepEqual(await derived(page),enemy);
  await mode(page,'normal','#sys');
  assert.equal(await page.locator('#unit [data-unit-skill]').count(),0);
  assert.equal(await page.locator('#unit-skill').isVisible(),false);
  console.log('✓ 实际点选我军、敌军：天赋和已学各自有说明、键盘和鼠标可打开、关闭仍保留选择；普通模式无控件');

  for(const [width,height] of [[390,744],[844,390]]){
    const mobile=await browser.newPage({viewport:{width,height},isMobile:true,hasTouch:true,deviceScaleFactor:2});
    mobile.on('pageerror',e=>errors.push(String(e)));
    await mobile.goto(base+'/?fast');
    await beginBattle(mobile);
    const a=await point(mobile,'guan_yu');
    await mobile.touchscreen.tap(a.x,a.y);
    const chip=direct(mobile,'counter-double');
    const rect=await chip.boundingBox();
    const panel=await mobile.locator('#unit').boundingBox();
    assert.ok(rect && panel && rect.height>=43.5 && rect.y>=panel.y && rect.y+rect.height<=panel.y+panel.height+.5,
      '第一项技能必须默认在资料可视区内而且可触按：'+JSON.stringify({width,height,rect,panel}));
    await chip.tap();
    assert.match(await text(mobile,'#unit-skill-description'),/45%/);
    const box=await mobile.locator('#unit-skill').boundingBox();
    assert.ok(box.x>=0 && box.y>=0 && box.x+box.width<=width && box.y+box.height<=height);
    await mobile.getByRole('button',{name:'关闭技能说明'}).tap();
    assert.equal(await text(mobile,'#unit h2'),'关羽');
    assert.equal(await mobile.evaluate(()=>window.__yjz.mode),'unit');
    console.log(`✓ ${width}×${height} 真实点选与触屏说明，保留当前角色`);
    await mobile.close();
  }
  assert.deepEqual(errors,[]);
} finally { await browser.close(); }
