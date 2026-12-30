import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import vm from 'node:vm';
import { withMathSite } from './helpers/math-site.mjs';

const read = path => readFileSync(new URL('../' + path, import.meta.url), 'utf8');
const plain = value => JSON.parse(JSON.stringify(value));
const tick = () => new Promise(resolve => setImmediate(resolve));

// ===== 1. 新版数学网站拒绝掌握状态同步 =====

function masteryRuntime(address) {
  const storage = new Map([['daguan_token', 'test-token'], ['daguan_user', '{"id":7,"role":"user"}']]);
  const requests = [];
  const context = {
    location: new URL(address),
    localStorage: { getItem: key => storage.get(key) },
    AbortController, URLSearchParams, setTimeout, clearTimeout,
    navigator: { locks: { request(key, callback) { return callback(); } } },
    fetch: async (path, init) => {
      requests.push({ path, init });
      return { ok: true, json: async () => ({ code: 0, message: '', data: path.includes('csrf') ? { csrf_token: 'csrf-test' } : { mastery: JSON.parse(init.body).mastery } }) };
    },
  };
  context.window = context;
  vm.createContext(context);
  vm.runInContext(read('src/DaguanyuanMathSite.js') + '\n' + read('web/src/DaguanyuanMasteryPage.js'), context);
  return { context, requests, api: context.window.__DAGUANYUAN_MASTERY_PAGE__ };
}

test('新版数学网站掌握状态同步在题单页和 Q 题目页均直接报错且零请求', async () => {
  for (const address of ['https://math.cxyonly.fans/lists/complete', 'https://math.cxyonly.fans/questions/Q14']) {
    const run = masteryRuntime(address);
    assert.throws(() => run.api.begin('task-v2', 14, 'mastered', 'math'), /新版数学网站暂不支持掌握状态同步/);
    await tick();
    assert.equal(run.requests.length, 0);
    // 同步失败不能残留全局任务锁，回到旧版页面仍可正常标记。
    run.context.location = new URL('https://www.cxyonly.fans/math/practice/categories/345');
    assert.equal(run.api.begin('task-v1', 14, 'mastered', 'math'), 'ok');
    await tick();
    assert.equal(run.api.release('task-v1'), 'ok');
  }
});

// ===== 2. CategoryMappingStore 持久化 v2 targetURL =====

function mappingRuntime() {
  const files = new Map(), directories = new Set(['/documents']);
  const context = {
    Application: { sharedInstance() { return { documentPath: '/documents' }; } },
    NSFileManager: { defaultManager() { return {
      fileExistsAtPath(path) { return files.has(String(path)) || directories.has(String(path)); },
      createDirectoryAtPathWithIntermediateDirectoriesAttributes(path) { directories.add(String(path)); return true; },
    }; } },
    NSData: { dataWithContentsOfFile(path) { return files.get(String(path)); } },
    NSJSONSerialization: {
      JSONObjectWithDataOptions(data) { return JSON.parse(data.text); },
      dataWithJSONObjectOptions(value) {
        const text = JSON.stringify(value);
        return { text, writeToFileAtomically(path) { files.set(String(path), { text }); return true; } };
      },
    },
    console,
  };
  vm.createContext(context);
  vm.runInContext(withMathSite(read('src/DaguanyuanCategoryRoutes.js')), context);
  vm.runInContext(withMathSite(read('src/Daguanyuan408Routes.js')), context);
  vm.runInContext(withMathSite(read('src/DaguanyuanCategoryMappingStore.js')), context);
  return { context, files, store: context.__DAGUANYUAN_CATEGORY_MAPPING_STORE_GLOBAL__ };
}

