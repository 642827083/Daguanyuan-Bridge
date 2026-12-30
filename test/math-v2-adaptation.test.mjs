import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import { parseHTML } from 'linkedom';
import build from '../scripts/build-web.js';
import { withMathSite } from './helpers/math-site.mjs';

const read = file => withMathSite(fs.readFileSync(new URL('../' + file, import.meta.url), 'utf8'));
const rawRead = file => fs.readFileSync(new URL('../' + file, import.meta.url), 'utf8');
const plain = value => JSON.parse(JSON.stringify(value));

// ===== A. MathSite：新版路由与旧版路由并存 =====

test('A. MathSite 识别 2.0 的题单、Q 编号题目与练习路由，market/new 保留旧版', () => {
  const context = vm.createContext({});
  vm.runInContext(read('src/DaguanyuanMathSite.js'), context);
  const site = context.__DAGUANYUAN_MATH_SITE_GLOBAL__;

  const v2Pages = [
    ['https://math.cxyonly.fans/lists/complete', 'list'],
    ['https://math.cxyonly.fans/lists/core-math-2/', 'list'],
    ['https://math.cxyonly.fans/questions/Q14', 'question'],
    ['https://math.cxyonly.fans/practice/drill', 'practice'],
    ['https://math.cxyonly.fans/practice/paper', 'practice'],
    ['https://math.cxyonly.fans/practice/review', 'practice'],
  ];
  for (const [address, kind] of v2Pages) {
    const page = site.page(address);
    assert.equal(page.version, 2, address);
    assert.equal(page.path, new URL(address).pathname, address);
    assert.equal(site.siteVersion(address), 2, address);
    assert.equal(site.supports(address, 'question'), true, address);
    assert.equal(site.supports(address, 'tools'), true, address);
    assert.equal(site.supports(address, 'note'), false, address);
    assert.equal(site.supports(address, 'binding'), kind !== 'question', address);
    assert.equal(site.supports(address, 'category'), kind === 'list', address);
    assert.equal(site.supports(address, 'source'), kind === 'question', address);
  }
  assert.equal(site.supports('https://math.cxyonly.fans/questions/Q14#answer', 'source'), false);

  for (const [address, legacyPath] of [
    ['https://math.cxyonly.fans/lists/market', '/math/lists/market'],
    ['https://math.cxyonly.fans/lists/new', '/math/lists/new'],
    ['https://math.cxyonly.fans/questions/14', '/math/questions/14'],
    ['https://math.cxyonly.fans/math/questions/14', '/math/questions/14'],
    ['https://math.cxyonly.fans/practice/categories/42', '/math/practice/categories/42'],
    ['https://www.cxyonly.fans/math/practice/core-math-2/all/42', '/math/practice/core-math-2/all/42'],
  ]) {
    const page = site.page(address);
    assert.equal(page.version, 1, address);
    assert.equal(page.path, legacyPath, address);
    assert.equal(site.siteVersion(address), 1, address);
  }
  assert.equal(site.supports('https://math.cxyonly.fans/lists/market', 'question'), false);
  assert.equal(site.supports('https://math.cxyonly.fans/questions/14', 'question'), true);
});

test('A. questionURL 为新版 Q 编号和旧版数字题号分别生成地址', () => {
  const context = vm.createContext({});
  vm.runInContext(read('src/DaguanyuanMathSite.js'), context);
  const site = context.__DAGUANYUAN_MATH_SITE_GLOBAL__;
  assert.equal(site.questionURL('Q14'), 'https://math.cxyonly.fans/questions/Q14');
  assert.equal(site.questionURL('q14'), 'https://math.cxyonly.fans/questions/Q14');
  assert.equal(site.questionURL('Q14', 'https://math.cxyonly.fans/lists/complete'), 'https://math.cxyonly.fans/questions/Q14');
  assert.equal(site.questionURL(14, 'https://math.cxyonly.fans/lists/complete'), 'https://math.cxyonly.fans/questions/Q14');
  assert.equal(site.questionURL(14, 'https://math.cxyonly.fans/practice/drill'), 'https://math.cxyonly.fans/questions/Q14');
  // 旧版数字题号默认输出不能因 v2 适配而改变。
  assert.equal(site.questionURL(2345), 'https://math.cxyonly.fans/questions/2345');
  assert.equal(site.questionURL(2345, 'https://www.cxyonly.fans/math'), 'https://www.cxyonly.fans/math/questions/2345');
  assert.equal(site.questionURL(0), '');
  assert.equal(site.questionURL('Q0'), '');
});

// ===== B. WebsiteBridge：v2 题卡、目录助手与上下文 =====

function bridgePage(address, body = '') {
  const { document, Event } = parseHTML('<html><head></head><body>' + body + '</body></html>');
  const timers = [];
  const location = new URL(address);
  const window = {
    document, location, innerHeight: 700,
    addEventListener() {}, removeEventListener() {},
    getComputedStyle(node) { return node.style || {}; },
    localStorage: { getItem() { return null; } },
    setTimeout(fn) { timers.push(fn); return timers.length; }, clearTimeout() {},
  };
  const context = {
    console, URL, URLSearchParams, Event, document, location, window,
    setTimeout(fn) { timers.push(fn); return timers.length; }, clearTimeout() {},
    MutationObserver: class { observe() {} },
  };
  vm.createContext(context);
  vm.runInContext(read('src/DaguanyuanCategoryRoutes.js'), context);
  vm.runInContext(rawRead('src/DaguanyuanWebsiteBridge.js'), context);
  return {
    context, window, document, location, timers,
    bridge: context.__DAGUANYUAN_WEBSITE_BRIDGE_GLOBAL__,
    flush() { for (let attempt = 0; timers.length && attempt < 100; attempt += 1) timers.shift()(); },
  };
}

const V2_DIRECTORY_LABEL = '高等数学 / 函数极限与连续 / 函数 / 求函数表达式，展开目录';
const V2_DIRECTORY_PATH = ['高等数学', '函数极限与连续', '函数', '求函数表达式'];

