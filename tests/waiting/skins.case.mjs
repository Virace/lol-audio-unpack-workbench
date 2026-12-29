import { setup } from './family-fixture.mjs';

const skin = (base, skin, parent = null) => ({ skin, parent, id: base + skin, name: 'Skin ' + skin });
const same = (skin) => ({
  skin,
  prime: skin,
  same: true,
  events_same: false,
  independent: [],
  unique_positions: 0,
  positions: 301,
  prime_positions: 301,
  same_skin_positions: 301,
});
const extra = (skin) => ({
  skin,
  prime: null,
  same: null,
  events_same: null,
  independent: ['VO', 'SFX'],
  positions: 100,
  unique_positions: 100,
  prime_positions: null,
  same_skin_positions: null,
});

// 参考同一英雄的三类证据。额外两款相对普通均有新增，彼此共用，未知不按零处理。
const family = {
  ordinary: {
    alias: 'Akali',
    skins: [skin(84000, 0), skin(84000, 2), skin(84000, 3, 84000), skin(84000, 4, 84000)],
    sharing: { shared: { 3: 0, 4: 0 }, independent: { 0: ['VO'], 2: ['VO'], 3: [], 4: [] } },
  },
  classic: {
    alias: 'Jade_Akali',
    skins: [
      skin(60084000, 0),
      skin(60084000, 2),
      skin(60084000, 301),
      skin(60084000, 302, 60084301),
      skin(60084000, 303),
    ],
    sharing: { shared: { 302: 301 }, independent: { 0: ['VO'], 2: ['VO'], 301: ['VO', 'SFX'], 302: [] } },
  },
  links: [
    same(0),
    same(2),
    extra(301),
    // 复用实物的两类关系。302 与某款普通音频不同，和 301 同组，前者的事件差异不能套给后者。
    { ...extra(302), prime: 2, same: false, events_same: false, same_skin_positions: 0, prime_positions: 301 },
    { ...extra(303), independent: null, positions: null, unique_positions: null },
  ],
};