test('CategoryMappingStore 保存并重读数学绑定的 targetURL，非法地址忽略', () => {
  const { store, files } = mappingRuntime();
  const source = { notebookId: 'nb-1', parentNoteId: 'p-1', parentTitle: '高数', sourcePath: ['高等数学', '极限'] };
  const listURL = 'https://math.cxyonly.fans/lists/complete';
  const saved = store.saveBinding(source, 705, { status: 'resolved', categoryId: 705, targetURL: listURL });
  assert.equal(saved.targetURL, listURL);
  store.resetMemoryCache();
  assert.equal(store.bindingForSource(source).targetURL, listURL);

  // 第三个参数的 url 字段也可作为列表地址写入。
  const fromURL = store.saveBinding(source, 706, { status: 'resolved', categoryId: 706, url: 'https://math.cxyonly.fans/lists/core' });
  assert.equal(fromURL.targetURL, 'https://math.cxyonly.fans/lists/core');
  store.resetMemoryCache();
  assert.equal(store.bindingForSource(source).targetURL, 'https://math.cxyonly.fans/lists/core');

  // 非法 URL 只忽略 targetURL 字段，不影响分类绑定本身。
  const invalid = store.saveBinding(source, 707, { status: 'resolved', categoryId: 707, targetURL: 'https://evil.example/lists/fake' });
  assert.equal(invalid.targetCategoryId, 707);
  assert.equal(invalid.targetURL, undefined);

  // 直接落盘的旧数据（含合法 targetURL 与不含 targetURL）都能经 normalizeBinding 正确读取。
  const key = source.notebookId + '\u001f' + source.parentNoteId;
  files.set('/documents/DaguanyuanBridge/category-mappings.json', { text: JSON.stringify({
    schemaVersion: 3,
    categoryBindings: { [key]: { notebookId: source.notebookId, parentNoteId: source.parentNoteId, targetCategoryId: 708, targetURL: listURL } },
  }) });
  store.resetMemoryCache();
  assert.equal(store.bindingForSource(source).targetURL, listURL);
  store.saveBinding(source, 709, { status: 'resolved', categoryId: 709 });
  assert.equal(store.bindingForSource(source).targetURL, undefined);
});

// ===== 3. 原题与题单直达 =====

test('openDaguanyuanCategory 对 v2 题单 URL 直接打开，对 v1 仍走原分类定位器', () => {
  const source = read('src/WebPanelController.js');
  const start = source.indexOf('function openDaguanyuanCategory(');
  assert.ok(start >= 0);
  const snippet = source.slice(start, source.indexOf('\n  }', start) + 5);
  const calls = [];
  const context = {
    showPanel(controller) { calls.push(['showPanel']); },
    loadURL(controller, url, provider) { calls.push(['loadURL', url, provider]); },
    navigateDaguanyuanCategory(controller, route) { calls.push(['navigate', route.url]); },
    showMessage() {},
  };
  vm.createContext(context);
  vm.runInContext(read('src/DaguanyuanMathSite.js'), context);
  context.MathSite = context.__DAGUANYUAN_MATH_SITE_GLOBAL__;
  vm.runInContext(snippet, context);

  const controller = {};
  context.openDaguanyuanCategory(controller, 'https://math.cxyonly.fans/lists/complete');
  assert.deepEqual(calls, [['showPanel'], ['loadURL', 'https://math.cxyonly.fans/lists/complete', 'daguanyuan']]);

  calls.length = 0;
  context.openDaguanyuanCategory(controller, 'https://www.cxyonly.fans/math/practice/321');
  assert.deepEqual(calls, [['navigate', 'https://www.cxyonly.fans/math/practice/321']]);
});

