'use strict';
const M = globalThis.PageTintMigration;
const C = globalThis.PageTint;
const $ = selector => document.querySelector(selector);
const PAGE_SIZE = 10;
let pagesBusy = false, pendingDelete = null, currentView = 'pages', currentPage = 1;
function status(message, kind = 'info') { $('#status').textContent = message; $('#status').dataset.kind = kind; }
function pageStatus(message, kind = 'info') { $('#pages-status').textContent = message; $('#pages-status').dataset.kind = kind; }
async function run(fn) {
  $('#backup').disabled = $('#import').disabled = true;
  try { await fn(); } catch (error) { status('操作失败：' + error.message, 'error'); }
  finally { $('#backup').disabled = $('#import').disabled = false; }
}
function groupsFor(records, view) { return view === 'sites' ? C.groupSites(records) : C.groupPages(records); }
function renderPages(records) {
  currentView = C.pageDataView(records[C.PAGE_DATA_VIEW]);
  const groups = groupsFor(records, currentView);
  const totalPages = Math.max(1, Math.ceil(groups.length / PAGE_SIZE));
  currentPage = currentView === 'sites' ? 1 : Math.max(1, Math.min(currentPage, totalPages));
  const visibleGroups = currentView === 'pages' ? groups.slice((currentPage - 1) * PAGE_SIZE, currentPage * PAGE_SIZE) : groups;
  if (pendingDelete && !groups.some(group => group.url === pendingDelete)) pendingDelete = null;
  document.querySelectorAll('[data-page-view]').forEach(button => {
    button.setAttribute('aria-pressed', String(button.dataset.pageView === currentView));
    button.disabled = pagesBusy;
  });
  const comments = groups.reduce((sum, group) => sum + group.comments, 0);
  const pages = groups.reduce((sum, group) => sum + (group.pageCount || 1), 0);
  $('#pages-summary').textContent = currentView === 'sites' ? `${groups.length} 个网站 · ${pages} 个页面 · ${comments} 条批注` : `${groups.length} 个页面 · ${comments} 条批注`;
  $('#page-view-description').textContent = currentView === 'sites'
    ? '同一协议和域名的记录归为一项，网址指向网站首页；子域名仍分别管理。'
    : '按文章地址逐项显示，每页 10 项；同一页面的不同小节会自动合并。';
  $('#delete-help').textContent = currentView === 'sites'
    ? '删除聚合项会清除该网站所有页面的标记，操作前需要再次确认。'
    : '删除会清除该页全部编辑，操作前需要再次确认，且无法撤销。';
  $('#pages').replaceChildren();
  if (!groups.length) {
    const empty = document.createElement('div'); empty.className = 'empty';
    const title = document.createElement('strong'); title.textContent = '还没有标记过的页面';
    const help = document.createElement('p'); help.textContent = '打开文章，选中文字后高亮、加粗或添加批注即可保存。';
    empty.append(title, help); $('#pages').append(empty);
  }
  for (const group of visibleGroups) {
    const row = document.createElement('article'); row.className = 'page';
    const confirming = pendingDelete === group.url; row.classList.toggle('is-confirming', confirming);
    const body = document.createElement('div'); body.className = 'page-body';
    const link = document.createElement('a'); link.href = group.url; link.target = '_blank'; link.rel = 'noopener noreferrer'; link.textContent = group.title;
    link.title = currentView === 'sites' ? `打开 ${group.title} 首页` : group.title;
    const url = document.createElement('p'); url.className = 'url'; url.textContent = group.url; url.title = group.url;
    const meta = document.createElement('p'); meta.className = 'meta';
    const date = new Date(group.updatedAt), recency = Number.isNaN(date.getTime()) ? '已保存在本机' : '最近编辑：' + date.toLocaleString();
    const pageCount = currentView === 'sites' ? `${group.pageCount} 个页面 · ` : '';
    const commentCount = group.comments ? ` · ${group.comments} 条批注` : '';
    meta.textContent = `${pageCount}${group.keys.length} 条标记${commentCount} · ${recency}`;
    body.append(link, url, meta);
    const actions = document.createElement('div'); actions.className = 'page-actions';
    const remove = document.createElement('button'); remove.className = 'delete-page'; remove.textContent = confirming ? '确认删除' : '删除'; remove.disabled = pagesBusy;
    remove.setAttribute('aria-label', `${confirming ? '确认' : ''}删除${currentView === 'sites' ? '网站全部数据' : '页面数据'}：${group.title}`);
    remove.title = currentView === 'sites' ? '删除该网站所有页面的编辑数据，无法撤销' : '删除该页全部编辑数据，无法撤销';
    remove.onclick = () => runPages(async () => {
      if (pendingDelete !== group.url) {
        pendingDelete = group.url;
        pageStatus(currentView === 'sites'
          ? `再次点击“确认删除”，将删除 ${group.title} 下 ${group.pageCount} 个页面、${group.keys.length} 条标记。如只需删除其中一页，请先切换到“按页面展开”。`
          : `再次点击“确认删除”，将删除“${group.title}”的 ${group.keys.length} 条标记。`, 'error');
        return;
      }
      const latest = await chrome.storage.local.get(null);
      const current = groupsFor(latest, currentView).find(item => item.url === group.url);
      if (current) await chrome.storage.local.remove(current.keys);
      pendingDelete = null;
      pageStatus(currentView === 'sites' ? '已删除该网站全部页面的编辑数据。' : '已删除该页面的全部编辑数据。', 'success');
    });
    actions.append(remove);
    if (confirming) {
      const cancel = document.createElement('button'); cancel.className = 'cancel-delete'; cancel.textContent = '取消'; cancel.disabled = pagesBusy;
      cancel.onclick = () => runPages(async () => { pendingDelete = null; pageStatus(''); });
      actions.append(cancel);
    }
    row.append(body, actions); $('#pages').append(row);
  }
  $('#pagination').hidden = currentView !== 'pages' || groups.length <= PAGE_SIZE;
  $('#page-position').textContent = `第 ${currentPage} / ${totalPages} 页`;
  $('#page-prev').disabled = pagesBusy || currentPage <= 1;
  $('#page-next').disabled = pagesBusy || currentPage >= totalPages;
}
async function runPages(fn) {
  if (pagesBusy) return;
  pagesBusy = true;
  try { await fn(); } catch (error) { pageStatus('操作失败：' + error.message, 'error'); }
  finally {
    pagesBusy = false;
    try { await load(); } catch (error) { pageStatus('刷新页面数据失败：' + error.message, 'error'); }
  }
}
document.querySelectorAll('[data-page-view]').forEach(button => {
  button.onclick = () => runPages(async () => {
    pendingDelete = null; currentPage = 1;
    await chrome.storage.local.set({ [C.PAGE_DATA_VIEW]: button.dataset.pageView });
    pageStatus(button.dataset.pageView === 'sites' ? '已按网站聚合显示。' : '已按页面展开显示。', 'success');
  });
});
$('#page-prev').onclick = () => runPages(async () => {
  currentPage = Math.max(1, currentPage - 1); pendingDelete = null; pageStatus('');
});
$('#page-next').onclick = () => runPages(async () => {
  currentPage++; pendingDelete = null; pageStatus('');
});
async function load() {
  const records = await chrome.storage.local.get(null), counts = M.summary(records);
  $('#identity').textContent = `名称：${chrome.runtime.getManifest().name} · 版本：${chrome.runtime.getManifest().version}\n扩展 ID：${chrome.runtime.id}`;
  $('#summary').textContent = `当前保存 ${counts.pages} 个页面、${counts.marks} 条标记。`;
  renderPages(records);
  const receipt = records[M.RECEIPT];
  const verified = receipt?.destinationId === chrome.runtime.id;
  $('#receipt').textContent = verified ? `最近一次迁移校验通过 · ${receipt.pages} 个页面、${receipt.marks} 条标记` : '';
  $('#receipt-details').textContent = verified ? `来源 ID：${receipt.sourceId}\n目标 ID：${receipt.destinationId}\n校验时间：${receipt.verifiedAt}` : '';
}
$('#backup').onclick = () => run(async () => {
  status('正在生成完整备份…');
  const file = await M.backup(await chrome.storage.local.get(null), chrome.runtime.id);
  const url = URL.createObjectURL(new Blob([JSON.stringify(file, null, 2)], { type: 'application/json' }));
  const a = document.createElement('a'); a.href = url; a.download = 'pagetint-backup-' + new Date().toISOString().replace(/[:.]/g, '-') + '.json';
  document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(url), 1000);
  status(`已发起备份下载：${file.summary.pages} 个页面、${file.summary.marks} 条标记。请确认文件已下载，再停用原扩展。`, 'success');
});
$('#import').onclick = () => $('#file').click();
$('#file').onchange = () => run(async () => {
  const file = $('#file').files[0]; $('#file').value = ''; if (!file) return;
  if (file.size > 25 * 1024 * 1024) throw new Error('文件超过 25 MB，未导入');
  status('正在导入并校验…');
  const receipt = await M.importBackup(chrome.storage.local, JSON.parse(await file.text()), chrome.runtime.id);
  await load();
  status(`迁移校验通过：${receipt.pages} 个页面、${receipt.marks} 条标记，备份内 ${receipt.keys} 项数据全部一致。\n请刷新文章检查标记，确认后再卸载旧安装、清理旧目录。`, 'success');
});
chrome.storage.onChanged.addListener((_, area) => { if (area === 'local') run(load); });
run(load);
