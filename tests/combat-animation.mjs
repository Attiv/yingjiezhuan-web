// 开发服务器启动后运行：CHROME=/path/to/chrome node tests/combat-animation.mjs
import assert from 'node:assert/strict';
import { pathToFileURL } from 'node:url';

export async function verifyCombatAnimation(page) {
  return page.evaluate(async () => {
    const { scene } = window.__yjz;
    const styleButton = document.querySelector('#sys [data-open-mode]');
    if (!(styleButton instanceof HTMLButtonElement)) throw new Error('找不到系统菜单中的模式按钮');
    const setPresentation = presentation => {
      const choice = presentation === 'grid' ? 'special' : 'normal';
      b.combatMode = choice; // isolated scene fixture; the real menu updates the active battle
      const disabled = styleButton.disabled;
      styleButton.disabled = false;
      try {
        styleButton.click();
        document.querySelector(`#mode-picker [data-mode-choice=${choice}]`).click();
      } finally { styleButton.disabled = disabled; }
      scene.refreshBattleSprites();
    };
    const cam = scene.cameras.main;
    const saved = {
      b: scene.b,
      speed: scene.speed,
      presentation: window.__yjz.battlePresentation,
      storedPresentation: localStorage.getItem('yjz.battle-mode'),
      storedMode: localStorage.getItem('yjz.combat-mode'),
      follow: scene.isCameraFollowEnabled(),
      canPan: scene.canPan,
      scroll: [cam.scrollX, cam.scrollY],
    };
    const b = structuredClone(scene.b);
    b.units = [0, 15].map((slot, i) => ({ ...b.units[0], slot, x: 5 + i, y: 5, on: true }));
    const checks = [];
    try {
      setPresentation('cutin');
      scene.canPan = () => false;
      await scene.setBattle(b);
      scene.setAnimSpeed(0.15);
      for (const [attackerHp, defenderHp, damage, expected] of [
        [599, 600, 1, [1, 2]],
        [1199, 1200, 1, [2, 3]],
        [1799, 1800, 1, [3, 4]],
        [2399, 2400, 1, [4, 5]],
        [9999, 1, 1, [5, 1]],
      ]) {
        b.units[0].hp = attackerHp;
        b.units[1].hp = defenderHp;
        scene.sync();
        let impactCounts, impactCenter;
        const counts = () => {
          const box = scene.children.list.find(child => child.type === 'Container' && child.depth === 20);
          return box?.list.filter(child => child.type === 'Container').map(group => group.list.length) ?? [];
        };
        const animation = scene.play({ t: 'hit', a: 0, d: 15, dmg: damage, morale: 0, counter: false }, () => {
          impactCounts = counts();
          const box = scene.children.list.find(child => child.type === 'Container' && child.depth === 20);
          impactCenter = box.y + box.list[0].displayHeight / 2;
        });
        await Promise.resolve();
        const initialCounts = counts();
        await animation;
        if (impactCenter !== cam.height / 2) throw new Error('交战特写应在战场画面垂直居中');
        const check = (actual, moment) => {
          if (JSON.stringify(actual) !== JSON.stringify(expected)) throw new Error(
            `${attackerHp}/${defenderHp}兵${moment}应显示${expected}人，实际${JSON.stringify(actual)}`);
        };
        check(initialCounts, '交手前');
        check(impactCounts, '命中时');
        if (scene.children.list.some(child => child.type === 'Container' && child.depth === 20)) throw new Error('特写结束必须销毁双方队形');
        checks.push(`${attackerHp}/${defenderHp}兵显示${expected.join('/')}人，命中与击破不改变本次人数`);
      }
      scene.setAnimSpeed(0.35);
      for (const [cls, defenderCls, counter, label] of [
        [0, 0, false, '步兵'], [6, 0, false, '骑兵'], [0, 5, false, '迎战投石车'],
        [0, 0, true, '反击'], [3, 0, false, '弓兵'], [4, 0, false, '弩兵'], [5, 0, false, '投石车'],
      ]) {
        const [a, d] = counter ? [15, 0] : [0, 15];
        Object.assign(b.units.find(u => u.slot === a), { cls, hp: 2400 });
        Object.assign(b.units.find(u => u.slot === d), { cls: defenderCls, hp: 2400 });
        await scene.setBattle(b);
        const samples = [];
        const sample = () => {
          const box = scene.children.list.find(child => child.type === 'Container' && child.depth === 20);
          return box?.list.filter(child => child.type === 'Container').map(group => ({
            x: group.x, width: group.list[0].displayWidth, frame: Number(group.list[0].frame.name), anim: group.list[0].anims.currentAnim?.key,
          }));
        };
        const record = () => {
          const state = sample();
          if (!state) return;
          samples.push(state);
        };
        let impacts = 0, atImpact, closedAtEnd = false;
        scene.events.on('postupdate', record);
        try {
          await scene.play({ t: 'hit', a, d, dmg: 1, morale: 0, counter }, () => {
            impacts++;
            atImpact = sample();
          }, () => { closedAtEnd = !sample(); });
        } finally { scene.events.off('postupdate', record); }
        if (impacts !== 1 || !closedAtEnd) throw new Error(`${label}必须命中一次并在动画结束时清理特写`);
        const initialGap = samples[0][1].x - samples[0][0].x;
        const attackIndex = samples.findIndex(state => state[0].anim?.endsWith(':attack'));
        const attacks = samples.filter(state => state[0].anim?.endsWith(':attack'));
        if (attackIndex < 0) throw new Error(`${label}没有出手动画`);
        if (cls < 3 || cls > 5) {
          const attackerStartX = samples[0][0].x, defenderStartX = samples[0][1].x;
          if (!attacks.some(state => state[0].x > attackerStartX + 1))
            throw new Error(`${label}近战攻击方必须向前移动`);
          if (samples.some(state => state[1].x < defenderStartX - 1))
            throw new Error(`${label}受击方不能向前移动`);
          const hitGap = atImpact[1].x - atImpact[0].x;
          if (hitGap >= Math.min(...attacks[0].map(s => s.width)))
            throw new Error(`${label}必须在碰面位置命中`);
        } else if (Math.abs(atImpact[1].x - atImpact[0].x - initialGap) > 1 || samples.some(state => state.some(s => s.anim?.endsWith(':walk')))) {
          throw new Error(`${label}应保持射击距离`);
        }
        checks.push(`${label}：${cls >= 3 && cls <= 5 ? '保持距离射击' : '攻击方进身交锋'}，命中与清理正常`);
      }
      setPresentation('grid');
      b.units[0].cls = 0;
      b.units[1].cls = 0;
      await scene.setBattle(b);
      scene.setAnimSpeed(0.35);
      const clash = document.querySelector('#clash');
      const duel = document.querySelector('#duel');
      if (!(clash instanceof HTMLElement) || !(duel instanceof HTMLElement)) throw new Error('找不到战斗对阵层');
      for (const { a, d, counter, cls, label, key, direction = [1, 0], shot, defenderCls = 0 } of [
        { a: 0, d: 15, counter: false, cls: 0, label: '格子攻击' },
        { a: 0, d: 15, counter: false, cls: 3, label: '格子弓箭', direction: [2, 0], shot: 'arrow' },
        { a: 15, d: 0, counter: true, cls: 0, label: '格子反击' },
        { a: 15, d: 0, counter: true, cls: 4, label: '格子弩矢反击', direction: [2, 1], shot: 'bolt' },
        { a: 0, d: 15, counter: false, cls: 5, label: '格子投石车', direction: [0, 3], shot: 'stone' },
        { a: 0, d: 15, counter: false, cls: 3, defenderCls: 17, label: '弓兵对无受击图集的民众', direction: [2, 0], shot: 'arrow' },
        { a: 0, d: 15, counter: false, cls: 6, label: '关羽向下纵列交锋', key: 'guan_yu', direction: [0, 1] },
        { a: 15, d: 0, counter: true, cls: 7, label: '张飞骑兵横向反击', key: 'zhang_fei' },
        { a: 0, d: 15, counter: false, cls: 8, label: '吕布骑兵向上交锋', key: 'lu_bu', direction: [0, -1] },
      ]) {
        for (const [i, u] of b.units.entries()) Object.assign(u, {
          key: 'test-soldier', name: '士兵', cls: 0, x: 5 + i * direction[0], y: 5 + i * direction[1], facingLeft: i === 0,
        });
        const attacker = b.units.find(u => u.slot === a);
        Object.assign(attacker, { cls, key: key ?? 'test-soldier' });
        const defender = b.units.find(u => u.slot === d);
        defender.cls = defenderCls;
        const hpBefore = defender.hp;
        defender.hp -= 1;
        await scene.setBattle(b);
        scene.hp.set(d, hpBefore);
        const token = slot => scene.tokens.get(slot);
        const tokenState = s => ({ x: s.x, y: s.y, texture: s.texture.key, frame: s.frame.name,
          flipX: s.flipX, depth: s.depth, visible: s.visible, scaleX: s.scaleX, scaleY: s.scaleY, angle: s.angle });
        const start = [token(a).x, token(d).x];
        const dy = token(d).y - token(a).y, dx = token(d).x - token(a).x;
        const attSpec = scene.gridActorOf(attacker, defender);
        const defSpec = scene.gridActorOf(defender, attacker);
        if (key && token(a).texture.key !== `actor:${attSpec.sheet}`) throw new Error(`${label}待机还在用通用骑兵`);
        const flight = () => scene.children.list.find(child => child.name?.startsWith('grid-flight:'));
        const ballistics = [];
        let hitFlight, hitAnchor, hitFlash = false, prematureDamage = false;
        const actor = slot => scene.children.list.find(child => child.name === `grid-actor:${slot}`);
        const sample = slot => {
          const s = actor(slot);
          return s && { x: s.x, y: s.y, width: s.displayWidth, height: s.displayHeight,
            texture: s.texture.key, frame: Number(s.frame.name), index: s.anims.currentFrame?.index,
            anim: s.anims.currentAnim?.key, flipX: s.flipX };
        };
        let impacts = 0, visibleOverlay = false, visibleToken = false, atImpact, hiddenTokens, endState;
        const samples = [];
        const record = () => {
          const state = [sample(a), sample(d)];
          if (!impacts && scene.hpOf(d) !== hpBefore) prematureDamage = true;
          const f = flight();
          if (f?.visible) ballistics.push([f.name, f.x, f.y]);
          hitFlash ||= scene.children.list.some(obj => /^grid-contact:(slash|arrow|stone)$/.test(obj.name));
          if (state.every(Boolean)) {
            samples.push(state);
            hiddenTokens ??= [token(a), token(d)].map(s => ({ ...tokenState(s), visible: true }));
            visibleToken ||= token(a).visible || token(d).visible;
          }
          visibleOverlay ||= !clash.hidden || !duel.hidden || scene.children.list.some(child => child.type === 'Container' && child.depth === 20);
        };
        const originalPlay = scene.play;
        scene.play = function (ev, onImpact, onActionEnd) {
          return originalPlay.call(this, ev, () => {
            if (ev.t === 'hit') {
              const f = flight();
              hitFlight = f?.visible && [f.x, f.y];
              const fx = scene.children.list.find(obj => /^grid-contact:(arrow|stone)$/.test(obj.name));
              hitAnchor = fx && [fx.x, fx.y];
              impacts++; atImpact = [sample(a), sample(d)];
            }
            onImpact?.();
          }, () => {
            endState = [tokenState(token(a)), tokenState(token(d))];
            if (actor(a) || actor(d)) throw new Error(`${label}结束回调前必须清理格子演员`);
            onActionEnd?.();
          });
        };
        scene.events.on('postupdate', record);
        let playback;
        try {
          playback = window.__yjz.present([{ t: 'hit', a, d, dmg: 1, morale: 0, counter }]);
          visibleOverlay ||= !clash.hidden || !duel.hidden || scene.children.list.some(child => child.type === 'Container' && child.depth === 20);
          await playback;
        } finally {
          scene.events.off('postupdate', record);
          scene.play = originalPlay;
        }
        if (impacts !== 1 || scene.hpOf(d) !== hpBefore - 1) throw new Error(`${label}必须只命中一次并扣除对应兵力`);
        if (visibleOverlay || scene.children.list.some(child => child.type === 'Container' && child.depth === 20)) throw new Error(`${label}不能显示特写`);
        if (prematureDamage) throw new Error(`${label}伤害显示早于命中帧`);
        if (shot) {
          if (ballistics.length < 2 || !ballistics.every(([name]) => name === 'grid-flight:' + shot)
              || new Set(ballistics.map(p => p.slice(1).join('/'))).size < 2 || !hitFlight
              || !hitAnchor || Math.hypot(hitFlight[0] - hitAnchor[0], hitFlight[1] - hitAnchor[1]) > .01
              || Math.hypot(hitAnchor[0] - token(d).x, hitAnchor[1] - token(d).y) > 60)
            throw new Error(`${label}弹道须在同帧落到守方轮廓，与局部接触效果重合`);
        } else if (ballistics.length) throw new Error(`${label}近战不应发射弹道`);
        if (flight()) throw new Error(`${label}残留弹道`);
        const attacks = samples.filter(([s]) => s.anim === `${scene.actorAnim(attSpec)}:attack`);
        if (new Set(attacks.map(([s]) => s.frame)).size < 2 || attacks.some(([s]) => !attSpec.anims.attack.frames.includes(s.frame)))
          throw new Error(`${label}必须播放已登记图集的实际攻击帧`);
        if (defSpec) {
          if (!samples.some(([, s]) => s.anim === `${scene.actorAnim(defSpec)}:hurt` && defSpec.anims.hurt.frames.includes(s.frame)))
            throw new Error(`${label}必须播放守方实际受击帧`);
        } else if (!samples.every(([, s]) => s.texture === token(d).texture.key)
            || !hitFlash)
          throw new Error(`${label}无图守方应保留自己的棋子并作受击反馈`);
        const impactIndex = attSpec.anims.attack.impact ?? attSpec.anims.attack.frames.length - 1;
        if (atImpact?.[0]?.frame !== attSpec.anims.attack.frames[impactIndex] || (defSpec && atImpact?.[1]?.anim !== `${scene.actorAnim(defSpec)}:hurt`))
          throw new Error(`${label}命中必须与攻击 impact 帧和守方受击同步`);
        if (samples.some(state => state.some((s, i) => {
          const idle = token(i ? d : a);
          return Math.max(s.width, s.height) > 96 * 1.2 * 1.45 + .01 ||
            (s.texture === idle.texture.key && (Math.abs(s.width - idle.displayWidth) > .01
              || Math.abs(s.height - idle.displayHeight) > .01));
        }))) throw new Error(`${label}演员须保持地图棋子校准后的比例与上限`);
        const face = (x, y) => x && Math.abs(x) >= Math.abs(y) ? (x < 0 ? 1 : 2) : y < 0 ? 3 : 0;
        if (attSpec.localUrl ? (atImpact[0].flipX || Math.floor(atImpact[0].frame / 8) !== face(dx,dy))
          : atImpact[0].flipX !== (dx ? dx < 0 : attacker.facingLeft)) throw new Error(`${label}攻击者没面向对手`);
        if (defSpec?.localUrl ? (atImpact[1].flipX || Math.floor(atImpact[1].frame / 8) !== face(-dx,-dy))
          : atImpact[1].flipX !== (dx ? dx > 0 : defender.facingLeft)) throw new Error(`${label}防守者没面向对手`);
        if (samples.some(state => state.some((s, i) => Math.hypot(s.x - start[i], s.y - token(i ? d : a).y) > .01)))
          throw new Error(`${label}攻守双方的逐帧坐标必须严格留在原格`);
        if (visibleToken || JSON.stringify(endState) !== JSON.stringify(hiddenTokens)) throw new Error(`${label}演出时应隐藏地图棋子，结束恢复位置、贴图帧、朝向、深度和尺寸`);
        if (Math.abs(token(a).x - start[0]) > 0.1 || Math.abs(token(d).x - start[1]) > 0.1 || actor(a) || actor(d)) throw new Error(`${label}结束后必须回到原格并清理演员`);
        checks.push(`${label}：${defSpec ? '实际攻击/受击帧' : '攻击帧及缺图棋子的原格命中反馈'}、impact 同步、原格站定、单格尺寸与完整复位正常`);
      }
      checks.push('格子模式：present 攻击、远程攻击与两种反击均绕过 DOM 对阵层');
      {
        const initial = b.units.slice();
        const { physicalAttack } = await import('/src/rules/combat.ts');
        const fresh = (index,slot,x,y,learnedSkills) => ({ ...initial[index], slot, x, y, cls:0, hp:1800,
          str:50,lead:50,level:5,mode:slot>=15?1:7,key:'test-soldier',name:'士兵',on:true,acted:false,moved:false,
          confused:false,trainerCopy:true,learnedSkills });
        const a = fresh(0,0,6,6,['double','sure-hit']);
        const d = fresh(1,15,7,6,['counter-double','sure-hit']);
        const helper = fresh(0,1,7,7,['assist','sure-hit']);
        b.units = [a,d,helper];
        await scene.setBattle(b);
        scene.setAnimSpeed(.40);
        const positions = new Map(b.units.map(u=>[u.slot,[scene.tokens.get(u.slot).x,scene.tokens.get(u.slot).y]]));
        const before = new Map(b.units.map(u=>[u.slot,u.hp]));
        const events = physicalAttack(b,a,d);
        const hits = events.filter(ev => ev.t === 'hit');
        const skills = events.filter(ev => ev.t === 'skill').map(ev=>ev.skill);
        if (hits.length !== 5 || !['double','counter-double','assist'].every(id=>skills.includes(id)))
          throw new Error('Fixture must use real double, counter-double and assist rules');
        let frameMovement=false, seenActors=0, actualImpacts=0;
        const record = () => {
          for (const [slot,xy] of positions) {
            const actor=scene.children.getByName('grid-actor:'+slot);
            const base=scene.tokens.get(slot);
            if(actor) seenActors++;
            if ([base,actor].filter(Boolean).some(obj => obj.x !== xy[0] || obj.y !== xy[1])) frameMovement=true;
          }
        };
        scene.events.on('postupdate',record);
        try {
          for (const ev of events) await scene.play(ev, () => actualImpacts++);
          const registered = scene.gridActorOf(a,d);
          const texture = scene.ready.get(registered);
          scene.ready.delete(registered);
          try {
            await scene.play({ t:'hit',a:a.slot,d:d.slot,dmg:19,morale:0,counter:false }, () => actualImpacts++);
            await scene.play({ t:'block',a:d.slot,d:a.slot,counter:true }, () => actualImpacts++);
          } finally { scene.ready.set(registered,texture); }
          if (frameMovement || !seenActors || actualImpacts !== hits.length + 2 ||
              scene.hpOf(d.slot) !== before.get(d.slot) - hits.filter(ev=>ev.d===d.slot).reduce((n,ev)=>n+ev.dmg,0) - 19 ||
              scene.hpOf(a.slot) !== before.get(a.slot) - hits.filter(ev=>ev.d===a.slot).reduce((n,ev)=>n+ev.dmg,0))
            throw new Error('Combo, blocked hit or missing-art fallback displaced the unit or changed impact count');
        } finally {
          scene.events.off('postupdate',record);
          b.units = initial;
          await scene.setBattle(b);
        }
        checks.push('实际连击/反击连击/协击、格挡及缺图回退：每帧都站在原格，结算只在命中');
      }
      for (const mode of ['cutin', 'grid']) {
        setPresentation(mode);
        scene.setAnimSpeed(0);
        const tokens = [scene.tokens.get(0), scene.tokens.get(15)];
        const before = tokens.map(s => [s.x, s.y, s.texture.key, s.frame.name, s.flipX, s.depth, s.visible]);
        let impacts = 0;
        await scene.play({ t: 'hit', a: 0, d: 15, dmg: 1, morale: 0, counter: true }, () => { impacts++; });
        if (impacts !== 1 || scene.children.list.some(child => child.name?.startsWith('grid-actor:') || (child.type === 'Container' && child.depth === 20)))
          throw new Error(`${mode}减少动态效果时必须跳过演员并且只结算一次命中`);
        const after = tokens.map(s => [s.x, s.y, s.texture.key, s.frame.name, s.flipX, s.depth, s.visible]);
        if (JSON.stringify(before) !== JSON.stringify(after)) throw new Error(`${mode}减少动态效果时棋子必须保持原状态`);
        checks.push(`${mode}减少动态效果：跳过演员，命中一次并保留棋子状态`);
      }
      return checks;
    } finally {
      scene.setAnimSpeed(saved.speed);
      setPresentation(saved.presentation);
      if (saved.storedMode === null) localStorage.removeItem('yjz.combat-mode');
      else localStorage.setItem('yjz.combat-mode', saved.storedMode);
      if (saved.storedPresentation === null) localStorage.removeItem('yjz.battle-mode');
      else localStorage.setItem('yjz.battle-mode', saved.storedPresentation);
      scene.setCameraFollow(saved.follow);
      scene.canPan = saved.canPan;
      await scene.setBattle(saved.b);
      cam.setScroll(...saved.scroll);
    }
  });
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const { open } = await import('../tools/browser.mjs');
  const { browser, page, errors } = await open(process.env.BASE ?? 'http://127.0.0.1:5273/?fast');
  try {
    await page.waitForFunction(() => window.__yjz?.scene?.tokens?.size > 0);
    for (const check of await verifyCombatAnimation(page)) console.log('✓', check);
    assert.deepEqual(errors, []);
  } finally { await browser.close(); }
}
