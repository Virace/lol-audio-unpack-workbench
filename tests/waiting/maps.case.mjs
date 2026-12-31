import { sourceFixture } from './fixture.mjs';

// 22 的大小来自 v1 的 16.24 简中示例。其余条目覆盖阈值、未知大小和 Common。
const entries = [
  [0, 'Common', 2918462373],
  [11, '峡谷', 2147483647],
  [12, '大乱斗'],
  [22, '云顶之弈', 2918462373],
  [30, '斗魂竞技场', 2147483648],
].map(([number, name, wad_bytes]) => ({ group: 'map', id: 'map:' + number, number, name, wad_bytes }));
const row = (n) => '.roster-item[data-entry="map:' + n + '"]';
const dialog = '.map-load-notice';
const directory = (id) => ({
  stamp: 'map-' + id,
  tracks: [{ id, source: id + '.wem', type: 'SFX', bytes: 80 }],
  events: [],
});

export async function runSources(env) {
  const { mount, click, until, check, query, choose, ready, watchSearch, target, sleep, report } = env;
  report.maps = [];
  for (const native of [false, true]) {
    const side = native ? 'LAU' : 'Web';
    const log = { side, reads: [], prompts: [] };
    report.maps.push(log);
    let calls, issued;
    async function open(folder = false, version = '16.24') {
      const source = sourceFixture(report, entries, native, folder, version);
      calls = source.calls;
      issued = 0;
      const doc = await mount(source.backend);
      if (!folder) {
        await click('.door.right');
        await click('.manifest .cta', /检测|Check/);
        await until('检测完成', () => /进入工作台|Open workbench/.test(env.text('.manifest .cta')));
        if (query('.manifest .remember input:checked')) await click('.manifest .remember input');
        await click('.manifest .cta');
      } else if (!native) {
        await click('.door.left');
        await click('#choose');
      }
      await until('地图名单', () => query(row(22)));
      for (const { number } of entries) {
        check(
          !!query(row(number) + ' .map-size-hint') === (!folder && [22, 30].includes(number)),
          side + ' 提示范围 ' + number,
        );
      }
      check(!calls.length, side + ' 预读了地图');
      return doc;
    }
    async function request(n, confirm, action, skip = false) {
      if (action) await click('[data-action=' + action + ']');
      else await choose('map:' + n);
      await until('确认或读取 ' + n, () => query(dialog) || calls[issued]);
      const shown = !!query(dialog);
      if (shown) {
        log.prompts.push(n);
        check(calls.length === issued, side + ' 确认前已读取');
        check(query(dialog + ' input')?.checked === false, side + ' 必须主动勾选');
        if (skip) await click(dialog + ' input');
        await click('#dialog .modal-ft .btn-primary');
      }
      check(shown === confirm, side + ' 地图 ' + n + (confirm ? ' 漏掉首次确认' : ' 多余确认'));
      const job = await until('地图请求', () => calls[issued]);
      issued++;
      log.reads.push(job.input.map);
      check(job.op === 'media' && job.input.map === n && calls.length === issued, side + ' 非预期读取');
      return job;
    }
    async function success(n, confirm = false, action) {
      const job = await request(n, confirm, action);
      job.resolve(directory(n));
      await ready();
      await until('可用声音', () => target('map:' + n) && query('#results .sound-row input:enabled'));
      check(calls.length === issued, side + ' 成功后额外读取');
    }

    await open(true);
    await success(22);
    const blocked = await open();
    let attempts = 0;
    blocked.defaultView.Storage.prototype.getItem = () => {
      throw new DOMException('denied', 'SecurityError');
    };
    blocked.defaultView.Storage.prototype.setItem = () => {
      attempts++;
      throw new DOMException('quota', 'QuotaExceededError');
    };
    const denied = await request(22, true, undefined, true);
    denied.resolve(directory(22));
    await ready();
    await success(30, true);
    check(attempts === 1, side + ' 偏好不可写时应只尝试记录一次');
    localStorage.setItem('lau.mapNotice.' + (native ? 'native' : 'web') + '.v1', 'done');
    await open();
    await success(11);
    await click('#select-results');
    await choose('map:22');
    await click(dialog + ' input');
    await click('#dialog:has(.map-load-notice) .modal-ft .btn-sec');
    check(
      target('map:11') && query('#select-results').checked && calls.length === 1,
      side + ' 取消确认改动了原结果',
    );
    const stop = watchSearch(side + ' 大地图取消');
    const cancelled = await request(22, true);
    const waiting = await until('等待出现', () =>
      query('#result-progress .orbit-progress:has(.map-load-actions .btn)'),
    );
    await until('唱片入场', () => waiting.querySelector('.spinning-record'));
    await sleep(170);
    // 同一帧内模拟重排的零高度求值。若误收起唱片，恢复布局后原 SVG 上的动画会从头开始。
    waiting.style.height = '0px';
    check(waiting.querySelector('.progress-art').getClientRects().length > 0, side + ' 重排时误隐藏唱片');
    waiting.style.removeProperty('height');
    cancelled.emit('processing', 32768);
    await sleep(160);
    await click('.map-load-actions button');
    await ready();
    stop();
    check(cancelled.ctx.signal.aborted, side + ' 未取消读取');
    cancelled.resolve(directory(22));
    const stale = await request(30, true);
    const short = await until('小高度地图等待', () =>
      query('#result-progress .orbit-progress:has(.map-load-actions .btn)'),
    );
    short.style.height = '329px';
    check(
      !short.querySelector('.progress-art').getClientRects().length &&
        short.querySelector('.map-load-actions button').getClientRects().length,
      side + ' 小高度没有给取消按钮留出空间',
    );
    short.style.removeProperty('height');
    await click('#source');
    await click('.current-source [data-locale=en_US]');
    await click('.apply-locale button');
    await until('配音切换', () => stale.ctx.signal.aborted && !query('dialog[open]'));
    stale.resolve(directory(30));
    const empty = await request(22, true);
    check(empty.input.locale === 'en_US', side + ' 未切到新来源');
    empty.resolve({ stamp: 'empty', tracks: [], events: [] });
    await ready();
    const missing = await request(30, true);
    const broken = directory(30);
    broken.tracks[0].issue = 'missing';
    missing.resolve(broken);
    await ready();
    await success(12);
    const failed = await request(30, true);
    failed.reject(Error('map-unavailable'));
    await ready();
    await until('错误重试', () => query('[data-action=retry-sounds]'));
    const before = Object.entries(localStorage);
    await success(30, true, 'retry-sounds');
    await choose('map:30');
    check(!query(dialog) && calls.length === issued, side + ' 重选当前地图不应请求');
    await success(22, true);
    await success(30, true);
    const refresh = await request(30, true, 'reload');
    check(refresh.input.known_stamp === 'map-30', side + ' 刷新丢失目录凭据');
    refresh.resolve({ ...directory(30), stamp: 'new-listing' });
    await ready();
    await until(
      '刷新完成',
      () => query('#results .sound-row input:enabled') && query('[data-action=reload]:enabled'),
    );
    check(
      calls.length === issued && before.every(([key, value]) => localStorage.getItem(key) === value),
      side + ' 额外读取或覆盖旧偏好',
    );
    log.hints = [];
    for (const n of [22, 30]) {
      const hint = query(row(n) + ' .map-size-hint');
      check(hint?.checkVisibility() && /流量|data/i.test(hint.textContent), side + ' 缺少就地流量提醒 ' + n);
      log.hints.push({ label: hint?.textContent, nameWidth: query(row(n) + ' .entry-name').clientWidth });
    }
    // 新挂载和空后端不复用任何目录、音频或模块状态，只保留同源偏好。
    await open();
    const remembered = await request(30, true, undefined, true);
    remembered.reject(Error('offline'));
    await ready();
    await success(30, false, 'retry-sounds');
    await open(false, '16.25');
    await success(22);
    await click('#settings');
    await click('#warn-large-map:not(:checked)');
    await click('#save');
    await success(30, true);
    await open();
    await success(22, true);
    // 保留网页免问，让下一轮同源本机挂载证明端间隔离。
    if (!native) {
      const again = await request(30, true, undefined, true);
      again.resolve(directory(30));
      await ready();
    }
    await open(true);
    await success(22);
  }
}
