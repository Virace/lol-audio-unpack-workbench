import { mountWorkbench } from '/workbench/dist/workbench.js';
import { watch } from './measure.mjs';
import { fixture } from './fixture.mjs';
const opts = new URL(import.meta.url).searchParams;
const scenario = opts.get('scenario');

const fault = opts.get('fault');
const report = { scenario, tests: [], errors: [], frames: {}, calls: [], agent: navigator.userAgent };
function checkVisibility() {
  if (document.hidden) report.errors.push('测试页进入后台');
}
document.addEventListener('visibilitychange', checkVisibility);
checkVisibility();
window.addEventListener('error', (event) => report.errors.push(event.message));
window.addEventListener('unhandledrejection', (event) => report.errors.push(String(event.reason)));
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const check = (value, message) => {
  if (!value) report.errors.push(message);
};
const host = document.querySelector('main');
let doc, instance;
const query = (selector) => doc?.querySelector(selector);
const text = (selector) => query(selector)?.textContent ?? '';
const busy = () => query('#results')?.hasAttribute('aria-busy');
async function until(label, read, timeout = opts.has('network') ? 100000 : 3500) {
  const deadline = performance.now() + timeout;
  while (performance.now() < deadline) {
    const value = read();
    if (value) return value;
    await sleep(20);
  }
  throw Error('超时 ' + label);
}
async function click(selector, pattern) {
  const el = await until(selector, () =>
    [...doc.querySelectorAll(selector)].find(
      (e) =>
        !e.disabled &&
        (!query('dialog:modal') || e.closest('dialog:modal')) &&
        !e.closest('[inert]') &&
        e.getClientRects().length &&
        (!pattern || pattern.test(e.textContent)),
    ),
  );
  el.click();
}
const choose = (hero) => click('.roster-item[data-entry="' + hero + '"]');
function ready() {
  return new Promise((resolve, reject) => {
    const finish = () => {
      observer.disconnect();
      clearTimeout(timer);
    };
    function inspect() {
      if (busy() || query('#results').inert || query('#result-progress .orbit-progress')) return;
      finish();
      resolve();
    }
    const timer = setTimeout(
      () => {
        finish();
        reject(Error('超时 检索退出等待'));
      },
      opts.has('network') ? 100000 : 3500,
    );
    const observer = new MutationObserver(inspect);
    observer.observe(query('#results'), { attributeFilter: ['aria-busy', 'inert'] });
    observer.observe(query('#result-progress'), { childList: true, subtree: true });
    inspect();
  });
}
const watchSearch = (name, options) => watch(doc, report, name, options);
const target = (hero) => query('.roster-item.active')?.dataset.entry === hero;

async function mount(backend) {
  instance = mountWorkbench(host, backend);
  await instance.ready;
  doc = host.querySelector('iframe').contentDocument;
  doc.defaultView.addEventListener('error', (e) => report.errors.push(e.message));
  doc.defaultView.addEventListener('unhandledrejection', (e) => report.errors.push(String(e.reason)));
  report.viewport = [doc.documentElement.clientWidth, doc.documentElement.clientHeight];
  report.theme = doc.body.dataset.theme;
  report.lang = doc.documentElement.lang;
  return doc;
}

async function run() {
  localStorage.setItem('lau.tour.v1', 'done');
  localStorage.setItem('lau.preferences.v1', JSON.stringify({ ui_language: 'zh', theme: 'hextech' }));
  const test = await import('./' + scenario + '.case.mjs');
  const actions = { until, click, text, query, watchSearch, sleep, check, choose, ready, target, busy, report };
  if (test.runSources) return test.runSources({ ...actions, mount });
  const { backend, calls } = await (test.backend ?? fixture)(report);
  await mount(backend);
  await click('.door.right');
  await test.setup?.({ query, click, doc, until, sleep });
  await click('.manifest .cta', /检测|Check/);
  await until('进入工作台', () => /进入工作台|Open workbench/.test(text('.manifest .cta')));
  const first =
    test.initial &&
    watchSearch(test.initial.name, {
      ...test.initial,
      fault: scenario === 'control' && fault !== 'late' ? fault : undefined,
    });
  report.openAt = Math.round(performance.now());
  await click('.manifest .cta');
  await until('阿木木首进', () => {
    const early = [...doc.querySelectorAll('.portrait-progress button')].find((el) =>
      /先进入|Enter now/.test(el.textContent),
    );
    if (opts.has('network') && early && !report.early && !opts.has('full')) {
      report.early = Math.round(performance.now());
      early.click();
    }
    return target('Amumu');
  });

  const call = (op, hero, index = 0) =>
    until(op + ' ' + hero, () => calls.filter((c) => c.op === op && c.input.champion === hero)[index]);
  await test.run({ ...actions, first, doc, call, calls, fault });
}

try {
  await run();
} catch (error) {
  report.errors.push(error.stack || String(error));
  report.state = doc?.body.innerText.slice(-620);
} finally {
  checkVisibility();
  report.ms = Math.round(performance.now());
  instance?.close();
  await fetch('/' + opts.get('token'), { method: 'POST', body: JSON.stringify(report) });
}
