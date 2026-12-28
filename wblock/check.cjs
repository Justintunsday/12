const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const assert = require('node:assert/strict');
const source = fs.readFileSync(path.join(__dirname, 'fireflies.user.js'), 'utf8');
assert(source.includes('// @connect      api.deepseek.com'));
assert(source.includes('// @inject-into  content'));
assert(!/sk-[a-zA-Z0-9]{16,}/.test(source));
const nodes = new Map();
const context = {
  URL,
  location: {origin: 'https://fireflies.chiculture.org.hk', href: 'https://fireflies.chiculture.org.hk/app/assignments', pathname: '/app/assignments'},
  document: {getElementById: () => null, querySelector: () => null, querySelectorAll: () => [], body: {innerText: ''}},
  window: {},
  lastRequest: null,
  setTimeout, clearTimeout,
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
    if (!globalThis.nodes.has(id)) globalThis.nodes.set(id, {checked:false});
    return globalThis.nodes.get(id);
  }};
  Object.assign(globalThis, {validateAssignment, validateAnswers, parseCompletion, callDeepSeek,
    discoverAssignments, isAssignmentCompleted, submitPage,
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

  console.log('wBlock metadata, response validation, GM request, discovery, auto-submit and cancellation checks passed.');
})().catch((error) => {console.error(error); process.exitCode = 1;});
