// 本地复用网页工具代码验证定位与导入本题按钮的位置，不连接网站账户或 MarginNote 数据库。
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const root = path.resolve(__dirname, '../..');
const port = 8768;
http.createServer((request, response) => {
  const url = new URL(request.url, `http://127.0.0.1:${port}`);
  if (url.pathname === '/bridge.js') {
    const source = fs.readFileSync(path.join(root, 'src/DaguanyuanMathSite.js'), 'utf8') + '\n' + fs.readFileSync(path.join(root, 'src/DaguanyuanWebsiteBridge.js'), 'utf8')
      .replaceAll('/^www\\.408os\\.cn$/i', '/^127\\.0\\.0\\.1$/i')
      .replaceAll('/(^|\\.)cxyonly\\.fans$/i', '/^127\\.0\\.0\\.1$/i')
      .replace('"daguanyuanbridge://" + command', '"about:blank#" + command');
    response.writeHead(200, { 'Content-Type': 'text/javascript; charset=utf-8', 'Cache-Control': 'no-store' });
    response.end(source); return;
  }
  const math = url.pathname.startsWith('/math/practice/');
  const metadata = math ? '<strong class="tag">1</strong><button class="tag" data-question-source>2026数二（1） ▷</button><span class="tag" data-question-category-paths>高等数学 / 极限 / 函数</span>'
    : '<span class="tag year-tag">2026</span><span class="tag index-tag">第44题</span><span class="tag score-tag score">10分</span>';
  const header = math ? `<li data-learning-question-id="843"><article data-learning-question-card><header><div>${metadata}</div></header></article></li>`
    : `<div class="question-card"><div class="question-header"><div class="header-tags">${metadata}</div></div><div class="question-content"><p>假定计算机 C 的部分数据通路如图所示。</p></div></div>`;
  const html = `<!doctype html><meta charset="utf-8"><title>题目工具位置验证</title>
  <style>body{background:#f5f6f8;color:#263039;font:16px system-ui;margin:0;padding:32px}main{max-width:1120px;margin:auto}h1{font-size:22px;margin:0 0 20px}nav{display:flex;gap:16px;margin-bottom:24px}a{color:#2572d2}.panel{background:white;border-radius:14px;padding:24px;margin:16px 0;border:1px solid #e3e6ea}.settings{display:flex;gap:30px}label{display:flex;align-items:center;gap:10px;font-weight:600}input[type=checkbox]{width:18px;height:18px}.tag{display:inline-flex;padding:9px 10px;border-radius:6px;border:1px solid #e1e5e8;background:#f4f5f6;font-size:14px;line-height:1.4}.year-tag{color:#15996e;background:#edf9f4}.score{color:#a7791c;background:#fffbf3}.header-tags,header>div{display:flex;align-items:center;gap:4px;flex-wrap:wrap}.question-header,header{padding-bottom:24px;border-bottom:1px solid #e3e6ea}li{list-style:none}p{line-height:1.8}.caption{font-size:14px;color:#6b7580}button{cursor:pointer;padding:6px 12px}</style>
  <main><h1>题目工具 · 本地位置验证</h1><nav><a href="/exercise?year=2026">408</a><a href="/math/practice/2">数学</a></nav>
  <div class="panel"><div class="settings"><label><input id="locate-toggle" type="checkbox" checked>显示定位卡片</label><label><input id="toggle" type="checkbox">显示导入本题</label></div><p class="caption">两个开关独立；工具显示在元数据右侧，使用相同的白底描边样式。</p></div>
  <section class="panel">${header}${math ? '<p>已知函数表达式，求函数并指出其定义域。</p>' : ''}<p class="caption">${math ? '数学' : '408'}题目页面按钮位置样例</p></section>
  <p id="result">等待操作</p>
  </main><script src="/bridge.js"></script><script>
  const bridge = __DAGUANYUAN_WEBSITE_BRIDGE_GLOBAL__;
  // 第二参数即使传 true 也不应生成「添加笔记」按钮。
  eval(bridge.practiceScript(true, true)); eval(bridge.singleImportScript(false));
  const locate = document.querySelector('#locate-toggle'), single = document.querySelector('#toggle');
  locate.onchange = function(){eval(bridge.practiceScript(locate.checked, true))};
  single.onchange = function(){eval(bridge.singleImportScript(this.checked))};
  const observer = new MutationObserver(function(records){records.forEach(function(record){record.addedNodes.forEach(function(frame){if(frame.tagName==='IFRAME'){const action=frame.src.split('#')[1];document.querySelector('#result').textContent=decodeURIComponent(action);}})})});
  observer.observe(document.body,{childList:true});
  </script>`;
  response.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' });
  response.end(html);
}).listen(port, '127.0.0.1', () => console.log(`题目工具验证：http://127.0.0.1:${port}/exercise?year=2026`));
