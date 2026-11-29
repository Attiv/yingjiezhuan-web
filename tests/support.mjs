import assert from 'node:assert/strict';
import { pathToFileURL } from 'node:url';

export async function verifySupport(page) {
  await page.click('[data-go="support"]');
  await page.waitForFunction(() => document.querySelector('#support').open);
  assert.equal(await page.textContent('#support-title'), '支持');
  assert.equal(await page.textContent('#support-intro strong'), '打赏作者');
  assert.equal(await page.getAttribute('#support .support-source', 'href'), 'https://github.com/Attiv/yingjiezhuan-web');
  assert.ok(await page.evaluate(() => document.querySelector('#support').contains(document.activeElement)), '打赏窗口接管键盘焦点');
  const count = await page.evaluate(() => document.querySelectorAll('#support-methods button').length);
  if (!count) {
    assert.match(await page.evaluate(() => document.querySelector('#support-status').textContent), /收款码准备中/);
    assert.equal(await page.evaluate(() => document.querySelector('#support-code')), null, '未配置时不显示虚构收款码');
    assert.equal(await page.evaluate(() => document.querySelector('#support-save').hidden), true);
  } else {
    for (let i = 0; i < count; i++) {
      if (count > 1) await page.click(`#support-methods button:nth-child(${i + 1})`);
      await page.waitForFunction(() => {
        const image = document.querySelector('#support-code');
        return image && !image.hidden && image.complete && image.naturalWidth > 0;
      });
      const method = await page.evaluate(() => {
        const image = document.querySelector('#support-code'), save = document.querySelector('#support-save');
        return { src: image.src, href: save.href, download: save.download, alt: image.alt, visible: !save.hidden };
      });
      assert.equal(method.href, method.src, '保存按钮指向当前收款码原图');
      assert.ok(method.download && method.alt && method.visible);
    }
    assert.equal(await page.evaluate(() => document.querySelector('#support-methods').hidden), false, '只有一种方式时也保留支付平台名称');
  }
  await page.keyboard.press('Escape');
  await page.waitForFunction(() => !document.querySelector('#support').open);
  assert.equal(await page.evaluate(() => document.activeElement?.getAttribute('data-go')), 'support', '关闭后恢复入口焦点');
  await page.click('[data-go="support"]');
  await page.click('#support form button');
  await page.waitForFunction(() => !document.querySelector('#support').open);
  await page.click('[data-go="more"]');
  await page.waitForFunction(() => document.querySelector('#more').open);
  await page.fill('#webdav-url', 'https://dav.example/dav/');
  await page.fill('#webdav-username', 'test-user');
  await page.fill('#webdav-password', 'do-not-store-this');
  assert.match(await page.textContent('#webdav-path'), /同步文件：yingjiezhuan-.+-saves\.yjzsave/);
  await page.click('#more form button');
  await page.waitForFunction(() => !document.querySelector('#more').open);
  assert.equal(await page.evaluate(() => Object.entries(localStorage).some(([key, value]) => key.startsWith('yjz.webdav.') && value.includes('do-not-store-this'))), false,
    'WebDAV 密码不得写入本地存储');
  await page.click('[data-go="more"]');
  await page.waitForFunction(() => document.querySelector('#more').open);
  assert.equal(await page.inputValue('#webdav-url'), 'https://dav.example/dav/');
  assert.equal(await page.inputValue('#webdav-username'), 'test-user');
  assert.equal(await page.inputValue('#webdav-password'), '');
  await page.keyboard.press('Escape');
  await page.waitForFunction(() => !document.querySelector('#more').open);
  return count ? `支持入口、源码链接、${count}种收款方式及关闭正常` : '支持入口、源码链接、未配置提示与关闭正常';
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const { open } = await import('../tools/browser.mjs');
  const { browser, page, errors } = await open(process.env.BASE ?? 'http://127.0.0.1:5273/');
  try {
    await page.waitForSelector('[data-go="support"]');
    console.log(await verifySupport(page));
    assert.deepEqual(errors, []);
  } finally { await browser.close(); }
}