export async function runSources({
  report,
  mount,
  until,
  query,
  check,
  watchSearch,
  choose,
  click,
  ready,
  text,
  sleep,
}) {
  const log = (report.skins = { reads: [], previews: [], starts: [], counts: [], items: 0 });
  const backend = setup(report, log);
  let checks = 0;
  const pending = Promise.withResolvers();
  backend.details = async ({ champion }) => ({
    skins: (champion === 'Akali' ? family.ordinary : family.classic).skins,
    abilities: {},
  });
  backend.extensions.skinFamily = async () => {
    if (++checks === 1) return pending.promise;
    if (checks === 2) throw Error('unreadable family');
    return {
      ...family,
      classic: {
        ...family.classic,
        sharing: {
          ...family.classic.sharing,
          independent: { ...family.classic.sharing.independent, 303: ['VO'] },
        },
      },
      links: [...family.links.slice(0, 4), extra(303)],
    };
  };
  const doc = await mount(backend);
  await until('英雄名单', () => query('[data-entry=Akali]'));
  const end = watchSearch('阿卡丽皮肤来源', { short: true });
  await choose('Akali');
  await ready();
  end();
  const option = (id) => '.skin-opt[title*="#' + id + '"]';
  const row = (id) => '.skin-row:has(' + option(id) + ')';
  const input = (id) => row(id) + ' input[type=checkbox]';
  const current = () =>
    [...doc.querySelectorAll('.skin-opt')].map((el) => Number(el.title.match(/#(\d+)/)[1])).sort((a, b) => a - b);
  async function mode(value) {
    const el = query('#skin-mode');
    el.value = value;
    el.dispatchEvent(new doc.defaultView.Event('change', { bubbles: true }));
    await sleep(35);
  }
  function count(picked, shown) {
    const label = text('#skin-count');
    log.counts.push([label, current()]);
    check(
      new RegExp('^' + picked + ' selected.*' + shown + ' (visible|shown)$', 'i').test(label) &&
        !label.includes('/') &&
        current().length === shown,
      '计数口径错误 ' + label + '，预期 ' + picked + ' / ' + shown,
    );
  }

  await click('#skin');
  await until('提前勾选前的普通名单', () => query(option(84003)));
  await click('#skin-multi');
  await click(input(84003));
  pending.resolve(family);
  await until('两模式补齐', () => query('#skin-mode:enabled'));
  check(
    query('#independent-only').checked &&
      query('#collapse-skins').checked &&
      query('#hidden-skins [data-remove="84003"]') &&
      !query(option(84004)) &&
      !query(option(60084002)) &&
      !!query(option(60084303)),
    '迟到证据重置勾选、未默认收起或误藏未知',
  );
  check(
    /different events/i.test(text(row(84002))) && /Unverified/i.test(text(row(60084303))),
    '未知、事件不同与完全共用未区分',
  );
  await click('#hidden-skins summary');
  await click('#hidden-skins [data-remove="84003"]');
  await click('#skin-none');
  await mode('Jade_Akali');
  count(0, 3);
  check(
    /Unique SFX/.test(text(row(60084301))) && !/different events/i.test(text(row(60084301))),
    '把 302 相对普通的事件差异当成 301 与 302 的差异',
  );
  await click('#skin-all');
  count(3, 3);
  await click(row(60084301) + ' .skin-fold');
  count(3, 4);
  check(
    !query(input(60084302)).checked && /Unique SFX/.test(text(row(60084302))),
    '全选偷偷包含隐藏款或丢失同组新增',
  );
  await click('#skin-invert');
  count(1, 4);
  check(query(input(60084302)).checked, '反选没有按当前可见范围执行');
  await mode('Akali');
  count(1, 2);
  check(!!query('#hidden-skins [data-remove="60084302"]'), '跨模式已选不可见');
  await click('#skin-invert');
  count(3, 2);
  await click('#skin-none');
  await click('#independent-only');
  await click('#collapse-skins');
  count(0, 4);
  for (const id of [84003, 84004]) await click(input(id));
  await mode('Jade_Akali');
  count(2, 5);
  check(
    !query(option(60084002)).disabled && /different events/i.test(text(row(60084002))),
    '经典共用不可选或丢失事件差异',
  );
  await click('#skin-none');
  await click(input(60084002));
  await click('#skin-apply');
  await until('仅经典共用', () =>
    log.reads.some((q) => q.champion === 'Jade_Akali' && q.skin_ids?.join() === '2' && !q.lobby),
  );
  await ready();
  await click('#skin');
  await until('未核实可重试', () => query('.skin-feedback button'));
  check(/1 unverified/i.test(text('.skin-feedback')) && checks === 1, '不完整错误触发后台重复核对');
  await click('.skin-feedback button');
  await until('核对失败', () => /check failed/i.test(text('.skin-feedback')));
  check(
    /check failed/i.test(text('.skin-feedback')) && !!query(option(60084002)),
    '读失败被当成无数据或丢掉当前选项',
  );
  await click('.skin-feedback button');
  await until('核对成功', () => query('#skin-mode:enabled') && !query('.skin-feedback'));
  check(!/check complete/i.test(text('#dialog')), '核对成功常驻提示');
  await click(option(84002));
  await ready();
  await click('#batch-tab');
  await click('[data-b=toggle][data-value=Akali]');
  const picker = async () => {
    await click('[data-b=skins][data-value=Akali]');
    await until('批量名单', () => query('#skin-mode:enabled'));
  };
  await picker();
  check(query('#independent-only').checked && query('#collapse-skins').checked, '批量初始筛选与检索不一致');
  await click('#skin-none');
  await mode('Akali');
  await click('#skin-all');
  count(2, 2);
  await mode('Jade_Akali');
  await click(row(60084301) + ' .skin-fold');
  await click(input(60084301));
  await click(input(60084302));
  count(4, 4);
  await click('#skin-apply');
  await click('#batch-go');
  await until('批量预览', () => log.previews.length);
  const selected = log.previews.at(-1).targets;
  check(
    selected.length === 2 && selected[0].skins.join() === '0,2' && selected[1].skins.join() === '301,302',
    '隐藏目标混入批量或同组两款丢来源',
  );
  await click('dialog.batch-skins .modal-hd button[value=cancel]');
  await until('取消批量', () => !query('dialog.batch-skins'));
  for (const [id, alias, no] of [
    [84003, 'Akali', 3],
    [84004, 'Akali', 4],
    [60084002, 'Jade_Akali', 2],
  ]) {
    await picker();
    await click('#independent-only');
    await click('#collapse-skins');
    await click(option(id));
    const before = log.previews.length;
    await click('#batch-go');
    await until('按展开款核对预览', () => log.previews.length > before);
    const t = log.previews.at(-1).targets;
    check(t.length === 1 && t[0].id === alias && t[0].skins.join() === String(no), '单选共用来源被代换 ' + id);
    await click('dialog.batch-skins .modal-hd button[value=cancel]');
    await until('取消单个', () => !query('dialog.batch-skins'));
  }
  check(!log.starts.length && log.reads.filter((q) => !q.lobby).length === 3, '选择器额外读取或意外提交');
  // 同一范围改用封面入口。缺图不能改掉选择或遮住操作。
  const gallery = setup(report, log);
  const describe = gallery.describe;
  gallery.describe = async () => {
    const info = await describe();
    info.capabilities.features.push('cover', 'skinArt');
    return info;
  };
  gallery.extensions.cover = async () => new Blob([]);
  gallery.extensions.skinFamily = async () => family;
  gallery.details = backend.details;
  const art = await mount(gallery);
  await until('封面名单', () => query('[data-entry=Akali]'));
  await click('#batch-tab');
  await click('[data-b=toggle][data-value=Akali]');
  await picker();
  const frame = art.defaultView.frameElement.parentElement;
  const inputFilter = query('#skin-search');
  const win = art.defaultView;
  const setFilter = (id) => {
    Object.getOwnPropertyDescriptor(win.HTMLInputElement.prototype, 'value').set.call(inputFilter, id);
    inputFilter.dispatchEvent(new win.Event('input', { bubbles: true }));
  };
  check(
    /9 selected.*4 visible/.test(text('#skin-count')) && /5 selected sources/.test(text('#hidden-skins')),
    '完整来源、收起来源和已选分母混用',
  );
  await click('#skin-none');
  setFilter('60084002');
  await until(
    '经典单一来源',
    () => /1 visible/.test(text('#skin-count')) && /different events/.test(text('.skin-note')),
  );
  check(query('.skin-use:enabled') && !query('.skin-thumb[aria-disabled=true]'), '封面仍禁用全共用');
  check(
    /Classic/.test(text('.skin-heading')) &&
      !/Classic/.test(text('.skin-note')) &&
      query('.skin-thumb').title.match(/\bClassic\b/g)?.length === 1,
    '封面标题、说明和提示重复标注经典模式',
  );
  for (const w of [1100, 320]) {
    frame.style.width = w + 'px';
    frame.style.height = (w === 320 ? 560 : 720) + 'px';
    await sleep(275);
    const box = art.querySelector('#dialog');
    const bad = [];
    for (const selector of ['#skin-all', '#skin-invert', '#skin-none', '#skin-apply', '.skin-use']) {
      const button = art.querySelector(selector);
      button.scrollIntoView({ block: 'nearest', behavior: 'instant' });
      const r = button.getBoundingClientRect();
      if (
        r.left < 0 ||
        r.right > w + 1 ||
        !button.contains(art.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2))
      )
        bad.push(selector);
    }
    log.counts.push([w, box.scrollWidth, box.clientWidth, bad]);
    check(!bad.length && box.scrollWidth <= box.clientWidth + 1, '封面操作受遮挡 ' + w + ' ' + bad);
  }
  await click('.skin-use');
  await until('经典封面选用', () => !query('#dialog[open]'));
  await click('.batch-navigation [data-value=task]');
  await click('#batch-go');
  await until('封面预览', () => query('dialog.batch-skins [data-submit-task]:enabled'));
  const [target] = log.previews.at(-1).targets;
  check(target.id === 'Jade_Akali' && target.skins.join() === '2', '封面替换经典来源');
  report.skinsDone = true;
}
