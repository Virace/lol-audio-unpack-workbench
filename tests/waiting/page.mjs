import { mountWorkbench } from '/workbench/dist/workbench.js';
import { watch } from './measure.mjs';
import { fixture } from './fixture.mjs';
const opts = new URL(import.meta.url).searchParams;
const scenario = opts.get('scenario');

const fault = opts.get('fault');
const report = { scenario, tests: [], errors: [], frames: {}, calls: [], agent: navigator.userAgent };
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
        !e.closest('[inert]') &&
        e.getClientRects().length &&
        (!pattern || pattern.test(e.textContent)),
    ),
  );
  el.click();
}
const choose = (hero) => click('.roster-item[data-entry="' + hero + '"]');
const ready = () =>
  until('检索退出等待', () => !busy() && !query('#result-progress .orbit-progress') && !query('#results').inert);
const watchSearch = (name, options) => watch(doc, report, name, options);
const target = (hero) => query('.roster-item.active')?.dataset.entry === hero;

async function run() {
  localStorage.setItem('lau.tour.v1', 'done');
  localStorage.setItem('lau.preferences.v1', JSON.stringify({ ui_language: 'zh', theme: 'hextech' }));
  const test = await import('./' + scenario + '.case.mjs');
  const { backend, calls } = await (test.backend ?? fixture)(report);
  instance = mountWorkbench(host, backend);
  await instance.ready;
  doc = host.querySelector('iframe').contentDocument;
  doc.defaultView.addEventListener('error', (e) => report.errors.push(e.message));
  doc.defaultView.addEventListener('unhandledrejection', (e) => report.errors.push(String(e.reason)));
  report.viewport = [doc.documentElement.clientWidth, doc.documentElement.clientHeight];
  report.theme = doc.body.dataset.theme;
  report.lang = doc.documentElement.lang;
  await click('.door.right');
  await test.setup?.({ query, click, doc, until, sleep });
  await click('.manifest .cta', /检测|Check/);
  await until('进入工作台', () => /进入工作台|Open workbench/.test(text('.manifest .cta')));
  await click('.manifest .cta');
  await until('阿木木首进', () => {
    const early = [...doc.querySelectorAll('.portrait-progress button')].find((el) =>
      /先进入|Enter now/.test(el.textContent),
    );
    if (test.backend && early && !report.early && !opts.has('full')) {
      report.early = Math.round(performance.now());
      early.click();
    }
    return target('Amumu');
  });

  const call = (op, hero, index = 0) =>
    until(op + ' ' + hero, () => calls.filter((c) => c.op === op && c.input.champion === hero)[index]);
  await test.run({
    doc,
    until,
    click,
    text,
    query,
    watchSearch,
    call,
    sleep,
    check,
    choose,
    ready,
    target,
    busy,
    calls,
    report,
    fault,
  });
}

try {
  await run();
} catch (error) {
  report.errors.push(error.stack || String(error));
  report.state = doc?.body.innerText.slice(-620);
} finally {
  report.ms = Math.round(performance.now());
  instance?.close();
  await fetch('/' + opts.get('token'), { method: 'POST', body: JSON.stringify(report) });
}