test('B. WebsiteBridge 在 v2 题单页读取 Q 编号题卡，排除隐藏与插件节点并生成两个工具按钮', () => {
  const body = [
    '<section data-question-card="Q14"><div data-card-bar="top"><button type="button" data-question-source>2026 数一 第1题</button></div><article class="question-document">题干一</article></section>',
    '<section data-question-card="Q15"><div data-card-bar="top"><strong>2</strong><span data-question-source>2026 数二 第2题</span></div><article class="question-document">题干二</article></section>',
    '<section hidden><div data-question-card="Q16"><div data-card-bar="top"><span data-question-source>隐藏题</span></div></div></section>',
    '<section aria-hidden="true"><div data-question-card="Q17"><span data-question-source>无障碍隐藏题</span></div></section>',
    '<div data-question-card="Q0"><span data-question-source>无效编号</span></div>',
    '<div id="dgy-dialog"><div data-question-card="Q99"><span data-question-source>插件自身题目</span></div></div>',
    '<div id="dgy-toolbar"><div data-question-card="Q98"><span data-question-source>插件工具栏题目</span></div></div>',
  ].join('');
  const run = bridgePage('https://math.cxyonly.fans/lists/complete?revision=7&scope=core', body);
  vm.runInContext(run.bridge.questionDOMScript(), run.context);
  const snapshot = run.window.__DAGUANYUAN_QUESTION_DOM__.read();
  assert.equal(snapshot.page.provider, 'math');
  assert.equal(snapshot.page.siteVersion, 2);
  assert.equal(snapshot.page.supported, true);
  assert.deepEqual(Array.from(snapshot.questions, question => question.id), [14, 15]);
  const first = snapshot.questions[0];
  assert.equal(first.title, '2026 数一 第1题');
  assert.equal(first.questionCode, 'Q14');
  assert.equal(first.siteVersion, 2);
  assert.deepEqual(plain(first.target), { provider: 'math', url: 'https://math.cxyonly.fans/questions/Q14', id: 14, questionCode: 'Q14', siteVersion: 2 });
  const second = snapshot.questions[1];
  assert.equal(second.title, '2026 数二 第2题');
  assert.equal(second.questionCode, 'Q15');
  assert.deepEqual(plain(second.target), { provider: 'math', url: 'https://math.cxyonly.fans/questions/Q15', id: 15, questionCode: 'Q15', siteVersion: 2 });
  assert.equal(first.metadata, run.document.querySelector('[data-question-card="Q14"] [data-card-bar="top"]'));
  assert.equal(second.metadata, run.document.querySelector('[data-question-card="Q15"] [data-card-bar="top"]'));

  vm.runInContext(run.bridge.practiceScript(true, true), run.context);
  vm.runInContext(run.bridge.singleImportScript(true), run.context);
  run.flush();
  const card14 = run.document.querySelector('[data-question-card="Q14"]');
  const card15 = run.document.querySelector('[data-question-card="Q15"]');
  const buttons14 = Array.from(card14.querySelectorAll('[data-daguanyuan-question-target]'));
  const buttons15 = Array.from(card15.querySelectorAll('[data-daguanyuan-question-target]'));
  assert.deepEqual(buttons14.map(button => button.textContent), ['定位卡片', '导入本题']);
  assert.deepEqual(buttons15.map(button => button.textContent), ['定位卡片', '导入本题']);
  for (const button of buttons14.concat(buttons15)) assert.equal(button.disabled, false);
  assert.equal(run.document.querySelectorAll('[data-daguanyuan-question-target]').length, 4);
  assert.equal(card14.querySelector('[data-daguanyuan-practice-locate-card]').getAttribute('data-daguanyuan-practice-locate-card'), '14');
  assert.deepEqual(JSON.parse(buttons14[0].getAttribute('data-daguanyuan-question-target')), plain(first.target));
  assert.deepEqual(JSON.parse(buttons15[0].getAttribute('data-daguanyuan-question-target')), plain(second.target));
  assert.equal(run.window.__DAGUANYUAN_QUESTION_TOOLS__.finishNotePaste, undefined);

  // v2 数学卡片的定位命令显式携带 version=2。
  buttons14[0].dispatchEvent(new run.context.Event('click', { bubbles: true }));
  const locateFrames = run.document.querySelectorAll('iframe');
  const locateSrc = locateFrames[locateFrames.length - 1].getAttribute('src') || locateFrames[locateFrames.length - 1].src;
  assert.equal(locateSrc, 'daguanyuanbridge://locate-card?id=14&version=2');
  assert.equal(buttons14[0].disabled, true);
  run.window.__DAGUANYUAN_QUESTION_TOOLS__.finishLocate();
  run.flush();
  assert.equal(buttons14[0].disabled, false);

  buttons14[1].dispatchEvent(new run.context.Event('click', { bubbles: true }));
  const frames = run.document.querySelectorAll('iframe');
  const frame = frames[frames.length - 1];
  assert.ok(frame, '点击导入本题应发送原生命令');
  const src = frame.getAttribute('src') || frame.src;
  assert.match(src, /^daguanyuanbridge:\/\/import-single\?payload=/);
  assert.deepEqual(JSON.parse(decodeURIComponent(src.split('payload=')[1])), plain(first.target));
  assert.equal(buttons14[1].disabled, true);
  assert.equal(buttons14[1].textContent, '导入中…');
  run.window.__DAGUANYUAN_QUESTION_TOOLS__.finishImport();
  run.flush();
  assert.equal(buttons14[1].disabled, false);
  assert.equal(buttons14[1].textContent, '导入本题');
});

