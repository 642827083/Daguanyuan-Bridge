import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import { parseHTML } from 'linkedom';
import build from '../scripts/build-web.js';
import { withMathSite } from './helpers/math-site.mjs';

const tick = () => new Promise(resolve => setImmediate(resolve));
const read = name => withMathSite(readFileSync(new URL('../src/' + name + '.js', import.meta.url), 'utf8'));

function runtime() {
  const { document, Event } = parseHTML('<html><body><div id="root"></div></body></html>');
  const browser = { document, console, window: {}, setTimeout() { return 1; }, clearTimeout() {} };
  vm.createContext(browser);

  const notebook = { notebookId: 'study', topicId: 'study', title: '新版数学学习集', notes: [] };
  const selection = { notebookId: 'study' }, notes = new Map(), stored = new Map();
  let serial = 0, legacyCategoryCalls = 0;
  function create(title, topic) {
    assert.equal(topic, 'study');
    const note = {
      noteId: 'n' + ++serial, notebookId: topic, noteTitle: title, comments: [], childNotes: [], parentNote: null,
      appendMarkdownComment(text) { this.comments.push({ text }); },
      removeCommentByIndex(index) { this.comments.splice(index, 1); },
      sortCommentsByNewIndices(indices) { const before = this.comments.slice(); indices.forEach((pos, old) => { this.comments[pos] = before[old]; }); },
      addChild(child) { if (child.parentNote) child.parentNote.childNotes = child.parentNote.childNotes.filter(n => n !== child); child.parentNote = this; this.childNotes.push(child); notebook.notes = notebook.notes.filter(n => n !== child); },
    };
    notes.set(note.noteId, note); notebook.notes.push(note); return note;
  }

  const native = {
    console, URL, URLSearchParams, Date, Math, Number, String, Array, Object, Set, Map, RegExp, JSON, Promise,
    NSNull: class {}, NSUserDefaults: { standardUserDefaults() { return { objectForKey: k => stored.get(k), setObjectForKey: (v, k) => stored.set(k, v) }; } },
    NSTimer: { scheduledTimerWithTimeInterval(delay, repeat, callback) { const h = setTimeout(callback, 0); return { invalidate() { clearTimeout(h); } }; } },
    Application: { sharedInstance() { return { studyController() { return { notebookController: selection }; }, refreshAfterDBChanged() {} }; } },
    Database: { sharedInstance() {
      return {
        getNotebookById: id => id === 'study' ? notebook : null, getNoteById: id => notes.get(id) || null,
        createNoteWithTitleTopicid: create,
        deleteBookNoteTree(id) { const note = notes.get(id); if (note && note.parentNote) note.parentNote.childNotes = note.parentNote.childNotes.filter(n => n !== note); notes.delete(id); },
      };
    } },
    Note: { createWithTitleNotebookDocument: title => create(title, 'study') },
    MNUtil: { getNoteById: id => notes.get(id) },
    UndoManager: { sharedInstance() { return { undoGrouping(label, id, fn) { fn(); } }; } },
    UIPasteboard: { generalPasteboard() { return { string: '' }; } },
    __DAGUANYUAN_CATEGORY_CATALOG_STORE_GLOBAL__: { currentCatalog() { return { records: [] }; } },
    __DAGUANYUAN_408_CATALOG_DATA__: { records: [], years: [] },
    NSMutableURLRequest: { requestWithURL() { throw new Error('不应走旧原生网络请求'); } },
    NSURLConnection: { sendAsynchronousRequestQueueCompletionHandler() { throw new Error('不应走旧原生网络请求'); } },
  };
  vm.createContext(native);
  for (const name of ['DaguanyuanMathSite', 'DaguanyuanCategoryRoutes', 'DaguanyuanSourceLink', 'DaguanyuanCardComments',
    'DaguanyuanMathApi', 'DaguanyuanMathImages', 'DaguanyuanCardLocator', 'DaguanyuanMathImport', 'DaguanyuanImportReport',
    'DaguanyuanImportSelection', 'DaguanyuanImportWorkspace', 'WebBridgeCommands']) {
    vm.runInContext(read(name), native);
  }

  // 用新版题单目录样例替换数据源，保留真实 MathApi 的分类 ID 与路径辅助函数和真实写入器。
  const api = native.__DAGUANYUAN_MATH_API_GLOBAL__;
  const leafA = ['臻选大观', '高等数学', '极限', '函数极限'], leafB = ['臻选大观', '高等数学', '极限', '连续性'];
  function item(id, source, path, categoryId) {
    return { id, questionCode: 'Q' + id, siteVersion: 2, categoryId, categoryIds: [api.v2PathId(['臻选大观']), categoryId],
      categoryPathArray: path, categoryPath: path.join(' / '), source, stem: '题干 ' + id, options: ['甲', '乙', '丙', '丁'], questionType: 'single' };
  }
  const a1 = item(101, '2024数一第1题', leafA, api.v2PathId(leafA)), a2 = item(102, '2025数一第2题', leafA, api.v2PathId(leafA)), b1 = item(103, '2023数二第3题', leafB, api.v2PathId(leafB));
  const officialRecords = [[1, 0, '臻选大观'], [2, 1, '高等数学'], [3, 2, '极限'], [4, 3, '函数极限'], [5, 3, '连续性']];
  const communityRecords = [[11, 0, '红开 · 660'], [12, 11, '极限']];
  api.v2WorkspaceCategories = async (listCategory, subject) => {
    if (listCategory === 'community') return { records: communityRecords, listCategory, examSubject: subject, v2: true };
    assert.equal(listCategory, 'official');
    return { records: officialRecords, listCategory, examSubject: subject, v2: true };
  };
  api.v2WorkspaceQuestionPage = async (categoryId, page, listCategory, subject) => {
    const items = listCategory === 'community' ? []
      : categoryId === 4 ? [a1, a2] : categoryId === 5 ? [b1] : [];
    return { categoryId, page, pageSize: 20, total: items.length, questions: items.slice((page - 1) * 20, page * 20) };
  };
  api.v2QuestionDetail = async (id, content) => {
    const found = [a1, a2, b1].find(q => q.id === id);
    return { ...found, ...(content === 'questionAnswer' ? { answer: 'B', explanation: '解析 ' + id } : {}) };
  };
  const originalCategoryRecords = api.categoryRecords;
  api.categoryRecords = () => { legacyCategoryCalls += 1; return originalCategoryRecords.apply(null, arguments); };

  const controller = {
    addon: { window: {} }, activePage: 'import',
    importWebView: { evaluateJavaScript(script, cb) { try { cb(vm.runInContext(script, browser), null); } catch (e) { cb(null, e); } } },
    webView: { evaluateJavaScript() { throw new Error('回执不得发送到题库网页'); } },
  };
  controller.addon.panelController = controller;
  const bridgeContext = { controller, webView: controller.importWebView, isImportWorkspace: true };
  const commands = native.__DAGUANYUAN_WEB_BRIDGE_COMMANDS_GLOBAL__;
  const append = document.body.appendChild.bind(document.body);
  document.body.appendChild = node => { const result = append(node); if (node.tagName === 'IFRAME') queueMicrotask(() => commands.handle(bridgeContext, node.src)); return result; };
  vm.runInContext(build.workspaceScript(), browser);

  async function tickUntil(check, message) {
    for (let i = 0; i < 80; i += 1) { await tick(); if (check()) return; }
    throw new Error('等待超时：' + message);
  }
  function click(selector) { const node = document.querySelector(selector); assert.ok(node, selector); assert.equal(node.disabled, false, selector); node.dispatchEvent(new Event('click', { bubbles: true })); }
  function checkCategory(id) {
    const input = document.querySelector('[data-category="' + id + '"]');
    assert.ok(input, '分类复选框 ' + id);
    input.checked = true; input.dispatchEvent(new Event('change', { bubbles: true }));
  }
  return { native, document, controller, notes, click, checkCategory, tickUntil, rootId: 3, leafAId: 4, leafBId: 5,
    get legacyCalls() { return legacyCategoryCalls; } };
}

