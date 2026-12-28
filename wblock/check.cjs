const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const assert = require('node:assert/strict');
const source = fs.readFileSync(path.join(__dirname, 'fireflies.user.js'), 'utf8');
assert(source.includes('// @version      1.3.1'));
assert(source.includes('// @connect      api.deepseek.com'));
assert(source.includes('// @inject-into  content'));
assert(!/sk-[a-zA-Z0-9]{16,}/.test(source));
const nodes = new Map();
let lastFetch = null;
const context = {
  URL,
  fetch: async (url, opts) => { lastFetch = {url, opts}; return {status: 302}; },
  location: {origin: 'https://fireflies.chiculture.org.hk', href: 'https://fireflies.chiculture.org.hk/app/assignments', pathname: '/app/assignments'},
  document: {
    getElementById: () => null, querySelector: () => null, querySelectorAll: () => [],
    createElement: () => ({append(){}, className:'', textContent:'', href:'', target:'', rel:''}),
    createTextNode: (t) => t,
    body: {innerText: ''}, documentElement: {}
  },
  window: {open: () => 'orig'},
  lastRequest: null,
  setTimeout, clearTimeout,
  GM_getValue: (_k, d) => d,
  GM_setValue: () => {},
  GM_xmlhttpRequest(details) {
    context.lastRequest = details;
    setTimeout(() => details.onload({status: 200, responseText: '{"choices":[]}'}), 0);
    return {abort() {details.onabort();}};
  }
};
context.window.top = context.window;
context.window.self = context.window;
vm.createContext(context);
vm.runInContext(source.replace('  bootstrap();', `
  root = {getElementById(id) {
    if (!globalThis.nodes.has(id)) globalThis.nodes.set(id, {checked:false, replaceChildren(){}, append(){}, textContent:'', hidden:true});
    return globalThis.nodes.get(id);
  }};
  Object.assign(globalThis, {validateAssignment, validateAnswers, parseCompletion, callDeepSeek,
    discoverAssignments, isAssignmentCompleted, submitPage, handleExtendedLearning,
    setAutoRunning: (v, s) => { autoRunning = v; runToken = 1; autoState = s || defaultAutoState(); },
    getAutoState: () => autoState,
    cancel: () => cancelRequest?.()});
`), Object.assign(context, {nodes}));
const assignment = {article: 'Article', questions: [{question: 'Question', options: [{id:'rb_0_2', text:'B. Option'}]}]};
const answer = {question_number:1, option_id:'rb_0_2', reason:'Evidence', confidence:.9};
context.validateAssignment(assignment);
const completion = {choices:[{finish_reason:'stop',message:{content:JSON.stringify({answers:[answer]})}}]};
assert.equal(context.parseCompletion(completion, assignment)[0].option_id, answer.option_id);
completion.choices[0].finish_reason = 'length';
assert.throws(() => context.parseCompletion(completion, assignment), /finish_reason=length/);

// Verify unfinished assignment discovery filters out completed siblings under a shared wrapper
const makeLink = (href, text, cls = '', parent = null) => ({
  getAttribute: (name) => name === 'href' ? href : null,
  innerText: text, className: cls, parentElement: parent,
  querySelectorAll: () => []
});
const doneCard = {innerText: '2026-10-06 已完成 50/50分', className: 'card completed', matches: () => true, querySelectorAll: () => []};
const doneLink = makeLink('/app/assignments/2026-10-06', '查看答案', '', doneCard);
doneCard.querySelectorAll = (sel) => sel === 'a[href]' ? [doneLink] : [];
const todoCard = {innerText: '2026-10-07 尚未阅读 补做', className: 'card', matches: () => true, querySelectorAll: () => []};
const todoLink = makeLink('/app/assignments/2026-10-07', '阅读文章并答题', '', todoCard);
todoCard.querySelectorAll = (sel) => sel === 'a[href]' ? [todoLink] : [];
const sharedWrapper = {innerText: '本周已完成 1 篇', className: 'week', matches: () => false, querySelectorAll: (sel) => sel === 'a[href]' ? [doneLink, todoLink] : []};
doneCard.parentElement = sharedWrapper;
todoCard.parentElement = sharedWrapper;
const plainLink = makeLink('/app/assignments/2026-10-08/', '2026-10-08 文章', '', sharedWrapper);
sharedWrapper.querySelectorAll = (sel) => sel === 'a[href]' ? [doneLink, todoLink, plainLink] : [];
context.document.querySelectorAll = (sel) => sel === 'a[href]' ? [doneLink, todoLink, plainLink, todoLink] : [];
assert.deepEqual(Array.from(context.discoverAssignments()), ['/app/assignments/2026-10-07', '/app/assignments/2026-10-08']);
context.document.querySelectorAll = () => [];

