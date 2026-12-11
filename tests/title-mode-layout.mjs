// BASE=<dev or dist URL> CHROME=<local chromium> SHOTS=<optional temp dir> node tests/title-mode-layout.mjs
import assert from 'node:assert/strict';
import { mkdirSync } from 'node:fs';
import { chromium } from 'playwright-core';
import { executablePath } from '../tools/browser.mjs';
const base = process.env.BASE ?? 'http://127.0.0.1:5297';
const browser = await chromium.launch({executablePath, args:['--use-gl=swiftshader','--enable-unsafe-swiftshader']});
try {
  for (const [tag, width, height, touch, dpr] of [
    ['user-wide',2048,1287,false,1], ['retina',1024,644,false,2], ['desktop',1280,800,false,1],
    ['portrait',390,844,true,2], ['small',320,568,true,2], ['landscape',844,390,true,2]
  ]) {
    const ctx = await browser.newContext({viewport:{width,height},deviceScaleFactor:dpr,hasTouch:touch,isMobile:touch});
    const page = await ctx.newPage();
    await page.goto(base);
    await page.locator('#screen .title-card').waitFor();
    await page.evaluate(() => document.fonts.ready);
    await page.waitForFunction(t => document.body.classList.contains('touch') === t,touch);
    await page.waitForFunction(()=>document.querySelector('#sys').inert);
    const probe = () => page.evaluate(() => {
      const card=document.querySelector('#screen .title-card'), rect=card.getBoundingClientRect();
      return { glyphs: document.fonts.check('12px Pixel'), labels:[...card.querySelectorAll('button')].map(el=>{
        const range=new Range();range.selectNodeContents(el);const lines=[...range.getClientRects()], b=el.getBoundingClientRect();
        return {name:el.textContent, lines:lines.length, inside:b.left>=rect.left&&b.right<=rect.right&&b.top>=rect.top&&b.bottom<=rect.bottom,
          visible:b.left>=0&&b.right<=innerWidth&&b.top>=0&&b.bottom<=innerHeight, width:b.width, height:b.height, text:lines.every(r=>r.left>=b.left-.1&&r.right<=b.right+.1)};
      }), docOverflow:document.documentElement.scrollWidth>innerWidth};
    });
    for(const language of ['hans','hant']){
      if(language==='hant') await page.click('#screen [data-go=script]');
      const {glyphs,labels,docOverflow}=await probe();
      assert.equal(glyphs,true);
      assert.equal(labels.length,7);
      for(const l of labels){
        assert.ok(l.inside && l.visible && l.lines===1 && l.text,tag+' '+JSON.stringify(l));
        if(touch) assert.ok(l.height>=43.9 && l.width>=43.9,tag+' touch target '+JSON.stringify(l));
      }
      assert.equal(docOverflow,false);
      assert.equal(labels.filter(l=>l.name==='模式').length,1);
      assert.equal(labels.some(l=>/战斗演出|戰鬥演出/.test(l.name)),false);
      if(process.env.SHOTS && language==='hans'){
        mkdirSync(process.env.SHOTS,{recursive:true});
        await page.screenshot({path:process.env.SHOTS+'/'+tag+'.png'});
      }
    }
    await page.getByRole('button',{name:'模式',exact:true}).click();
    const picker=page.getByRole('dialog',{name:'模式'});
    assert.equal(await picker.getByRole('button',{name:'正常模式',exact:true}).getAttribute('aria-pressed'),'true');
    if(process.env.SHOTS && tag==='user-wide')await page.screenshot({path:process.env.SHOTS+'/chooser.png'});
    await picker.getByRole('button',{name:'特殊模式',exact:true}).click();
    assert.equal(await picker.isVisible(),false);
    await page.getByRole('button',{name:'模式',exact:true}).click();
    assert.equal(await picker.getByRole('button',{name:'特殊模式',exact:true}).getAttribute('aria-pressed'),'true');
    await page.keyboard.press('Escape');
    assert.equal(await picker.isVisible(),false);
    assert.equal(await page.evaluate(()=>document.activeElement===document.querySelector('#screen [data-open-mode]')),true);
    console.log('✓', tag, width+'×'+height, '简繁单行、框内、显式选择与 Esc');
    await ctx.close();
  }
} finally { await browser.close(); }
