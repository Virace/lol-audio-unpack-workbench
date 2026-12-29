import { sourceFixture } from './fixture.mjs';

const entries = [
  { id: 'Akali', name: '阿卡丽', group: 'champion', number: 84 },
  { id: 'Ashe', name: '艾希', group: 'champion', number: 22 },
];
const sound = (i) => ({
  id: 9900 + (i % 2),
  source: 'game/' + i,
  position: 'position/' + i,
  type: 'SFX',
  bytes: 10000,
});
const detail = (i) => ({ duration: i + 0.25, rate: 48000, channels: 2 });
const number = (t) => Number(t.source.split('/')[1]);

function fixture(report, options = {}, saved = {}) {
  const { backend } = sourceFixture(report, entries, true, true, '16.24');
  const log = { probe: [], play: [], prefs: [] };
  report.scroll.push(log);
  const describe = backend.describe;
  backend.describe = async () => {
    const info = await describe();
    info.capabilities.features.push('library', 'parameters', 'autoSave', 'lobby');
    if (!options.legacy) info.capabilities.features.push('retainWem');
    info.capabilities.sources.push('library');
    return info;
  };
  backend.details = async () => ({ skins: [{ skin: 0, name: 'Base' }], abilities: {} });
  backend.media = async ({ champion, lobby }) => ({
    stamp: 'same-stamp',
    tracks: lobby
      ? options.lobby
        ? [
            {
              ...sound(99),
              id: 84,
              source: 'lobby/99',
              position: 'choose',
              lobby: 'choose',
              asset_id: 84,
              type: 'VO',
            },
          ]
        : []
      : Array.from({ length: champion === 'Ashe' ? 3 : 136 }, (_, i) => sound(i)),
    events: [],
  });
  const first = Promise.withResolvers(),
    late = Promise.withResolvers();
  let interrupted = false;
  Object.assign(backend.extensions, {
    profile: async () => ({ settings: { ui_language: 'en', ...saved }, favorites: [], directory: 'sample' }),
    setup: async ({ action, root }) => {
      log.setup = action;
      return { paths: { root, output: root + '/out', library: root + '/library' } };
    },
    profileUpdate: async ({ settings }) => {
      log.prefs.push(settings);
      return { ok: true };
    },
    library: async () => {
      throw Error('滚动不能扫描媒体库');
    },
    libraryUsage: async () => ({ count: 0, bytes: 0, warnings: [], warning_details: [] }),
    parameters: async (input, ctx) => {
      const { scope, items, save, retain_wem } = input;
      const probe = {
        hero: scope.champion,
        save,
        retain_wem,
        lobby: scope.lobby,
        ids: items.map(number),
        at: Math.round(performance.now()),
      };
      log.probe.push(probe);
      ctx.signal.addEventListener(
        'abort',
        () => {
          if (!probe.done) probe.abort = true;
        },
        { once: true },
      );
      if ((options.pause || options.delay) && log.probe.length === 1) await first.promise;
      if (options.pause && scope.champion === 'Akali' && items.some((i) => number(i) > 115)) await late.promise;
      probe.done = Math.round(performance.now());
      return items.map((t) => {
        const n = number(t);
        if (scope.champion === 'Ashe' && !options.receipts) return detail(30 + n);
        if (options.pause && n === 2 && !interrupted) {
          interrupted = true;
          return { error: 'reading failed' };
        }
        const retention =
          n === 1 || (options.receipts && n % 2)
            ? { status: 'failed', error: 'library full', request_id: 'slot-' + n }
            : { status: n === 0 ? 'saved' : 'skipped' };
        return { ...detail(n), ...(retain_wem && { retention }) };
      });
    },
  });
  backend.openPreview = ({ item, save, retain_wem }) => {
    const i = number(item);
    log.play.push({ i, save, retain_wem, lobby: item.scope.lobby });
    let notify;
    const state = { phase: 'idle', position: 0, ...detail(i) };
    function change(phase) {
      state.phase = phase;
      notify?.();
    }
    return {
      subscribe(fn) {
        notify = fn;
        return () => (notify = undefined);
      },
      snapshot: () => state,
      play() {
        change('playing');
      },
      pause() {
        change('paused');
      },
      stop() {
        change('stopped');
      },
      release() {},
      setVolume() {},
      seek() {},
      ...((save || retain_wem) && {
        saved:
          options.receipts?.[i]?.promise ??
          Promise.resolve(i === 1 ? { status: 'failed', error: 'write failed' } : { status: 'saved' }),
      }),
    };
  };
  return { backend, log, first, late };
}

