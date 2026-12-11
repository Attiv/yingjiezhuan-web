// BASE=http://127.0.0.1:5346 CHROME=... node tests/liu-bei-art-browser.mjs
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { open } from '../tools/browser.mjs';

const base=process.env.BASE??'http://127.0.0.1:5346';
const {browser,page,errors}=await open(base+'/?fast&seed=197');
async function choose(mode) {
  await page.locator('#sys [data-open-mode]').click();
  await page.locator('#mode-picker [data-mode-choice="'+mode+'"]').click();
  await page.locator('#mode-picker').waitFor({state:'hidden'});
}
const mounted='actor:caocao/liu-bei-horse';
const read=()=>page.evaluate(()=>{
  const {b,scene}=window.__yjz;
  const unit=b.units.find(u=>u.key==='liu_bei'), token=scene.tokens.get(unit.slot);
  const { combatMode, ...battle }=b;
  return {mode:combatMode,battle:structuredClone(battle),unit:structuredClone(unit),texture:token.texture.key,
    image:token.texture.getSourceImage().src, frame:token.frame.name};
});
async function openTrainer(){
  const box=await page.locator('#stage').boundingBox();
  for(let i=0;i<3;i++) await page.mouse.click(box.x+8,box.y+8);
  await page.locator('#gate:not([hidden])').waitFor();
  await page.locator('#gate-pass').fill('1122');
  await page.keyboard.press('Enter');
  await page.locator('#trainer:not([hidden])').waitFor();
}

try{
  // Capture the PNG from the browser's actual Phaser loader, not a new fetch of a revoked blob URL.
  await page.route('**/liu-bei-horse.png*', route => route.continue());
  const atlas = page.waitForResponse(r => new URL(r.url()).pathname.endsWith('/liu-bei-horse.png') &&
    r.status()===200&&r.headers()['content-type']?.startsWith('image/png')).then(r=>r.body());
  await page.reload();
  // Actual game path, not an altered fixture or level loader.
  await page.locator('#screen [data-go="start"]').click();
  await page.locator('.actor[data-who="374"]').click();
  await page.locator('[data-go="camp-go"]').click();
  await page.locator('.actor[data-who="1"]').click();
  await page.locator('#talk .ask button:first-child').click();
  await page.locator('[data-go="deploy"]').click();
  await page.locator('[data-go="auto"]').click();
  await page.locator('[data-go="battle"]').click();
  await page.waitForFunction(()=>window.__yjz?.mode==='idle' && window.__yjz?.b.level==='c0_s0_b5');
  const opening=await read();
  assert.equal(opening.mode,'normal');
  assert.equal(opening.unit.cls,0);
  assert.equal(opening.texture,'tokens:c0_s0_b5');

  await choose('special');
  const special=await read();
  assert.equal(special.texture,mounted);
  assert.deepEqual(special.battle,opening.battle,'外观切换不动实际兵种、兵力、回合、射程依赖或位置');
  assert.equal(createHash('sha256').update(await atlas).digest('hex'),
    'cd23c14c95bd785af1bc67e8208b439f2d3be2e9c73d2ab7d4f7bc53daaaaf9f','Phaser 实际加载的就是用户指定的原 PNG');
  await choose('normal');
  const reset=await read();
  assert.equal(reset.texture,opening.texture);
  assert.deepEqual(reset.battle,opening.battle);
  console.log('✓ 从序章真实进入汜水关：短兵刘备在特殊模式使用指定原图，恢复正常模式原棋子，战斗状态不变');

  await choose('special');
  await openTrainer();
  await page.selectOption('[data-cls="liu_bei"]','6');
  await page.locator('[data-tr="close"]').click();
  const riding=await read();
  assert.equal(riding.unit.cls,6);
  assert.equal(riding.texture,mounted);
  await page.keyboard.press('s');
  await page.waitForFunction(()=>!/失败/.test(document.querySelector('#save-notice').textContent) &&
    !document.querySelector('#save-notice').hidden);
  await page.reload();
  await page.locator('#screen [data-go="load"]:enabled').click();
  await page.locator('#save-list [data-slot="0"][data-act="read"]').click();
  await page.waitForFunction(()=>window.__yjz.mode==='idle');
  const loaded=await read();
  assert.equal(loaded.mode,'special');
  assert.equal(loaded.unit.cls,6);
  assert.equal(loaded.texture,mounted);
  console.log('✓ 实际修改器转成轻骑，再存读档：同一张指定骑马图，实际兵种保存正确');
  await openTrainer();
  await page.selectOption('[data-cls="liu_bei"]','3');
  await page.locator('[data-tr="close"]').click();
  assert.equal((await read()).texture,'actor:caocao/archer--red','非普通步骑的显著职业保留职业本来的剪影');
  assert.deepEqual(errors,[]);
} finally{await browser.close()}