test('B. WebsiteBridge 从 v2 展开目录按钮与 treeitem 读取选中目录，并识别 activeListId', () => {
  const listPage = bridgePage('https://math.cxyonly.fans/lists/complete?revision=7&scope=core&examSubject=math_2',
    '<main><button aria-label="' + V2_DIRECTORY_LABEL + '">展开目录</button></main>');
  const importContext = JSON.parse(vm.runInContext(listPage.bridge.importContextScript(), listPage.context));
  assert.deepEqual(importContext, {
    url: 'https://math.cxyonly.fans/lists/complete?revision=7&scope=core&examSubject=math_2',
    siteVersion: 2, scope: 'core', examSubject: 'math_2', categoryId: 0, conceptId: 0,
    listId: 'complete', listRevision: 7, directoryPath: V2_DIRECTORY_PATH, mode: '', pageKind: 'list', questionCode: '',
    selection: { listId: 'complete', listRevision: 7 },
  });
  const navigation = JSON.parse(vm.runInContext(listPage.bridge.navigationContextScript(), listPage.context));
  assert.deepEqual(navigation, {
    url: 'https://math.cxyonly.fans/lists/complete?revision=7&scope=core&examSubject=math_2',
    ownerKey: '', scope: 'core', examSubject: 'math_2', homeListName: '', homeListId: '',
    selection: { listId: 'complete', listRevision: 7 }, siteVersion: 2, directoryPath: V2_DIRECTORY_PATH,
    pageKind: 'list', questionCode: '',
  });
  const binding = JSON.parse(vm.runInContext(listPage.bridge.bindingContextScript(), listPage.context));
  assert.equal(binding.siteVersion, 2);
  assert.equal(binding.categoryId, 0);
  assert.deepEqual(binding.directoryPath, V2_DIRECTORY_PATH);
  assert.deepEqual(binding.categoryPath, V2_DIRECTORY_PATH);
  assert.deepEqual(binding.selection, { listId: 'complete', listRevision: 7 });

  const practice = bridgePage('https://math.cxyonly.fans/practice/drill?scope=complete&examSubject=math_1',
    '<a href="/lists/core" aria-current="page">臻选题单</a><div role="treeitem" aria-selected="true"><span data-dir-label>线性代数</span><span data-dir-label>行列式</span></div>');
  const practiceContext = JSON.parse(vm.runInContext(practice.bridge.importContextScript(), practice.context));
  assert.equal(practiceContext.siteVersion, 2);
  assert.equal(practiceContext.pageKind, 'practice');
  assert.equal(practiceContext.mode, 'drill');
  assert.equal(practiceContext.listId, 'core');
  assert.equal(practiceContext.listRevision, 0);
  assert.deepEqual(practiceContext.directoryPath, ['线性代数', '行列式']);
  assert.equal(practiceContext.scope, 'complete');
  assert.equal(practiceContext.examSubject, 'math_1');
  const practiceNavigation = JSON.parse(vm.runInContext(practice.bridge.navigationContextScript(), practice.context));
  assert.equal(practiceNavigation.selection.listId, 'core');
  assert.equal(practiceNavigation.selection.listRevision, 0);
  assert.equal(practiceNavigation.pageKind, 'practice');
  assert.deepEqual(practiceNavigation.directoryPath, ['线性代数', '行列式']);
});

test('B. WebsiteBridge 读取 v2 题目页上下文，无目录时 binding 明确报错', () => {
  const questionPage = bridgePage('https://math.cxyonly.fans/questions/Q14?listId=complete&revision=7&scope=core', '<main>题干</main>');
  const importContext = JSON.parse(vm.runInContext(questionPage.bridge.importContextScript(), questionPage.context));
  assert.equal(importContext.siteVersion, 2);
  assert.equal(importContext.pageKind, 'question');
  assert.equal(importContext.questionCode, 'Q14');
  assert.equal(importContext.listId, 'complete');
  assert.equal(importContext.listRevision, 7);
  assert.deepEqual(importContext.directoryPath, []);
  const navigation = JSON.parse(vm.runInContext(questionPage.bridge.navigationContextScript(), questionPage.context));
  assert.equal(navigation.pageKind, 'question');
  assert.equal(navigation.questionCode, 'Q14');
  assert.equal(navigation.selection.listId, 'complete');
  assert.throws(() => vm.runInContext(questionPage.bridge.bindingContextScript(), questionPage.context), /请先打开数学题型练习页面/);

  const practicePage = bridgePage('https://math.cxyonly.fans/practice/drill?listId=complete&revision=7&scope=complete', '<main>练习</main>');
  assert.throws(() => vm.runInContext(practicePage.bridge.bindingContextScript(), practicePage.context), /请先在新版题单目录中选择一个具体分类/);
});

// ===== C. ImportPage：真实构建脚本下的 v2 选题导入 =====

function importPage(address, body = '') {
  const { document, Event } = parseHTML('<html><head></head><body>' + body + '</body></html>');
  const timers = [];
  const location = new URL(address);
  const window = {
    document, location, innerHeight: 700,
    addEventListener() {}, removeEventListener() {},
    getComputedStyle(node) { return node.style || {}; },
    localStorage: { getItem() { return null; } },
    setTimeout(fn) { timers.push(fn); return timers.length; }, clearTimeout() {},
  };
  const context = {
    console, URL, URLSearchParams, Event, document, location, window,
    setTimeout(fn) { timers.push(fn); return timers.length; }, clearTimeout() {},
    MutationObserver: class { observe() {} },
  };
  vm.createContext(context);
  vm.runInContext(build.pageScript(), context);
  return { context, window, document, location, api: window.__DAGUANYUAN_IMPORT_UI__ };
}

function v2CardsHtml(withDirectory) {
  return (withDirectory ? '<button aria-label="' + V2_DIRECTORY_LABEL + '">展开目录</button>' : '')
    + '<section data-question-card="Q14"><div data-card-bar="top"><button type="button" data-question-source>2026 数一 第1题</button></div><article class="question-document">题干一</article></section>'
    + '<section data-question-card="Q15"><div data-card-bar="top"><span data-question-source>2026 数二 第2题</span></div><article class="question-document">题干二</article></section>'
    + '<section hidden><div data-question-card="Q16"><article class="question-document">隐藏题</article></div></section>';
}

test('C. v2 题单有题卡时三按钮可用；有选中目录时 fullCategory=true 且快照含完整目录上下文', () => {
  const run = importPage('https://math.cxyonly.fans/lists/complete?revision=7&scope=core', v2CardsHtml(true));
  assert.equal(run.document.querySelector('#dgy-toolbar').hidden, false);
  const bind = run.document.querySelector('#dgy-toolbar [data-bind-category]');
  const direct = run.document.querySelector('#dgy-toolbar [data-import-current]');
  const selected = run.document.querySelector('#dgy-toolbar [data-scope="selected"]');
  for (const button of [bind, direct, selected]) {
    assert.equal(button.disabled, false);
    assert.equal(button.hidden, false);
  }
  selected.dispatchEvent(new run.context.Event('click', { bubbles: true }));
  const snapshot = JSON.parse(run.api.pageSnapshot());
  assert.equal(snapshot.provider, 'math');
  assert.equal(snapshot.source, '大观园数学 / 当前页面');
  assert.deepEqual(snapshot.questions.map(question => question.id), [14, 15]);
  assert.equal(snapshot.questions[0].title, '2026 数一 第1题');
  assert.equal(snapshot.questions[1].title, '2026 数二 第2题');
  assert.equal(snapshot.fullCategory, true);
  assert.equal(snapshot.importContext.siteVersion, 2);
  assert.equal(snapshot.importContext.listId, 'complete');
  assert.equal(snapshot.importContext.listRevision, 7);
  assert.equal(snapshot.importContext.scope, 'core');
  assert.equal(snapshot.importContext.pageKind, 'list');
  assert.deepEqual(snapshot.importContext.directoryPath, V2_DIRECTORY_PATH);
});

