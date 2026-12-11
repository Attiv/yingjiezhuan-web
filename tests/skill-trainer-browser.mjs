// CHROME=<installed Chromium> BASE=http://127.0.0.1:5320 node tests/skill-trainer-browser.mjs
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { open } from '../tools/browser.mjs';
import { boardPoint } from './board-point.mjs';
const base = process.env.BASE ?? 'http://127.0.0.1:5320';
const { browser, page, errors } = await open(base + '/?fast');
const dialog = '#skill-books[open]';
const info = (p, id) => p.locator(dialog + ` [data-book="${id}"]`);
const readSkill = p => p.evaluate(() => {
  const {story,b} = window.__yjz;
  return { funds:story.gold, books:story.skillBooks, roster:story.roster.guan_yu?.learnedSkills,
    unit:b.units.find(u=>u.key==='guan_yu' && u.mode===7)?.learnedSkills };
});
async function choose(p,mode,where='#screen') {
  await p.click(where + ' [data-open-mode]');
  await p.click(`[data-mode-choice="${mode}"]`);
  await p.locator('#mode-picker').waitFor({state:'hidden'});
}
async function openTrainer(p) {
  const point=await p.evaluate(()=>{ const r=document.querySelector('#stage').getBoundingClientRect();return [r.left+8,r.top+8] });
  for(let i=0;i<3;i++) await p.mouse.click(...point);
  await p.fill('#gate-pass','1122');
  await p.keyboard.press('Enter');
  await p.waitForSelector('#trainer:not([hidden])');
}
async function firstCamp(p) {
  await p.click('[data-go="start"]');
  await p.waitForSelector('.room-controls');
  await p.click('.actor[data-who="374"]');
  await p.waitForSelector('[data-go="camp-go"]');
}
async function board(p) {
  await p.click('[data-go="camp-go"]');
  await p.waitForSelector('.room-controls');
  await p.click('.actor[data-who="1"]');
  await p.click('#talk .ask button:first-child');
  await p.click('[data-go="deploy"]'); await p.click('[data-go="auto"]');
  await p.click('[data-go="battle"]');
  await p.waitForFunction(()=>window.__yjz.mode==='idle' && document.querySelector('#screen').hidden);
}
try {
  await choose(page,'special');
  await firstCamp(page);
  await page.click('[data-go="skill-books"]');
  await page.click('[data-skill-tab="guide"]');
  assert.equal(await page.locator(dialog+' [data-book]').count(),15);
  assert.equal(await info(page,'critical').locator('.skill-scope').textContent(),'我军限定');
  assert.match(await info(page,'critical').textContent(),/首击.*15%.*双倍/);
  assert.match(await info(page,'breakthrough').textContent(),/不能.*停下.*地形/);
  assert.match(await info(page,'bodyguard').textContent(),/18%.*每回合一次/);
  assert.match(await info(page,'insight').textContent(),/25%.*火药/);
  assert.equal(await page.locator(dialog+' [data-skill-action]').count(),0);
  await page.keyboard.press('Escape');
  await page.click('[data-pick="guan_yu"]');
  const innate=page.locator('.camp .unit-skills');
  await innate.locator('summary').click();
  assert.match(await innate.innerText(),/天赋.*反击/);
  console.log('✓ 营地技能介绍有 15 项、明确触发效果和我军限定；营地情报可展开天赋');

  await openTrainer(page);
  await page.locator('.tr-skills > summary').click();
  await page.selectOption('#tr-skill-officer','guan_yu');
  await page.selectOption('#tr-skill-id','critical');
  assert.match(await page.locator('.tr-skill-desc').textContent(),/我军限定.*15%/);
  assert.equal(await page.locator('#tr-skill-officer option[value="hua_xiong"]').count(),0);
  await page.fill('#tr-skill-count','2');
  await page.click('[data-tr="skill-count"]');
  assert.match(await page.locator('.tr-skill-feedback').textContent(),/2 本/);
  await page.click('[data-tr="skill-grant"]');
  assert.equal(await page.locator('[data-tr="skill-grant"]').isDisabled(),true);
  assert.deepEqual(await readSkill(page),{funds:500,books:{critical:2},roster:['critical'],unit:undefined});
  await page.selectOption('#tr-skill-id','counter-double');
  assert.equal(await page.locator('[data-tr="skill-grant"]').isDisabled(),true);
  assert.equal(await page.locator('[data-tr="skill-forget"]').isDisabled(),true);
  await page.click('[data-tr="close"]');
  await board(page);
  const point=await page.evaluate(()=>{const u=window.__yjz.b.units.find(u=>u.key==='guan_yu');return [u.x,u.y]});
  const pane=await boardPoint(page,...point);
  await page.mouse.move(pane.x,pane.y);
  await page.waitForSelector('#unit [data-unit-skill="critical"]');
  await page.click('#unit [data-unit-skill="critical"]');
  assert.match(await page.locator('#unit-skill-labels').innerText(),/已学[\s\S]*我军限定/);
  await page.keyboard.press('Escape');
  await page.click('#skill-guide-toggle');
  assert.equal(await page.getByRole('dialog',{name:'技能介绍'}).isVisible(),true);
  assert.equal(await page.locator(dialog+' [data-book]').count(),15);
  assert.equal(await page.locator(dialog+' [data-skill-action]').count(),0);
  await page.keyboard.press('Escape');
  await openTrainer(page);
  await page.locator('.tr-skills > summary').click();
  const before=await page.evaluate(()=>{const u=window.__yjz.b.units.find(u=>u.key==='guan_yu');return [u.hp,u.mp,u.level,u.items]});
  await page.selectOption('#tr-skill-id','breakthrough');
  await page.click('[data-tr="skill-grant"]');
  await page.selectOption('#tr-skill-id','bodyguard');
  assert.equal(await page.locator('[data-tr="skill-grant"]').isDisabled(),true);
  await page.selectOption('#tr-skill-id','breakthrough');
  await page.click('[data-tr="skill-forget"]');
  assert.deepEqual((await readSkill(page)).unit,['critical']);
  await page.click('[data-tr="skill-grant"]');
  await page.click('[data-tr="close"]');
  assert.deepEqual(await page.evaluate(()=>{const u=window.__yjz.b.units.find(u=>u.key==='guan_yu');return [u.hp,u.mp,u.level,u.items]}),before);
  assert.deepEqual((await readSkill(page)).unit,['critical','breakthrough']);
  console.log('✓ 默认旧修改器实际流程能改库存和我军技能，不能覆盖天赋、超上限、选到敌将或改生命值');

  await page.keyboard.press('s');
  await page.waitForFunction(()=>JSON.parse(window.__yjz.saveStorage.getItem('yjz.save.v3')??'null')?.battle?.units.find(u=>u.key==='guan_yu')?.learnedSkills?.length===2);
  await page.locator('#sys button').filter({hasText:/^(读档|讀檔)$/}).click();
  const [download]=await Promise.all([page.waitForEvent('download'),page.click('#save-list [data-act="export"]')]);
  const archive=await download.path();
  assert.match(await readFile(archive,'utf8'),/^YJZENC1:/);

  const fresh=await browser.newPage({acceptDownloads:true});
  fresh.on('pageerror',e=>errors.push(String(e)));
  await fresh.goto(base+'/?fast');
  await fresh.click('[data-go="import"]');
  await fresh.locator('#save-list .archive-file').setInputFiles(archive);
  await fresh.locator('#save-list [data-slot="0"][data-act="read"]:not(:disabled)').waitFor();
  await fresh.click('#save-list [data-slot="0"][data-act="read"]');
  await fresh.waitForFunction(()=>window.__yjz.mode==='idle');
  assert.deepEqual(await readSkill(fresh),{funds:500,books:{critical:2},roster:['critical','breakthrough'],unit:['critical','breakthrough']});
  await choose(fresh,'normal','#sys');
  assert.equal(await fresh.locator('#skill-guide-toggle').isVisible(),false);
  await openTrainer(fresh);
  assert.equal(await fresh.locator('.tr-skills').count(),0);
  assert.deepEqual((await readSkill(fresh)).unit,['critical','breakthrough']);
  console.log('✓ 游戏真实导出加密备份、新浏览器导入还原技能和书库；正常模式隐藏新控制，保留数据');
  await fresh.close();

  const phone=await browser.newPage({viewport:{width:390,height:744},hasTouch:true,isMobile:true,deviceScaleFactor:2});
  phone.on('pageerror',e=>errors.push(String(e)));
  await phone.goto(base+'/?fast');
  await choose(phone,'special'); await firstCamp(phone);
  await phone.locator('[data-go="skill-books"]').tap();
  await phone.locator('[data-skill-tab="guide"]').tap();
  await info(phone,'critical').scrollIntoViewIfNeeded();
  assert.equal(await info(phone,'critical').isVisible(),true);
  const layout=await phone.evaluate(()=>{
    const r=document.querySelector('#skill-books').getBoundingClientRect();
    return r.left>=0&&r.right<=innerWidth&&r.top>=0&&r.bottom<=innerHeight;
  });
  assert.equal(layout,true);
  console.log('✓ 手机触屏可展开技能介绍并滚动到下方新技能');
  await phone.close();
  assert.deepEqual(errors,[]);
}finally{await browser.close();}
