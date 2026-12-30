var __DAGUANYUAN_MATH_API_GLOBAL__ = (function () {
  const API_ROOT = __DAGUANYUAN_MATH_SITE_GLOBAL__.url('/api/questions');
  const PAGE_SIZE = 20;
  let nextRequestAt = 0;

  function delay(milliseconds, check) {
    return new Promise(function (resolve, reject) {
      function tick(remaining) {
        try {
          if (check) check();
          if (remaining <= 0) { resolve(); return; }
          // 短间隔检查取消状态，避免限流等待时停止按钮失效。
          const step = Math.min(200, remaining);
          NSTimer.scheduledTimerWithTimeInterval(step / 1000, false, function () { tick(remaining - step); });
        } catch (error) { reject(error); }
      }
      tick(milliseconds);
    });
  }

  function limitedError(milliseconds) {
    const error = new Error(milliseconds > 60000 ? '网站限流，请等待 ' + Math.ceil(milliseconds / 1000) + ' 秒后重试'
      : '网站访问过于频繁，自动重试后仍被限流，请稍后重新导入；已完成题卡保留');
    error.rateLimited = true; error.stopImport = true;
    return error;
  }

  function retryAfter(response, attempt) {
    const headers = nativeValue(response, 'allHeaderFields') || {};
    const key = Object.keys(headers).find(function (name) { return name.toLowerCase() === 'retry-after'; });
    const value = key ? text(headers[key]).trim() : '';
    const duration = /^\d+(?:\.\d+)?$/.test(value) ? Number(value) * 1000 : value ? Date.parse(value) - Date.now() : NaN;
    return Math.max(0, Number.isFinite(duration) ? duration : 5000 * Math.pow(2, attempt));
  }

  function positiveInteger(value, label) {
    const number = Number(value);
    if (!Number.isSafeInteger(number) || number < 1) throw new Error(`${label}无效`);
    return number;
  }

  function questionScope(value) {
    const scope = String(value || "");
    if (scope !== "complete" && scope !== "core" && scope !== "exam") {
      throw new Error("题库范围无效，请刷新数学页面后重试");
    }
    return scope;
  }

  function examSubject(value) {
    const subject = String(value || 'all');
    if (['all', 'math_1', 'math_2', 'math_3'].indexOf(subject) < 0) throw new Error('备考科目无效');
    return subject;
  }

  function isNil(value) {
    return value === null || typeof value === "undefined" || (typeof NSNull !== "undefined" && value instanceof NSNull);
  }

  function nativeValue(object, key) {
    const value = object && object[key];
    return typeof value === "function" ? value.call(object) : value;
  }

  function requestJSON(url, check, controller) {
    const address = __DAGUANYUAN_MATH_SITE_GLOBAL__.page(url);
    if (!address || address.hash || !/^\/api\/(?:questions(?:\/\d+|\?[\w.~=&%+-]+)|categories\?[\w=&%]+|question-lists|question-lists\/[a-zA-Z0-9_-]{1,100}(?:\?revision=[1-9]\d*|\/(?:directory|position)\?[\w=&%]+)?)$/.test(address.pathname + address.search)) {
      return Promise.reject(new Error("题目接口地址无效"));
    }
    function attempt(number) {
      if (check) check();
      const waiting = nextRequestAt - Date.now();
      if (waiting > 60000) return Promise.reject(limitedError(waiting));
      return delay(Math.max(0, waiting), check).then(function () {
        // 仅在网站返回 429 后等待；其他请求保持原有并发速度。
        if (nextRequestAt > Date.now()) return attempt(number);
        return controller ? requestFromPage(controller, url, check) : requestOnce(url);
      }).catch(function (error) {
        if (typeof __DAGUANYUAN_DIAGNOSTICS_GLOBAL__ !== 'undefined') __DAGUANYUAN_DIAGNOSTICS_GLOBAL__.error('math.request', error, { httpStatus: error.httpStatus, stage: url.indexOf('/api/categories') >= 0 ? '读取分类目录' : '读取题目' });
        if (error.httpStatus !== 429) throw error;
        const waiting = retryAfter(error.response, number);
        nextRequestAt = Math.max(nextRequestAt, Date.now() + waiting);
        if (number >= 3 || waiting > 60000) throw limitedError(waiting);
        return attempt(number + 1);
      });
    }
    return Promise.resolve().then(function () { return attempt(0); });
  }

  function requestOnce(url) {
    return new Promise(function (resolve, reject) {
      try {
        const request = NSMutableURLRequest.requestWithURL(NSURL.URLWithString(url));
        request.setHTTPMethod("GET");
        request.setTimeoutInterval(20);
        request.setAllHTTPHeaderFields({ Accept: "application/json" });
        NSURLConnection.sendAsynchronousRequestQueueCompletionHandler(request, NSOperationQueue.mainQueue(), function (response, data, error) {
          try {
            if (!isNil(error)) throw new Error(String(nativeValue(error, "localizedDescription") || error));
            const status = Number(nativeValue(response, "statusCode")) || 0;
            if (status < 200 || status >= 300) {
              const error = new Error(`题目接口请求失败：${status}`);
              error.httpStatus = status; error.response = response; throw error;
            }
            if (isNil(data) || Number(nativeValue(data, "length")) < 1) throw new Error("题目接口没有返回数据");
            resolve(NSJSONSerialization.JSONObjectWithDataOptions(data, 1));
          } catch (requestError) { reject(requestError); }
        });
      } catch (requestError) { reject(requestError); }
    });
  }

  function text(value) {
    return isNil(value) ? "" : String(value);
  }

  function summary(item) {
    const id = positiveInteger(item && item.id, "题目 ID");
    const categoryIds = [item.category_id].concat(item.category_ids || []).map(Number).filter(function (value) {
      return Number.isSafeInteger(value) && value > 0;
    });
    const categoryId = categoryIds[0] || 0;
    return {
      id,
      categoryId,
      categoryIds: categoryIds.filter(function (value, index) { return categoryIds.indexOf(value) === index; }),
      source: text(item.source),
      stem: text(item.stem),
      options: ["option_a", "option_b", "option_c", "option_d"].map(function (key) { return text(item[key]); }),
      questionType: text(item.question_type),
      serialNumber: Number(item.serial_number) || 0,
      categoryPath: text(item.category_full_path || item.category_name),
    };
  }

  function requestFromPage(controller, url, check) {
    if (!controller.webView) return Promise.reject(new Error('请先打开插件“数学”页并登录大观园，再返回导入页重试'));
    const view = controller.webView, token = 'catalog-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2);
    const page = 'window.__DAGUANYUAN_MATH_CATALOG_PAGE__', deadline = Date.now() + 30000;
    function evaluate(script) {
      if (check) check();
      if (controller.webView !== view) throw new Error('数学网页已关闭，请重新打开');
      return __DAGUANYUAN_IMPORT_SELECTION_GLOBAL__.evaluate({ webView: view }, script);
    }
    function poll() {
      if (Date.now() > deadline) throw new Error('数学数据读取超时，请重试');
      return evaluate(page + '.read(' + JSON.stringify(token) + ')').then(function (raw) {
        const state = JSON.parse(String(raw));
        if (state.status === 'error') {
          const error = new Error(state.error);
          if (Number.isInteger(state.httpStatus)) error.httpStatus = state.httpStatus;
          if ([401, 403, 428].indexOf(error.httpStatus) >= 0) error.stopImport = true;
          if (error.httpStatus === 429) error.response = { allHeaderFields: { 'Retry-After': String(state.retryAfter || '') } };
          throw error;
        }
        if (state.status === 'loading') return new Promise(function (resolve) { NSTimer.scheduledTimerWithTimeInterval(0.15, false, resolve); }).then(poll);
        if (state.status !== 'ready' || !Number.isSafeInteger(state.length) || state.length < 2 || state.length > 4 * 1024 * 1024) throw new Error('数学数据回执格式无效');
        const parts = []; let offset = 0;
        function take() {
          if (offset === state.length) return JSON.parse(parts.join(''));
          return evaluate(page + '.chunk(' + JSON.stringify(token) + ',' + offset + ')').then(function (raw) {
            const part = String(raw || '');
            if (!part.length || part.length > 65536 || offset + part.length > state.length) throw new Error('数学数据分块传输不完整');
            parts.push(part); offset += part.length; return take();
          });
        }
        return take();
      });
    }
    function cleanup() {
      return Promise.resolve().then(function () { return __DAGUANYUAN_IMPORT_SELECTION_GLOBAL__.evaluate({ webView: view }, page + '&&' + page + '.release(' + JSON.stringify(token) + ')'); }).catch(function () {});
    }
    return Promise.resolve().then(function () {
      const address = __DAGUANYUAN_MATH_SITE_GLOBAL__.page(url);
      return evaluate(__DAGUANYUAN_MATH_CATALOG_PAGE_SCRIPT__ + ';' + page + '.beginRead(' + JSON.stringify(token) + ',' + JSON.stringify(address.pathname + address.search) + ')');
    }).then(function (result) {
      if (String(result) !== 'accepted') throw new Error('分类读取未启动，请先打开插件“数学”页并登录');
      return poll();
    }).then(function (tree) { return cleanup().then(function () { return tree; }); }, function (error) {
      return cleanup().then(function () { throw error; });
    });
  }

  function categoryRecords(rawScope, rawSubject, controller, check) {
    const scope = questionScope(rawScope), subject = examSubject(rawSubject);
    const reading = requestJSON(__DAGUANYUAN_MATH_SITE_GLOBAL__.url('/api/categories?scope=' + scope + '&exam_subject=' + subject), check, controller);
    return reading.then(function (tree) {
      const records = [], seen = new Set();
      function visit(nodes, parent, depth) {
        if (!Array.isArray(nodes) || depth > 30) throw new Error('分类目录格式无效，请重试');
        nodes.forEach(function (node) {
          const id = positiveInteger(node && node.id, '分类 ID');
          const name = text(node.name).trim();
          // 原生 JSON 会用 NSNull 表示根分类的空父节点，需要先识别再转换。
          const parentId = isNil(node.parent_id) ? 0 : Number(node.parent_id);
          if (!name || seen.has(id) || parentId !== parent) throw new Error('分类目录格式无效，请重试');
          seen.add(id); records.push([id, parent, name]);
          visit(isNil(node.children) ? [] : node.children, id, depth + 1);
        });
      }
      visit(tree, 0, 0);
      return records;
    });
  }

  function homeListSelection(current, controller, check) {
    return requestJSON(__DAGUANYUAN_MATH_SITE_GLOBAL__.url('/api/question-lists'), check, controller).then(function (payload) {
      const rows = payload && payload.lists;
      if (!Array.isArray(rows)) throw new Error('未能读取首页题单清单，请刷新数学网页');
      const matches = rows.filter(function (row) { return row && String(row.name || '').trim() === current.homeListName; });
      // 首页用记录 ID 切换，练习链接使用 slug；网址过期时以选择器的实际名称为准。
      const selected = matches.find(function (row) { return String(row.id) === current.homeListId; })
        || (matches.length === 1 ? matches[0] : null);
      if (!selected) throw new Error(matches.length ? '有同名题单，请在左侧重新选择目标题单再定位' : '当前题单已变化，请重新选择题单');
      const listId = String(selected.slug || selected.id || '');
      const subject = selected.is_official && /-math-([123])$/.exec(listId);
      return { listId: listId, listRevision: positiveInteger(selected.revision, '题单版本'),
        scope: /^exam-chapters(?:-math-[123])?$/.test(listId) ? 'exam' : 'complete',
        examSubject: subject ? 'math_' + subject[1] : examSubject(current.examSubject) };
    });
  }

  function questionListDirectory(selection, controller, check, ownerKey, verifiedRevision) {
    if (!selection || !/^[a-zA-Z0-9_-]{1,100}$/.test(selection.listId)) throw new Error('题单标识无效');
    const base = __DAGUANYUAN_MATH_SITE_GLOBAL__.url('/api/question-lists/' + selection.listId);
    const revision = selection.listRevision ? positiveInteger(selection.listRevision, '题单版本') : 0;
    const query = 'exam_subject=' + examSubject(selection.examSubject) + '&scope=' + questionScope(selection.scope);
    const view = controller && controller.webView;
    const key = ownerKey && view ? JSON.stringify([String(ownerKey), selection.listId, revision, query]) : '';
    // 仅缓存当前账号和范围的目录；版本与登录权限仍逐次通过网页核验。
    let cache = controller && controller.__daguanyuanDirectoryCache;
    if (!key || !cache || cache.key !== key || cache.view !== view || Date.now() - cache.createdAt >= 30000) {
      cache = key ? { key, view, createdAt: Date.now(), revision: 0, data: null } : null;
      if (controller) controller.__daguanyuanDirectoryCache = cache;
    }
    function copy(directory) { return JSON.parse(JSON.stringify(directory)); }
    // 先取得真实题单版本，再固定目录和取题请求，避免题单更新时混用两版数据。
    // 首页已从同一账号的新鲜题单清单取得版本，省去一次单独的元数据请求。
    const readRevision = verifiedRevision && verifiedRevision === revision ? Promise.resolve(revision)
      : requestJSON(base + (revision ? '?revision=' + revision : ''), check, controller).then(function (payload) {
        const info = payload && payload.data && payload.data.revision ? payload.data : payload;
        return positiveInteger(info && info.revision, '题单版本');
      });
    return readRevision.then(function (actualRevision) {
      if (revision && revision !== actualRevision) throw new Error('题单版本已变化，请刷新数学页面后重试');
      if (check) check();
      if (cache && controller.__daguanyuanDirectoryCache === cache && controller.webView === view
        && Date.now() - cache.createdAt < 30000 && cache.revision === actualRevision && cache.data) return copy(cache.data);
      return requestJSON(base + '/directory?' + query + '&revision=' + actualRevision, check, controller).then(function (payload) {
        const directory = payload && payload.data && Array.isArray(payload.data.roots) ? payload.data : payload;
        if (!directory || !Array.isArray(directory.roots)) throw new Error('题单目录格式无效，请刷新数学页面后重试');
        const result = Object.assign({}, directory, { definition_revision: actualRevision });
        if (check) check();
        if (cache && controller.__daguanyuanDirectoryCache === cache && controller.webView === view) {
          cache.revision = actualRevision; cache.data = copy(result); cache.createdAt = Date.now();
        }
        return result;
      });
    }).catch(function (error) {
      if (controller && controller.__daguanyuanDirectoryCache === cache) controller.__daguanyuanDirectoryCache = null;
      throw error;
    });
  }

  function questionPage(categoryId, page, rawScope, rawSubject, controller, check) {
    const category = positiveInteger(categoryId, "分类 ID");
    const number = positiveInteger(page, "页码");
    const scope = questionScope(rawScope);
    const subject = examSubject(rawSubject);
    if (number > 1000) return Promise.reject(new Error("页码超出范围"));
    const url = `${API_ROOT}?category_id=${category}&include_children=false&page=${number}&per_page=${PAGE_SIZE}&scope=${scope}`
      + (typeof rawSubject === 'undefined' ? '' : '&exam_subject=' + subject);
    return requestJSON(url, check, controller).then(function (payload) {
      const data = payload && payload.data;
      if (!data || !Array.isArray(data.items)) throw new Error("题目列表格式无效");
      return {
        categoryId: category,
        page: number,
        pageSize: PAGE_SIZE,
        total: Math.max(0, Number(data.total) || 0),
        questions: data.items.map(function (item) {
          return Object.assign(summary(item), { importCategoryId: category });
        }),
      };
    });
  }

  function questionNavigationInfo(questionId, controller, check) {
    const id = positiveInteger(questionId, '题目 ID');
    return requestJSON(API_ROOT + '/' + id, check, controller).then(function (item) {
      if (!item || Number(item.id) !== id) throw new Error('原题信息无效');
      const info = summary(item);
      return { id: info.id, categoryId: info.categoryId, categoryIds: info.categoryIds };
    });
  }

  function questionListPosition(context, questionId, controller, check) {
    if (!context || !/^[a-zA-Z0-9_-]{1,100}$/.test(context.listId)) throw new Error('题单标识无效');
    const id = positiveInteger(questionId, '题目 ID'), revision = positiveInteger(context.listRevision, '题单版本');
    const query = 'question_id=' + id + '&per_page=30&revision=' + revision
      + '&category_id=' + positiveInteger(context.categoryId, '分类 ID') + '&include_children=true'
      + '&exam_subject=' + examSubject(context.examSubject) + '&scope=' + questionScope(context.scope) + '&external_categories=all';
    return requestJSON(__DAGUANYUAN_MATH_SITE_GLOBAL__.url('/api/question-lists/' + context.listId + '/position?' + query), check, controller).then(function (payload) {
      const result = payload && payload.data && typeof payload.data === 'object' ? payload.data : payload;
      if (!result || result.available !== true) throw new Error('这道原题不在保存的题单分类中，请核对来源分类');
      if (Number(result.question_id) !== id || Number(result.definition_revision) !== revision) throw new Error('原题或题单版本已变化，请刷新数学页面后重试');
      const position = positiveInteger(result.position, '原题位置'), page = positiveInteger(result.page, '原题页码');
      if (page !== Math.ceil(position / 30)) throw new Error('原题分页信息不一致，请刷新数学页面后重试');
      return { questionId: id, position, page };
    });
  }

  function practiceQuestionPage(context, page, controller, check) {
    const scope = questionScope(context.scope), subject = examSubject(context.examSubject);
    const number = positiveInteger(page, '页码');
    if (number > 1000) throw new Error('页码超出范围');
    const query = [];
    function set(key, value) { query.push(key + '=' + encodeURIComponent(String(value))); }
    if (context.categoryId) { set('category_id', positiveInteger(context.categoryId, '分类 ID')); set('include_children', 'true'); }
    if (context.conceptId) set('concept_id', positiveInteger(context.conceptId, '考点 ID'));
    if (!context.categoryId && !context.conceptId) throw new Error('请先进入具体分类或考点');
    if (context.listId) {
      if (!/^[a-zA-Z0-9_-]{1,100}$/.test(context.listId)) throw new Error('题单标识无效');
      set('question_list_id', context.listId);
      if (context.listRevision) set('question_list_revision', positiveInteger(context.listRevision, '题单版本'));
    }
    set('page', number); set('per_page', PAGE_SIZE); set('scope', scope); set('exam_subject', subject);
    [['query', 'q'], ['mastery', 'mastery'], ['sort', 'sort'], ['filters', 'filters'], ['externalCategories', 'external_categories']].forEach(function (pair) {
      if (context[pair[0]]) {
        const value = String(context[pair[0]]);
        if (value.length > 8000) throw new Error('题目筛选条件过长');
        set(pair[1], value);
      }
    });
    if (context.favorite) set('favorite', 'true');
    if (context.hasNote) set('has_note', 'true');
    return requestJSON(API_ROOT + '?' + query.join('&'), check, controller).then(function (payload) {
      const data = payload && payload.data;
      if (!data || !Array.isArray(data.items) || !Number.isSafeInteger(data.total) || data.total < 0) throw new Error('题目列表格式无效');
      return { page: number, pageSize: PAGE_SIZE, total: data.total, questions: data.items.map(summary) };
    });
  }

  function questionDetail(questionId, content, readImage, check, controller) {
    const id = positiveInteger(questionId, "题目 ID");
    return requestJSON(`${API_ROOT}/${id}`, check, controller).then(function (item) {
      if (check) check();
      if (!item || Number(item.id) !== id) throw new Error("题目详情格式无效");
      const result = summary(item);
      if (!result.categoryId) throw new Error("题目缺少分类信息");
      if (content === 'questionAnswer') {
        result.answer = text(item.correct_answer);
        result.explanation = text(item.answer_explanation);
      }
      return resolveImages(result, readImage);
    });
  }

  function imageData(reference) {
    const match = /^asset:\/\/sha256\/([0-9a-f]{64})$/.exec(reference);
    if (!match) return Promise.reject(new Error("题目图片引用无效"));
    return new Promise(function (resolve, reject) {
      try {
        const request = NSMutableURLRequest.requestWithURL(NSURL.URLWithString(__DAGUANYUAN_MATH_SITE_GLOBAL__.url('/api/v1/question-assets/' + match[1])));
        request.setHTTPMethod("GET");
        request.setTimeoutInterval(20);
        NSURLConnection.sendAsynchronousRequestQueueCompletionHandler(request, NSOperationQueue.mainQueue(), function (response, data, error) {
          try {
            if (!isNil(error)) throw new Error(String(nativeValue(error, "localizedDescription") || error));
            const status = Number(nativeValue(response, "statusCode")) || 0;
            if (status < 200 || status >= 300) throw new Error(`图片接口请求失败：${status}`);
            const length = Number(nativeValue(data, "length")) || 0;
            if (length < 8 || length > 4194304) throw new Error("题目图片大小无效");
            const headers = nativeValue(response, "allHeaderFields") || {};
            const type = String(headers["Content-Type"] || headers["content-type"] || "").split(";")[0].trim().toLowerCase();
            if (type !== "image/png") throw new Error("题目图片格式无效");
            const base64 = nativeValue(data, "base64Encoding");
            if (!base64) throw new Error("题目图片转换失败");
            resolve(`data:image/png;base64,${base64}`);
          } catch (requestError) { reject(requestError); }
        });
      } catch (requestError) { reject(requestError); }
    });
  }

  function resolveImages(question, readImage) {
    const contents = [question.stem].concat(question.options, [question.answer || '', question.explanation || '']);
    const refs = [];
    contents.forEach(function (content) {
      const found = String(content || "").match(/asset:\/\/sha256\/[0-9a-f]{64}/g) || [];
      found.forEach(function (reference) { if (refs.indexOf(reference) < 0) refs.push(reference); });
    });
    if (!refs.length) return Promise.resolve(question);
    if (refs.length > 32) return Promise.reject(new Error('本题图片超过 32 张，请分开导入'));
    return Promise.all(refs.map(readImage || imageData)).then(function (images) {
      if (images.reduce(function (count, data) { return count + String(data).length; }, 0) > 24 * 1024 * 1024) throw new Error('本题图片总量超过传输上限');
      let stem = question.stem;
      let options = question.options.slice();
      let answer = question.answer;
      let explanation = question.explanation;
      refs.forEach(function (reference, index) {
        stem = stem.split(reference).join(images[index]);
        options = options.map(function (option) { return option.split(reference).join(images[index]); });
        if (typeof answer === 'string') answer = answer.split(reference).join(images[index]);
        if (typeof explanation === 'string') explanation = explanation.split(reference).join(images[index]);
      });
      const resolved = Object.assign({}, question, { stem, options, hasBase64Image: true });
      if (typeof answer === 'string') resolved.answer = answer;
      if (typeof explanation === 'string') resolved.explanation = explanation;
      return resolved;
    });
  }

  // ===== 大观园 2.0 公开只读适配层：题目目录与官方题单均为匿名可读接口 =====
  const V2_ORIGIN = 'https://math.cxyonly.fans';
  const V2_CACHE_MS = 120000;
  let v2CatalogCache = null;
  let v2ListsCache = null;

  function v2Request(path, check) {
    if (!/^\/api\/v1\/study\/(?:catalog\?after=\d+|official-lists)$/.test(path)) {
      return Promise.reject(new Error('新版数学接口地址无效'));
    }
    if (check) check();
    return requestOnce(V2_ORIGIN + path);
  }

  function v2LoadCatalog(controller, check, force) {
    if (!force && v2CatalogCache && Date.now() - v2CatalogCache.createdAt < V2_CACHE_MS) {
      return Promise.resolve(v2CatalogCache);
    }
    const questions = [];
    const merged = {};
    let pageCount = 0;
    function finish() {
      const byCode = Object.create(null);
      questions.forEach(function (question) { byCode[question.id] = question; });
      function canonical(code) {
        let current = String(code || ''), guard = 0;
        while (!byCode[current] && merged[current] && guard < 10) { current = merged[current]; guard += 1; }
        return byCode[current] ? current : '';
      }
      return { createdAt: Date.now(), count: questions.length, byCode: byCode, merged: merged, canonical: canonical };
    }
    function next(after) {
      if (check) check();
      pageCount += 1;
      if (pageCount > 100) return Promise.reject(new Error('新版数学题目目录超过读取上限'));
      return v2Request('/api/v1/study/catalog?after=' + after, check).then(function (payload) {
        if (!payload || !Array.isArray(payload.items)) throw new Error('新版数学题目目录格式无效');
        payload.items.forEach(function (item) {
          if (!item || !item.question || typeof item.question !== 'object') return;
          const question = item.question;
          if (!/^Q[1-9]\d*$/.test(String(question.id || ''))) return;
          if (item.status === 'merged' || item.mergedIntoId) {
            if (item.mergedIntoId) merged[question.id] = String(item.mergedIntoId);
            return;
          }
          if (item.status !== 'active') return;
          if (typeof question.stem !== 'string' || !question.stem.trim()) return;
          questions.push(question);
        });
        if (payload.more && payload.cursor !== undefined && payload.cursor !== null && String(payload.cursor) !== String(after)) {
          return next(payload.cursor);
        }
        return finish();
      });
    }
    return next(0).then(function (catalog) {
      v2CatalogCache = catalog;
      return catalog;
    });
  }

  function v2LoadLists(controller, check, force) {
    if (!force && v2ListsCache && Date.now() - v2ListsCache.createdAt < V2_CACHE_MS) {
      return Promise.resolve(v2ListsCache);
    }
    return v2Request('/api/v1/study/official-lists', check).then(function (payload) {
      if (!payload || !Array.isArray(payload.items)) throw new Error('新版数学题单目录格式无效');
      const lists = payload.items.filter(function (item) {
        return item && typeof item.id === 'string' && /^[a-zA-Z0-9_-]{1,100}$/.test(item.id)
          && Array.isArray(item.questionIds) && typeof item.name === 'string';
      });
      if (!lists.length) throw new Error('新版数学题单目录为空');
      const byId = Object.create(null);
      lists.forEach(function (list) { byId[list.id] = list; });
      return { createdAt: Date.now(), revision: Number(payload.revision) || 0, items: lists, byId: byId };
    }).then(function (lists) {
      v2ListsCache = lists;
      return lists;
    });
  }

  function v2NormalizePath(path) {
    return (Array.isArray(path) ? path : []).map(function (name) { return String(name == null ? '' : name).trim(); }).filter(Boolean);
  }

  function v2PathId(path) {
    const parts = v2NormalizePath(path);
    if (!parts.length) return 1;
    const input = parts.join('\u001f');
    let first = 2166136261 >>> 0, second = 0x9e3779b9 >>> 0;
    for (let index = 0; index < input.length; index += 1) {
      const code = input.charCodeAt(index);
      first = Math.imul(first ^ code, 16777619) >>> 0;
      second = Math.imul(second ^ code, 2246822519) >>> 0;
    }
    const value = first * 2097152 + (second & 0x1fffff);
    return Number.isSafeInteger(value) && value > 0 ? value : 1;
  }

  function v2RecordsForPaths(pathList) {
    const records = [], known = Object.create(null), used = Object.create(null);
    (Array.isArray(pathList) ? pathList : []).forEach(function (rawPath) {
      const path = v2NormalizePath(rawPath);
      let parent = 0;
      for (let depth = 1; depth <= path.length; depth += 1) {
        const prefix = path.slice(0, depth), key = prefix.join('\u001f');
        if (!known[key]) {
          let id = v2PathId(prefix);
          while (used[id] && used[id] !== key) id += 1;
          known[key] = id; used[id] = key;
          records.push([id, parent, prefix[depth - 1]]);
        }
        parent = known[key];
      }
    });
    return records;
  }

  function v2PathsForQuestion(question, list) {
    const entry = list && list.directoryByQuestionId && list.directoryByQuestionId[question.id];
    if (entry) {
      if (Array.isArray(entry.paths) && entry.paths.length) {
        return entry.paths.map(v2NormalizePath).filter(function (path) { return path.length > 0; });
      }
      if (Array.isArray(entry.path) && entry.path.length) return [v2NormalizePath(entry.path)].filter(function (path) { return path.length > 0; });
      const legacy = v2NormalizePath([entry.subject, entry.chapter, entry.leaf]);
      if (legacy.length) return [legacy];
    }
    if (list && (list.kind === 'past-exam' || list.kind === 'mock')) {
      const group = list.kind === 'past-exam' ? '历年真题' : '模拟套卷';
      return [[group, list.name]];
    }
    if (question.topic && question.chapter) return [v2NormalizePath([question.topic, question.chapter])];
    if (list && list.name) {
      const group = list.kind === 'mock' ? '模拟套卷' : list.kind === 'past-exam' ? '历年真题' : '官方题单';
      return [[group, list.name]];
    }
    return [['未分类']];
  }

  function v2PathStartsWith(path, prefix) {
    if (!prefix.length) return true;
    if (path.length < prefix.length) return false;
    for (let index = 0; index < prefix.length; index += 1) if (path[index] !== prefix[index]) return false;
    return true;
  }

  function v2PickPath(paths, selectedPath) {
    if (!selectedPath.length) return paths[0] || [];
    for (let index = 0; index < paths.length; index += 1) {
      if (v2PathStartsWith(paths[index], selectedPath)) return paths[index];
    }
    return null;
  }

  function v2AnswerText(question) {
    if (question.answerStatus === 'pending') return '';
    if (question.options && question.correctOptionIds && question.correctOptionIds.length) {
      return question.options.map(function (option, index) {
        return question.correctOptionIds.indexOf(option && option.id) >= 0 ? String.fromCharCode(65 + index) : '';
      }).filter(Boolean).join('、');
    }
    return text(question.referenceAnswer).trim();
  }

  function v2Summary(question, list, fullPath, selectedPath) {
    const id = positiveInteger(String(question.id).slice(1), '题目 ID');
    const path = v2NormalizePath(fullPath);
    const selected = v2NormalizePath(selectedPath);
    const prefixes = [];
    for (let depth = 1; depth <= path.length; depth += 1) prefixes.push(v2PathId(path.slice(0, depth)));
    const selectedId = selected.length && v2PathStartsWith(path, selected) ? v2PathId(selected) : 0;
    if (selectedId && prefixes.indexOf(selectedId) < 0) prefixes.push(selectedId);
    const categoryId = selectedId || v2PathId(path);
    const options = (question.options || []).map(function (option) {
      return typeof option === 'string' ? option : text(option && (option.label !== undefined ? option.label : option.text !== undefined ? option.text : option.content));
    }).filter(function (option) { return option !== ''; });
    return {
      id: id,
      questionCode: question.id,
      siteVersion: 2,
      categoryId: categoryId,
      categoryIds: prefixes,
      categoryPath: path.join(' / '),
      categoryPathArray: path,
      source: text(question.sourceLabel || question.shortTitle || '').trim() || '题目 ' + id,
      stem: text(question.stem),
      options: options,
      questionType: text(question.type),
      answerStatus: text(question.answerStatus),
      shortTitle: text(question.shortTitle),
      topic: text(question.topic),
      chapter: text(question.chapter),
      serialNumber: 0,
    };
  }

  function v2ListQuestions(listId, directoryPath, controller, check) {
    if (!/^[a-zA-Z0-9_-]{1,100}$/.test(String(listId || ''))) return Promise.reject(new Error('新版数学题单标识无效'));
    const selected = v2NormalizePath(directoryPath);
    return Promise.all([v2LoadCatalog(controller, check), v2LoadLists(controller, check)]).then(function (values) {
      const catalog = values[0], lists = values[1], list = lists.byId[String(listId)];
      if (!list) return null;
      const seen = Object.create(null), questions = [];
      (list.questionIds || []).forEach(function (rawId) {
        const code = catalog.canonical(rawId);
        if (!code) return;
        const question = catalog.byCode[code];
        if (!question) return;
        const paths = v2PathsForQuestion(question, list);
        const path = v2PickPath(paths, selected);
        if (!path) return;
        const item = v2Summary(question, list, path, selected);
        if (seen[item.id]) return;
        seen[item.id] = true;
        questions.push(item);
      });
      return { listId: list.id, name: list.name, kind: list.kind || '', revision: lists.revision,
        directoryPath: selected, total: questions.length, questions: questions };
    });
  }

  function v2QuestionDetail(questionId, content, readImage, check, controller, options) {
    const id = positiveInteger(questionId, '题目 ID'), code = 'Q' + id;
    const settings = options || {};
    return Promise.all([v2LoadCatalog(controller, check), v2LoadLists(controller, check)]).then(function (values) {
      const catalog = values[0], lists = values[1];
      const canonical = catalog.canonical(code);
      if (!canonical || !catalog.byCode[canonical]) throw new Error('新版数学题目目录中未找到该题');
      const question = catalog.byCode[canonical];
      const selected = v2NormalizePath(settings.directoryPath);
      let list = settings.listId ? lists.byId[String(settings.listId)] : null;
      if (!list && settings.listKind === 'past-exam') {
        list = lists.items.find(function (item) {
          return item.kind === 'past-exam' && (item.questionIds || []).indexOf(code) >= 0;
        }) || null;
      }
      if (!list || (list.questionIds || []).indexOf(code) < 0 && (list.questionIds || []).indexOf(canonical) < 0) {
        list = (lists.byId.complete && (lists.byId.complete.questionIds || []).indexOf(code) >= 0) ? lists.byId.complete
          : (lists.byId.core && (lists.byId.core.questionIds || []).indexOf(code) >= 0) ? lists.byId.core
          : lists.items.find(function (item) { return item.directoryByQuestionId && (item.questionIds || []).indexOf(code) >= 0; }) || null;
      }
      const paths = v2PathsForQuestion(question, list);
      const path = v2PickPath(paths, selected) || paths[0] || [];
      const result = v2Summary(question, list, path, selected);
      if (content === 'questionAnswer') {
        result.answer = v2AnswerText(question);
        result.explanation = text(question.explanation).trim();
        result.answerPending = question.answerStatus === 'pending';
      }
      return result;
    });
  }

  const v2WorkspaceIndexes = new Map();
  const V2_SUBJECT_LABEL = { all: '', math_1: '数一', math_2: '数二', math_3: '数三' };

  // 导入页使用的分类树与题目索引：按新版官方题单目录构建，父节点包含全部后代。
  function v2CategoryRecords(rawScope, rawSubject, controller, check) {
    const scope = questionScope(rawScope), subject = examSubject(rawSubject), subjectLabel = V2_SUBJECT_LABEL[subject];
    return Promise.all([v2LoadCatalog(controller, check), v2LoadLists(controller, check)]).then(function (values) {
      const catalog = values[0], lists = values[1];
      const selectedLists = [];
      if (scope === 'exam') {
        lists.items.filter(function (item) { return item.kind === 'past-exam'; }).forEach(function (list) { selectedLists.push(list); });
      } else {
        const wanted = scope === 'core' ? lists.byId.core : lists.byId.complete;
        if (!wanted) throw new Error('新版数学基础题单不可用，请稍后重试');
        selectedLists.push(wanted);
      }
      const records = [], byCategory = Object.create(null), seenQuestion = Object.create(null);
      const pathById = Object.create(null), registeredPath = Object.create(null);
      function registerPath(path) {
        let parent = 0;
        for (let depth = 1; depth <= path.length; depth += 1) {
          const prefix = path.slice(0, depth), key = prefix.join('\u001f');
          let id = v2PathId(prefix);
          while (pathById[id] && pathById[id] !== key) id += 1;
          pathById[id] = key;
          if (!registeredPath[key]) {
            registeredPath[key] = id;
            records.push([id, parent, prefix[depth - 1]]);
          }
          parent = registeredPath[key];
        }
        return registeredPath[path.join('\u001f')] || 0;
      }
      selectedLists.forEach(function (list) {
        (list.questionIds || []).forEach(function (rawCode) {
          const code = catalog.canonical(rawCode), question = code && catalog.byCode[code];
          if (!question || seenQuestion[question.id]) return;
          if (subjectLabel && (!Array.isArray(question.examTypes) || question.examTypes.indexOf(subjectLabel) < 0)) return;
          const path = v2PathsForQuestion(question, list)[0] || [];
          if (!path.length) return;
          const item = v2Summary(question, list, path, []);
          item.importCategoryId = item.categoryId;
          seenQuestion[question.id] = true;
          registerPath(path);
          // 将该题放入沿目录路径的每一个祖先节点，方便按节点快速取题。
          for (let depth = 1; depth <= path.length; depth += 1) {
            const prefix = path.slice(0, depth).join('\u001f');
            let id = v2PathId(path.slice(0, depth));
            while (pathById[id] && pathById[id] !== prefix) id += 1;
            if (!byCategory[id]) byCategory[id] = [];
            byCategory[id].push(item);
          }
        });
      });
      const cacheKey = scope + '|' + subject;
      v2WorkspaceIndexes.set(cacheKey, { byCategory: byCategory, createdAt: Date.now() });
      while (v2WorkspaceIndexes.size > 6) v2WorkspaceIndexes.delete(v2WorkspaceIndexes.keys().next().value);
      return records;
    });
  }

  function v2QuestionPage(categoryId, page, rawScope, rawSubject, controller, check) {
    const category = positiveInteger(categoryId, '分类 ID'), number = positiveInteger(page, '页码');
    if (number > 10000) return Promise.reject(new Error('页码超出范围'));
    const scope = questionScope(rawScope), subject = examSubject(rawSubject), cacheKey = scope + '|' + subject;
    function slice() {
      const index = v2WorkspaceIndexes.get(cacheKey);
      const items = (index && index.byCategory[category]) || [];
      const pageItems = items.slice((number - 1) * PAGE_SIZE, number * PAGE_SIZE);
      return { categoryId: category, page: number, pageSize: PAGE_SIZE, total: items.length, questions: pageItems };
    }
    if (v2WorkspaceIndexes.has(cacheKey)) return Promise.resolve(slice());
    return v2CategoryRecords(scope, subject, controller, check).then(slice);
  }

  const V2_LIST_CATEGORIES = ['official', 'community', 'past-exam', 'mock'];
  const v2ListWorkspaceIndexes = new Map();

  function v2ListCategory(value) {
    const category = String(value || 'official');
    if (V2_LIST_CATEGORIES.indexOf(category) < 0) throw new Error('题单分类无效，请重新选择');
    return category;
  }

  function v2MatchesListCategory(list, category) {
    if (category === 'official') return list.category === '官方题单' || (!list.category && list.kind === 'curated' && !list.communityAuthor);
    if (category === 'community') return list.category === '社区精选' || (!list.category && list.kind === 'curated' && Boolean(list.communityAuthor));
    if (category === 'past-exam') return list.kind === 'past-exam';
    return list.kind === 'mock';
  }

  // 与网站一致按「官方题单 / 社区精选 / 历年真题 / 模拟套卷」分类，顶层节点为网站题单原名。
  function v2WorkspaceCategories(rawCategory, rawSubject, controller, check) {
    const category = v2ListCategory(rawCategory), subject = examSubject(rawSubject), subjectLabel = V2_SUBJECT_LABEL[subject];
    return Promise.all([v2LoadCatalog(controller, check), v2LoadLists(controller, check)]).then(function (values) {
      const catalog = values[0], lists = values[1];
      const records = [], byCategory = Object.create(null);
      let nextTreeId = 1;
      const selectedLists = lists.items.filter(function (list) {
        if (!v2MatchesListCategory(list, category)) return false;
        // 真题与套卷自身带有考试类型，先按卷别筛选再按题目考试类型筛选。
        if (subjectLabel && category !== 'official' && category !== 'community'
          && Array.isArray(list.examTypes) && list.examTypes.length && list.examTypes.indexOf(subjectLabel) < 0) return false;
        return true;
      });
      selectedLists.forEach(function (list) {
        const listTreeId = nextTreeId++;
        records.push([listTreeId, 0, list.name]);
        const nodeIdByKey = Object.create(null);
        nodeIdByKey[list.name] = listTreeId;
        const seenInList = Object.create(null);
        (list.questionIds || []).forEach(function (rawCode) {
          const code = catalog.canonical(rawCode), question = code && catalog.byCode[code];
          if (!question || seenInList[question.id]) return;
          if (subjectLabel && Array.isArray(question.examTypes) && question.examTypes.length && question.examTypes.indexOf(subjectLabel) < 0) return;
          seenInList[question.id] = true;
          // 只有带目录数据的题单（官方题单/社区精选）展开目录树；真题与套卷直接挂在卷名节点下。
          const hasDirectory = Boolean(list.directoryByQuestionId && Object.keys(list.directoryByQuestionId).length);
          const dirPath = hasDirectory ? (v2PathsForQuestion(question, list)[0] || []) : [];
          const mnPath = [list.name].concat(dirPath);
          const item = v2Summary(question, list, mnPath, []);
          item.importCategoryId = listTreeId;
          let parentTreeId = listTreeId;
          // 目录中间节点按需建入树中，题目挂到最深目录节点下，同时汇总到各级祖先。
          const chain = [listTreeId];
          for (let depth = 1; depth <= dirPath.length; depth += 1) {
            const key = [list.name].concat(dirPath.slice(0, depth)).join('\u001f');
            let treeId = nodeIdByKey[key];
            if (!treeId) {
              treeId = nextTreeId++;
              nodeIdByKey[key] = treeId;
              records.push([treeId, parentTreeId, dirPath[depth - 1]]);
            }
            parentTreeId = treeId;
            chain.push(treeId);
          }
          chain.forEach(function (treeId) {
            if (!byCategory[treeId]) byCategory[treeId] = [];
            byCategory[treeId].push(item);
          });
        });
      });
      const cacheKey = category + '|' + subject;
      v2ListWorkspaceIndexes.set(cacheKey, { byCategory: byCategory, createdAt: Date.now() });
      while (v2ListWorkspaceIndexes.size > 8) v2ListWorkspaceIndexes.delete(v2ListWorkspaceIndexes.keys().next().value);
      return { records: records, listCategory: category, examSubject: subject, v2: true };
    });
  }

  function v2WorkspaceQuestionPage(categoryId, page, rawCategory, rawSubject, controller, check) {
    const categoryNodeId = positiveInteger(categoryId, '分类 ID'), number = positiveInteger(page, '页码');
    if (number > 10000) return Promise.reject(new Error('页码超出范围'));
    const category = v2ListCategory(rawCategory), subject = examSubject(rawSubject), cacheKey = category + '|' + subject;
    function slice() {
      const index = v2ListWorkspaceIndexes.get(cacheKey);
      const items = (index && index.byCategory[categoryNodeId]) || [];
      return { categoryId: categoryNodeId, page: number, pageSize: PAGE_SIZE, total: items.length,
        questions: items.slice((number - 1) * PAGE_SIZE, number * PAGE_SIZE) };
    }
    if (v2ListWorkspaceIndexes.has(cacheKey)) return Promise.resolve(slice());
    return v2WorkspaceCategories(category, subject, controller, check).then(slice);
  }

  return { homeListSelection, questionPage, practiceQuestionPage, questionDetail, positiveInteger, questionScope, examSubject, categoryRecords, questionListDirectory, questionNavigationInfo, questionListPosition, summary,
    v2LoadCatalog: v2LoadCatalog, v2LoadLists: v2LoadLists, v2ListQuestions: v2ListQuestions, v2QuestionDetail: v2QuestionDetail,
    v2PathId: v2PathId, v2RecordsForPaths: v2RecordsForPaths, v2PathsForQuestion: v2PathsForQuestion,
    v2NormalizePath: v2NormalizePath, v2Summary: v2Summary, v2AnswerText: v2AnswerText,
    v2CategoryRecords: v2CategoryRecords, v2QuestionPage: v2QuestionPage,
    v2WorkspaceCategories: v2WorkspaceCategories, v2WorkspaceQuestionPage: v2WorkspaceQuestionPage };
})();