test('C. v2 题单未选目录时 fullCategory=false，listId 与当前已加载题卡仍可用', () => {
  const run = importPage('https://math.cxyonly.fans/lists/complete?revision=7&scope=complete', v2CardsHtml(false));
  const selected = run.document.querySelector('#dgy-toolbar [data-scope="selected"]');
  assert.equal(run.document.querySelector('#dgy-toolbar [data-bind-category]').disabled, false);
  assert.equal(run.document.querySelector('#dgy-toolbar [data-import-current]').disabled, false);
  assert.equal(selected.disabled, false);
  selected.dispatchEvent(new run.context.Event('click', { bubbles: true }));
  const snapshot = JSON.parse(run.api.pageSnapshot());
  assert.equal(snapshot.fullCategory, false);
  assert.equal(snapshot.importContext.siteVersion, 2);
  assert.equal(snapshot.importContext.listId, 'complete');
  assert.equal(snapshot.importContext.listRevision, 7);
  assert.deepEqual(snapshot.importContext.directoryPath, []);
  assert.deepEqual(snapshot.questions.map(question => question.id), [14, 15]);
  assert.equal(snapshot.source, '大观园数学 / 当前页面');
});

test('C. v2 练习页结合 treeitem 目录与页面题单链接识别题单，fullCategory=true', () => {
  const body = '<a href="/lists/core" aria-current="page">臻选题单</a>'
    + '<div role="treeitem" aria-selected="true"><span data-dir-label>线性代数</span><span data-dir-label>行列式</span></div>'
    + v2CardsHtml(false);
  const run = importPage('https://math.cxyonly.fans/practice/drill?scope=complete&examSubject=math_1', body);
  const selected = run.document.querySelector('#dgy-toolbar [data-scope="selected"]');
  assert.equal(selected.disabled, false);
  selected.dispatchEvent(new run.context.Event('click', { bubbles: true }));
  const snapshot = JSON.parse(run.api.pageSnapshot());
  assert.equal(snapshot.importContext.siteVersion, 2);
  assert.equal(snapshot.importContext.pageKind, 'practice');
  assert.equal(snapshot.importContext.mode, 'drill');
  assert.equal(snapshot.importContext.listId, 'core');
  assert.equal(snapshot.importContext.listRevision, 0);
  assert.equal(snapshot.importContext.scope, 'complete');
  assert.equal(snapshot.importContext.examSubject, 'math_1');
  assert.deepEqual(snapshot.importContext.directoryPath, ['线性代数', '行列式']);
  assert.equal(snapshot.fullCategory, true);
});

// ===== D. MathApi：v2 匿名只读数据映射 =====

const V2_QUESTION_PATHS = {
  Q14: ['高等数学', '函数极限与连续', '函数', '求函数表达式'],
  Q15: ['高等数学', '函数极限与连续', '函数', '函数的性质'],
  Q16: ['线性代数', '行列式', '行列式的计算'],
  Q17: ['线性代数', '矩阵', '矩阵的秩'],
  Q18: ['概率论与数理统计', '随机事件', '概率'],
};

function v2ApiRuntime() {
  const requests = [];
  const catalogPages = {
    0: { items: [
      { status: 'active', question: {
        id: 'Q14', stem: '求函数的表达式', type: 'single', answerStatus: 'answered', sourceLabel: '2026 数一 第1题',
        options: [{ id: 'q14-a', label: 'A', content: '选项甲' }, { id: 'q14-b', label: 'B', content: '选项乙' },
          { id: 'q14-c', label: 'C', content: '选项丙' }, { id: 'q14-d', label: 'D', content: '选项丁' }],
        correctOptionIds: ['q14-b'], explanation: ' 由题意可得 B。 ', shortTitle: '函数表达式', topic: '高等数学', chapter: '函数',
      } },
      { status: 'merged', mergedIntoId: 'Q14', question: { id: 'Q99', stem: '已合并到 Q14 的旧题', type: 'single' } },
      { status: 'active', question: {
        id: 'Q15', stem: '计算极限', type: 'fill', answerStatus: 'answered', referenceAnswer: ' x = 2 ',
        explanation: ' 直接代入。 ', sourceLabel: '2026 数二 第2题',
      } },
    ], more: true, cursor: 10 },
    10: { items: [
      { status: 'active', question: {
        id: 'Q17', stem: '求矩阵的秩', type: 'multiple', answerStatus: 'answered', sourceLabel: '2026 数二 第4题',
        options: [{ id: 'q17-a', label: 'A', content: '1' }, { id: 'q17-b', label: 'B', content: '2' },
          { id: 'q17-c', label: 'C', content: '3' }, { id: 'q17-d', label: 'D', content: '4' }],
        correctOptionIds: ['q17-a', 'q17-c'], explanation: ' A、C 两项正确。 ',
      } },
      { status: 'active', question: {
        id: 'Q16', stem: '计算行列式', type: 'short', answerStatus: 'answered', referenceAnswer: ' det = 6 ',
        explanation: ' 展开得 6。 ', sourceLabel: '2026 数一 第3题',
      } },
      { status: 'active', question: {
        id: 'Q18', stem: '等待补全的题', type: 'short', answerStatus: 'pending', referenceAnswer: ' 不应返回 ',
        explanation: ' 解析稍后补充。 ', sourceLabel: '2026 数三 第5题',
      } },
    ], more: false },
  };
  const listsPayload = {
    revision: 7,
    items: [
      { id: 'complete', name: '完整题单', kind: 'official', questionIds: ['Q15', 'Q99', 'Q17', 'Q14', 'Q16', 'Q18'],
        directoryByQuestionId: Object.fromEntries(Object.entries(V2_QUESTION_PATHS).map(([id, path]) => [id, { path }])) },
      { id: 'core', name: '臻选题单', kind: 'official', questionIds: ['Q14', 'Q16'],
        directoryByQuestionId: { Q14: { path: V2_QUESTION_PATHS.Q14 }, Q16: { path: V2_QUESTION_PATHS.Q16 } } },
    ],
  };
  function replyFor(url) {
    const address = new URL(url);
    if (address.pathname === '/api/v1/study/catalog') {
      const page = catalogPages[address.searchParams.get('after')];
      if (!page) throw new Error('测试未准备 catalog 分页：' + url);
      return page;
    }
    if (address.pathname === '/api/v1/study/official-lists') return listsPayload;
    throw new Error('测试未准备请求：' + url);
  }
  const context = {
    console,
    localStorage: { getItem() { throw new Error('新版公开接口不应读取登录凭据'); } },
    NSURL: { URLWithString(url) { return url; } },
    NSMutableURLRequest: { requestWithURL(url) {
      return {
        url, method: '', timeout: 0, headers: {},
        setHTTPMethod(value) { this.method = value; },
        setTimeoutInterval(value) { this.timeout = value; },
        setAllHTTPHeaderFields(headers) { this.headers = { ...headers }; },
      };
    } },
    NSOperationQueue: { mainQueue() { return {}; } },
    NSJSONSerialization: { JSONObjectWithDataOptions(data) { return data.payload; } },
    NSURLConnection: { sendAsynchronousRequestQueueCompletionHandler(request, queue, completion) {
      requests.push({ url: request.url, method: request.method, timeout: request.timeout, headers: request.headers });
      completion({ statusCode: 200 }, { length: 100, payload: replyFor(request.url) }, null);
    } },
  };
  vm.createContext(context);
  vm.runInContext(read('src/DaguanyuanCategoryRoutes.js'), context);
  vm.runInContext(read('src/DaguanyuanMathApi.js'), context);
  return {
    context, requests,
    api: context.__DAGUANYUAN_MATH_API_GLOBAL__,
    routes: context.__DAGUANYUAN_CATEGORY_ROUTES_GLOBAL__,
    // 若 v2 误走旧网页登录态或网页请求，会立即失败。
    controller: { webView: { evaluateJavaScript() { throw new Error('新版公开接口不应通过网页请求'); } } },
  };
}

