import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import { parseHTML } from 'linkedom';
import { withMathSite } from './helpers/math-site.mjs';

// 只读取现有源码，在独立 vm 上下文中用桩模块替代真实网络请求。
const page408Source = fs.readFileSync(new URL('../src/Daguanyuan408Page.js', import.meta.url), 'utf8');
const masterySource = withMathSite(fs.readFileSync(new URL('../web/src/DaguanyuanMasteryPage.js', import.meta.url), 'utf8'));

const PAGE_ORIGIN = 'https://www.408os.cn';
const CDN_ORIGIN = 'https://cdn.408os.cn';
const ENTRY_URL = CDN_ORIGIN + '/assets/main-test.js';
// 子模块必须相对入口模块地址解析，基准应为 cdn.408os.cn/assets/。
const cdnAsset = name => new URL(name, ENTRY_URL).href;

const TOKEN = 'cdn-test-token';
const tree = [{ id: 46, name: '计算机组成原理', children: [{ id: 50, name: '数据的机器表示', children: [
  { id: 53, name: '数据类型转换' }, { id: 54, name: '数据的大小端和对齐存储' },
] }] }];
const question = { question: { id: 9001, year: 2026, questionIndex: 1 } };

// 新版入口模块只导出无关命名空间，r/u 由静态导入的 user 子模块提供。
const ENTRY_TEXT = [
  'import{r as ee,u as ae,a as te}from"./user-Dsvc-test.js";',
  'import"./knowledge-helper-test.js";',
  'import"./knowledge-tree-test.js";',
  'import"./wdQuestionContent-test.js";',
  'import"./staticHtml-test.js";',
  'const __vite__mapDeps=["assets/knowledge-helper-test.js","assets/knowledge-tree-test.js","assets/wdQuestionContent-test.js","assets/staticHtml-test.js"];',
].join('');

function fetchResponse(text, init = {}) {
  const status = init.status === undefined ? 200 : init.status;
  return { ok: status >= 200 && status < 300, status, async text() { return String(text); } };
}

// 用 linkedom 提供的 DOM 解析能力模拟网站页面里的 DOMParser。
class DOMParserStub {
  parseFromString(html) {
    return parseHTML(/<html/i.test(html) ? html : '<html><head></head><body>' + html + '</body></html>').document;
  }
}

function create408(options = {}) {
  const entryURL = options.entry || ENTRY_URL;
  const imports = [];
  const requests = [];
  const fetches = [];
  const modules = options.modules || {};
  const resources = options.resources || {};
  const request = options.request || {
    async get(url, config) {
      requests.push({ url, params: config && config.params });
      if (url.includes('by-knowledge')) {
        if (options.knowledgeResponse) return options.knowledgeResponse(config.params.pageNum);
        return { rows: options.rows || [question], total: options.total === undefined ? 1 : options.total };
      }
      return options.rows || [question];
    },
  };
  const entryText = options.entryText !== undefined ? options.entryText : ENTRY_TEXT;
  const location = new URL(options.location || (PAGE_ORIGIN + '/exercise?knowledgeId=53'));
  const context = {
    console, URL, Map, Set, Promise, DOMParser: DOMParserStub,
    window: {
      location, setTimeout, clearTimeout,
      async fetch(url, config) {
        fetches.push({ url, options: config });
        if (Object.prototype.hasOwnProperty.call(resources, url)) return fetchResponse(resources[url]);
        if (url === entryURL) return fetchResponse(entryText);
        return fetchResponse('', { status: 404 });
      },
    },
    document: {
      querySelector(selector) {
        return String(selector).includes('script') ? { src: entryURL } : null;
      },
    },
    Function() {
      return async url => {
        imports.push(url);
        if (url === entryURL) return options.entryModule !== undefined ? options.entryModule : { default: { name: 'entry' } };
        if (Object.prototype.hasOwnProperty.call(modules, url)) return modules[url];
        if (url === cdnAsset('user-Dsvc-test.js')) return { r: request, u: () => ({ token: 'fake-site-token' }) };
        if (url === cdnAsset('knowledge-helper-test.js')) return { a() {} };
        if (url === cdnAsset('knowledge-tree-test.js')) return { k: tree };
        if (url === cdnAsset('wdQuestionContent-test.js')) {
          return { r() { return { question: { content: '<p>结构化题干</p>', options: [] } }; } };
        }
        if (url === cdnAsset('staticHtml-test.js')) return { d(text) { return text; } };
        throw new Error('测试未准备的模块：' + url);
      };
    },
  };
  vm.createContext(context);
  vm.runInContext(page408Source, context);
  const receiver = context.__DAGUANYUAN_408_PAGE_GLOBAL__;
  assert.equal(vm.runInContext(receiver.pageScript(TOKEN, options.target, options.workspace), context), 'true');
  return { context, state: context.window.__DAGUANYUAN_408_IMPORT_PAGE__, imports, requests, fetches };
}