export async function runSources({
  mount,
  report,
  query,
  text,
  check,
  choose,
  until,
  click,
  ready,
  watchSearch,
  sleep,
}) {
  report.scroll = [];
  const row = (index) => '.sound-row[data-sound="' + index + '"]';
  const seconds = (index) => text(row(index) + ' [data-duration]').trim();
  async function open(options, saved) {
    const sample = fixture(report, options, saved);
    const doc = await mount(sample.backend);
    await until('英雄列表', () => query('[data-entry=Akali]'));
    const end = options.pause && watchSearch('滚动参数前的目录', { short: true });
    await choose('Akali');
    await ready();
    if (end) end();
    await until('首屏取参', () => sample.log.probe.length);
    return { ...sample, doc };
  }
  const { log, first, late, doc } = await open({ pause: true });
  const probes = () => log.probe.flatMap((p) => p.ids);
  const hits = (i) => probes().filter((x) => x === i).length;
  const viewport = query('.sound-scroll');
  const scroll = async (top) => {
    const start = performance.now();
    viewport.scrollTop = top;
    await new Promise((resolve) => doc.defaultView.requestAnimationFrame(resolve));
    (log.frames ??= []).push(Math.round(performance.now() - start));
  };
  check(!log.probe[0].save && log.probe[0].retain_wem === true && hits(0) === 1, '新本机首次可见未仅复用已取 WEM');
  // 先复制所选行，再让原表的请求完成。验证同一位置的副本能接收结果。
  await click(row(0) + ' input');
  await click('#chosen-only');
  await until('仅看已选', () => query('#chosen-only[aria-pressed=true]'));
  first.resolve();
  await until('副本时长', () => seconds(0) === '0.25 s');
  check(hits(0) === 1, '清单副本重复读取在途位置');
  await click('#chosen-only');
  await until('返回列表', () => query('#chosen-only[aria-pressed=false]') && seconds(0) === '0.25 s');
  await until('另一个同号位置失败', () => query(row(2) + ' button.parameter-retry'));
  check(
    seconds(1) === '1.25 s' && /library full/.test(query(row(1) + ' [data-duration]').title),
    '入库失败丢掉时长或未单列原因',
  );
  await click(row(2) + ' button.parameter-retry');
  await until('参数恢复', () => seconds(2) === '2.25 s');
  check(hits(2) === 2 && hits(0) === 1 && hits(1) === 1, '重试未隔离失败位置');
  await sleep(175);
  const firstPage = probes().length;
  await scroll(1800);
  await scroll(0);
  await sleep(220);
  check(
    probes().length === firstPage && seconds(0) === '0.25 s' && hits(1) === 1,
    '快速跳过误取中段或回程丢失状态',
  );
  await scroll(1800);
  await until('补中段', () => probes().length > firstPage);
  await sleep(180);
  const middle = probes().length;
  await scroll(0);
  await sleep(160);
  await scroll(1800);
  await sleep(210);
  await scroll(0);
  await until('首条已恢复', () => seconds(0) === '0.25 s');
  check(probes().length === middle && middle < 40, '未完成中段未补齐或往返重复取参');
  await click(row(1));
  await until('首次试听与保存回执', () => log.play.length && /write failed/.test(text('body')));
  check(
    log.play[0].retain_wem && !log.play[0].save && /write failed/.test(text('body')) && seconds(1) === '1.25 s',
    '试听保存失败未独立报告或抹掉时长',
  );
  check(
    log.probe.every((p) => p.retain_wem && !p.save && p.ids.length <= 16),
    '旧强制保存、入库意图或分组上限错误',
  );
  await scroll(viewport.scrollHeight);
  await until('尾部进行中', () => probes().some((n) => n > 115));
  await choose('Ashe');
  await ready();
  late.resolve();
  await until('切换来源后重新探测', () => seconds(0) === '30.25 s');
  await sleep(170);
  check(
    log.probe.some((p) => p.abort && p.ids.some((n) => n > 115)) &&
      seconds(0) === '30.25 s' &&
      !/library full/.test(text('#results')),
    '切换后仍显示旧位置或保存结果',
  );
  // 试听保存和可见行取参各自完成。按位置更新旧回执，不能只按当前焦点或媒体编号改写。
  const receipt = (i) => query(row(i) + ' [data-duration]');
  const failedSave = (i) => receipt(i)?.dataset.retention === 'failed' && receipt(i).title.includes('slot-' + i);
  const savedOriginal = (i) =>
    receipt(i)?.dataset.retention === 'saved' && !receipt(i).title.includes('library full');
  const receipts = { 1: Promise.withResolvers(), 3: Promise.withResolvers(), 5: Promise.withResolvers() };
  const recovery = await open({ receipts });
  await until('同号异物各有保存失败', () => failedSave(1) && failedSave(3) && failedSave(5));
  await click(row(1) + ' input');
  await click('#chosen-only');
  await until('已选也有原位置的失败', () => receipt(0)?.title.includes('slot-1'));
  await click(row(0));
  await until('试听已选位置', () => recovery.log.play[0]?.i === 1);
  receipts[1].resolve({ status: 'saved' });
  await sleep(80);
  check(
    savedOriginal(0) &&
      seconds(0) === '1.25 s' &&
      text('#specs').includes('Original saved to the library') &&
      !text('#specs').includes('slot-1'),
    '试听已保存，已选和详情仍提示该位置保存失败',
  );
  await click('#chosen-only');
  await until('回到原位置', () => seconds(1) === '1.25 s');
  check(savedOriginal(1) && failedSave(3) && failedSave(5), '试听成功未更新原位置或清掉同号的其他未保存项');
  await click(row(3));
  await until('第三行试听', () => recovery.log.play.at(-1)?.i === 3);
  receipts[3].resolve({ status: 'skipped' });
  await click(row(5));
  await until('切库存有未决回执', () => recovery.log.play.at(-1)?.i === 5);
  async function changeLibrary(recovery) {
    await click('#settings');
    await click('[data-page=delivery]');
    const field = query('#output');
    const win = recovery.doc.defaultView;
    Object.getOwnPropertyDescriptor(win.HTMLInputElement.prototype, 'value').set.call(field, 'new-root');
    field.dispatchEvent(new win.Event('input', { bubbles: true }));
    await until('允许切库', () => query('#save:enabled') && !query('#output-note .loading-label'));
    await click('#save');
    await until('库路径更新', () => recovery.log.setup === 'output' && !query('#dialog[open]'));
  }
  await changeLibrary(recovery);
  receipts[5].resolve({ status: 'saved' });
  await sleep(170);
  check(
    failedSave(3) && failedSave(5) && recovery.log.probe.flatMap((p) => p.ids).filter((i) => i === 1).length === 1,
    '跳过、切库后的回执清错或重复读取原件',
  );
  const previous = await open({ delay: true });
  await changeLibrary(previous);
  previous.first.resolve();
  await until('切库后仍接收音频时长', () => seconds(0) === '0.25 s' && seconds(1) === '1.25 s');
  check(
    !receipt(0).dataset.retention && !receipt(1).dataset.retention && !text('body').includes('slot-1'),
    '切库后旧取参回执仍冒充当前库状态',
  );
  const slow = { 1: Promise.withResolvers() };
  const beforeReply = await open({ receipts: slow, delay: true });
  await click(row(1));
  await until('先得到试听', () => beforeReply.log.play.length);
  slow[1].resolve({ status: 'saved' });
  await sleep(40);
  beforeReply.first.resolve();
  await until('后到的取参', () => failedSave(3));
  check(savedOriginal(1) && seconds(1) === '1.25 s', '较早发起的取参失败覆盖已经保存的回执');
  const stale = { 1: Promise.withResolvers() };
  const leaving = await open({ receipts: stale });
  await until('原英雄保存失败', () => failedSave(1));
  await click(row(1));
  await until('切源前试听', () => leaving.log.play.length);
  await choose('Ashe');
  await ready();
  await until(
    '新英雄同凭据、同位置号',
    () => leaving.log.probe.some((p) => p.hero === 'Ashe' && p.done) && failedSave(1),
  );
  stale[1].resolve({ status: 'saved' });
  await sleep(80);
  check(failedSave(1), '迟到的试听回执清掉新英雄的保存错误');
  for (const [options, prefs, expected] of [
    [{ lobby: true }, {}, 'retain'],
    [{}, { save_visible: false, save_preview: false }, 'off'],
    [{ legacy: true }, {}, 'off'],
    [{ legacy: true }, { save_visible: true, save_preview: true }, 'legacy'],
  ]) {
    const { log: current } = await open(options, prefs);
    await until(
      '本次可见参数完成',
      () => current.probe.some((p) => !p.lobby) && seconds(options.lobby ? 1 : 0) === '0.25 s',
    );
    if (options.lobby) {
      await click(row(0));
      await until('大厅播放', () => current.play.length);
      check(
        current.probe.some((p) => p.lobby) &&
          current.play[0].lobby &&
          [...current.probe.filter((p) => p.lobby), current.play[0]].every((p) => !p.save && !p.retain_wem),
        '大厅 OGG 错误附加自动保存',
      );
    }
    await click(row(options.lobby ? 1 : 0));
    await until('游戏播放', () => current.play.some((p) => !p.lobby));
    check(
      [...current.probe, ...current.play]
        .filter((p) => !p.lobby)
        .every((p) => p.save === (expected === 'legacy') && !!p.retain_wem === (expected === 'retain')) &&
        !current.prefs.length,
      '保存偏好或旧包意图不符 ' + expected,
    );
  }
  // 网页只读。清单替换仍需同一位置时接管在途请求，离开视口且不再需要时释放读取。
  const web = sourceFixture(report, entries, false, false, '16.24').backend;
  const describe = web.describe;
  web.describe = async () => {
    const info = await describe();
    info.capabilities.features = info.capabilities.features.filter((f) => f !== 'classicChampions');
    info.capabilities.features.push('parameters');
    return info;
  };
  const browser = (report.scrollWeb = []);
  const ongoing = Promise.withResolvers();
  const beyond = Promise.withResolvers();
  web.details = async () => ({ skins: [{ skin: 0, name: 'Base' }], abilities: {} });
  web.media = async () => ({ stamp: 'web', tracks: Array.from({ length: 136 }, (_, i) => sound(i)), events: [] });
  web.extensions.parameters = async (input, ctx) => {
    const index = number(input.items[0]);
    const entry = { index, length: input.items.length, save: input.save, retain: input.retain_wem };
    browser.push(entry);
    ctx.signal.addEventListener(
      'abort',
      () => {
        if (!entry.settled) entry.cancelled = true;
      },
      { once: true },
    );
    if (index === 0) await ongoing.promise;
    if (index > 110) await beyond.promise;
    entry.settled = true;
    return [detail(index)];
  };
  await mount(web);
  await click('.door.right');
  await click('.manifest .cta', /检测|Check/);
  await until('网页检测', () => /进入工作台|Open workbench/.test(text('.manifest .cta')));
  if (query('.manifest .remember input:checked')) await click('.manifest .remember input');
  await click('.manifest .cta');
  await until('浏览器查找', () => query('[data-entry=Akali]'));
  await choose('Akali');
  await ready();
  await until('网页参数在途', () => browser.some((p) => p.index === 0));
  await click(row(0) + ' input');
  await click('#chosen-only');
  await until('网页已选', () => query('#chosen-only[aria-pressed=true]'));
  await sleep(200);
  check(
    !browser.find((p) => p.index === 0).cancelled && browser.filter((p) => p.index === 0).length === 1,
    '重叠位置切清单取消或重复派发',
  );
  ongoing.resolve();
  await until('网页时长稳定', () => seconds(0).includes('0.25'));
  await click('#chosen-only');
  await until('回到完整列表', () => query(row(5)));
  const scroller = query('.sound-scroll');
  scroller.scrollTop = scroller.scrollHeight;
  await until('网页尾屏', () => browser.some((p) => p.index > 110));
  scroller.scrollTop = 0;
  await until('已离开视口', () => browser.some((p) => p.index > 110 && p.cancelled));
  beyond.resolve();
  await until('首行恢复', () => seconds(0).includes('0.25'));
  check(
    browser.filter((p) => p.index === 0).length === 1 &&
      browser.every((p) => p.length === 1 && !p.save && !p.retain) &&
      !query('#library-tab,#auto-save'),
    '网页尝试保存或回程重复读取',
  );
  report.scrollDone = true;
}
