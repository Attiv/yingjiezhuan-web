// BASE=http://127.0.0.1:5273 node tests/battle-next-unit.mjs
import assert from 'node:assert/strict';
import { open } from '../tools/browser.mjs';
import { boardPoint } from './board-point.mjs';

const base = process.env.BASE ?? 'http://127.0.0.1:5273';
const { browser, page, errors } = await open(`${base}/?fast&seed=3`);

async function enterBattle(p) {
  await p.click('[data-go="start"]');
  await p.waitForSelector('.room-controls');
  await p.click('.actor[data-who="374"]');
  await p.click('[data-go="camp-go"]');
  await p.waitForSelector('.room-controls');
  await p.click('.actor[data-who="1"]');
  await p.click('#talk .ask button:first-child');
  await p.click('[data-go="deploy"]');
  await p.waitForSelector('[data-go="battle"]');
  await p.click('[data-go="auto"]');
  await p.click('[data-go="battle"]');
  await p.waitForFunction(() => window.__yjz?.mode === 'idle' && document.querySelector('#screen')?.hidden);
}

async function readyUnits(p) {
  return p.evaluate(async () => {
    const { canCommand } = await import('/src/rules/turn.ts');
    const { convert } = await import('/src/zh.ts');
    const { b } = window.__yjz;
    return b.units.filter(u => canCommand(b, u)).map(({ slot, name, x, y }) => ({ slot, name: convert(name), x, y }));
  });
}

async function checkCount(p, count, disabled = false) {
  const label = count ? `定位并选择下一支可行动部队，剩余 ${count} 支` : '当前没有可行动部队';
  assert.equal(await p.locator('#turn-count').innerText(), String(count));
  assert.ok(await p.getByRole('button', { name: label, exact: true }).isVisible(), `读屏名称应为「${label}」`);
  assert.equal(await p.locator('#turn-next').isDisabled(), disabled);
}

async function verifyNavigation(p, touch = false) {
  const expected = await readyUnits(p);
  assert.ok(expected.length >= 2, '局面至少有两支可以下令的队伍');
  await checkCount(p, expected.length);
  const startingBattle = await p.evaluate(() => JSON.stringify(window.__yjz.b));
  const button = p.locator('#turn-next');
  for (let i = 0; i <= expected.length * 2; i++) {
    if (touch) await button.tap();
    else if (i === 0) await button.press('Enter');
    else await button.click();
    assert.equal(await p.evaluate(() => window.__yjz.mode), 'unit');
    assert.equal(await p.locator('#unit h2').textContent(), expected[i % expected.length].name, `第 ${i + 1} 次按顺序选择，队尾可回绕`);
  }
  await checkCount(p, expected.length);
  assert.equal(await p.evaluate(() => JSON.stringify(window.__yjz.b)), startingBattle, '纯选人不改写战斗状态或存档数据');
  const layout = await button.evaluate(async next => {
    await document.fonts.ready;
    const status = document.querySelector('#turn-status');
    const turn = document.querySelector('#turn');
    const round = status.querySelector('b');
    const count = next.querySelector('#turn-count');
    const original = [round.textContent, count.textContent];
    const fits = () => {
      const box = next.getBoundingClientRect();
      return status.getBoundingClientRect().right <= box.left && box.right <= turn.getBoundingClientRect().right + .5
        && next.scrollWidth <= next.clientWidth;
    };
    const normal = fits();
    try {
      round.textContent = '第28回合';
      count.textContent = '15';
      return { normal, doubleDigits: fits() };
    } finally {
      [round.textContent, count.textContent] = original;
    }
  });
  assert.deepEqual(layout, { normal: true, doubleDigits: true }, '回合栏在单、双位数下均无重叠和溢出');
  if (touch) {
    const rect = await button.boundingBox();
    assert.ok(rect.width >= 43.5 && rect.height >= 43.5, `触控目标达到 44px：${JSON.stringify(rect)}`);
    const singleLine = await p.locator('#touch-rotate').evaluate(el => {
      const text = document.createRange();
      text.selectNodeContents(el);
      return text.getClientRects().length === 1 && el.scrollWidth <= el.clientWidth;
    });
    assert.ok(singleLine, '旋转按钮文字应完整显示在一行');
  }
  return expected;
}