async function settle408(state) {
  for (let attempt = 0; attempt < 200 && !state.ready && !state.error; attempt += 1) {
    await new Promise(resolve => setImmediate(resolve));
  }
  assert.ok(state.ready || state.error, '408 页面任务必须结束');
}

async function listing408(query, options = {}) {
  const run = create408({ ...options, location: PAGE_ORIGIN + '/exercise?' + query });
  await settle408(run.state);
  return { ...run, payload: run.state.ready ? JSON.parse(run.state.payload) : null, error: run.state.error };
}

const MASTERY_ENTRY_TEXT = 'import{r as ee,u as ae,a as te}from"./user-Dsvc-test.js";export{ee as r,ae as u};';

function createMastery(options = {}) {
  const storage = new Map([['token', '408-test-token'], ['token_expire', String(Date.now() + 60000)]]);
  const calls = [];
  const imports = [];
  const fetches = [];
  const user = { token: '408-test-token' };
  let score;
  const api = {
    async post(path, body, config) {
      calls.push({ path, body, config, method: 'POST' });
      score = body.score;
      return { id: '9876543210123456789', questionId: String(body.questionId), score };
    },
    async get(path, config) {
      calls.push({ path, config, method: 'GET' });
      return { question: { id: '1214' }, currentMastery: { score } };
    },
  };
  const entryURL = options.entry || ENTRY_URL;
  const entryText = options.entryText !== undefined ? options.entryText : MASTERY_ENTRY_TEXT;
  const context = {
    location: new URL(options.location || (PAGE_ORIGIN + '/exercise?year=2026')),
    URL, AbortController, setTimeout, clearTimeout,
    localStorage: { getItem: key => storage.get(key) }, navigator: {},
    document: { querySelector: () => ({ src: entryURL }) },
    async fetch(url, config) {
      fetches.push({ url, options: config });
      if (url === entryURL) return fetchResponse(entryText);
      return fetchResponse('', { status: 404 });
    },
    Function() {
      return async url => {
        imports.push(url);
        if (url === entryURL) return options.entryModule !== undefined ? options.entryModule : { default: { name: 'entry' } };
        if (url === cdnAsset('user-Dsvc-test.js')) return options.userModule !== undefined ? options.userModule : { r: api, u: () => user };
        throw new Error('测试未准备的模块：' + url);
      };
    },
  };
  context.window = context;
  vm.createContext(context);
  vm.runInContext(masterySource, context);
  return { context, storage, user, api: context.__DAGUANYUAN_MASTERY_PAGE__, calls, imports, fetches };
}

async function masteryResult(run, token) {
  for (let attempt = 0; attempt < 200; attempt += 1) {
    const result = JSON.parse(run.api.read(token));
    if (result.status !== 'loading') {
      // 等 .finally 清理超时定时器后再返回，避免拖住测试进程。
      await new Promise(resolve => setImmediate(resolve));
      return JSON.parse(run.api.read(token));
    }
    await new Promise(resolve => setImmediate(resolve));
  }
  throw new Error('掌握状态同步未在预期时间内结束');
}

test('408 新版 CDN 入口：从 user 子模块取得请求客户端，并按 CDN 基准加载目录与渲染模块', async () => {
  const result = await listing408('knowledgeId=53');
  assert.equal(result.error, '');
  assert.deepEqual(result.payload.ids, [9001]);
  assert.deepEqual(result.payload.category.path, ['计算机组成原理', '数据的机器表示', '数据类型转换']);
  assert.equal(result.payload.category.title, '数据类型转换');
  assert.deepEqual(result.requests.map(item => ({ url: item.url, params: JSON.parse(JSON.stringify(item.params)) })), [
    { url: '/api/zt/question/list-with-details-by-knowledge', params: { knowledgePointId: 53, pageNum: 1, pageSize: 47 } },
  ]);
  // 入口模块不直接导出 r.get，必须加载静态导入的 user-* 子模块；目录与渲染模块同样相对 CDN 入口解析。
  assert.deepEqual(result.imports, [
    ENTRY_URL,
    cdnAsset('user-Dsvc-test.js'),
    cdnAsset('knowledge-helper-test.js'),
    cdnAsset('knowledge-tree-test.js'),
    cdnAsset('wdQuestionContent-test.js'),
    cdnAsset('staticHtml-test.js'),
  ]);
  assert.ok(result.imports.slice(1).every(url => url.startsWith(CDN_ORIGIN + '/assets/')));
  assert.equal(result.fetches.length, 1);
  assert.equal(result.fetches[0].url, ENTRY_URL);
  assert.equal(result.fetches[0].options.credentials, 'same-origin');
});

