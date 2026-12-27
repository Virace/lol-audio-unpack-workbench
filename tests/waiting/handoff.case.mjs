import { directory } from './fixture.mjs';

export const initial = { name: '目录返回到等待层卸载' };

// 结果、错误和等待层由不同的渲染根更新。解锁后仍在显示的盘面也不能重播。
export async function run({ first, watchSearch, choose, call, until, query, sleep, ready, text, check, report }) {
  // 不能只把旧层提前撤下。解锁时应已交出可见声音行，失败则交出错误和重试入口。
  report.handoffs = [];
  function observeUnlock(failed) {
    const results = query('#results');
    const observer = new MutationObserver(() => {
      if (results.inert || results.hasAttribute('aria-busy')) return;
      observer.disconnect();
      const visible = (selector) =>
        !!query(selector)?.checkVisibility({ visibilityProperty: true, opacityProperty: true });
      const rows = visible('#results .sound-row') && !!query('#select-results:enabled');
      const retry =
        visible('#warning [data-action=retry-sounds]:enabled') && text('#warning').includes('test-unavailable');
      const skeleton = visible('#results .results-skeleton');
      report.handoffs.push({ at: Math.round(performance.now()), rows, retry, skeleton });
      check(!skeleton && (failed ? retry : rows), failed ? '解锁时错误或重试尚未出现' : '解锁时声音行尚未就绪');
    });
    observer.observe(results, { attributeFilter: ['aria-busy', 'inert'] });
  }

  (await call('details', 'Amumu')).resolve();
  const media = await call('media', 'Amumu');
  await until('阿木木等待', () => query('#result-progress .spinning-record'));
  await sleep(430);
  observeUnlock(false);
  media.resolve(directory('Amumu'));
  await ready();
  await sleep(60);
  first();
  check(!query('#select-results').disabled, '目录没有交接给结果');

  const end = watchSearch('错误返回到等待层卸载');
  await choose('Annie');
  const failure = await call('media', 'Annie');
  await until('安妮等待', () => query('#result-progress .spinning-record'));
  await sleep(430);
  observeUnlock(true);
  failure.reject(Error('test-unavailable'));
  await ready();
  await until('错误提示', () => text('#warning').includes('test-unavailable'));
  await sleep(60);
  end();
  check(report.handoffs.length === 2, '没有观测到两次解锁');
}