async function verifyOrders(p, units) {
  const clickCell = async ({ x, y }) => {
    const point = await boardPoint(p, x, y);
    await p.mouse.click(point.x, point.y);
    await p.waitForFunction(() => window.__yjz.mode === 'menu');
  };
  const start = units[0];
  const target = await p.evaluate(async slot => {
    const { canStop, reachField } = await import('/src/rules/move.ts');
    const { b } = window.__yjz;
    const u = b.units.find(v => v.slot === slot);
    const field = reachField(b, u);
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const x = u.x + dx, y = u.y + dy;
      if (canStop(b, u, field, x, y)) return { x, y };
    }
  }, start.slot);
  assert.ok(target, '开局第一支队伍附近有可移动的空格');
  await clickCell(target);
  assert.equal(await p.evaluate(() => window.__yjz.b.undo?.slot), start.slot);
  await checkCount(p, units.length, true);
  await p.keyboard.press('n');
  assert.equal(await p.evaluate(() => window.__yjz.mode), 'menu', '待确认的移动期间快捷键不切人');
  await p.keyboard.press('Escape');
  assert.deepEqual(await readyUnits(p), units, '撤销后坐标和队列恢复');
  await checkCount(p, units.length);

  for (const [i, u] of units.entries()) {
    assert.equal(await p.locator('#unit h2').innerText(), u.name);
    await clickCell(u);
    await checkCount(p, units.length - i, true);
    await p.getByRole('menuitem', { name: '待命' }).click();
    const left = units.length - i - 1;
    if (!left) break;
    await p.waitForFunction(() => window.__yjz.mode === 'idle');
    await checkCount(p, left);
    const point = await boardPoint(p, u.x, u.y);
    await p.mouse.move(point.x, point.y);
    await p.keyboard.press('n');
    const cursor = await p.evaluate(async () => {
      await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
      return window.__yjz.scene.hoverCell;
    });
    const next = units[i + 1];
    assert.equal(cursor, `${next.x},${next.y}`, '鼠标留在原格时金框仍应跟随键盘选人');
    assert.equal(await p.locator('#unit h2').innerText(), next.name);
    if (left === 1) {
      await p.mouse.move(point.x + 1, point.y);
      assert.equal(await p.evaluate(() => window.__yjz.scene.hoverCell), `${u.x},${u.y}`, '移动鼠标后恢复悬停');
      await p.click('#turn-next');
    }
  }
  await p.waitForSelector('#talk .ask');
  await checkCount(p, 0, true);
  await p.keyboard.press('n');
  assert.ok(await p.locator('#talk .ask').isVisible(), '全员行动完毕时保留结束回合确认');
  await p.click('#talk .ask button:first-child');
  await p.waitForFunction(() => window.__yjz.mode === 'idle' && window.__yjz.b.round === 2);
  const ready = await readyUnits(p);
  await checkCount(p, ready.length);
  await p.keyboard.press('n');
  assert.equal(await p.locator('#unit h2').innerText(), ready[0].name, '下一回合从首支可行动部队开始');
}

async function verifyReport(p, touch = false) {
  const opener = touch ? '#touch-log' : '#report-open';
  const activate = selector => touch ? p.tap(selector) : p.click(selector);
  const snapshot = () => p.evaluate(() => JSON.stringify([window.__yjz.b, window.__yjz.mode, document.querySelector('#unit h2')?.textContent]));
  const before = await snapshot();
  await activate(opener);
  const dialog = p.locator('#battle-report[open]');
  await dialog.waitFor();
  assert.ok(await dialog.evaluate(el => el.contains(document.activeElement)), '战报接管焦点');
  if (!touch) {
    await p.selectOption('#report-round', '1');
    await p.check('#report-key');
    assert.deepEqual(await p.locator('#report-lines h3').allTextContents(), ['第 1 回合']);
    assert.match(await p.locator('#report-lines').innerText(), /第1回合 · 敌军造成兵力损失 \d+/);
    assert.equal(await p.locator('#report-lines p:not(:has(strong))').count(), 0, '只看要事隐藏普通记录');
  }
  for (const label of ['二倍速', '瞬时', '跟随移动速度']) {
    await activate('#enemy-speed');
    assert.equal(await p.textContent('#enemy-speed'), `敌军演出 · ${label}`);
    assert.equal(await p.evaluate(() => localStorage.getItem('yjz.enemy-speed')), label);
  }
  if (process.env.SHOTS) await p.screenshot({ path: `${process.env.SHOTS}/report-${p.viewportSize().width}.png` });
  const issues = await dialog.evaluate((el, touch) => {
    const controls = [...el.querySelectorAll('button, select, label')];
    return [el, el.querySelector('#report-lines'), ...controls].filter(node => {
      const box = node.getBoundingClientRect();
      return box.left < 0 || box.right > innerWidth || box.top < 0 || box.bottom > innerHeight ||
        node.scrollWidth > node.clientWidth + 1 || (touch && controls.includes(node) && Math.min(box.width, box.height) < 43.5);
    }).map(node => node.id || node.tagName);
  }, touch);
  assert.deepEqual(issues, [], '战报不越界，触控目标至少 44px');
  await activate('#battle-report form button');
  assert.ok(await p.locator(opener).evaluate(el => el === document.activeElement), '关闭战报恢复入口焦点');
  assert.equal(await snapshot(), before, '筛选和调速保留战况及选人状态');
}

try {
  await enterBattle(page);
  const units = await verifyNavigation(page);
  await verifyOrders(page, units);
  await verifyReport(page);
  console.log('✓ 实战移动、撤销、待命、读屏计数、金框、结束确认和次回合选人');
  for (const [width, height] of [[844, 390], [390, 744]]) {
    const mobile = await browser.newPage({ viewport: { width, height }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 });
    mobile.on('pageerror', error => errors.push(String(error)));
    mobile.on('console', message => message.type() === 'error' && errors.push(message.text()));
    await mobile.goto(`${base}/?fast&seed=3`);
    await enterBattle(mobile);
    await verifyNavigation(mobile, true);
    await verifyReport(mobile, true);
    await mobile.close();
  }
  assert.deepEqual(errors, []);
  console.log('✓ 战报回合与要事筛选、敌军调速、焦点恢复和触控布局');
  console.log('✓ 键盘、鼠标和横竖屏触控均可循环选人，纯选人不改动战斗数据，控制台无错误');
} finally {
  await browser.close();
}