test('408 静态题面请求使用 same-origin 凭据，重定向后的题干与答案解析仍可读取', async () => {
  const staticQuestion = {
    id: 81, year: 2026, questionIndex: 41, questionType: 2,
    mdContent: '/static/questions/2026/41.html',
    answerText: '/static/answers/2026/41.html',
    analysisText: '/static/analysis/2026/41.html',
  };
  // 模拟 fetch 跟随 302 到 CDN 后拿到的最终题面 HTML；这里只记录请求选项。
  const resources = {
    [PAGE_ORIGIN + '/static/questions/2026/41.html']: '<p>完整静态题干</p>',
    [PAGE_ORIGIN + '/static/answers/2026/41.html']: '<p>标准答案 C</p>',
    [PAGE_ORIGIN + '/static/analysis/2026/41.html']: '<p>解析过程</p>',
  };
  const run = await listing408('year=2026', { rows: [{ question: staticQuestion }], resources });
  assert.equal(run.error, '');
  assert.deepEqual(run.payload.ids, [81]);
  assert.equal(run.state.prepare(TOKEN, 0, 'questionAnswer'), true);
  await settle408(run.state);
  assert.equal(run.state.error, '');
  const prepared = JSON.parse(run.state.payload).question;
  assert.equal(prepared.stem, '完整静态题干');
  assert.equal(prepared.answer, '标准答案 C');
  assert.equal(prepared.explanation, '解析过程');
  const staticFetches = run.fetches.filter(call => call.url.includes('/static/'));
  assert.deepEqual(staticFetches.map(call => call.url), [
    PAGE_ORIGIN + '/static/questions/2026/41.html',
    PAGE_ORIGIN + '/static/answers/2026/41.html',
    PAGE_ORIGIN + '/static/analysis/2026/41.html',
  ]);
  // 所有资源下载（含静态入口文本）都应带 same-origin，避免跨域重定向后凭证导致 CORS 失败。
  for (const call of run.fetches) assert.equal(call.options.credentials, 'same-origin');
});

test('408 掌握页新版 CDN 入口：通过入口文本的 import 找到 user 模块并完成写入与回读', async () => {
  const run = createMastery();
  assert.equal(run.api.begin('t', 1214, 'mastered', '408'), 'ok');
  const result = await masteryResult(run, 't');
  assert.deepEqual(result, { status: 'ready', error: '', stage: 'verify_408_mastery', id: 1214, mastery: 'mastered', mode: 'mastery', provider: '408' });
  assert.deepEqual(run.imports, [ENTRY_URL, cdnAsset('user-Dsvc-test.js')]);
  assert.equal(run.calls.length, 2);
  assert.equal(run.calls[0].method, 'POST');
  assert.equal(run.calls[0].path, '/api/zt/question-mastery/mark');
  assert.deepEqual(JSON.parse(JSON.stringify(run.calls[0].body)), { questionId: 1214, score: 1, isUpdate: false });
  assert.equal(run.calls[1].method, 'GET');
  assert.equal(run.calls[1].path, '/api/zt/question/detail/1214');
  assert.equal(run.fetches.length, 1);
  assert.equal(run.fetches[0].url, ENTRY_URL);
  assert.equal(run.fetches[0].options.credentials, 'omit');
  assert.equal(run.fetches[0].options.redirect, 'error');
  assert.equal(run.fetches[0].options.cache, 'no-store');
  run.api.release('t');
});

test('408 导入页拒绝外部入口，入口文本没有可用 user 模块时明确报错且不请求接口', async () => {
  const external = await listing408('knowledgeId=53', { entry: 'https://example.com/assets/main-test.js' });
  assert.equal(external.payload, null);
  assert.match(external.error, /408 网站模块地址无效/);
  assert.deepEqual(external.imports, []);
  assert.equal(external.fetches.length, 0);
  assert.equal(external.requests.length, 0);

  const missing = await listing408('knowledgeId=53', { entryText: 'import{a}from"./knowledge-helper-test.js";export{a};' });
  assert.equal(missing.payload, null);
  assert.match(missing.error, /408 网站请求模块已变化/);
  assert.deepEqual(missing.imports, [ENTRY_URL]);
  assert.equal(missing.fetches.length, 1);
  assert.equal(missing.requests.length, 0);
});

test('408 掌握页拒绝外部入口，入口文本没有可用 user 模块时报告错误且不写入', async () => {
  for (const item of [
    { options: { entry: 'https://example.com/assets/main-test.js' }, error: /408 网站模块地址无效/, imports: [], fetches: 0 },
    { options: { entryText: 'import{a}from"./knowledge-helper-test.js";export{a};' }, error: /408 网站请求模块已变化/, imports: [ENTRY_URL], fetches: 1 },
  ]) {
    const run = createMastery(item.options);
    assert.equal(run.api.begin('t', 1214, 'mastered', '408'), 'ok');
    const result = await masteryResult(run, 't');
    assert.equal(result.status, 'error');
    assert.match(result.error, item.error);
    assert.equal(run.calls.length, 0);
    assert.deepEqual(run.imports, item.imports);
    assert.equal(run.fetches.length, item.fetches);
    run.api.release('t');
  }
});
