// BASE=http://127.0.0.1:5584 CHROME=/path/to/chrome node tests/battle-contact.mjs
import assert from 'node:assert/strict';
import { writeFileSync } from 'node:fs';
import { open } from '../tools/browser.mjs';

const { browser, page, errors } = await open((process.env.BASE ?? 'http://127.0.0.1:5584') + '/?fast&seed=607');
try {
  await page.waitForFunction(() => window.__yjz?.scene?.tokens?.size > 0);
  await page.click('#screen [data-open-mode]');
  await page.click('#mode-picker [data-mode-choice="special"]');
  await page.waitForFunction(() => window.__yjz.sfxDiagnostics().contactReady.length === 4);
  const result = await page.evaluate(async capture => {
    const { scene, sfx, sfxDiagnostics } = window.__yjz;
    const { sfxEnabled } = window.__yjz;
    const { battleUnitCalibration } = await import('/src/battle-display.ts');
    const b = structuredClone(scene.b);
    scene.canPan = () => false;
    scene.setAnimSpeed(0);
    const fixture = (slot, key, cls, x, y) => ({
      ...b.units[0], slot, key, name: key === 'li_ming' ? '李明' : key, cls, x, y, mode: 7,
      on: true, acted: false, moved: false, hp: 720, facingLeft: false, confused: false,
    });
    b.units = [fixture(0, 'liu_bei', 0, 6, 5), fixture(1, 'guard', 0, 6, 6), fixture(2, 'supply', 18, 6, 7),
      fixture(3, 'guard', 0, 9, 5), fixture(4, 'li_ming', 13, 10, 5), fixture(5, 'liu_bei', 0, 9, 8)];
    b.combatMode = 'special';
    await scene.setBattle(b);
    const cam = scene.cameras.main;
    const draw = () => new Promise(resolve => scene.game.events.once('postrender', resolve));
    await scene.focus(8, 6, true);
    const shots = {};
    const snap = async key => {
      if (!capture) return;
      await draw();
      shots[key] = await new Promise(resolve => scene.game.renderer.snapshotArea(
        Math.round(5 * 96 - cam.worldView.x), Math.round(4 * 96 - cam.worldView.y), 672, 500, im => resolve(im.src)));
    };
    const cv = document.createElement('canvas');
    const ctx = cv.getContext('2d', { willReadFrequently: true });
    // Actual texture pixels + Phaser transform, independent of the layout implementation.
    const bounds = s => {
      const f = s.frame;
      cv.width = f.cutWidth; cv.height = f.cutHeight;
      ctx.drawImage(f.source.image, f.cutX, f.cutY, cv.width, cv.height, 0, 0, cv.width, cv.height);
      const data = ctx.getImageData(0, 0, cv.width, cv.height).data;
      let l = Infinity, t = Infinity, r = -Infinity, b = -Infinity;
      const matrix = s.getWorldTransformMatrix();
      for (let i = 3; i < data.length; i += 4) {
        if (data[i] < 128) continue;
        const x = ((i >> 2) % cv.width) - s.displayOriginX;
        const y = Math.floor((i >> 2) / cv.width) - s.displayOriginY;
        for (const pos of [matrix.transformPoint(x,y), matrix.transformPoint(x+1,y),
          matrix.transformPoint(x,y+1), matrix.transformPoint(x+1,y+1)]) {
          l = Math.min(l, pos.x); r = Math.max(r, pos.x); t = Math.min(t, pos.y); b = Math.max(b, pos.y);
        }
      }
      return {l,t,r,b};
    };
    const clearance = (a, b) => Math.max(a.l - b.r, b.l - a.r, a.t - b.b, b.t - a.b);
    const minimum = (a, b, self = true) => Math.floor(Math.min(...a.flatMap((x,i) =>
      b.flatMap((y,j) => self && i === j ? [] : [clearance(x,y)]))));
    const measure = () => {
      const bodies = b.units.map(u => bounds(scene.tokens.get(u.slot)));
      const bars = [];
      const commands = scene.children.getByName('board-officer-marks').commandBuffer;
      for (let k = 0; k < commands.length; k += 8) if (commands[k+1] === 0x0b1525) {
        const [l,t,w,h] = commands.slice(k+4,k+8); bars.push({l,t,r:l+w,b:t+h});
      }
      return { bodies, bars };
    };
    const gaps = (bodies, bars, placement) => ({
      avatars: minimum(bodies,bodies), health: minimum(bars,bars), barToBody: minimum(bars,bodies,false),
      atCorrectSide: bars.every((bar,i) => placement === 'above' ? bar.b < bodies[i].t : bar.t > bodies[i].b),
    });
    const layout = [];
    for (const placement of ['above', 'below']) for (const size of [1, 1.2, 1.35]) {
      scene.setBattleHpPlacement(placement);
      scene.setBattleUnitSize(size);
      for (const stride of [false, true]) {
        for (const u of b.units) scene.paintToken(scene.tokens.get(u.slot), u, false, stride);
        scene.drawOfficerMarks();
        const { bodies, bars } = measure();
        const isolated = scene.tokens.get(5);
        layout.push({placement, size, stride, count: bars.length,
          ...gaps(bodies,bars,placement), isolated: isolated.scaleX / battleUnitCalibration(isolated.texture.key) });
        if (placement === 'above' && size === 1.2 && !stride) await snap('formation');
      }
    }
    scene.setBattleUnitSize(1.2);
    scene.setBattleHpPlacement('above');
    // Probe the actual AudioBuffer handed to Web Audio, not just requested sound keys.
    const checks = [], playing = [];
    const startSource = AudioBufferSourceNode.prototype.start;
    AudioBufferSourceNode.prototype.start = function(...args) {
      const pcm = this.buffer.getChannelData(0), n = Math.floor(this.buffer.sampleRate * .05);
      let power = 0;
      for (let i = 0; i < n; i++) power += pcm[i] * pcm[i];
      playing.push({ ms: Math.round(this.buffer.duration * 1000), rms: Math.sqrt(power / n) });
      return startSource.apply(this,args);
    };
    for (const [cls, type, enabled, speed, rate, kind] of [
      [0,'hit',true,1,1,'slash'], [0,'hit',true,1,2,'slash'],
      [3,'hit',true,1,2,'arrow'], [5,'hit',true,1,2,'stone'],
      [0,'block',true,1,1,'block'], [0,'hit',false,1,2,'slash'], [0,'hit',true,0,1,'slash']]) {
      const a = b.units[3], d = b.units[4];
      a.cls = cls;
      scene.sync(); scene.setAnimSpeed(speed); scene.setBattleAttackRate(rate);
      if (enabled !== sfxEnabled()) document.querySelector('#sys [data-sfx]').click();
      if (enabled !== sfxEnabled()) throw Error('SFX setting did not switch');
      playing.length = 0;
      const start = sfx().length, before = scene.hpOf(d.slot);
      let n = 0, impactFx = false, inPlace = true, syncDmg = false, caption = false, cleanTint = true;
      let firstTint, motion = new Set(), syncedSound;
      let shot;
      const sample = () => {
        for (const u of [a,d]) {
          const actor = scene.children.getByName('grid-actor:' + u.slot);
          if (actor && (actor.x !== (u.x+.5)*96 || actor.y !== (u.y+.5)*96)) inPlace = false;
        }
        if (scene.children.getByName('grid-contact:' + kind)) impactFx = true;
        const defender = scene.children.getByName('grid-actor:'+d.slot);
        if (defender) {
          firstTint ??= defender.tintMode + ':' + defender.tintTopLeft;
          cleanTint &&= firstTint === defender.tintMode + ':' + defender.tintTopLeft;
          if (n) motion.add(defender.angle.toFixed(2));
        }
      };
      scene.events.on('postupdate',sample);
      await scene.play({ t:type, a:a.slot,d:d.slot,counter:false,dmg:75,morale:0 },() => {
        n++;
        syncedSound = playing.length === (enabled ? 1 : 0);
        syncDmg = scene.hpOf(d.slot) === before - (type === 'hit' ? 75 : 0);
        caption = !!scene.children.getByName('grid-contact:caption');
        if (enabled && speed) shot = snap(cls === 3 ? 'ranged' : cls === 5 ? 'stone' : type);
      });
      scene.events.off('postupdate',sample);
      await shot;
      checks.push({cls,type,kind,enabled,speed,rate,n,inPlace,syncDmg,syncedSound,impactFx,caption,sounds:sfx().slice(start), pcm:[...playing],
        cleanTint, recoilPhases:motion.size, meterStable: scene.gridStanding.size === 0,
        leaked: scene.children.list.some(o => /^grid-(contact|actor|flight):/.test(o.name))});
    }
    AudioBufferSourceNode.prototype.start = startSource;
    // 5×4 packed board: all 19 classes plus the broad tiger silhouette. Exercise each wall of
    // the map where the frame used to push the HP bars into the sprites, also tilted and facing up.
    const crowd = [];
    scene.setAnimSpeed(0);
    scene.setBattleUnitSize(1.35);
    for (const corner of ['top-left','bottom-right']) {
      const far = corner === 'bottom-right';
      b.units = Array.from({length:20}, (_,i) => ({
        ...fixture(i, i===19 ? 'li_ming' : 'dummy-'+i, i===19 ? 13 : i,
          far ? b.w-1-i%5 : i%5, far ? b.h-1-Math.floor(i/5) : Math.floor(i/5)),
        confused: i%2 === 0, mode: i<10 ? 7 : i<15 ? 3 : 1,
      }));
      await scene.setBattle(b);
      cam.setScroll(far ? b.w*96-scene.game.canvas.width : 0, far ? b.h*96-scene.game.canvas.height : 0);
      for (const placement of ['above','below']) for (const facing of [0,1,2,3]) {
        scene.setBattleHpPlacement(placement);
        for (const u of b.units) scene.mapPoses.set(u.slot,{x:u.x,y:u.y,pose:(u.slot+facing)%4});
        scene.sync();
        const { bodies, bars } = measure();
        crowd.push({ corner, placement, facing, count:bars.length, ...gaps(bodies,bars,placement) });
      }
    }
    return { layout, crowd, checks, shots, sfxErrors:sfxDiagnostics().errors };
  }, !!process.env.SHOTS);
  for (const [key,src] of Object.entries(result.shots)) {
    writeFileSync(process.env.SHOTS + '/' + key + '.png', Buffer.from(src.split(',')[1], 'base64'));
  }
  const gaps = Object.fromEntries(['avatars','health','barToBody'].map(k => [k,Math.min(...result.layout.map(row=>row[k]))]));
  console.log('Minimum gap in canvas px',gaps);
  console.log('Contacts',JSON.stringify(result.checks));
  assert.equal(result.crowd.length, 16);
  for (const c of result.crowd) {
    assert.ok(c.count === 20 && c.atCorrectSide && c.avatars >= 3 && c.health >= 3 && c.barToBody >= 1, JSON.stringify(c));
  }
  for (const c of result.layout) {
    assert.ok(c.count === 6 && c.atCorrectSide && c.avatars >= 3 && c.health >= 3 && c.barToBody >= 1, JSON.stringify(c));
    assert.ok(Math.abs(c.isolated - c.size) < .0001);
  }
  for (const c of result.checks) {
    assert.ok(c.inPlace && c.n === 1 && c.syncDmg && c.syncedSound && !c.leaked && c.impactFx === !!c.speed, JSON.stringify(c));
    assert.equal(c.caption, !!c.speed);
    assert.ok(c.cleanTint && c.meterStable && (c.speed ? c.recoilPhases > 2 : c.recoilPhases === 0), JSON.stringify(c));
    assert.equal(c.sounds.length, c.enabled ? 1 : 0);
    assert.equal(c.pcm.length, c.enabled ? 1 : 0);
    if (c.enabled) {
      assert.equal(c.pcm[0].ms, {slash:144, arrow:112, stone:184, block:124}[c.kind]);
      assert.ok(c.pcm[0].rms > .04, JSON.stringify(c));
    }
  }
  assert.deepEqual(result.checks[0].pcm, result.checks[1].pcm, '1× 与 2× 应使用同一波形');
  assert.deepEqual(result.sfxErrors, []);
  assert.deepEqual(errors, []);
} finally { await browser.close(); }