test('D. v2 目录按 after 分页合并 merged 项，题单按顺序过滤目录前缀并生成完整分类映射', async () => {
  const run = v2ApiRuntime();
  const api = run.api;
  const selected = ['高等数学', '函数极限与连续'];
  const listing = await api.v2ListQuestions('complete', selected, run.controller);
  assert.equal(listing.listId, 'complete');
  assert.equal(listing.name, '完整题单');
  assert.equal(listing.kind, 'official');
  assert.equal(listing.revision, 7);
  assert.deepEqual(Array.from(listing.directoryPath), selected);
  assert.equal(listing.total, 2);
  // 题单顺序为 Q15、Q99(→Q14)、Q17、Q14、Q16、Q18；Q99 合并去重，Q16/Q17/Q18 不在所选目录前缀下。
  assert.deepEqual(Array.from(listing.questions, item => item.id), [15, 14]);
  const byId = {};
  listing.questions.forEach(item => { byId[item.id] = item; });
  const selectedId = api.v2PathId(selected);
  for (const item of listing.questions) {
    assert.equal(item.siteVersion, 2);
    assert.equal(item.categoryId, selectedId);
    assert.equal(item.questionCode, 'Q' + item.id);
    assert.deepEqual(Array.from(item.categoryIds), [
      api.v2PathId([selected[0]]), selectedId, api.v2PathId(V2_QUESTION_PATHS[item.questionCode].slice(0, 3)),
      api.v2PathId(V2_QUESTION_PATHS[item.questionCode]),
    ]);
    assert.deepEqual(Array.from(item.categoryPathArray), V2_QUESTION_PATHS[item.questionCode]);
    assert.equal(item.categoryPath, V2_QUESTION_PATHS[item.questionCode].join(' / '));
    assert.equal(item.answer, undefined);
    assert.equal(item.explanation, undefined);
  }
  assert.equal(byId[14].source, '2026 数一 第1题');
  assert.equal(byId[14].stem, '求函数的表达式');
  assert.equal(byId[14].questionType, 'single');
  assert.deepEqual(Array.from(byId[14].options), ['A', 'B', 'C', 'D']);
  assert.equal(byId[15].source, '2026 数二 第2题');
  assert.equal(byId[15].questionType, 'fill');
  assert.deepEqual(Array.from(byId[15].options), []);

  const deepPath = V2_QUESTION_PATHS.Q14;
  const deep = await api.v2ListQuestions('complete', deepPath, run.controller);
  assert.deepEqual(Array.from(deep.questions, item => item.id), [14]);
  assert.equal(deep.questions[0].categoryId, api.v2PathId(deepPath));
  assert.equal(deep.questions[0].categoryPathArray.length, 4);
  const linear = await api.v2ListQuestions('complete', ['线性代数'], run.controller);
  assert.deepEqual(Array.from(linear.questions, item => item.id), [17, 16]);
  assert.equal(linear.questions[0].questionType, 'multiple');
  assert.equal(linear.questions[0].source, '2026 数二 第4题');
  assert.deepEqual(Array.from(linear.questions[0].options), ['A', 'B', 'C', 'D']);
  assert.equal(linear.questions[0].categoryId, api.v2PathId(['线性代数']));
  assert.equal(linear.questions[1].questionType, 'short');

  const coreAll = await api.v2ListQuestions('core', [], run.controller);
  assert.deepEqual(Array.from(coreAll.questions, item => item.id), [14, 16]);
  assert.equal(coreAll.questions[0].categoryId, api.v2PathId(V2_QUESTION_PATHS.Q14));
  const coreLinear = await api.v2ListQuestions('core', ['线性代数'], run.controller);
  assert.deepEqual(Array.from(coreLinear.questions, item => item.id), [16]);
  assert.equal(coreLinear.questions[0].categoryId, api.v2PathId(['线性代数']));
  assert.equal(await api.v2ListQuestions('personal-only', [], run.controller), null);
  await assert.rejects(api.v2ListQuestions('bad id!', [], run.controller), /新版数学题单标识无效/);
});

