const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const { JSDOM } = require(process.env.PAGETINT_JSDOM_PATH || 'jsdom');
const root = path.join(__dirname, '..');
const url = 'https://example.com/comments';
const mark = (id, exact, note, updatedAt) => ({
  id, url, title: '批注交互', note, color: 'none', bold: false, underline: false,
  createdAt: '2026-01-01', updatedAt,
  anchor: { exact, start: 0, prefix: '', suffix: '' }
});
const records = {
  pagetintSiteRules: { 'example.com': 'on' },
  pagetintPreferences: { commentHoverDelay: 100 },
  'course-note:short': mark('short', '短批注原文', '简短批注 $E=mc^2$', '2026-01-01'),
  'course-note:long': mark('long', '长批注原文', '内容很长。'.repeat(150), '2026-01-02')
};
const listeners = [];
const data = structuredClone(records);
const storage = {
  onChanged: { addListener(fn) { listeners.push(fn); } },
  local: {
    async get(keys) {
      if (keys === null) return structuredClone(data);
      return Object.fromEntries((Array.isArray(keys) ? keys : [keys]).filter(key => Object.hasOwn(data, key)).map(key => [key, structuredClone(data[key])]));
    },
    async set(values) {
      const changes = {};
      for (const [key, value] of Object.entries(values)) {
        if (JSON.stringify(data[key]) === JSON.stringify(value)) continue;
        changes[key] = { oldValue: data[key], newValue: structuredClone(value) };
        data[key] = structuredClone(value);
      }
      if (Object.keys(changes).length) listeners.forEach(fn => fn(changes, 'local'));
    },
    async remove(keys) { for (const key of Array.isArray(keys) ? keys : [keys]) delete data[key]; }
  }
};
const dom = new JSDOM('<!doctype html><title>批注交互</title><main><h1>批注交互</h1><p id="blank">无批注的选中文字</p><p>短批注原文</p><p>长批注原文</p></main>', {
  url, runScripts: 'outside-only', pretendToBeVisual: true
});
const w = dom.window;
w.Range.prototype.getBoundingClientRect = () => ({ left: 40, top: 80, bottom: 100, width: 100, height: 20 });
let shadow;
const attachShadow = w.Element.prototype.attachShadow;
w.Element.prototype.attachShadow = function (options) {
  const root = attachShadow.call(this, options);
  if (this.id === 'pagetint-ui') shadow = root;
  return root;
};
w.chrome = { storage, runtime: { id: 'extension', onMessage: { addListener() {} } } };
for (const file of ['core.js', 'activation.js', 'vendor/katex.min.js', 'comments.js', 'exporter.js', 'content.js']) {
  w.eval(fs.readFileSync(path.join(root, file), 'utf8'));
}
const $ = selector => shadow.querySelector(selector);
async function until(fn) {
  for (let i = 0; i < 150; i++) { if (fn()) return; await new Promise(resolve => setTimeout(resolve, 10)); }
  throw Error('Comment interaction did not settle');
}
(async () => {
  try {
    await until(() => w.document.querySelectorAll('[data-pagetint-comment]').length === 2);
    const short = w.document.querySelector('[data-pagetint-id="short"]');
    const long = w.document.querySelector('[data-pagetint-id="long"]');

    short.dispatchEvent(new w.MouseEvent('mouseover', { bubbles: true }));
    await until(() => !$('.comment-view').hidden);
    assert.equal($('.comment-view').style.width, '240px');
    assert.equal($('.comment-view').querySelector('button,textarea,input'), null);
    assert.equal($('.comment-view').querySelectorAll('math').length, 1);

    long.dispatchEvent(new w.MouseEvent('mouseover', { bubbles: true }));
    await until(() => $('.comment-view').style.width === '420px' && !$('.comment-view').hidden);
    assert.ok($('.comment-view').textContent.includes('内容很长。'));
    $('.comment-view').dispatchEvent(new w.MouseEvent('mouseleave'));
    assert.equal($('.comment-view').hidden, true);

    w.getSelection().removeAllRanges();
    short.dispatchEvent(new w.MouseEvent('click', { bubbles: true, cancelable: true }));
    assert.equal($('.toolbar').hidden, false);
    $('[data-comment]').click();
    assert.equal($('.comment-dialog').hidden, false);
    assert.equal($('.toolbar').hidden, true);
    assert.equal($('[data-comment-mode="preview"]').getAttribute('aria-selected'), 'true');
    assert.equal($('#comment-preview').hidden, false);
    assert.equal($('#comment-input').hidden, true);
    assert.equal($('[data-save-comment]').hidden, true);
    assert.equal($('[data-delete-comment]').hidden, false);
    assert.ok($('#comment-preview').textContent.includes('简短批注'));

    $('[data-comment-mode="edit"]').click();
    assert.equal($('#comment-input').hidden, false);
    assert.equal($('#comment-preview').hidden, true);
    assert.equal($('#comment-input').value, '简短批注 $E=mc^2$');
    assert.equal($('[data-save-comment]').hidden, false);
    $('[data-cancel-comment]').click();
    assert.equal($('.comment-dialog').hidden, true);
    assert.equal($('.toolbar').hidden, false);

    const blank = w.document.querySelector('#blank');
    const range = w.document.createRange(); range.selectNodeContents(blank);
    w.getSelection().removeAllRanges(); w.getSelection().addRange(range);
    blank.dispatchEvent(new w.MouseEvent('mouseup', { bubbles: true }));
    assert.equal($('.toolbar').hidden, false);
    $('[data-comment]').click();
    assert.equal($('.comment-quote').textContent, '无批注的选中文字');
    assert.equal($('[data-comment-mode="edit"]').getAttribute('aria-selected'), 'true');
    assert.equal($('#comment-input').hidden, false);
    assert.equal($('[data-delete-comment]').hidden, true);

    $('[data-comment-mode="preview"]').click();
    assert.equal($('#comment-preview').classList.contains('is-empty'), true);
    assert.ok($('#comment-preview').textContent.includes('暂无批注内容'));
    $('[data-comment-mode="edit"]').click();
    $('#comment-input').value = '错误 $\\frac{1}{$';
    $('[data-comment-mode="preview"]').click();
    assert.equal($('.comment-error').hidden, false);
    assert.equal($('#comment-preview').querySelector('.comment-math-error') !== null, true);
    $('[data-comment-mode="edit"]').click();
    $('[data-save-comment]').click();
    await new Promise(resolve => setTimeout(resolve, 30));
    assert.equal(Object.keys(data).filter(key => key.startsWith('course-note:')).length, 2);
    assert.equal($('.comment-dialog').hidden, false);

    $('#comment-input').value = '新批注 $$\\frac{a}{b}$$';
    $('[data-comment-mode="preview"]').click();
    assert.equal($('.comment-error').hidden, true);
    assert.equal($('#comment-preview').querySelector('math').getAttribute('display'), 'block');
    $('[data-comment-mode="edit"]').click();
    $('[data-save-comment]').click();
    await until(() => Object.keys(data).filter(key => key.startsWith('course-note:')).length === 3);
    assert.equal($('.comment-dialog').hidden, true);
    assert.equal($('.toolbar').hidden, false);
    const saved = Object.entries(data).find(([key]) => !['course-note:short', 'course-note:long'].includes(key) && key.startsWith('course-note:'));
    assert.equal(saved[1].note, '新批注 $$\\frac{a}{b}$$');
    assert.equal(saved[1].anchor.exact, '无批注的选中文字');
    console.log('PASS: adaptive comment hover, edit/preview defaults, mode switching, TeX validation and save');
  } finally { dom.window.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
