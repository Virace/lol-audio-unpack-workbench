import { phases, verifyPhases } from './phases.mjs';
import { directory } from './fixture.mjs';

export const initial = { name: '阿木木慢目录', cycle: true };

export async function run(env) {
  const {
    first,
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
    fault,
    doc,
  } = env;
  const details = await call('details', 'Amumu');
  details.resolve();
  const old = await call('media', 'Amumu');
  await phases(old, env);
  old.emit('processing');
  await until('新阶段', () => query('#result-progress [data-phase=processing]'));
  await sleep(1500);
  const a = first();
  verifyPhases(a, check);
  if (fault && fault !== 'late') check(a.injected === fault, '未注入指定故障');
  const second = watchSearch('阿狸并发经典', { cycle: true });
  await choose('Ahri');
  const media = await call('media', 'Ahri');
  const classic = await call('classic', 'Ahri');
  check(old.ctx.signal.aborted, '未取消阿木木');
  media.emit('reading', 2000, { completed: 1, total: 4 });
  await until('阿狸等待', () => query('#result-progress .spinning-record'));
  old.emit('retrying', 10000000, { attempt: 79, max_attempts: 80 });
  old.resolve(directory('Amumu'));
  details.emit('reading', 9000000);
  if (fault === 'late') media.emit('retrying', 10000000, { attempt: 79, max_attempts: 80 });
  await sleep(450);
  check(
    target('Ahri') &&
      busy() &&
      !text('#result-progress').includes('79 / 80') &&
      !text('#results').includes('Play_Amumu'),
    '过期请求覆盖当前选择',
  );
  for (let i = 1; i <= 32; i++) {
    media.emit('reading', i * 9500, { completed: Math.min(3, i), total: 4 });
    if (i % 4 === 0) classic.emit('reading', 4000);
    await sleep(165);
  }
  const b = second();
  check(b.rates.length > 1 && b.titles.every((t) => /阿狸|Ahri/.test(t)), '阿狸标题或读取速度不符');
  media.resolve(directory('Ahri'));
  await ready();
  check(target('Ahri') && !text('#results').includes('Play_Amumu'), '旧目录回写');
  await click('#select-results');
  async function submit(index) {
    await click('button[data-action=export][data-export-count="2"]');
    const end = watchSearch('ZIP ' + (index ? '完成' : '取消'), { zip: true, cycle: index === 1 });
    await click('#download', /ZIP/);
    const job = await call('download', undefined, index);
    check(
      job.input.items
        .map((t) => t.id)
        .sort()
        .join(',') === '10301,10302' && job.input.items.every((t) => t.scope.champion === 'Ahri'),
      'ZIP 混入其他选择',
    );
    const send = (stage, processed) => job.ctx.onProgress({ stage, processed, total: 2, unit: 'files' });
    send('reading', 1);
    await until('ZIP 等待', () => query('#dialog .spinning-record'));
    await sleep(360);
    if (index === 0) {
      classic.emit('retrying', 0, { attempt: 2, max_attempts: 3 });
      classic.resolve({ metadata: true, entries: [], missing: [] });
    }
    send('packing', 2);
    await until('ZIP 数量到齐', () => query('#dialog progress')?.position === 1);
    await sleep(index ? 5000 : 480);
    check(
      query('#dialog progress')?.max === 2 &&
        text('#dialog .progress-quantity').includes('2 / 2') &&
        /等待最终结果|Awaiting final result/.test(text('#dialog .delivery-status')),
      'ZIP 未保持最终回执提示',
    );
    check(!query('#download:enabled'), '等待回执时还可重复提交');
    check(
      query('#dialog[open] .orbit-progress') &&
        !job.ctx.signal.aborted &&
        calls.filter((c) => c.op === 'download').length === index + 1,
      '计数到齐时提前完成或重复提交',
    );
    return { job, end };
  }
  const { job: cancelled, end: stopCancelled } = await submit(0);
  await click('#dialog button[aria-label="取消导出"],#dialog button[aria-label="Cancel export"]');
  await until('取消交付', () => cancelled.ctx.signal.aborted && !query('#dialog[open]'));
  stopCancelled();
  check(query('#select-results').checked, '取消丢失勾选');
  const { job: final, end: stopFinal } = await submit(1);
  cancelled.ctx.onProgress({ stage: 'preparing', unit: 'positions', processed: 7, total: 99 });
  cancelled.reject(Error('late-zip'));
  await sleep(260);
  check(
    query('#dialog[open] progress')?.position === 1 && !text('#dialog').includes('late-zip'),
    '已取消的回报覆盖 ZIP',
  );
  final.resolve({ status: 'download_started', count: 1 });
  await until('真实回执退出', () => !query('#dialog[open]'));
  stopFinal();
  check(calls.filter((c) => c.op === 'download').length === 2, '重复交付');
  const short = watchSearch('短请求', { short: true });
  await choose('Ashe');
  await until('快速完成', () => target('Ashe') && !busy());
  await sleep(320);
  short();
  const failed = watchSearch('检索失败');
  await choose('Annie');
  const failure = await call('media', 'Annie');
  const expired = await call('classic', 'Ashe');
  check(expired.ctx.signal.aborted, '经典查询没有取消');
  expired.emit('retrying', 999999, { attempt: 77, max_attempts: 80 });
  expired.reject(Error('late-classic'));
  await until('安妮等待', () => query('#result-progress .spinning-record'));
  await sleep(390);
  check(!doc.body.textContent.includes('late-classic') && target('Annie') && busy(), '过期经典错误覆盖当前目标');
  failed();
  failure.reject(Error('test-unavailable'));
  await ready();
  await until('错误可见', () => text('#warning').includes('test-unavailable'));
  // 仅在测试 iframe 模拟系统偏好，保留原生计时、绘制和工作台组件。
  const win = doc.defaultView,
    match = win.matchMedia.bind(win);
  win.matchMedia = (q) => (q.includes('prefers-reduced-motion') ? match('all') : match(q));
  const reduced = watchSearch('减少动效下重试', { reduced: true });
  await click('[data-action=retry-sounds]');
  const retry = await call('media', 'Annie', 1);
  retry.emit('processing');
  await until(
    '减少动效仍有状态',
    () => query('#result-progress .progress-art svg') && text('#result-progress [role=status]'),
  );
  await sleep(360);
  retry.resolve(directory('Annie'));
  await ready();
  reduced();
  check(
    target('Annie') && !text('#warning').includes('test-unavailable') && !query('#select-results').disabled,
    '失败重试未恢复',
  );
  check(calls.filter((c) => c.op === 'media' && c.input.champion === 'Ahri').length === 1, '阿狸重复检索');
}
