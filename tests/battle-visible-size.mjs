// BASE=http://127.0.0.1:5346 CHROME=... node tests/battle-visible-size.mjs
import assert from 'node:assert/strict';
import { open } from '../tools/browser.mjs';
const base=process.env.BASE??'http://127.0.0.1:5346';
const {browser,page}=await open(base+'/?fast&seed=607');
const choose=async mode=>{
  await page.click('#sys [data-open-mode]');
  await page.click('#mode-picker [data-mode-choice="'+mode+'"]');
  await page.locator('#mode-picker').waitFor({state:'hidden'});
};
const measure= key => page.evaluate(async key=>{
  const {b,scene}=window.__yjz, renderer=scene.game.renderer, cam=scene.cameras.main;
  const u=b.units.find(u=>u.key===key&&u.on);
  const token=scene.tokens.get(u.slot);
  await scene.focus(u.x,u.y,true);
  const tint=0xf102ed;
  const oldBg=cam.backgroundColor.rgba;
  const objects=scene.children.list.filter(o=>typeof o.setVisible==='function');
  const visible=objects.map(o=>o.visible);
  const oldX=token.x, oldY=token.y;
  // A whole-cell head could clip at a camera edge. Temporarily center only the displayed sprite
  // and isolate it over a chroma background; measure Phaser's drawn pixels, not its transparent box.
  try{
    cam.setBackgroundColor(tint);
    objects.forEach(o=>o.setVisible(o===token));
    token.setPosition(cam.scrollX+144,cam.scrollY+144);
    scene.refreshFormation(); // Isolated pixels must be measured without the original neighbours.
    const probe=await new Promise(resolve=>{
      scene.game.events.once('postrender',()=>{
        renderer.snapshotArea(0,0,288,288,resolve);
      });
    });
    const cv=document.createElement('canvas');cv.width=cv.height=288;
    const ctx=cv.getContext('2d',{willReadFrequently:true});ctx.drawImage(probe,0,0);
    const pixels=ctx.getImageData(0,0,288,288).data;
    const bg=[pixels[0],pixels[1],pixels[2]];
    let top=288,bottom=0,left=288,right=0,count=0;
    for(let y=0;y<288;y++)for(let x=0;x<288;x++){
      const i=(y*288+x)*4;
      if(Math.abs(pixels[i]-bg[0])+Math.abs(pixels[i+1]-bg[1])+Math.abs(pixels[i+2]-bg[2])<7)continue;
      top=Math.min(top,y);bottom=Math.max(bottom,y+1);
      left=Math.min(left,x);right=Math.max(right,x+1);count++;
    }
    const canvas=scene.game.canvas, cssRatio=canvas.getBoundingClientRect().width/canvas.width;
    return {key,texture:token.texture.key,drawn:[right-left,bottom-top],count,scale:token.scaleX,
      effectiveCssHeight:Math.round((bottom-top)*cssRatio*10)/10, tileCssWidth:96*cssRatio,
      footAnchor: (0.86-token.originY)*token.displayHeight,mode:b.combatMode};
  }finally{
    cam.setBackgroundColor(oldBg);
    token.setPosition(oldX,oldY);
    objects.forEach((o,i)=>o.setVisible(visible[i]));
    scene.refreshFormation();
  }
},key);

try{
  await page.locator('#screen [data-go="start"]').click();
  await page.locator('.actor[data-who="374"]').click();
  await page.locator('[data-go="camp-go"]').click();
  await page.locator('.actor[data-who="1"]').click();
  await page.locator('#talk .ask button:first-child').click();
  await page.locator('[data-go="deploy"]').click();
  await page.locator('[data-go="auto"]').click();
  await page.locator('[data-go="battle"]').click();
  await page.waitForFunction(()=>window.__yjz?.mode==='idle'&&window.__yjz.b.level==='c0_s0_b5');
  await page.evaluate(()=>{window.__yjz.scene.setAnimSpeed(0);window.__yjz.scene.setCameraFollow(false);});
  const generic=await page.evaluate(()=>{
    const {b}=window.__yjz;
    return b.units.find(u=>u.slot>=15&&u.on&&u.cls===0)?.key ??
      b.units.find(u=>u.slot>=15&&u.on&&u.cls===3)?.key;
  });
  assert.ok(generic);
  const normal=[await measure('liu_bei'),await measure(generic)];
  await choose('special');
  const sizes=await page.evaluate(()=>localStorage.getItem('yjz.special-unit-scale'));
  assert.equal(sizes,null,'fresh local defaults only');
  const special=[await measure('liu_bei'),await measure(generic)];
  await page.evaluate(async ()=>{
    const {b,scene,level}=window.__yjz;
    const {newBattle}=await import('/src/rules/turn.ts');
    const fixture=newBattle(level('c1_s2_b3'),607,{}, {deploy:['liu_bei','guan_yu'],combatMode:'special'}).b;
    Object.assign(b,fixture);
    await scene.setBattle(b);
  });
  const li=await measure('orig_p375');
  assert.equal(li.texture,'actor:caocao/li-ming-tiger');
  await choose('normal');
  normal.push(await measure('orig_p375')); special.push(li);
  console.log(JSON.stringify({normal,special}));
  if(process.env.RECORD_OLD_BASELINE!=='1'){
    for(const u of special) {
      assert.ok(u.count>50&&u.drawn[1]>=105&&u.drawn[1]<=117,JSON.stringify(u));
      assert.ok(Math.abs(u.footAnchor-34.56)<.02,JSON.stringify(u));
    }
    assert.deepEqual(normal.map(u=>u.scale),[1,1,1]);
  }
}finally{await browser.close();}