test('D. v2QuestionDetail 映射单选/多选/填空/简答/pending/merged 的答案、解析与选项', async () => {
  const run = v2ApiRuntime();
  const api = run.api;
  const selected = ['高等数学', '函数极限与连续'];
  const single = await api.v2QuestionDetail(14, 'questionAnswer', undefined, undefined, run.controller, { listId: 'complete', directoryPath: selected });
  assert.equal(single.id, 14);
  assert.equal(single.questionCode, 'Q14');
  assert.equal(single.siteVersion, 2);
  assert.equal(single.questionType, 'single');
  assert.equal(single.source, '2026 数一 第1题');
  assert.equal(single.stem, '求函数的表达式');
  assert.deepEqual(Array.from(single.options), ['A', 'B', 'C', 'D']);
  assert.equal(single.answer, 'B');
  assert.equal(single.explanation, '由题意可得 B。');
  assert.equal(single.answerPending, false);
  assert.equal(single.categoryId, api.v2PathId(selected));
  assert.deepEqual(Array.from(single.categoryPathArray), V2_QUESTION_PATHS.Q14);

  const only = await api.v2QuestionDetail(14, 'question');
  assert.equal(only.answer, undefined);
  assert.equal(only.explanation, undefined);
  assert.equal(only.answerPending, undefined);
  assert.equal('answer' in only, false);
  assert.equal('explanation' in only, false);

  const fill = await api.v2QuestionDetail(15, 'questionAnswer');
  assert.equal(fill.questionType, 'fill');
  assert.equal(fill.answer, 'x = 2');
  assert.equal(fill.explanation, '直接代入。');
  assert.equal(fill.answerPending, false);
  assert.deepEqual(Array.from(fill.options), []);

  const short = await api.v2QuestionDetail(16, 'questionAnswer', undefined, undefined, run.controller, { listId: 'core', directoryPath: ['线性代数', '行列式'] });
  assert.equal(short.questionType, 'short');
  assert.equal(short.answer, 'det = 6');
  assert.equal(short.explanation, '展开得 6。');
  assert.equal(short.answerPending, false);
  assert.equal(short.categoryId, api.v2PathId(['线性代数', '行列式']));

  const multiple = await api.v2QuestionDetail(17, 'questionAnswer');
  assert.equal(multiple.questionType, 'multiple');
  assert.equal(multiple.answer, 'A、C');
  assert.equal(multiple.explanation, 'A、C 两项正确。');
  assert.deepEqual(Array.from(multiple.options), ['A', 'B', 'C', 'D']);

  const pending = await api.v2QuestionDetail(18, 'questionAnswer');
  assert.equal(pending.answerPending, true);
  assert.equal(pending.answer, '');
  assert.equal(pending.explanation, '解析稍后补充。');
  assert.equal(pending.referenceAnswer, undefined);

  const merged = await api.v2QuestionDetail(99, 'questionAnswer');
  assert.equal(merged.id, 14);
  assert.equal(merged.questionCode, 'Q14');
  assert.equal(merged.answer, 'B');
  await assert.rejects(api.v2QuestionDetail(404, 'questionAnswer'), /新版数学题目目录中未找到该题/);
});

test('D. v2 请求只读匿名公开接口，两页 catalog 与题单各请求一次，v2PathId/v2RecordsForPaths 稳定可用', async () => {
  const run = v2ApiRuntime();
  const api = run.api;
  const selected = ['高等数学', '函数极限与连续'];
  await api.v2ListQuestions('complete', selected, run.controller);
  await api.v2ListQuestions('complete', V2_QUESTION_PATHS.Q14, run.controller);
  await api.v2QuestionDetail(14, 'questionAnswer', undefined, undefined, run.controller, { listId: 'complete', directoryPath: selected });
  await api.v2QuestionDetail(16, 'questionAnswer');
  await api.v2QuestionDetail(18, 'questionAnswer');

  assert.equal(run.requests.length, 3);
  const catalog = run.requests.filter(item => item.url.includes('/api/v1/study/catalog')).map(item => item.url);
  assert.deepEqual(catalog, [
    'https://math.cxyonly.fans/api/v1/study/catalog?after=0',
    'https://math.cxyonly.fans/api/v1/study/catalog?after=10',
  ]);
  const lists = run.requests.filter(item => item.url.endsWith('/api/v1/study/official-lists'));
  assert.equal(lists.length, 1);
  assert.equal(lists[0].url, 'https://math.cxyonly.fans/api/v1/study/official-lists');
  for (const request of run.requests) {
    assert.equal(request.method, 'GET');
    assert.equal(request.timeout, 20);
    assert.equal(request.headers.Accept, 'application/json');
    assert.equal(request.headers.Authorization, undefined);
    assert.deepEqual(Object.keys(request.headers), ['Accept']);
  }

  assert.equal(api.v2PathId([]), 1);
  assert.equal(api.v2PathId([' 高等数学 ', '', '函数极限与连续']), api.v2PathId(['高等数学', '函数极限与连续']));
  assert.notEqual(api.v2PathId(['高等数学']), api.v2PathId(['线性代数']));
  assert.ok(Number.isSafeInteger(api.v2PathId(selected)) && api.v2PathId(selected) > 0);

  const paths = [V2_QUESTION_PATHS.Q14, V2_QUESTION_PATHS.Q16];
  const records = plain(api.v2RecordsForPaths(paths));
  const expected = [];
  const known = new Set();
  for (const path of paths) {
    let parent = 0;
    for (let depth = 1; depth <= path.length; depth += 1) {
      const prefix = path.slice(0, depth), key = prefix.join('\u001f');
      if (!known.has(key)) {
        const id = api.v2PathId(prefix);
        known.add(key);
        expected.push([id, parent, prefix[depth - 1]]);
        parent = id;
      } else {
        const found = expected.find(record => record[0] === api.v2PathId(prefix));
        parent = found[0];
      }
    }
  }
  assert.deepEqual(records, expected);
  assert.equal(records.length, 7);
  run.routes.replaceCatalog({ records });
  const route = run.routes.resultForCategoryId(api.v2PathId(V2_QUESTION_PATHS.Q16));
  assert.equal(route.status, 'resolved');
  assert.equal(route.categoryId, api.v2PathId(V2_QUESTION_PATHS.Q16));
  assert.deepEqual(Array.from(route.path), V2_QUESTION_PATHS.Q16);
});