test('导入页数学模式按网站的官方题单、社区精选、历年真题、模拟套卷分类，并使用网站原名目录', async () => {
  const run = runtime();
  await run.tickUntil(() => run.document.querySelector('[data-category="1"]'), '目录树渲染');
  assert.equal(run.document.getElementById('scope-field').hidden, true);
  assert.equal(run.document.getElementById('list-category-field').hidden, false);
  assert.equal(run.document.getElementById('tree-legend').textContent, '题单与目录');
  const labels = ['official', 'community', 'past-exam', 'mock'].map(k => run.document.querySelector('[data-list-category="' + k + '"]').textContent);
  assert.deepEqual(labels, ['官方题单', '社区精选', '历年真题', '模拟套卷']);
  assert.equal(run.document.querySelector('[data-category-row="1"] .knowledge-name').textContent, '臻选大观');
  assert.equal(run.document.querySelector('[data-category-row="2"] .knowledge-name').textContent, '高等数学');

  // 切换到「社区精选」后重新加载该分类的题单，选中项清空。
  run.click('[data-list-category="community"]');
  await run.tickUntil(() => run.document.querySelector('[data-category="11"]'), '社区精选目录加载');
  assert.equal(run.document.querySelector('[data-category-row="11"] .knowledge-name').textContent, '红开 · 660');
  assert.equal(run.document.querySelector('[data-list-category="community"]').getAttribute('aria-pressed'), 'true');
  assert.equal(run.document.querySelector('[data-list-category="official"]').getAttribute('aria-pressed'), 'false');

  // 切回「官方题单」并勾选顶级「臻选大观」，应包含其全部下级目录题目。
  run.click('[data-list-category="official"]');
  await run.tickUntil(() => run.document.querySelector('[data-category="1"]'), '官方题单目录加载');
  run.checkCategory(1);
  await run.tickUntil(() => run.document.getElementById('status').textContent === '共读取 3 道题', '题目读取完成');
  assert.match(run.document.getElementById('count').textContent, /匹配 3 道，已选 3 道/);

  // 切换为「题目＋答案」后导入。
  run.click('[data-content="questionAnswer"]');
  run.click('#commit');
  await run.tickUntil(() => !run.document.getElementById('result').hidden, '导入结果展示');

  const resultText = run.document.getElementById('result-text').textContent;
  assert.match(resultText, /新建 3/);
  assert.equal(run.legacyCalls, 0);

  const cards = Array.from(run.notes.values()).filter(n => n.childNotes.some(c => /答案与解析/.test(c.noteTitle)));
  assert.equal(cards.length, 3);
  for (const card of cards) {
    const link = card.comments.map(c => c.text).find(t => t.includes('marginnote4app://'));
    assert.ok(link && link.includes('%2Fquestions%2FQ'), '原题链接使用 /questions/Q 地址：' + link);
    const answer = card.childNotes.find(c => c.noteTitle === '答案与解析');
    assert.match(answer.comments[0].text, /### 答案\n\nB/);
  }
  // 分类层级以网站题单原名「臻选大观」建在 Daguanyuan Bridge 根节点下。
  const root = run.native.__DAGUANYUAN_MATH_IMPORT_GLOBAL__ ? Array.from(run.notes.values()).find(n => n.noteTitle === 'Daguanyuan Bridge') : null;
  assert.ok(root && root.childNotes.some(n => n.noteTitle === '臻选大观'));
  const curated = root.childNotes.find(n => n.noteTitle === '臻选大观');
  assert.ok(curated.childNotes.some(n => n.noteTitle === '高等数学'));
});

test('真实 v2 工作区适配器按网站官方分类返回原名题单，并按备考科目过滤真题试卷', async () => {
  const catalogPages = [
    { cursor: 10, more: true, items: [
      { status: 'active', version: 1, question: { id: 'Q1', stem: '题1', type: 'single', sourceLabel: '来源1', examTypes: ['数一'], chapter: '极限', topic: '高等数学', options: [{ id: 'a', label: 'A' }], correctOptionIds: ['a'] } },
      { status: 'active', version: 1, question: { id: 'Q2', stem: '题2', type: 'fill', sourceLabel: '来源2', examTypes: ['数二'], referenceAnswer: '1', chapter: '极限', topic: '高等数学' } },
    ] },
    { cursor: 20, more: false, items: [
      { status: 'active', version: 1, question: { id: 'Q3', stem: '题3', type: 'fill', sourceLabel: '来源3', examTypes: ['数一'], referenceAnswer: '2', chapter: '导数', topic: '高等数学' } },
    ] },
  ];
  const lists = { revision: 5, items: [
    { id: 'core', kind: 'curated', category: '官方题单', name: '臻选大观', sortOrder: 1, examTypes: ['数一', '数二', '数三'], questionIds: ['Q1', 'Q2'],
      directoryByQuestionId: { Q1: { path: ['高等数学', '极限'] }, Q2: { path: ['高等数学', '极限'] } } },
    { id: 'hongkai-660', kind: 'curated', category: '社区精选', name: '红开 · 660', sortOrder: 3, examTypes: ['数一', '数二', '数三'], questionIds: ['Q3'],
      directoryByQuestionId: { Q3: { path: ['高等数学', '导数'] } } },
    { id: 'past-math1-2026', kind: 'past-exam', category: '历年真题', name: '2026年考研数学一真题', year: 2026, sortOrder: 10, examTypes: ['数一'], questionIds: ['Q1'] },
    { id: 'past-math2-2026', kind: 'past-exam', category: '历年真题', name: '2026年考研数学二真题', year: 2026, sortOrder: 11, examTypes: ['数二'], questionIds: ['Q2'] },
  ] };
  const ctx = {
    console, URL, Promise, Date, Math, Number, String, Array, Object, Set, Map, RegExp, Error, JSON,
    NSTimer: { scheduledTimerWithTimeInterval() { return { invalidate() {} }; } },
    NSMutableURLRequest: { requestWithURL(url) { return { url, setHTTPMethod() {}, setAllHTTPHeaderFields() {}, setTimeoutInterval() {} }; } },
    NSURL: { URLWithString: u => u }, NSOperationQueue: { mainQueue: () => ({}) },
    NSURLConnection: { sendAsynchronousRequestQueueCompletionHandler(req, q, cb) {
      const body = String(req.url).includes('official-lists') ? lists : catalogPages[String(req.url).endsWith('after=0') ? 0 : 1];
      cb({ statusCode: 200, allHeaderFields: {} }, { length: 10, value: body }, null);
    } },
    NSJSONSerialization: { JSONObjectWithDataOptions: d => d.value },
  };
  vm.createContext(ctx);
  vm.runInContext(read('DaguanyuanMathSite'), ctx);
  vm.runInContext(read('DaguanyuanMathApi'), ctx);
  const api = ctx.__DAGUANYUAN_MATH_API_GLOBAL__;

  const official = await api.v2WorkspaceCategories('official', 'all');
  assert.deepEqual(JSON.parse(JSON.stringify(official.records)), [[1, 0, '臻选大观'], [2, 1, '高等数学'], [3, 2, '极限']]);
  const pOfficial = await api.v2WorkspaceQuestionPage(1, 1, 'official', 'all');
  assert.equal(pOfficial.total, 2);
  assert.deepEqual(Array.from(pOfficial.questions, q => q.categoryPathArray.join(' / ')), ['臻选大观 / 高等数学 / 极限', '臻选大观 / 高等数学 / 极限']);

  const pastAll = await api.v2WorkspaceCategories('past-exam', 'all');
  assert.deepEqual(JSON.parse(JSON.stringify(pastAll.records)), [[1, 0, '2026年考研数学一真题'], [2, 0, '2026年考研数学二真题']]);
  const pastMath1 = await api.v2WorkspaceCategories('past-exam', 'math_1');
  assert.deepEqual(JSON.parse(JSON.stringify(pastMath1.records)), [[1, 0, '2026年考研数学一真题']]);
  const pPast = await api.v2WorkspaceQuestionPage(1, 1, 'past-exam', 'math_1');
  assert.equal(pPast.total, 1); assert.equal(pPast.questions[0].id, 1);
  assert.deepEqual(JSON.parse(JSON.stringify(pPast.questions[0].categoryPathArray)), ['2026年考研数学一真题']);

  const community = await api.v2WorkspaceCategories('community', 'all');
  assert.deepEqual(JSON.parse(JSON.stringify(community.records)), [[1, 0, '红开 · 660'], [2, 1, '高等数学'], [3, 2, '导数']]);
});
