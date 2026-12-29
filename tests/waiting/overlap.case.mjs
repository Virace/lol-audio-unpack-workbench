import { directory, fixture } from './fixture.mjs';

export function backend(report) {
  const result = fixture(report, { relations: true });
  const preview = result.backend.previewDelivery;
  result.backend.previewDelivery = async (input, ctx) => {
    report.exact = {
      unique: input.unique_only,
      ids: input.items
        .map((i) => i.id)
        .sort()
        .join(','),
    };
    return preview(input, ctx);
  };
  return result;
}

export async function run({
  call,
  watchSearch,
  until,
  query,
  text,
  click,
  choose,
  check,
  ready,
  busy,
  target,
  sleep,
  report,
}) {
  (await call('details', 'Amumu')).resolve();
  const { stamp, tracks, events } = directory('Amumu');
  (await call('media', 'Amumu')).resolve({ stamp, tracks, events });
  await ready();
  // 按媒体刷新，目录可用即解锁，关联事件仍在后台检索。
  await click('#views [data-view=media]');
  await click('button[data-action=reload]');
  const refresh = await call('media', 'Amumu', 1);
  check(refresh.input.known_stamp === stamp && !refresh.input.with_events, '没有按媒体复查目录');
  refresh.resolve({ stamp, tracks });
  (await call('details', 'Amumu', 1)).resolve();
  const links = await call('relations', 'Amumu');
  await ready();
  const status = () => query('#selection-bar .read-feedback')?.title ?? '';
  links.emit('reading', 2000, { completed: 1, total: 8 });
  await until('后台关联', () => status().includes('1 / 8'));
  await click('#select-results');
  await click('button[data-action=export][data-export-count="2"]');
  check(!query('#unique-only'), '精确选择仍会被独有筛选扣除');
  const zip = '关联事件时下载';
  const endZip = watchSearch(zip, { zip: true });
  await click('#download', /ZIP/);
  const job = await call('download');
  const progress = (processed) => job.ctx.onProgress({ stage: 'reading', processed, total: 2, unit: 'files' });
  progress(1);
  await until('ZIP 读取', () => report.frames[zip].at(-1)?.quantity?.includes('1 / 2'));
  links.emit('processing', 0, { completed: 3, total: 8 });
  await until('并发关联', () => status().includes('3 / 8') && query('#selection-bar [data-phase=processing]'));
  progress(2);
  await until('ZIP 封包', () => text('#dialog .progress-quantity').includes('2 / 2'));
  await sleep(350);
  check(
    query('#dialog:modal') &&
      !links.ctx.signal.aborted &&
      !job.ctx.signal.aborted &&
      report.exact?.unique === false &&
      report.exact.ids === '3201,3202' &&
      job.input.unique_only === false &&
      !job.input.items.some((i) => i.scope.lobby) &&
      status().includes('3 / 8') &&
      !text('#dialog').includes('3 / 8') &&
      job.input.items
        .map((x) => x.id)
        .sort()
        .join(',') === '3201,3202',
    '后台检索和下载相互干扰',
  );
  report.overlap = {
    at: Math.round(performance.now()),
    search: status(),
    zip: text('#dialog .progress-quantity'),
  };
  await click('#dialog button[aria-label="取消导出"],#dialog button[aria-label="Cancel export"]');
  await until('取消 ZIP', () => job.ctx.signal.aborted && !query('#dialog[open]'));
  endZip();
  links.emit('reading', 5000, { completed: 5, total: 8 });
  await until('取消下载仍能关联', () => status().includes('5 / 8'));

  const end = watchSearch('改选后迟到的下载与关联回报');
  await choose('Ahri');
  const media = await call('media', 'Ahri');
  const classic = await call('classic', 'Ahri');
  media.emit('reading', 4000, { completed: 1, total: 4 });
  await until('前台慢检索', () => text('#result-progress').includes('1 / 4'));
  check(
    busy() &&
      query('#selection-bar').inert &&
      !query('button[data-action=export]:enabled') &&
      links.ctx.signal.aborted &&
      !classic.ctx.signal.aborted,
    '慢检索期间仍可导出或请求状态不符',
  );
  job.ctx.onProgress({ stage: 'preparing', unit: 'positions', processed: 7, total: 99 });
  job.emit('retrying', 0, { attempt: 71, max_attempts: 80 });
  job.reject(Error('late-download'));
  links.emit('retrying', 0, { attempt: 72, max_attempts: 80 });
  links.resolve({ stamp, events });
  await sleep(450);
  const row = end();
  check(
    target('Ahri') &&
      busy() &&
      !query('#dialog[open]') &&
      !text('body').includes('late-download') &&
      text('#result-progress').includes('1 / 4') &&
      !report.frames[row.name].some((f) => /7 \/ 99|7[12] \/ 80/.test(f.feedback + f.quantity)),
    '过期交付或关联覆盖阿狸',
  );
  classic.resolve({ metadata: true, entries: [], missing: [] });
  media.resolve(directory('Ahri'));
  await ready();
  check(target('Ahri') && !text('#results').includes('Play_Amumu'), '旧关联改写了当前目录');
}