// ===== E. 小集成：MathSelection / MathNavigation / WebPanelController 的 v2 分支 =====

function selectionRuntime() {
  const calls = { prepared: [], list: [], old: [], select: [], writes: [], verify: [], progress: [] };
  const context = { console };
  vm.createContext(context);
  vm.runInContext(read('src/DaguanyuanMathSelection.js'), context);
  context.__DAGUANYUAN_MATH_API_GLOBAL__ = {
    async v2ListQuestions(listId, directoryPath, controller, check) {
      calls.list.push({ listId, directoryPath: Array.from(directoryPath || []), controller });
      if (check) check();
      return { listId, name: '完整题单', kind: 'official', revision: 7, directoryPath: Array.from(directoryPath || []), total: 2,
        questions: [{ id: 15, source: '2026 数二 第2题', stem: '题干十五' }, { id: 14, source: '2026 数一 第1题', stem: '题干十四' }] };
    },
    async categoryRecords() { calls.old.push('categoryRecords'); throw new Error('v2 不应调用旧分类接口'); },
    async practiceQuestionPage() { calls.old.push('practiceQuestionPage'); throw new Error('v2 不应调用旧分页接口'); },
  };
  context.__DAGUANYUAN_CATEGORY_ROUTES_GLOBAL__ = { replaceCatalog() { calls.old.push('replaceCatalog'); throw new Error('v2 不应重写旧分类目录'); } };
  context.__DAGUANYUAN_MATH_IMPORT_GLOBAL__ = {
    selectQuestions(questions, accepted) {
      calls.select.push(Array.from(accepted));
      return questions.filter(question => accepted.includes(question.id));
    },
    preparedMathSession(addon, records, options) {
      calls.prepared.push({ addon, records, options: options && { siteVersion: options.siteVersion, listId: options.listId, directoryPath: Array.from(options.directoryPath || []) } });
      return {
        targetTitle: '测试学习集', check() {},
        async importQuestions(ids, categories, content, onProgress, check) {
          calls.writes.push({ ids: Array.from(ids), categories: JSON.parse(JSON.stringify(categories || {})), content });
          if (check) check();
          if (onProgress) onProgress({ phase: 'writing', processed: ids.length, total: ids.length, created: ids.length, answerAdded: 0, skipped: 0, failed: 0 });
          return { createdCount: ids.length, answerAddedCount: 0, skippedCount: 0, failed: [] };
        },
      };
    },
  };
  return { context, calls, selection: context.__DAGUANYUAN_MATH_SELECTION_GLOBAL__ };
}

test('E. MathSelection 的 v2 整类选题使用 v2ListQuestions 与 v2 会话，不调用旧 categoryRecords/questionPage', async () => {
  const run = selectionRuntime();
  const addon = { panelController: 'controller-stub' };
  const page = {
    provider: 'math', url: 'https://math.cxyonly.fans/lists/complete?revision=7&scope=core',
    questions: [{ id: 14, title: '2026 数一 第1题', summary: '题干十四' }],
    importContext: { siteVersion: 2, listId: 'complete', listRevision: 7, directoryPath: V2_DIRECTORY_PATH, categoryId: 0,
      conceptId: 0, scope: 'core', examSubject: 'math_1', pageKind: 'list' },
  };
  const plans = [];
  const confirmation = async plan => { plans.push(plan); return [14, 15]; };
  confirmation.check = () => {};
  confirmation.verify = async () => { run.calls.verify.push('verify'); };
  confirmation.content = 'questionAnswer';
  const result = await run.selection.importPage(addon, page, value => run.calls.progress.push(JSON.parse(JSON.stringify(value))), confirmation);
  assert.equal(result.createdCount, 2);
  assert.equal(result.total, 2);
  assert.equal(result.cancelled, undefined);
  assert.equal(run.calls.old.length, 0);
  assert.equal(run.calls.verify.length, 1);
  assert.equal(run.calls.prepared.length, 1);
  assert.equal(run.calls.prepared[0].addon, addon);
  assert.equal(run.calls.prepared[0].records, null);
  assert.deepEqual(run.calls.prepared[0].options, { siteVersion: 2, listId: 'complete', directoryPath: V2_DIRECTORY_PATH });
  assert.deepEqual(run.calls.list, [{ listId: 'complete', directoryPath: V2_DIRECTORY_PATH, controller: 'controller-stub' }]);
  assert.equal(plans.length, 1);
  assert.equal(plans[0].source, '大观园数学 / 当前题单分类');
  assert.equal(plans[0].target, '测试学习集');
  assert.deepEqual(plans[0].questions.map(question => question.id), [15, 14]);
  assert.deepEqual(plans[0].questions.map(question => question.title), ['2026 数二 第2题', '2026 数一 第1题']);
  assert.deepEqual(run.calls.select, [[14, 15]]);
  assert.deepEqual(run.calls.writes, [{ ids: [15, 14], categories: {}, content: 'questionAnswer' }]);
  assert.ok(run.calls.progress.some(value => value.phase === 'listing' && value.processed === 2 && value.total === 2));
});

test('E. MathSelection 的 v2 未选目录仅导入当前题卡，不读取整类也不调用旧接口', async () => {
  const run = selectionRuntime();
  const page = {
    provider: 'math', url: 'https://math.cxyonly.fans/lists/complete?revision=7&scope=complete',
    questions: [{ id: 14, title: '2026 数一 第1题', summary: '题干十四' }],
    importContext: { siteVersion: 2, listId: 'complete', listRevision: 7, directoryPath: [], categoryId: 0, conceptId: 0, scope: 'complete' },
  };
  const plans = [];
  const confirmation = async plan => { plans.push(plan); return false; };
  confirmation.check = () => {};
  const result = await run.selection.importPage({ panelController: 'controller-stub' }, page, null, confirmation);
  assert.equal(result.cancelled, true);
  assert.equal(result.total, 1);
  assert.equal(result.createdCount, 0);
  assert.equal(run.calls.list.length, 0);
  assert.equal(run.calls.old.length, 0);
  assert.equal(run.calls.writes.length, 0);
  assert.deepEqual(run.calls.prepared[0].options, { siteVersion: 2, listId: 'complete', directoryPath: [] });
  assert.equal(plans[0].source, '大观园数学 / 当前页面');
  assert.deepEqual(plans[0].questions.map(question => question.id), [14]);
});

