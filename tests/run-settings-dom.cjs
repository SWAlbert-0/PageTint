const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const { JSDOM } = require(process.env.PAGETINT_JSDOM_PATH || 'jsdom');
const root = path.join(__dirname, '..');
const dom = new JSDOM(fs.readFileSync(path.join(root, 'migration.html'), 'utf8'), {
  url: 'chrome-extension://settings/migration.html', runScripts: 'outside-only', pretendToBeVisual: true
});
(async () => {
  const w = dom.window;
  const mark = (id, url, note = '', updatedAt = '2026-01-01') => ({ id, url, title: id.startsWith('rethink') ? '深度学习' : '其他文章', note, color: 'yellow', bold: false, createdAt: '2026', updatedAt, anchor: { exact: '原文', start: 0, prefix: '', suffix: '' } });
  const data = {
    'course-note:rethink-1': mark('rethink-1', 'https://www.rethink.fun/deep-learning/chapter1/#one', '第一章批注'),
    'course-note:rethink-2': mark('rethink-2', 'https://www.rethink.fun/deep-learning/chapter2/', '', '2026-01-02'),
    'course-note:other': mark('other', 'https://example.com/article', '', '2026-01-03')
  };
  w.chrome = {
    storage: {
      local: {
        async get(keys) {
          if (keys === null) return structuredClone(data);
          return Object.fromEntries((Array.isArray(keys) ? keys : [keys]).filter(key => Object.hasOwn(data, key)).map(key => [key, structuredClone(data[key])]));
        },
        async set(values) { Object.assign(data, structuredClone(values)); },
        async remove(keys) { for (const key of keys) delete data[key]; }
      },
      onChanged: { addListener() {} }
    },
    runtime: { id: 'settings', getManifest() { return { name: 'PageTint', version: '0.11.0' }; } }
  };
  for (const file of ['core.js', 'migration.js', 'settings.js', 'migration-page.js']) w.eval(fs.readFileSync(path.join(root, file), 'utf8'));
  const $ = selector => w.document.querySelector(selector);
  const until = async fn => {
    for (let i = 0; i < 100; i++) { if (fn()) return; await new Promise(resolve => setTimeout(resolve, 10)); }
    throw Error('Settings did not settle');
  };
  await until(() => $('[data-shortcut="bold"]').textContent === 'Ctrl+B' && $('#identity').textContent.includes('PageTint') && $('#pages').children.length === 3);
  assert.equal($('#comment-hover-delay').value, '2000');
  assert.equal($('[data-page-view="pages"]').getAttribute('aria-pressed'), 'true');
  assert.match($('#pages-summary').textContent, /3 个页面/);
  assert.equal($('#pagination').hidden, true);

  await $('[data-page-view="sites"]').onclick();
  assert.equal(data.pagetintPageDataView, 'sites');
  assert.equal($('#pages').children.length, 2);
  assert.match($('#pages-summary').textContent, /2 个网站 · 3 个页面/);
  assert.equal($('#pagination').hidden, true);
  let rethink = [...$('#pages').children].find(row => row.querySelector('a').textContent === 'www.rethink.fun');
  assert.equal(rethink.querySelector('a').href, 'https://www.rethink.fun/');
  assert.equal(rethink.querySelector('.url').textContent, 'https://www.rethink.fun');
  assert.match(rethink.querySelector('.meta').textContent, /2 个页面 · 2 条标记 · 1 条批注/);

  await rethink.querySelector('.delete-page').onclick();
  assert.equal(Object.keys(data).filter(key => key.startsWith('course-note:')).length, 3);
  assert.match($('#pages-status').textContent, /再次点击.*www\.rethink\.fun.*2 个页面/);
  rethink = [...$('#pages').children].find(row => row.querySelector('a').textContent === 'www.rethink.fun');
  await rethink.querySelector('.cancel-delete').onclick();
  assert.equal(Object.keys(data).filter(key => key.startsWith('course-note:')).length, 3);
  rethink = [...$('#pages').children].find(row => row.querySelector('a').textContent === 'www.rethink.fun');
  await rethink.querySelector('.delete-page').onclick();
  rethink = [...$('#pages').children].find(row => row.querySelector('a').textContent === 'www.rethink.fun');
  await rethink.querySelector('.delete-page').onclick();
  assert.equal(data['course-note:rethink-1'], undefined);
  assert.equal(data['course-note:rethink-2'], undefined);
  assert.ok(data['course-note:other']);
  assert.equal($('#pages').children.length, 1);
  await $('[data-page-view="pages"]').onclick();
  assert.equal($('#pages').children.length, 1);
  assert.equal(data.pagetintPageDataView, 'pages');

  for (let i = 0; i < 10; i++) {
    const id = `extra-${i}`;
    data[`course-note:${id}`] = mark(id, `https://example.net/articles/${i}/`, '', `2026-02-${String(i + 1).padStart(2, '0')}`);
  }
  await $('[data-page-view="pages"]').onclick();
  assert.equal($('#pages').children.length, 10);
  assert.match($('#pages-summary').textContent, /11 个页面/);
  assert.equal($('#pagination').hidden, false);
  assert.equal($('#page-position').textContent, '第 1 / 2 页');
  assert.equal($('#page-prev').disabled, true);
  assert.equal($('#page-next').disabled, false);
  await $('#page-next').onclick();
  assert.equal($('#pages').children.length, 1);
  assert.equal($('#page-position').textContent, '第 2 / 2 页');
  assert.equal($('#page-prev').disabled, false);
  assert.equal($('#page-next').disabled, true);
  await $('#pages .delete-page').onclick();
  await $('#pages .delete-page').onclick();
  assert.equal($('#pages').children.length, 10);
  assert.equal($('#page-position').textContent, '第 1 / 1 页');
  assert.equal($('#pagination').hidden, true);
  assert.equal(Object.keys(data).filter(key => key.startsWith('course-note:')).length, 10);
  assert.equal($('[data-shortcut="fontColor"]').textContent, 'Alt+C');
  $('#comment-hover-delay').value = '500';
  $('[data-shortcut="bold"]').click();
  const key = new w.KeyboardEvent('keydown', { key: 'k', ctrlKey: true, shiftKey: true, bubbles: true, cancelable: true });
  $('[data-shortcut="bold"]').dispatchEvent(key);
  assert.equal(key.defaultPrevented, true);
  assert.equal($('[data-shortcut="bold"]').textContent, 'Ctrl+Shift+K');
  await $('#save-preferences').onclick();
  assert.equal(data.pagetintPreferences.commentHoverDelay, 500);
  assert.equal(data.pagetintPreferences.shortcuts.bold, 'Ctrl+Shift+K');
  assert.match($('#settings-status').textContent, /已保存/);

  $('[data-shortcut="highlight"]').click();
  $('[data-shortcut="highlight"]').dispatchEvent(new w.KeyboardEvent('keydown', { key: 'k', ctrlKey: true, shiftKey: true, bubbles: true, cancelable: true }));
  await $('#save-preferences').onclick();
  assert.match($('#settings-status').textContent, /同一组/);
  assert.equal(data.pagetintPreferences.shortcuts.highlight, 'Ctrl+Q');

  $('[data-shortcut="highlight"]').click();
  $('[data-shortcut="highlight"]').dispatchEvent(new w.KeyboardEvent('keydown', { key: 'c', ctrlKey: true, bubbles: true, cancelable: true }));
  assert.match($('#settings-status').textContent, /常用浏览器/);
  assert.equal(data.pagetintPreferences.shortcuts.highlight, 'Ctrl+Q');

  $('#reset-preferences').click();
  assert.equal($('#comment-hover-delay').value, '2000');
  assert.equal($('[data-shortcut="bold"]').textContent, 'Ctrl+B');
  await $('#save-preferences').onclick();
  assert.deepEqual(data.pagetintPreferences, { commentHoverDelay: 2000, shortcuts: { bold: 'Ctrl+B', highlight: 'Ctrl+Q', fontColor: 'Alt+C', undo: 'Ctrl+Z' } });
  console.log('PASS: settings DOM, page/site views, pagination bounds, confirmed deletion, shortcut validation, save and reset');
})().catch(error => { console.error(error); process.exitCode = 1; }).finally(() => dom.window.close());
