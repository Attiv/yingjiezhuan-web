// 定向浏览器回归：开发服务器启动后，可用 verifyCamp(page, base) 单独运行。
import assert from 'node:assert/strict';

export async function verifyCamp(page, base) {
  await page.goto(`${base}/?fast&seed=3`);
  await page.waitForSelector('[data-go="start"]');
  await page.evaluate(async () => {
    const entry = document.querySelector('script[src*="/src/main.ts"]');
    const { CAMPAIGN } = await import(entry.src);
    const { officers } = await import('/src/data/game.ts');
    const party = Object.keys(officers).slice(0, 40);
    CAMPAIGN.steps.splice(0, CAMPAIGN.steps.length,
      ...party.map(id => ({ t: 'join', id })),
      { t: 'level', id: 'chen_gong', n: 90 },
      { t: 'camp', battle: 'c0_s0_b5', title: '出战回归', shop: [] },
      { t: 'end' });
  });
  await page.click('[data-go="start"]');
  await page.waitForSelector('.card.camp');
  assert.deepEqual(await page.evaluate(() => window.__yjz.story.deploy), ['guan_yu', 'zhang_fei', 'chen_gong']);
  await page.click('[data-toggle="chen_gong"]');
  const target = await page.evaluate(async () => {
    const card = document.querySelector('.card.camp');
    card.scrollTop = 450;
    await new Promise(requestAnimationFrame);
    const bounds = card.getBoundingClientRect();
    const button = [...card.querySelectorAll('[data-toggle]')].find(e => {
      const r = e.getBoundingClientRect();
      return !e.disabled && r.top > bounds.top + 20 && r.bottom < bounds.bottom - 20;
    });
    if (!button || card.scrollTop === 0) throw new Error('长名单必须可滚动且有可点击的出战按钮');
    return { id: button.dataset.toggle, top: card.scrollTop };
  });
  for (const selected of [true, false]) {
    await page.click(`[data-toggle="${target.id}"]`);
    const state = await page.evaluate(id => ({
      top: document.querySelector('.card.camp').scrollTop,
      selected: window.__yjz.story.deploy.includes(id),
    }), target.id);
    assert.equal(state.selected, selected, '出战 / 待命应切换成功');
    assert.equal(state.top, target.top, '切换出战 / 待命后必须保留营地滚动位置');
  }
  await page.click(`[data-pick="${target.id}"]`);
  assert.equal(await page.evaluate(() => document.querySelector('.card.camp').scrollTop), target.top, '切换武将情报也应保留滚动位置');
  return '按当前等级默认出战，长名单切换出战、待命和情报均保持滚动位置';
}