function navigationRuntime() {
  const context = { console };
  vm.createContext(context);
  vm.runInContext(rawRead('src/DaguanyuanMathSite.js'), context);
  vm.runInContext(rawRead('src/DaguanyuanCategoryRoutes.js'), context);
  vm.runInContext(rawRead('src/DaguanyuanMathApi.js'), context);
  vm.runInContext(rawRead('src/DaguanyuanMathNavigation.js'), context);
  const api = context.__DAGUANYUAN_MATH_API_GLOBAL__;
  const oldCalls = [];
  for (const name of ['homeListSelection', 'questionListDirectory', 'practiceQuestionPage', 'questionNavigationInfo', 'questionListPosition']) {
    api[name] = async function () { oldCalls.push(name); throw new Error('v2 不应调用旧接口：' + name); };
  }
  const controller = { webView: { evaluateJavaScript() { oldCalls.push('webView'); throw new Error('v2 不应依赖网页上下文'); } } };
  const checks = [];
  return {
    context, api, oldCalls, controller, checks,
    routes: context.__DAGUANYUAN_CATEGORY_ROUTES_GLOBAL__,
    navigation: context.__DAGUANYUAN_MATH_NAVIGATION_GLOBAL__,
    check: () => checks.push(1),
  };
}

test('E. MathNavigation 的 v2 prepare/bindingTarget/currentCategoryRange 直接生成 Q 编号地址与合成分类', async () => {
  const run = navigationRuntime();
  const nav = run.navigation;
  const path = ['高等数学', '函数极限与连续'];
  const current = {
    siteVersion: 2, url: 'https://math.cxyonly.fans/lists/complete?revision=7&scope=core',
    selection: { listId: 'complete', listRevision: 7 }, directoryPath: path, scope: 'core', examSubject: 'math_1',
  };
  const prepared = await nav.prepare(run.controller, { siteVersion: 2, questionId: 14, questionNumber: 9, imported: true,
    url: 'https://math.cxyonly.fans/questions/Q14' }, current, run.check);
  assert.equal(prepared.url, 'https://math.cxyonly.fans/questions/Q14');
  assert.equal(prepared.questionId, 14);
  assert.equal(prepared.questionNumber, 0);
  assert.equal(prepared.imported, true);
  assert.equal(prepared.siteVersion, 2);
  assert.deepEqual(run.oldCalls, []);
  assert.ok(run.checks.length >= 1);

  const target = await nav.bindingTarget(run.controller, current, run.check);
  assert.equal(target.status, 'resolved');
  assert.equal(target.categoryId, run.api.v2PathId(path));
  assert.equal(target.name, '函数极限与连续');
  assert.deepEqual(Array.from(target.path), path);
  assert.equal(target.url, 'https://math.cxyonly.fans/lists/complete');
  assert.deepEqual(run.oldCalls, []);

  const range = await nav.currentCategoryRange(run.controller, current, run.check);
  assert.equal(range.target.status, 'resolved');
  assert.equal(range.target.categoryId, run.api.v2PathId(path));
  assert.equal(range.context.siteVersion, 2);
  assert.equal(range.context.listId, 'complete');
  assert.equal(range.context.listRevision, 7);
  assert.deepEqual(Array.from(range.context.directoryPath), path);
  assert.equal(range.context.categoryId, run.api.v2PathId(path));
  assert.equal(range.context.scope, 'core');
  assert.equal(range.context.examSubject, 'math_1');
  assert.deepEqual(run.oldCalls, []);

  await assert.rejects(nav.bindingTarget(run.controller, { ...current, directoryPath: [], categoryPath: [] }, run.check), /请先在新版题单目录中选择一个具体分类/);
  await assert.rejects(nav.currentCategoryRange(run.controller, { ...current, directoryPath: [] }, run.check), /请先在新版题单目录中选择一个具体分类/);
  assert.deepEqual(run.oldCalls, []);
});

test('E. WebPanelController 打开 v2 原题时直接使用 /questions/Q 地址，不进入旧分类定位', () => {
  const opened = [], messages = [], oldCalls = [];
  const context = {
    console,
    nativeValue(object, key) { const value = object && object[key]; return typeof value === 'function' ? value.call(object) : value; },
    showPanel() {}, loadURL(controller, url) { opened.push(url); }, showMessage(controller, message) { messages.push(message); },
    __DAGUANYUAN_WEBSITE_BRIDGE_GLOBAL__: { importContextScript() { oldCalls.push('importContext'); return 'context'; }, navigationContextScript() { oldCalls.push('navigationContext'); return 'context'; } },
    __DAGUANYUAN_MATH_NAVIGATION_GLOBAL__: { prepare() { oldCalls.push('navigation.prepare'); throw new Error('不应进入旧分类定位'); } },
    __DAGUANYUAN_408_ROUTES_GLOBAL__: { detailURL() { oldCalls.push('408.detailURL'); return ''; } },
    __DAGUANYUAN_AI_GLOBAL__: { open408() { oldCalls.push('ai.open408'); } },
  };
  vm.createContext(context);
  vm.runInContext(rawRead('src/DaguanyuanMathSite.js'), context);
  const panelSource = rawRead('src/WebPanelController.js');
  const start = panelSource.indexOf('function startDaguanyuanQuestionLocator(');
  vm.runInContext(panelSource.slice(start, panelSource.indexOf('function open408Question', start)), context);
  const controller = { currentContentPage: 'math', activePage: 'math', pendingQuestionLocator: { old: true }, questionLocatorRequestToken: 3 };
  context.openDaguanyuanQuestion(controller, { provider: 'math', imported: true, questionId: 14,
    url: 'https://math.cxyonly.fans/lists/complete?revision=7' });
  assert.deepEqual(opened, ['https://math.cxyonly.fans/questions/Q14']);
  assert.equal(controller.pendingQuestionLocator, undefined);
  assert.equal(controller.questionLocatorRequestToken, 4);
  assert.deepEqual(oldCalls, []);
  assert.match(messages.at(-1), /数学题目/);
  context.openDaguanyuanQuestion(controller, { provider: 'math', imported: true, questionId: 14, askAi: true,
    url: 'https://math.cxyonly.fans/lists/complete?revision=7' });
  assert.equal(opened[1], 'https://math.cxyonly.fans/questions/Q14?assistant=1');
  assert.deepEqual(oldCalls, []);
});
