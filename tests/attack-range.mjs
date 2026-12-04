import assert from 'node:assert/strict';

export async function verifyAttackRange(page) {
  const checks = [];
  const clickCell = async (x, y) => {
    const point = await page.evaluate(async ([x, y]) => {
      const { scene } = window.__yjz;
      await scene.focus(x, y, true);
      const r = scene.game.canvas.getBoundingClientRect(), c = scene.cameras.main;
      return { x: r.left + ((x + .5) * 96 - c.scrollX) * r.width / c.width,
        y: r.top + ((y + .5) * 96 - c.scrollY) * r.height / c.height };
    }, [x, y]);
    await page.mouse.click(point.x, point.y);
  };
  const fixture = async (cls, moved = false) => page.evaluate(async ([cls, moved]) => {
    const { b, scene } = window.__yjz, saved = window.__rangeCheck;
    scene.onCancel(); scene.onCancel(); scene.onCancel();
    Object.assign(b, structuredClone(saved.b), { terrain: Array(b.w * b.h).fill(0), undo: null });
    const base = saved.b.units.find(u => u.on && u.mode === 7);
    b.units = [0, 15].map((slot, i) => ({ ...base, slot, cls, mode: i ? 2 : 7,
      x: 5 + (i ? (cls >= 3 && cls <= 5 ? 2 : 1) : 0), y: 5,
      on: true, confused: false, moved: i ? false : moved, acted: false, items: [] }));
    await scene.setBattle(b);
  }, [cls, moved]);
  const checkRange = async label => {
    const result = await page.evaluate(async () => {
      const { TB, rangeCells } = await import('/src/rules/core.ts');
      const { b, scene } = window.__yjz, u = b.units[0];
      const [cells, kind, extra] = window.__rangeCheck.last;
      const area = [...(kind === 'attack' ? cells : []), ...(extra?.kind === 'attack' ? extra.cells : [])];
      const keys = cells => [...new Set(cells.map(([x, y]) => `${x},${y}`))].sort();
      return { actual: keys(area), expected: keys(rangeCells(b, u.x, u.y, TB.range[u.cls])),
        painted: scene.marks.commandBuffer.length > 0 };
    });
    assert.deepEqual(result.actual, result.expected, `${label}必须包含完整射程和空格`);
    if (result.expected.length) assert.ok(result.painted, `${label}必须画出范围`);
  };
  await page.evaluate(() => {
    const { b, scene } = window.__yjz, cam = scene.cameras.main;
    window.__rangeCheck = { b: structuredClone(b), speed: scene.speed, mark: scene.mark,
      scroll: [cam.scrollX, cam.scrollY], last: null };
    scene.mark = function (...args) {
      window.__rangeCheck.last = args;
      return window.__rangeCheck.mark.apply(this, args);
    };
    scene.setAnimSpeed(0);
  });
  try {
    for (const [cls, label] of [[0, '短兵'], [3, '弓兵'], [4, '连弩'], [5, '发石车'], [17, '民众']]) {
      await fixture(cls);
      await clickCell(5, 5); await clickCell(5, 5);
      await page.waitForFunction(() => window.__yjz.mode === 'menu');
      await checkRange(`${label}指令菜单`);
      if (cls !== 17) {
        await page.click('#menu button:first-child');
        await page.waitForFunction(() => window.__yjz.mode === 'target');
        await checkRange(`${label}选择目标`);
        await clickCell(cls === 0 ? 4 : 3, 5);
        assert.equal(await page.evaluate(() => window.__yjz.mode), 'target', '射程内空格只提示，不能作为攻击目标');
        await page.keyboard.press('Escape');
        await checkRange(`${label}取消选目标`);
      }
      await page.keyboard.press('Escape');
      await clickCell(5, 6);
      await page.waitForFunction(() => window.__yjz.mode === 'menu');
      await checkRange(`${label}移动后`);
      await page.keyboard.press('Escape'); await page.keyboard.press('Escape');
      assert.equal(await page.evaluate(() => window.__yjz.scene.marks.commandBuffer.length), 0, '取消后清空范围');
      const enemy = await page.evaluate(() => window.__yjz.b.units[1]);
      await clickCell(enemy.x, enemy.y);
      const inspected = await page.evaluate(() => {
        const [cells, kind, extra] = window.__rangeCheck.last;
        return { kind, moves: cells.length, attacks: extra?.cells.length ?? 0 };
      });
      assert.equal(inspected.kind, 'move');
      assert.ok(inspected.moves > 0);
      assert.equal(inspected.attacks > 0, cls !== 17, `${label}敌军攻击覆盖`);
      checks.push(cls === 17 ? '民众：没有攻击射程' : `${label}：菜单、选目标、移动后、取消和敌军范围正确`);
    }
    await fixture(3, true);
    await clickCell(5, 5);
    await checkRange('已移动弓兵');
    await page.keyboard.press('Escape');
    await fixture(0);
    await page.evaluate(() => { window.__yjz.b.units[1].on = false; window.__yjz.scene.sync(); });
    await clickCell(5, 5); await clickCell(5, 5);
    await checkRange('没有敌人时');
    assert.equal(await page.evaluate(() => document.querySelector('#menu button').disabled), true);
    checks.push('已移动部队和没有敌人的情况也显示完整射程');
    return checks;
  } finally {
    await page.evaluate(async () => {
      const { b, scene } = window.__yjz, saved = window.__rangeCheck;
      scene.onCancel(); scene.onCancel(); scene.onCancel();
      scene.mark = saved.mark;
      Object.assign(b, saved.b);
      await scene.setBattle(b);
      scene.setAnimSpeed(saved.speed);
      scene.cameras.main.setScroll(...saved.scroll);
      delete window.__rangeCheck;
    });
  }
}
