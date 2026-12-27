// 归档组合使用真实实现与实际网络。只记录调用时刻和业务结果数量，不改变回报或等待时间。
export async function backend(report) {
  const { createBackend } = await import('/backend/dist/backend.js');
  const backend = createBackend(await (await fetch('/lau-resources-v1.json')).json());
  for (const name of [
    'inspectManifest',
    'prepareSource',
    'open',
    'details',
    'media',
    'classicChampions',
    'relations',
  ]) {
    const api = name in backend ? backend : backend.extensions;
    const method = api?.[name];
    if (!method) continue;
    api[name] = async (input, ctx) => {
      const record = {
        op: name,
        hero: input.champion,
        lobby: input.lobby,
        locale: input.locale,
        at: Math.round(performance.now()),
      };
      report.calls.push(record);
      try {
        const result = await method.call(api, input, ctx);
        record.rows =
          result.entries?.length ?? result.tracks?.length ?? result.skins?.length ?? result.events?.length;
        if (result.manifest_id) report.pair = [result.manifest_id, result.lcu?.manifest_id];
        return result;
      } catch (e) {
        record.error = e.error_code ?? e.name;
        throw e;
      } finally {
        record.settled = Math.round(performance.now());
      }
    };
  }
  return { backend };
}

export const initial = { name: 'Amumu' };

export async function run({ first, choose, watchSearch, until, target, busy, ready, report, check, text, query }) {
  report.portraits = [];
  function portraits(hero, at) {
    const meter = query('.portrait-status progress');
    report.portraits.push({ hero, at, pending: meter ? meter.max - meter.value : 0 });
  }
  for (const hero of ['Amumu', 'Ahri']) {
    const end = hero === 'Amumu' ? first : watchSearch(hero);
    if (hero === 'Ahri') await choose(hero);
    await until(hero + ' 加载', () => target(hero) && busy());
    portraits(hero, 'start');
    await ready();
    end();
    portraits(hero, 'ready');
    check(
      query('#results .sound-row')?.checkVisibility({ visibilityProperty: true, opacityProperty: true }),
      hero + ' 解锁时没有可见声音行',
    );
    const listings = report.calls.filter((c) => c.op === 'media' && c.hero === hero && !c.lobby);
    check(
      target(hero) && listings.length === 1 && listings[0].rows > 0 && !text('#warning'),
      hero + ' 目录或状态异常',
    );
  }
  check(report.pair?.join('/') === '71598DE0893FA296/02E01938AE89B069', '实际双清单不符');
}
export async function setup({ query, click, doc, until, sleep }) {
  if (!query('input[aria-label^=GAME]')) await click('.manifest button', /输入 ID|Enter IDs/);
  for (const [role, id] of [
    ['GAME', '71598DE0893FA296'],
    ['LCU', '02E01938AE89B069'],
  ]) {
    const el = await until(role, () => query('input[aria-label^=' + role + ']'));
    const win = doc.defaultView;
    Object.getOwnPropertyDescriptor(win.HTMLInputElement.prototype, 'value').set.call(el, id);
    el.dispatchEvent(new win.Event('input', { bubbles: true }));
    await sleep(50);
  }
}