function addonRuntime(overrides = {}) {
  let methods;
  const calls = [], messages = [];
  const focused = { noteId: 'focused-note' };
  const source = { notebookId: 'nb-1', parentNoteId: 'p-1', sourcePath: ['高等数学', '极限'] };
  const context = {
    console, JSB: { defineClass(name, value) { methods = value; return {}; } },
    __DAGUANYUAN_FOCUS_NEXT_CORE_GLOBAL__: {
      categoryJumpEnabled() { return true; },
      currentCategorySource() { return source; },
      navigationNote() { return focused; },
      currentQuestionContext() { return { source, progress: { index: 2 } }; },
      showMessage(owner, message) { messages.push(message); },
    },
    __DAGUANYUAN_CATEGORY_MAPPING_STORE_GLOBAL__: {
      binding408ForSource() { return undefined; },
      bindingForSource() { return overrides.binding; },
    },
    __DAGUANYUAN_CATEGORY_ROUTES_GLOBAL__: {
      resultForCategoryId(id) { calls.push(['resultForCategoryId', id]); return { status: 'resolved', categoryId: id }; },
      resolve(path) { calls.push(['resolve', path]); return { status: 'resolved', categoryId: 77 }; },
      urlFor(result) { return 'https://www.cxyonly.fans/math/practice/' + result.categoryId; },
      questionRouteFor(result, index) { return { provider: 'math', categoryId: result.categoryId, questionNumber: index }; },
    },
    __DAGUANYUAN_WEB_PANEL_GLOBAL__: {
      openDaguanyuanCategory(controller, url) { calls.push(['openCategory', url]); },
      openDaguanyuanQuestion(controller, route) { calls.push(['openQuestion', plain(route)]); },
      open408Question(controller, url, index) { calls.push(['open408', url, index]); },
      prepareCategoryBinding(controller, reason) { calls.push(['prepareBinding', reason]); },
    },
    __DAGUANYUAN_MATH_IMPORT_GLOBAL__: {
      linkedQuestion(note) { assert.equal(note, focused); return overrides.link; },
    },
  };
  vm.createContext(context);
  vm.runInContext(read('src/DaguanyuanMathSite.js'), context);
  context.self = { panelController: { name: 'panel' } };
  vm.runInContext(read('src/WebAddon.js'), context);
  context.createDaguanyuanBridgeAddon('/addon');
  return { methods, context, calls, messages };
}

test('openFocusCategory 优先打开绑定记录中的 targetURL，旧绑定仍走分类路由', () => {
  const v2 = addonRuntime({ binding: { targetCategoryId: 99, targetURL: 'https://math.cxyonly.fans/lists/complete' } });
  v2.methods.openFocusCategory();
  assert.deepEqual(v2.calls, [['openCategory', 'https://math.cxyonly.fans/lists/complete']]);

  const v1 = addonRuntime({ binding: { targetCategoryId: 321 } });
  v1.methods.openFocusCategory();
  assert.deepEqual(v1.calls, [['resultForCategoryId', 321], ['openCategory', 'https://www.cxyonly.fans/math/practice/321']]);
});

test('locateQuestion 对带 v2 来源链接的导入卡直达原题，旧版链接保持分类定位', () => {
  const qURL = 'https://math.cxyonly.fans/questions/Q14';
  const v2 = addonRuntime({ link: { id: 14, provider: 'math', url: qURL } });
  v2.methods.locateQuestion();
  assert.deepEqual(v2.calls, [['openQuestion', { provider: 'math', url: qURL, questionId: 14, imported: true }]]);
  assert.deepEqual(v2.messages, []);

  // 旧版数字题号链接不是 v2，继续走原有分类定位。
  const v1 = addonRuntime({ link: { id: 14, provider: 'math', url: 'https://math.cxyonly.fans/questions/14' } });
  v1.methods.locateQuestion();
  assert.deepEqual(v1.calls, [['resolve', ['高等数学', '极限']], ['openQuestion', { provider: 'math', categoryId: 77, questionNumber: 2 }]]);
});

// ===== 4. 删除笔记粘贴的静态契约 =====

test('笔记粘贴源码与入口引用已彻底移除，面板不再处理笔记回执', () => {
  assert.equal(existsSync(new URL('../src/DaguanyuanNotePaste.js', import.meta.url)), false);
  assert.equal(existsSync(new URL('../src/Daguanyuan408NotePaste.js', import.meta.url)), false);
  const mainSource = read('src/main.js');
  assert.doesNotMatch(mainSource, /DaguanyuanNotePaste|Daguanyuan408NotePaste/);
  const panelSource = read('src/WebPanelController.js');
  assert.doesNotMatch(panelSource, /noteAddSwitch|noteAddTitle|noteAddDescription|noteAddDivider|toggleNoteAddDisplay/);
  assert.doesNotMatch(panelSource, /__DAGUANYUAN_NOTE_PASTE_GLOBAL__|__DAGUANYUAN_408_NOTE_PASTE_GLOBAL__|notePasteOperation/);
  assert.doesNotMatch(panelSource, /add-note-result/);
});
