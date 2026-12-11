// BASE=http://127.0.0.1:5332 CHROME=... SHOTS=/tmp/... node tests/li-ming-browser.mjs
import assert from 'node:assert/strict';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { open } from '../tools/browser.mjs';
import { boardPoint } from './board-point.mjs';
const base = process.env.BASE ?? 'http://127.0.0.1:5332';
const { browser, page, errors } = await open(base + '/?seed=375&fast');

async function choose(which) {
  await page.click('#sys [data-open-mode]');
  await page.click('#mode-picker [data-mode-choice="' + which + '"]');
  await page.locator('#mode-picker').waitFor({ state: 'hidden' });
}

try {
  async function loadFromTitle(key) {
    await page.waitForSelector('#screen [data-go="start"]');
    await page.evaluate(async ({key}) => {
      const { level } = window.__yjz;
      const { newBattle } = await import('/src/rules/turn.ts');
      const { SCRIPT } = await import('/src/data/game.ts');
      const { startStory } = await import('/src/story.ts');
      const story = startStory(SCRIPT);
      const { b: battle } = newBattle(level('c1_s2_b3'), 375, {}, { deploy: ['liu_bei','guan_yu'], combatMode: 'normal' });
      const li = battle.units.find(u=>u.key==='orig_p375');
      if (key === null || key === 'missing-key-and-portrait') delete li.key; else li.key=key;
      if (key === 'legacy_named_copy') li.face='/assets/faces/230.png';
      if (key === 'missing-key-and-portrait') li.face='cls13';
      localStorage.setItem('yjz.combat-mode','normal');
      // Old plaintext list is imported/encrypted by real page initialization, only in the fresh test browser.
      localStorage.setItem('yjz.saves.v1',JSON.stringify({ slots:[{story,battle,at:12345}],last:0 }));
    },{key});
    await page.reload();
    await page.locator('#screen [data-go="load"]:enabled').click();
    await page.locator('#save-list [data-slot="0"][data-act="read"]').click();
    await page.waitForFunction(() => window.__yjz?.mode === 'idle' && window.__yjz.b.level === 'c1_s2_b3');
    await page.evaluate(async () => {
      const { b, scene } = window.__yjz;
      scene.setAnimSpeed(0); scene.setCameraFollow(false);
      const u = b.units.find(x => x.name === '李明');
      await scene.focus(u.x, u.y, true);
    });
  }
  await loadFromTitle('orig_p375');

  const shot = async (name) => {
    const png = await page.evaluate(async () => {
      const { b, scene } = window.__yjz;
      const u = b.units.find(x => x.key === 'orig_p375');
      const token = scene.tokens.get(u.slot), cam = scene.cameras.main;
      await new Promise(r => scene.game.events.once('postrender',r));
      const x = Math.round(Math.max(0, Math.min(cam.width - 240, token.x - cam.worldView.x - 120)));
      const y = Math.round(Math.max(0, Math.min(cam.height - 200, token.y - cam.worldView.y - 100)));
      return new Promise(r => scene.game.renderer.snapshotArea(x,y,240,200,image=>r(image.src)));
    });
    if (process.env.SHOTS) {
      mkdirSync(process.env.SHOTS,{recursive:true});
      writeFileSync(join(process.env.SHOTS,name+'.png'),Buffer.from(png.split(',')[1],'base64'));
    }
    return png;
  };
  const state = () => page.evaluate(() => {
    const { b, scene } = window.__yjz;
    const li = b.units.find(x => x.key === 'orig_p375');
    const token = scene.tokens.get(li.slot);
    const { combatMode, ...battle } = b;
    return { li: structuredClone(li), battle: structuredClone(battle), texture: token.texture.key,
      frame: token.frame.name, combatMode, w:token.frame.width,h:token.frame.height };
  });
  const classic = await state();
  assert.equal(classic.li.name,'李明'); assert.equal(classic.li.cls,13);
  assert.match(classic.texture,/^tokens:c1_s2_b3$/);
  const classicShot = await shot('01-taishan-normal');

  await choose('special');
  const special = await state();
  assert.equal(special.combatMode,'special');
  assert.equal(special.texture,'actor:caocao/li-ming-tiger');
  assert.deepEqual(special.battle,classic.battle,'appearance cannot change class, HP, skills, positions or state');
  assert.deepEqual([special.w,special.h],[96,96]);
  const different = await shot('02-taishan-special');
  const tigerBars = await page.evaluate(async () => {
    const { b, scene } = window.__yjz;
    const li = b.units.find(u => u.key === 'orig_p375');
    const shown = b.units.map(u => u.on);
    const readings = [];
    try {
      b.units.forEach(u => { if (u !== li) u.on = false; });
      scene.sync();
      for (const factor of [1,1.2,1.35]) {
        scene.setBattleUnitSize(factor);
        for (const side of ['above','below']) {
          scene.setBattleHpPlacement(side);
          const token = scene.tokens.get(li.slot);
          const frame = token.texture.get(Math.floor(Number(token.frame.name) / 8) * 8);
          const cv = document.createElement('canvas'); cv.width = frame.cutWidth; cv.height = frame.cutHeight;
          const c = cv.getContext('2d');
          c.drawImage(frame.source.image, frame.cutX, frame.cutY, cv.width, cv.height, 0, 0, cv.width, cv.height);
          const data = c.getImageData(0,0,cv.width,cv.height).data;
          const on = [];
          for (let i=3;i<data.length;i+=4) if(data[i]>=128) on.push(((i-3)/4)%cv.width);
          const native = Math.max(...on)-Math.min(...on)+1;
          const commands = scene.children.getByName('board-officer-marks').commandBuffer;
          const at = commands.indexOf(0x0b1525);
          readings.push({ factor, side, width: commands[at+5], actual: Math.round(native*token.scaleX),
            y: commands[at+4] - token.y, native, texture: token.texture.key });
        }
      }
    } finally {
      b.units.forEach((u,i)=>{u.on=shown[i];});
      scene.sync();
      scene.setBattleUnitSize(1.2);
      scene.setBattleHpPlacement('below');
    }
    return readings;
  });
  assert.ok(tigerBars.every(row => row.width === row.actual && row.native < 96
    && (row.side === 'above' ? row.y < 0 : row.y > 0) && row.texture === 'actor:caocao/li-ming-tiger'), JSON.stringify(tigerBars));
  console.log('✓ 李明与虎的真实透明轮廓：100%/120%/135%、上方/下方血条宽度', tigerBars.filter(x=>x.side==='above').map(x=>x.width).join('/'));

  await choose('normal');
  const restore = await state();
  assert.deepEqual(restore, classic);
  const equalClassic = await shot('03-taishan-restored');
  assert.notEqual(equalClassic,different);
  assert.equal(equalClassic,classicShot,'same camera and every original pixel restored');

  await choose('special');
  const directions = await page.evaluate(async () => {
    const { b, scene } = window.__yjz;
    const unit = b.units.find(x => x.key === 'orig_p375');
    const target = b.units.find(x => x.slot < 15 && x.on);
    const orig = structuredClone(b.units);
    const result=[];
    scene.setAnimSpeed(.42);
    for (const [dx,dy,row] of [[0,1,0],[-1,0,1],[1,0,2],[0,-1,3]]) {
      Object.assign(unit,{x:6,y:6,moved:false,acted:false,confused:false});
      Object.assign(target,{x:6+dx,y:6+dy,hp:1200});
      scene.sync();
      const hitFrames=[], walkFrames=[];
      let impact=0;
      const collect=()=>{
        const moving=scene.tokens.get(unit.slot);
        if(scene.moving.has(unit.slot)) walkFrames.push([moving.texture.key,Number(moving.frame.name)]);
        const temporary=scene.children.list.find(x=>x.name==='grid-actor:'+unit.slot);
        if(temporary)hitFrames.push([temporary.texture.key,Number(temporary.frame.name),temporary.x,temporary.y]);
      };
      scene.events.on('postupdate',collect);
      try{
        // Play the native walk tween with the real sprite. Move target temporarily out of Li's way.
        await scene.play({t:'move',slot:unit.slot,path:[[6,6],[6+dx,6+dy]]});
        scene.sync();
        await scene.play({t:'hit',a:unit.slot,d:target.slot,dmg:23,morale:0,counter:false},()=>{impact++;});
      } finally {scene.events.off('postupdate',collect);}
      result.push({row,walkFrames,hitFrames,impact,clean:!scene.children.list.some(x=>String(x.name).startsWith('grid-actor:'))});
    }
    Object.assign(b,{units:orig});
    return result;
  });
  for (const { row, walkFrames, hitFrames, impact, clean } of directions) {
    const correct = (frames) => frames.every(([texture,f])=>texture==='actor:caocao/li-ming-tiger' && Math.floor(f/8)===row);
    const strides = walkFrames.filter(([,f])=>[2,3].includes(f%8));
    assert.ok(strides.length && correct(strides), 'walk direction ' + row + ' ' + JSON.stringify(walkFrames));
    const strikes = hitFrames.filter(([,f])=>f%8>=4);
    assert.ok(strikes.length && correct(strikes), 'pounce direction ' + row + ' ' + JSON.stringify(hitFrames));
    assert.ok(strikes.every(([, , x, y]) => x === 624 && y === 624), '李明四向攻击在原格');
    assert.equal(impact,1);
    assert.equal(clean,true);
  }
  async function seePassive(slot) {
    const [x,y] = await page.evaluate(async (slot) => {
      const {b,scene}=window.__yjz, li=b.units.find(u=>u.slot===slot);
      await scene.focus(li.x,li.y,true);
      return [li.x,li.y];
    },slot);
    const p=await boardPoint(page,x,y);
    await page.mouse.click(p.x,p.y);
    await page.locator('#unit h2').filter({hasText:/^李明$/}).waitFor();
    const button=page.locator('#unit [data-unit-skill]').first();
    assert.match(await button.innerText(),/天赋/);
    await button.click();
    await page.locator('#unit-skill[open]').waitFor();
    assert.match(await page.locator('#unit-skill-owner').innerText(),/李明/);
    await page.keyboard.press('Escape');
  }
  for (const key of [null, 'person_375', 'legacy_named_copy', 'missing-key-and-portrait']) {
    await page.reload();
    await loadFromTitle(key);
    await choose('special');
    const restored = await page.evaluate(() => {
      const { b, scene } = window.__yjz;
      const li=b.units.find(u=>u.name==='李明');
      return {slot:li.slot, texture:scene.tokens.get(li.slot).texture.key};
    });
    assert.equal(restored.texture,'actor:caocao/li-ming-tiger',String(key));
    await seePassive(restored.slot);
  }
  // Use the real modifier, not an inserted mock unit, then inspect both the enemy and the new player token.
  const corner=await page.locator('#stage').boundingBox();
  for (let i=0;i<3;i++) await page.mouse.click(corner.x+8,corner.y+8);
  await page.locator('#gate:not([hidden])').waitFor();
  await page.fill('#gate-pass','1122');
  await page.keyboard.press('Enter');
  await page.locator('#trainer:not([hidden])').waitFor();
  await page.selectOption('#tr-recruit','orig_p375');
  await page.click('[data-tr="recruit"]');
  await page.waitForFunction(() => {
    const {b,scene}=window.__yjz, copy=b.units.find(u=>u.trainerCopy&&u.key==='orig_p375');
    return copy && scene.tokens.get(copy.slot)?.texture.key==='actor:caocao/li-ming-tiger';
  });
  await page.click('[data-tr="close"]');
  const copy=await page.evaluate(()=>window.__yjz.b.units.find(u=>u.trainerCopy&&u.key==='orig_p375').slot);
  await seePassive(copy);
  assert.deepEqual(errors,[]);
  console.log('✓ 真实标题恢复五份泰山档：李明有青衣驯兽师＋虎，可点开天赋；缺 key 与原肖像的旧档也正确');
  console.log('✓ 真实修改器把李明加入我军后，保留我方独立副本的人设与可点天赋');
  console.log('✓ 四个方向的走路和攻击实际播放，扑击只命中一次且清理回到待机');
} finally { await browser.close() }
