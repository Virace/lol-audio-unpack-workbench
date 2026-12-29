import { sourceFixture, directory } from './fixture.mjs';

// 在同一挂载内切换两个来源，另起一页验证无游戏目录时启动。素材全部来自内存。
export async function runSources(env) {
  const { report, check, query, click, mount, ready, choose, watchSearch, until, text, sleep } = env;
  const entry = { id: 'Ashe', name: '艾希', group: 'champion', number: 22 };
  const { backend } = sourceFixture(report, [entry], true, true, '16.24');
  const { describe, open } = backend;
  let offline = false,
    gameOpens = 0,
    reads = 0;
  backend.describe = async () => {
    const info = await describe();
    info.capabilities.sources.push('library');
    info.capabilities.features.push('library', 'favorites', 'tasks', 'batch', 'cover');
    info.capabilities.delivery = {
      targets: ['task'],
      formats: ['wav', 'wem'],
      samples: ['pcm16'],
      multiple: true,
    };
    return info;
  };
  backend.open = async (input) => {
    gameOpens++;
    if (offline) throw Error('直达库不应读游戏');
    return { ...(await open(input)), label: '16.24.8476386-' + 'Sample long path/'.repeat(24) };
  };
  backend.media = async () => {
    reads++;
    const listing = directory('Ashe');
    listing.tracks = Array.from({ length: 75 }, (_, i) => ({ ...listing.tracks[0], id: 2201 + i }));
    listing.events[0].targets = listing.tracks.map((t) => [t.id, t.source]);
    return listing;
  };
  const calls = (report.library = { queries: [], preview: [], released: [], marks: [], rects: [], exports: [] });
  const locale = 'zh_CN',
    version = '16.24';
  const saved = Array.from({ length: 25 }, (_, i) => ({
    key: 'offline-' + i,
    stamp: 'library',
    source: 'track/' + i,
    scope: { locale, library: 'library', champion: 'Ashe', skin_ids: [1] },
    id: 700 + i,
    target: 'ashe',
    owner: 'Ashe',
    title: 'Saved ' + i,
    object: 'Ashe',
    context: 'Game',
    version,
    bytes: 100,
    type: 'SFX',
    saved_at: null,
    events: [],
    preferred: 'StoredEvent' + i,
    mode: i === 0 ? 'classic' : 'ordinary',
  }));
  const result = (tracks) => ({
    tracks,
    total: tracks.length,
    page: 0,
    pages: tracks.length ? 1 : 0,
    warnings: [],
    warning_details: [],
    targets: tracks.length ? [{ id: 'ashe', label: 'Ashe', entry, count: tracks.length }] : [],
    versions: tracks.length
      ? [{ id: version, locale, patch: version, label: 'version'.repeat(32), count: tracks.length }]
      : [],
    skins: { 1: 'Blue' },
  });
  const gate = Promise.withResolvers();
  const tail = Promise.withResolvers();
  const paged = saved.slice(0, 5);
  // 同号但来源不同的两条在尾页仍是两个可选位置。
  paged[4] = { ...paged[4], id: paged[3].id };
  let state = 'pending';
  const { init } = backend.extensions;
  Object.assign(backend.extensions, {
    init: async (input) => {
      check(input.discover === false, '启动主动发现游戏目录');
      const boot = await init(input);
      if (offline) Object.assign(boot, { gamePath: null, locale: null, explicitGame: false, configured: false });
      return boot;
    },
    profile: async () => ({
      settings: {
        ui_language: offline ? 'zh' : 'en',
        theme: offline ? 'clean' : 'hextech',
        startup_source: offline ? 'library' : 'game',
      },
      favorites: [],
      directory: 'sample',
    }),
    profileUpdate: async ({ favorite, active }) => {
      if (favorite) calls.marks.push([favorite.key, active]);
      return { ok: true, favorite: active ? favorite : null };
    },
    archiveFavorite: async () => {
      throw Error('没有旧收藏');
    },
    task: async () => null,
    cover: async () => {
      if (offline) throw Error('不能为离线记录加载游戏封面');
      return new Blob([]);
    },
    batchMusic: async () => [],
    libraryUsage: async () => ({ count: 1, bytes: 100, warnings: [], warning_details: [] }),
    library: async (input) => {
      calls.queries.push(input);
      if (state === 'pending') return gate.promise;
      if (state === 'failed') throw Error('sample read failure');
      if (state === 'paged') {
        if (input.selection) {
          const sources = Object.fromEntries(paged.map((t) => [t.source, [[t.id, t.preferred]]]));
          return { total: 5, selection: [{ scope: paged[0].scope, sources }], warnings: [], warning_details: [] };
        }
        if (input.page) await tail.promise;
        const tracks = input.page ? paged.slice(3) : paged.slice(0, 3);
        return { ...result(paged), tracks, pages: 2, page: input.page };
      }
      return result(state === 'empty' ? [] : saved);
    },
    exportPreview: async () => [{ folder: 'out', stem: 'one', suffix: '.wav' }],
  });
  backend.deliver = async ({ task }) => {
    calls.exports.push(task);
    return {
      status: 'accepted',
      task: {
        ...task,
        status: 'ok',
        id: task.submission,
        result: { action: 'export', status: 'ok', output: 'out' },
      },
    };
  };
  backend.openPreview = ({ item }) => {
    const state = { phase: 'idle', duration: 10, position: 1.5 };
    calls.preview.push(item.id);
    let notify;
    function change(phase) {
      state.phase = phase;
      notify?.();
    }
    return {
      subscribe(fn) {
        notify = fn;
        return () => {
          notify = undefined;
        };
      },
      snapshot: () => state,
      setVolume() {},
      seek() {},
      play() {
        change('playing');
      },
      pause() {
        change('paused');
      },
      stop() {
        change('stopped');
      },
      release() {
        calls.released.push(item.id);
      },
    };
  };
  let doc = await mount(backend);
  const frame = () => doc.defaultView.frameElement;
  const size = async (width, height = 720) => {
    frame().style.width = width + 'px';
    frame().style.height = height + 'px';
    await until('视口', () => doc.documentElement.clientWidth === width);
    await sleep(250);
  };
  function rects(stage) {
    const width = doc.documentElement.clientWidth;
    const targets = width <= 820 ? ['#mobile-mode'] : ['#game-source', '#library-source'];
    const boxes = targets.map((id) => {
      const el = query(id),
        { x, y, width: w, height: h } = el.getBoundingClientRect();
      const hit = doc.elementFromPoint(x + w / 2, y + h / 2);
      check(w > 0 && h > 0 && el.contains(hit), stage + ' 点击区域被挡 ' + id);
      return [x, y, w, h];
    });
    const player = query('#player')?.getBoundingClientRect();
    calls.rects.push({ stage, width, boxes, player: [player.x, player.y, player.width, player.height] });
    check(query('.topbar').scrollWidth <= width, stage + ' 顶栏溢出');
    return JSON.stringify(boxes);
  }
  const switchTo = async (local) => {
    if (doc.documentElement.clientWidth > 820) await click(local ? '#library-source' : '#game-source');
    else {
      const el = query('#mobile-mode');
      el.value = local ? 'favorites' : 'find';
      el.dispatchEvent(new doc.defaultView.Event('change', { bubbles: true }));
    }
    await until('切换实际来源', () => query('#favorites').hidden !== local);
  };
  const all = (q) =>
    !q.target && !q.version && !q.locale && !q.mode && !q.search && !q.skins?.length && q.group_modes && !q.page;
  await until('游戏目录', () => query('[data-entry=Ashe]'));
  const end = watchSearch('切库前检索英雄', { short: true });
  await choose('Ashe');
  await ready();
  await until('事件行', () => query('.sound-row input'));
  end();
  await click('.sound-row input');
  await click('.sound-row .play-btn');
  await until('游戏试听', () => calls.preview.length);
  await sleep(90);
  const player = query('#player .web-player');
  await until('播放器运行', () => query('.sound-row.playing'));
  const game = rects('game');
  query('#results .sound-scroll').scrollTop = 500;
  await sleep(60);
  const gameScroll = query('#results .sound-scroll').scrollTop;
  await switchTo(true);
  await until('库内等待', () => query('#favorite-list[aria-busy=true]'));
  check(all(calls.queries[0]), '进库时套用了游戏英雄、模式或皮肤');
  check(rects('pending') === game, '加载中切换按钮漂移');
  check(
    player && query('#player .web-player') === player && !calls.released.length,
    '切库卸载了播放器或中断正在试听的声音',
  );
  state = 'failed';
  gate.reject(Error('sample read failure'));
  await until('失败信息', () => text('#library-warning').includes('sample read failure'));
  check(rects('failed') === game, '失败后按钮漂移');
  state = 'empty';
  await click('#library-refresh');
  await until('空库', () => query('#favorite-list .empty'));
  check(rects('empty') === game && text('#library-object').includes('All saved'), '空库位置或范围错误');
  state = 'saved';
  await click('#library-refresh');
  await until('库内声音', () => query('.favorite-row'));
  check(rects('saved') === game, '长版本和数量挤走切换键');
  check(
    calls.rects.every(({ player }) => player.join() === calls.rects[0].player.join()),
    '有封面时切库播放器位置变化',
  );
  check(/Classic/i.test(text('.saved-source')), '普通与经典合并后丢了来源模式');
  check(
    !query('#library-mode [data-mode=classic]') &&
      !query('#library-version').value &&
      !query('#library-language').value,
    '库内有额外经典页签或隐式过滤',
  );
  check(
    !query('[data-choose="0"]').checked && query('[data-action=export-favorites]').disabled,
    '游戏选择串到媒体库',
  );
  await click('[data-forget="0"]');
  await until('收藏', () => query('[data-forget="0"]').ariaPressed === 'true');
  await click('[data-forget="0"]');
  await until('取消收藏', () => query('[data-forget="0"]').ariaPressed === 'false');
  check(
    doc.querySelectorAll('.favorite-row').length === 25 &&
      text('#starred-count') === '0' &&
      calls.marks.length === 2,
    '移除收藏影响已保存或全库被标为收藏',
  );
  await click('[data-section=ashe]');
  await until('定位英雄', () => calls.queries.at(-1)?.target === 'ashe');
  await click('[data-section=""]');
  await until(
    '解除定位',
    () =>
      all(calls.queries.at(-1)) &&
      !query('#favorite-list[aria-busy=true]') &&
      text('#library-object').includes('All saved'),
  );
  await sleep(40);
  query('#favorite-list').scrollTop = 381;
  await sleep(40);
  const libraryScroll = query('#favorite-list').scrollTop;
  calls.scroll = { gameScroll, libraryScroll };
  await switchTo(false);
  await sleep(90);
  check(
    rects('return') === game &&
      gameScroll > 0 &&
      query('#results .sound-scroll').scrollTop === gameScroll &&
      reads === 1,
    '回游戏丢失滚动或重复查询',
  );
  check(
    query('[data-action=export]')?.dataset.exportCount === '1' && !calls.released.length,
    '游戏选择或播放会话丢失',
  );
  await switchTo(true);
  await until('重入媒体库', () => !query('#favorite-list[aria-busy=true]'));
  check(
    all(calls.queries.at(-1)) && libraryScroll > 0 && query('#favorite-list').scrollTop === libraryScroll,
    '重入未到全部已保存或未保留滚动 ' + libraryScroll + ' / ' + query('#favorite-list').scrollTop,
  );
  await click('.favorite-play');
  await until('库内试听', () => calls.preview.length === 2);
  await click('[data-section=ashe]');
  const language = query('#library-language');
  language.value = locale;
  language.dispatchEvent(new doc.defaultView.Event('change', { bubbles: true }));
  await until(
    '指定库内来源',
    () => calls.queries.at(-1)?.locale === locale && calls.queries.at(-1)?.target === 'ashe',
  );
  await switchTo(false);
  await sleep(45);
  check(calls.released.length === 1 && calls.preview.join() === '2201,700', '回游戏打断了库内试听');
  await click('#player [data-ui=locate]');
  await until(
    '主动定位',
    () =>
      !query('#favorites').hidden && query('.favorite-row.current') && !query('#favorite-list[aria-busy=true]'),
  );
  check(
    all(calls.queries.at(-1)) && !query('#library-language').value && !query('#favorite-search').value,
    '上次库内定位或配音影响重入',
  );
  await switchTo(false);
  await click('#language');
  await click('#language-options button', /简体中文/);
  await click('.language-confirm[open] .btn-primary');
  await until('中文', () => doc.documentElement.lang.startsWith('zh'));
  check(
    calls.preview.length === 2 &&
      calls.released.length === 1 &&
      query('[data-action=export]').dataset.exportCount === '1',
    '切换界面语言影响选择或播放',
  );
  for (const width of [1100, 821, 820, 320]) {
    await size(width, 640);
    const before = rects('game-' + width);
    await switchTo(true);
    await until('库可交互', () => !query('#favorite-list[aria-busy=true]'));
    check(
      rects('library-' + width) === before && all(calls.queries.at(-1)),
      '不同视口切换位置或选择变化 ' + width,
    );
    check(calls.rects.at(-1).player.join() === calls.rects.at(-2).player.join(), '播放器移动 ' + width);
    if (width === 320) {
      const btn = query('#open-library-filters');
      btn.focus();
      await click('#open-library-filters');
      await click('#library-filter-dialog .find-dialog-footer button');
      check(doc.activeElement === btn, '抽屉关闭后焦点丢失');
      const list = query('#favorite-list');
      list.scrollTop = list.scrollHeight;
      check(
        list.lastElementChild.getBoundingClientRect().bottom <=
          query('#inspector').getBoundingClientRect().top + 1,
        '播放器遮住末条',
      );
    }
    await switchTo(false);
  }
  offline = true;
  state = 'empty';
  doc = await mount(backend);
  await until('中断游戏后直达空库', () => query('#favorite-list .empty'));
  check(text('#library-object').includes('全部已保存') && all(calls.queries.at(-1)), '零条未启动到全部已保存');
  const zh = rects('offline-empty');
  state = 'saved';
  await click('#library-refresh');
  await until('离线记录', () => query('.favorite-play'));
  check(text('#favorite-count') === '25 条', '单页计数混入了跨页操作文字');
  check(rects('offline-ready') === zh && !query('#library-language').value, '中文库筛选漂移');
  await click('.favorite-play');
  await until('离线试听', () => calls.preview.length === 3);
  await click('[data-choose="0"]');
  await click('[data-action=export-favorites]');
  await click('#send');
  await until('离线交付', () => calls.exports.length === 1);
  const [item] = calls.exports[0].items;
  check(
    item.scope.library === 'library' &&
      item.id === 700 &&
      item.preferred === 'StoredEvent0' &&
      gameOpens === 1 &&
      reads === 1,
    '离线试听或导出重新依赖游戏',
  );
  // 上面的 25 条样本恰好只有一页。分页后分别核对两个控件的数字和跨页选择。
  state = 'paged';
  const start = calls.queries.length;
  const picked = (n) => until('已选 ' + n, () => query('#favorite-export').dataset.exportCount === String(n));
  const scope = (n) => {
    const page = query('#favorite-all').closest('label');
    const results = query('#library-select-all');
    const tools = query('.favorite-tools');
    check(
      page.offsetWidth && results.offsetWidth && tools.scrollWidth <= tools.clientWidth,
      '分页选择控件不可见或越出工具栏',
    );
    check(page.innerText.match(/\d+/g)?.join() === String(n), '本页未标明可选的 ' + n + ' 条');
    check(results.innerText.match(/\d+/g)?.join() === '5', '全部结果未标明 5 条');
    check(tools.innerText.match(/5/g)?.length === 1, '本页旁仍有独立的结果总数');
  };
  await click('#library-refresh');
  await until('分页首页', () => doc.querySelectorAll('.favorite-row').length === 3);
  scope(3);
  await click('#favorite-all');
  await picked(3);
  await click('#favorite-all');
  await picked(0);
  await click('[data-choose="0"]');
  await picked(1);
  await click('#library-next');
  await until('翻页等待', () => query('#favorite-list[aria-busy=true]'));
  check(
    !/\d/.test(text('#library-all-label') + text('#library-select-all')) &&
      query('#favorite-all').disabled &&
      query('#library-select-all').disabled,
    '翻页中显示了上一页的数字或仍能全选本页',
  );
  tail.resolve();
  await until('分页末页', () => doc.querySelectorAll('.favorite-row').length === 2);
  await size(320, 640);
  scope(2);
  await click('#favorite-all');
  await picked(3);
  await click('#favorite-all');
  await picked(1);
  await click('#library-select-all');
  await picked(5);
  check(
    calls.queries.length === start + 3 && calls.queries.at(-1).selection === true,
    '分页计数或本页选择读取了额外数据',
  );
  report.libraryDone = true;
}
