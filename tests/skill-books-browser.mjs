// BASE=http://127.0.0.1:5308 CHROME=... SHOTS=/tmp/... node tests/skill-books-browser.mjs
import assert from 'node:assert/strict';
import { mkdirSync } from 'node:fs';
import { chromium } from 'playwright-core';
import { executablePath } from '../tools/browser.mjs';
import { boardPoint } from './board-point.mjs';

const base = process.env.BASE ?? 'http://127.0.0.1:5308';
const browser = await chromium.launch({ executablePath, args:['--use-gl=swiftshader','--enable-unsafe-swiftshader'] });
const errors = [];
const shot = async (page, name) => {
  if (!process.env.SHOTS) return;
  mkdirSync(process.env.SHOTS,{recursive:true});
  await page.screenshot({path: process.env.SHOTS + '/' + name + '.png'});
};
const campSelector = '[data-go="camp-go"]', entry = '[data-go="skill-books"]';
const dialog = '#skill-books[open]', buy = '[data-key="march"][data-skill-action="buy"]', learn = '[data-key="march"][data-skill-action="learn"]';
async function visit(page) {
  page.on('pageerror',e => errors.push(String(e)));
  await page.goto(base + '/?seed=2026&fast');
  await page.locator('#screen .title-card').waitFor();
}
async function choose(page, mode, scope='#screen') {
  await page.locator(scope + ' [data-open-mode]').click();
  await page.locator(`[data-mode-choice="${mode}"]`).click();
  await page.locator('#mode-picker').waitFor({state:'hidden'});
}
async function firstCamp(page) {
  await page.click('[data-go="start"]');
  await page.waitForSelector('.actor[data-who="374"]');
  await page.waitForSelector('.room-controls');
  await page.click('.actor[data-who="374"]');
  await page.waitForSelector(campSelector);
}
async function board(page) {
  await page.click(campSelector);
  await page.waitForSelector('.room-controls');
  await page.click('.actor[data-who="1"]');
  await page.click('#talk .ask button:first-child');
  await page.click('[data-go="deploy"]');
  await page.click('[data-go="auto"]');
  await page.click('[data-go="battle"]');
  await page.waitForFunction(() => window.__yjz.mode === 'idle' && document.querySelector('#screen').hidden);
}
async function point(page, key) {
  const p = await page.evaluate(key => {
    const u = window.__yjz.b.units.find(u => u.key === key);
    return [u.x,u.y];
  },key);
  return boardPoint(page,...p);
}
async function attackFixture(page, commander, shouldRollBook) {
  const target = await page.evaluate(async ({commander, shouldRollBook}) => {
    const {b, scene} = window.__yjz;
    const a = b.units.find(u=>u.key==='guan_yu');
    const d = b.units.find(u=>u.on && u.slot>=15 && !!u.commander===commander);
    if(!d) throw Error('找不到测试所需敌军');
    for(const u of b.units) if(u!==a && u!==d && u.y===5 && (u.x===5||u.x===6)) u.y=4;
    b.terrain.fill(0); // only the encounter setup is synthetic; selection/attack/drop/finish are the original live path
    b.skillLootRng = Number((BigInt((shouldRollBook ? 0 : 1) - 1013904223) * 4276115653n) & 0xffffffffn);
    Object.assign(a,{x:5,y:5,hp:3000,acted:false,moved:false,str:100,confused:false,cls:0,trainerCopy:true});
    Object.assign(d,{x:6,y:5,hp:1,confused:false});
    await scene.setBattle(b);
    scene.setAnimSpeed(0);
    return d.slot;
  },{commander,shouldRollBook});
  let p = await boardPoint(page,5,5);
  await page.mouse.click(p.x,p.y);
  await page.mouse.click(p.x,p.y);
  await page.click('#menu button:first-child');
  p = await boardPoint(page,6,5);
  await page.mouse.click(p.x,p.y);
  await page.waitForFunction(() => window.__yjz.mode === 'idle' || !!document.querySelector('#screen .result'));
  assert.equal(await page.evaluate(slot=>window.__yjz.b.units.find(u=>u.slot===slot).hp,target),0);
  return target;
}
const pending = page => page.evaluate(()=>window.__yjz.b.skillBookLoot);
const total = books => Object.values(books??{}).reduce((a,c)=>a+c,0);
const stash = page => page.evaluate(() => {
  const {story,b}=window.__yjz;
  return {gold:story.gold, bag:story.bag, books: story.skillBooks, learned: story.roster.guan_yu?.learnedSkills,
    combatLearned:b.units.find(u=>u.key==='guan_yu')?.learnedSkills, mode:b.combatMode};
});
try {
  const normal = await browser.newPage({ viewport:{width:1200,height:800} });
  await visit(normal);
  await firstCamp(normal);
  assert.equal(await normal.locator(entry).count(),0);
  assert.deepEqual(await stash(normal),{gold:500,bag:[],books:undefined,learned:undefined,combatLearned:undefined,mode:'normal'});
  await board(normal);
  await attackFixture(normal,false,true);
  assert.equal(await pending(normal),undefined);
  assert.equal(await normal.locator('#unit .unit-skill-actions').count(),0);
  await normal.close();
  console.log('✓ 正常模式的真实首店没有技能入口，击破也不触发技能书掉落');

  const page = await browser.newPage({ viewport:{width:1280,height:800} });
  await visit(page);
  await choose(page,'special');
  await firstCamp(page);
  assert.equal(await page.locator(entry).textContent(),'技能书');
  await shot(page,'camp');
  await page.locator(entry).focus();
  await page.keyboard.press('Enter');
  assert.equal(await page.locator(dialog).isVisible(),true);
  assert.equal(await page.locator('#skill-books [data-book]').count(),15);
  const sureHit = page.locator('[data-book="sure-hit"]');
  assert.match(await sureHit.innerText(), /必中[\s\S]*不会被格挡[\s\S]*440/);
  assert.equal(await sureHit.getByRole('button', {name:'购买 · 440 金：必中'}).isEnabled(), true);
  await shot(page,'buy');
  await page.click(buy);
  assert.deepEqual(await stash(page),{gold:240,bag:[],books:{march:1},learned:undefined,combatLearned:undefined,mode:'special'});
  assert.equal(await page.locator(buy).isDisabled(),true);
  await page.click('[data-skill-tab="learn"]');
  await page.selectOption('#skill-learner','guan_yu');
  assert.match(await page.textContent('[data-book="counter-double"] .skill-tag'),/天赋/);
  assert.equal(await page.locator('[data-key="counter-double"]').isDisabled(),true);
  await shot(page,'learn');
  await page.click(learn);
  assert.match(await page.textContent('#skill-books-status'),/关羽已研习/);
  assert.equal(await page.locator(learn).isDisabled(),true);
  assert.deepEqual(await stash(page),{gold:240,bag:[],books:{},learned:['march'],combatLearned:undefined,mode:'special'});
  await page.keyboard.press('Escape');
  assert.equal(await page.locator(dialog).count(),0);
  await page.waitForFunction(()=>document.activeElement?.dataset.go==='skill-books');
  console.log('✓ 道具屋购买、军资、天赋防重、研习消耗、状态反馈和 Esc 焦点通过');

  await page.click('[data-go="camp-save"]');
  await page.click('#save-list [data-slot="0"][data-act="write"]');
  await page.waitForFunction(()=>JSON.parse(window.__yjz.saveStorage.getItem('yjz.save.v3')).story.roster.guan_yu.learnedSkills[0]==='march');
  if (await page.locator('#save-list:not([hidden])').isVisible()) await page.click('#save-list [data-act="close"]');
  await page.reload();
  await page.click('[data-go="load"]');
  await page.click('#save-list [data-slot="0"][data-act="read"]');
  await page.waitForSelector('.room-controls');
  await page.click('.actor[data-who="374"]');
  await page.waitForSelector(campSelector);
  assert.deepEqual((await stash(page)).learned,['march']);
  await board(page);
  assert.deepEqual((await stash(page)).combatLearned,['march']);
  let p = await point(page,'guan_yu');
  await page.mouse.move(p.x,p.y);
  await page.waitForSelector('#unit .unit-skill-actions');
  const movement = async () => Number(await page.locator('#unit .stats div').nth(2).evaluate(el=>el.lastChild.nodeValue));
  const boosted = await movement();
  assert.match(await page.locator('#unit .unit-skill-actions').textContent(),/反击连击.*疾行/);
  await shot(page,'battle-active');
  await choose(page,'normal','#sys');
  assert.equal(await page.locator('#unit .unit-skill-actions').count(),0);
  assert.equal(await movement(),boosted-1);
  assert.deepEqual((await stash(page)).combatLearned,['march']);
  await choose(page,'special','#sys');
  assert.equal(await movement(),boosted);
  assert.equal(await page.locator('#unit .unit-skill-actions').count(),1);
  console.log('✓ 真实存读档后所学带进汜水关；同一战双方状态与模式立即切回，不损失所学');
  const beaten = await attackFixture(page,false,true);
  const books = await pending(page);
  assert.equal(total(books),1,JSON.stringify(await page.evaluate(slot=>({ mode:window.__yjz.b.combatMode, rng:window.__yjz.b.skillLootRng,
    checked:window.__yjz.b.skillLootChecked, flags:window.__yjz.b.flags, on:window.__yjz.b.units.find(u=>u.slot===slot)?.on, log:document.querySelector('#log').textContent}),beaten)));
  assert.equal(total((await stash(page)).books),0,'获胜前还未入公共书库');
  assert.equal(await page.evaluate(slot=>window.__yjz.b.skillLootChecked.includes(slot),beaten),true);
  assert.match(await page.locator('#log').textContent(),/缴获技能书/);
  await page.keyboard.press('s');
  await page.waitForFunction(() => !!JSON.parse(window.__yjz.saveStorage.getItem('yjz.save.v3')??'null')?.battle?.skillBookLoot);
  await page.reload();
  await page.click('[data-go="load"]');
  await page.click('#save-list [data-slot="0"][data-act="read"]');
  await page.waitForFunction(() => window.__yjz.mode === 'idle');
  assert.deepEqual(await pending(page),books,'读档保留上一击缴获和防重掷');
  assert.equal(await page.evaluate(slot=>window.__yjz.b.skillLootChecked.includes(slot),beaten),true);
  await page.getByRole('button',{name:'全军撤退',exact:true}).click();
  await page.click('#talk .ask button:first-child');
  await page.waitForSelector('.result-skillbooks');
  assert.match(await page.locator('.result-skillbooks').textContent(),/未带回技能书/);
  assert.equal(total((await stash(page)).books),0,'失败不发放公共书库');
  await page.click('[data-go="title"]');
  await page.click('[data-go="load"]');
  await page.click('#save-list [data-slot="0"][data-act="read"]');
  await page.waitForFunction(() => window.__yjz.mode === 'idle');
  await attackFixture(page,true,false);
  await page.waitForSelector('.result-skillbooks');
  assert.match(await page.locator('.result-skillbooks').textContent(),/技能书入库/);
  await shot(page,'victory-loot');
  await page.click('[data-go="next"]');
  assert.deepEqual((await stash(page)).books,books,'胜利继续时公共书库实际领取一次');
  console.log('✓ 点击击破触发受控的 1% 边界、出现掉落提示，存读档留存，败不入库胜才入库');
  await page.close();

  const mobile = await browser.newPage({viewport:{width:390,height:744},isMobile:true,hasTouch:true,deviceScaleFactor:2});
  await visit(mobile);
  await choose(mobile,'special');
  await firstCamp(mobile);
  await mobile.locator(entry).tap();
  const boxes = await mobile.evaluate(() => {
    const b = document.querySelector('#skill-books').getBoundingClientRect(), list = document.querySelector('.skill-books-list');
    return {width:b.width,left:b.left,right:b.right,top:b.top,bottom:b.bottom,w:innerWidth,h:innerHeight,
      rows:document.querySelectorAll('#skill-books .skill-book').length,layout:getComputedStyle(list).gridTemplateColumns.split(' ').length,scroll:list.scrollHeight>list.clientHeight};
  });
  assert.ok(boxes.left>=0 && boxes.right<=boxes.w && boxes.top>=0 && boxes.bottom<=boxes.h);
  assert.deepEqual([boxes.rows,boxes.layout,boxes.scroll],[15,1,true]);
  await shot(mobile,'phone');
  await mobile.getByRole('button',{name:'关闭技能书'}).tap();
  assert.equal(await mobile.locator(dialog).count(),0);
  await mobile.close();
  console.log('✓ 390px 竖屏真实触屏可进入、查看、滚动与关闭技能书');
  assert.deepEqual(errors,[]);
} finally { await browser.close(); }