(async () => {
  await context.callDeepSeek({model:'deepseek-flash'}, 'test-key');
  assert.equal(context.lastRequest.url, 'https://api.deepseek.com/chat/completions');
  assert.equal(context.lastRequest.anonymous, true);
  assert.equal(context.lastRequest.headers.Authorization, 'Bearer test-key');
  assert.equal(context.lastRequest.timeout, 240000);
  context.GM_xmlhttpRequest = (details) => {
    setTimeout(() => details.onload({status:401,responseText:''}),0);
    return {abort() {}};
  };
  await assert.rejects(() => context.callDeepSeek({},'test-key'), /HTTP 401/);
  context.GM_xmlhttpRequest = (details) => ({abort() {details.onabort();}});
  const cancelled = context.callDeepSeek({},'test-key');
  context.cancel();
  await assert.rejects(() => cancelled, /已取消/);

  // Verify submitPage handles missing submit button safely
  const missing = await context.submitPage();
  assert.equal(missing.ok, false);
  assert.match(missing.error, /未找到/);

  // Verify submitPage handles submit + modal confirmation
  let modalOpen = false, radiosDisabled = false;
  const confirmBtn = {innerText: '确认提交', disabled: false, hidden: false, isConnected: true, getAttribute: () => null, click() { radiosDisabled = true; modalOpen = false; }};
  const submitBtn = {innerText: '提交答案', disabled: false, hidden: false, isConnected: true, closest: () => ({}), getAttribute: () => null, click() { modalOpen = true; }};
  const dialog = {hidden: false, querySelectorAll: () => [confirmBtn]};
  context.document.querySelector = (sel) => sel === '.readable > .note-content' ? {innerText: 'Article'} : null;
  context.document.querySelectorAll = (sel) => {
    if (sel.includes('input[type="submit"]')) return [submitBtn];
    if (sel.includes('[role="dialog"]')) return modalOpen ? [dialog] : [];
    if (sel === 'form input[type="radio"]') return [{disabled: radiosDisabled}];
    return [];
  };
  const submitted = await context.submitPage();
  assert.equal(submitted.ok, true);
  assert.equal(submitted.confirms, 1);

  // Verify inline non-modal double confirmation (with 再看一遍 cancel trap) and no premature completion
  let inlineOpen = false, inlineDone = false, cancelClicks = 0, confirmClicks = 0;
  const cancelBtn = {tagName: 'BUTTON', innerText: '再看一遍', disabled: false, hidden: false, isConnected: true, getAttribute: () => null, click() { cancelClicks++; }};
  const inlineConfirm = {tagName: 'A', innerText: '確認提交', disabled: false, hidden: false, isConnected: true, getAttribute: (k) => k === 'href' ? '#' : null, click() { confirmClicks++; inlineDone = true; inlineOpen = false; }};
  const submitBtn2 = {tagName: 'BUTTON', innerText: '提交答案', disabled: false, hidden: false, isConnected: true, closest: (s) => s === 'form' ? ({}) : null, getAttribute: () => null, click() { inlineOpen = true; }};
  context.document.body = {innerText: ''};
  context.document.querySelectorAll = (sel) => {
    if (sel.includes('input[type="submit"]')) {
      if (inlineOpen) return [submitBtn2, cancelBtn, inlineConfirm];
      return inlineDone ? [] : [submitBtn2];
    }
    if (sel === 'form input[type="radio"]') return [];
    return [];
  };
  Object.defineProperty(context.document.body, 'innerText', {
    configurable: true,
    get: () => inlineOpen ? '是否確定提交答案？提交後可查看得分' : (inlineDone ? '提交成功 得分 50' : '')
  });
  const inlineRes = await context.submitPage();
  assert.equal(inlineRes.ok, true);
  assert.equal(cancelClicks, 0);
  assert.equal(confirmClicks, 1);

  // Verify in-place morphing submit button (提交答案 -> 確認提交)
  let stage = 0;
  const morphBtn = {tagName: 'BUTTON', get innerText() { return stage === 0 ? '提交答案' : '確認提交'; }, disabled: false, hidden: false, isConnected: true, closest: (s) => s === 'form' ? ({}) : null, getAttribute: () => null, click() { stage++; }};
  delete context.document.body.innerText;
  context.document.body.innerText = '';
  context.document.querySelectorAll = (sel) => {
    if (sel.includes('input[type="submit"]')) return [morphBtn];
    if (sel === 'form input[type="radio"]') return [{disabled: stage >= 2}];
    return [];
  };
  const morphRes = await context.submitPage();
  assert.equal(morphRes.ok, true);
  assert.equal(stage, 2);
  assert.equal(morphRes.confirms, 1);

  // Verify sequential 2-step confirmation modal
  let step2 = 0;
  const c1 = {tagName: 'BUTTON', innerText: '確認提交', disabled: false, hidden: false, isConnected: true, getAttribute: () => null, click() { step2 = 2; }};
  const c2 = {tagName: 'BUTTON', innerText: '確定', disabled: false, hidden: false, isConnected: true, getAttribute: () => null, click() { step2 = 3; }};
  const s2 = {tagName: 'BUTTON', innerText: '提交答案', disabled: false, hidden: false, isConnected: true, closest: (s) => s === 'form' ? ({}) : null, getAttribute: () => null, click() { step2 = 1; }};
  const d1 = {hidden: false, querySelectorAll: () => step2 === 1 ? [c1] : step2 === 2 ? [c2] : []};
  context.document.querySelectorAll = (sel) => {
    if (sel.includes('input[type="submit"]')) return [s2];
    if (sel.includes('[role="dialog"]')) return (step2 === 1 || step2 === 2) ? [d1] : [];
    if (sel === 'form input[type="radio"]') return [{disabled: step2 === 3}];
    return [];
  };
  const twoStepRes = await context.submitPage();
  assert.equal(twoStepRes.ok, true);
  assert.equal(twoStepRes.confirms, 2);

  // Verify handleExtendedLearning: 回到文章 -> 下拉查看延伸學習 -> external link in stay mode (preventDefault + listener fires + score +10)
  context.location.pathname = '/app/assignments/2026-10-07';
  context.location.href = 'https://fireflies.chiculture.org.hk/app/assignments/2026-10-07';
  let extStage = 'score', prevented = false, listenerHit = false;
  const backBtn = {tagName: 'BUTTON', innerText: '回到文章', disabled: false, hidden: false, getAttribute: () => null, click() { extStage = 'article'; }};
  const toggleBtn = {tagName: 'BUTTON', innerText: '下拉查看延伸學習', disabled: false, hidden: false, getAttribute: (k) => k === 'aria-expanded' ? 'false' : null, click() { extStage = 'expanded'; }};
  const extListeners = [];
  const extLink = {
    tagName: 'A', innerText: '前往延伸學習', disabled: false, hidden: false,
    getAttribute: (k) => k === 'href' ? 'https://chiculture.org.hk/tc/ext-1' : null,
    addEventListener(ev, fn) { if (ev === 'click') extListeners.push(fn); },
    removeEventListener(ev, fn) { const i = extListeners.indexOf(fn); if (i >= 0) extListeners.splice(i, 1); },
    click() {
      const evt = {defaultPrevented: false, preventDefault() { this.defaultPrevented = true; }};
      listenerHit = true; extStage = 'done';
      for (const fn of extListeners.slice()) fn(evt);
      prevented = evt.defaultPrevented;
    }
  };
  const extBox = {tagName: 'SECTION', innerText: '延伸學習', children: [], parentElement: null, querySelectorAll: () => extStage === 'expanded' ? [extLink] : []};
  Object.defineProperty(context.document.body, 'innerText', {
    configurable: true,
    get: () => extStage === 'done' ? '得分：60 / 60 分' : '得分：50 / 60 分'
  });
  context.document.querySelectorAll = (sel) => {
    if (sel.includes('summary,button')) return extStage === 'article' ? [toggleBtn] : [];
    if (sel.includes('section,article')) return (extStage === 'expanded' || extStage === 'done') ? [extBox] : [];
    if (sel.includes('input[type="submit"]')) {
      if (extStage === 'score') return [backBtn];
      if (extStage === 'article') return [toggleBtn];
      if (extStage === 'expanded') return [extLink];
      return [];
    }
    return [];
  };
  context.setAutoRunning(true);
  const extRes = await context.handleExtendedLearning('/app/assignments/2026-10-07', '測試文章', 'stay', 1, true);
  assert.equal(extRes.status, 'confirmed');
  assert.equal(listenerHit, true);
  assert.equal(prevented, true);
  assert.equal(extRes.url, 'https://chiculture.org.hk/tc/ext-1');
  assert.deepEqual(Array.from(context.getAutoState().extendedDone), ['/app/assignments/2026-10-07']);

  // Verify handleExtendedLearning: same-origin redirect fetch + window.open capture + newtab attrs
  const origWinOpen = context.window.open;
  let winOpenCaptured = false;
  lastFetch = null;
  const attrs = new Map();
  const sameOriginLink = {
    tagName: 'A', innerText: '前往延伸學習', disabled: false, hidden: false,
    getAttribute: (k) => k === 'href' ? '/app/assignments/2026-10-08/ext' : (attrs.get(k) ?? null),
    setAttribute: (k, v) => attrs.set(k, v),
    removeAttribute: (k) => attrs.delete(k),
    click() { context.window.open('https://chiculture.org.hk/tc/captured'); winOpenCaptured = true; }
  };
  extBox.querySelectorAll = () => [sameOriginLink];
  extStage = 'expanded';
  context.document.querySelectorAll = (sel) => {
    if (sel.includes('section,article')) return [extBox];
    if (sel.includes('input[type="submit"]')) return [sameOriginLink];
    return [];
  };
  context.setAutoRunning(true);
  const stayRes = await context.handleExtendedLearning('/app/assignments/2026-10-08', '跳转文章', 'stay', 1, true);
  assert.equal(lastFetch.url, 'https://fireflies.chiculture.org.hk/app/assignments/2026-10-08/ext');
  assert.equal(lastFetch.opts.credentials, 'same-origin');
  assert.equal(lastFetch.opts.redirect, 'manual');
  assert.equal(winOpenCaptured, true);
  assert.equal(stayRes.url, 'https://chiculture.org.hk/tc/captured');
  assert.equal(context.window.open, origWinOpen);

  let sawTargetBlank = false, sawNoopener = false;
  sameOriginLink.click = () => { sawTargetBlank = attrs.get('target') === '_blank'; sawNoopener = attrs.get('rel') === 'noopener'; };
  const tabRes = await context.handleExtendedLearning('/app/assignments/2026-10-09', '新标签', 'newtab', 1, true);
  assert.equal(sawTargetBlank, true);
  assert.equal(sawNoopener, true);
  assert.equal(attrs.has('target'), false);
  assert.equal(tabRes.status, 'attempted');

  // Verify standalone 阅读与观看 button outside extended container + document bubble preventDefault
  const docListeners = [];
  context.document.addEventListener = (ev, fn) => { if (ev === 'click') docListeners.push(fn); };
  context.document.removeEventListener = (ev, fn) => { const i = docListeners.indexOf(fn); if (i >= 0) docListeners.splice(i, 1); };
  let appSawPrevented = null, appHit = false, navBlocked = false;
  const rwBtn = {
    tagName: 'A', innerText: '阅读与观看', disabled: false, hidden: false,
    getAttribute: (k) => k === 'href' ? 'https://chiculture.org.hk/tc/video-1' : null,
    click() {
      const evt = {defaultPrevented: false, preventDefault() { this.defaultPrevented = true; }};
      // Delegated app listener (e.g. React/Vue root) runs BEFORE document bubble listener
      appSawPrevented = evt.defaultPrevented;
      if (!evt.defaultPrevented) { appHit = true; extStage = 'done'; }
      for (const fn of docListeners.slice()) fn(evt);
      navBlocked = evt.defaultPrevented;
    }
  };
  extStage = 'expanded';
  context.document.querySelectorAll = (sel) => sel.includes('input[type="submit"]') ? [rwBtn] : [];
  context.setAutoRunning(true);
  const rwRes = await context.handleExtendedLearning('/app/assignments/2026-10-10', '视频文章', 'stay', 1, true);
  assert.equal(rwRes.status, 'confirmed');
  assert.equal(appSawPrevented, false);
  assert.equal(appHit, true);
  assert.equal(navBlocked, true);
  assert.equal(rwRes.url, 'https://chiculture.org.hk/tc/video-1');
  assert.equal(docListeners.length, 0);

  console.log('wBlock v1.3.1 metadata, validation, discovery, double-confirm (modal/inline/morph/2-step), extended learning (阅读与观看/delegated stay/same-origin/window.open/newtab) and cancellation checks passed.');
})().catch((error) => {console.error(error); process.exitCode = 1;});
