import { sourceFixture } from './fixture.mjs';

const entries = [
  { id: 'Akali', name: '阿卡丽', group: 'champion', number: 84 },
  {
    id: 'Jade_Akali',
    name: '阿卡丽 · 经典',
    group: 'champion',
    number: 60084,
    special: 'classic',
    prime_alias: 'Akali',
    prime_id: 84,
  },
  { id: 'map:0', group: 'map', number: 0, name: 'Common' },
];
const skins = [0, 1, 2, 3].map((skin, i) => ({ skin, id: 84000 + skin, name: ['Base', 'A', 'B', 'C'][i] }));
const sharing = {
  shared: { 1: 0 },
  independent: { 0: ['VO'], 1: [], 2: ['VO'], 3: ['VO'] },
  overlap: { 2: { parent: 0, paths: ['base'], events: [] } },
};
const family = {
  ordinary: { alias: 'Akali', skins, sharing },
  classic: {
    alias: 'Jade_Akali',
    skins: [0, 301, 302, 303].map((skin) => ({ skin, id: 60084000 + skin, name: 'Vintage ' + skin })),
    sharing: { shared: { 302: 301 }, independent: { 0: ['VO'], 301: ['VO', 'SFX'], 302: [] } },
  },
  links: [
    {
      skin: 0,
      prime: 0,
      same: true,
      events_same: false,
      independent: [],
      unique_positions: 0,
      positions: 301,
      prime_positions: 301,
      same_skin_positions: 301,
    },
    ...[301, 302].map((skin) => ({
      skin,
      prime: null,
      same: null,
      events_same: null,
      independent: ['VO', 'SFX'],
      unique_positions: 100,
      positions: 100,
      prime_positions: null,
      same_skin_positions: null,
    })),
    {
      skin: 303,
      prime: null,
      same: null,
      events_same: null,
      independent: null,
      positions: null,
      unique_positions: null,
      prime_positions: null,
      same_skin_positions: null,
    },
  ],
};

// 各款共用同一位置时只计一份。同编号的其他位置仍是不同原件。
function sampleTrack(skin, n) {
  const base = skin === 1 || (skin === 2 && n < 80);
  const group = base || !skin ? 'base' : skin === 301 || skin === 302 ? 'pair' : skin;
  const position = group + '/' + n;
  return {
    id: n % 50,
    source: position,
    position,
    base,
    type: group === 'pair' && n >= 41 ? 'SFX' : 'VO',
    bytes: 80,
  };
}

function setup(report, log) {
  const { backend } = sourceFixture(report, entries, true, true, '16.24');
  const describe = backend.describe;
  backend.describe = async () => {
    const info = await describe();
    info.capabilities.targets.push('item');
    info.capabilities.sources.push('library');
    info.capabilities.features.push(
      'tasks',
      'batch',
      'sharing',
      'multiSkin',
      'family',
      'lobby',
      'library',
      'items',
      'history',
      'retry',
    );
    info.capabilities.delivery = {
      targets: ['task'],
      multiple: true,
      formats: ['wem', 'both'],
      samples: ['pcm16'],
    };
    return info;
  };
  backend.details = async (input) => ({
    skins: input.champion === 'Akali' ? skins : family.classic.skins,
    abilities: {},
  });
  let lobbyPending = false;
  backend.media = async (input) => {
    log.reads.push(input);
    if (input.lobby) {
      if (lobbyPending) throw new DOMException('Lobby superseded', 'AbortError');
      lobbyPending = true;
      await Promise.resolve();
      lobbyPending = false;
    }
    const special = input.champion === 'Jade_Akali';
    const skin = input.skin_ids?.[0];
    const tracks =
      input.map === 0
        ? []
        : input.lobby
          ? ['choose', 'ban', 'sfx'].map((lobby) => {
              const asset_id = special && lobby === 'sfx' ? 60084 : 84;
              return {
                id: special ? 60084 : 84,
                source: asset_id + '/' + lobby,
                bytes: 81,
                lobby,
                asset_id,
                position: asset_id + '/' + lobby,
                type: lobby === 'sfx' ? 'SFX' : 'VO',
              };
            })
          : Array.from({ length: 100 }, (_, n) => sampleTrack(skin, n));
    return { stamp: 'sample', tracks, events: [] };
  };
  let last;
  const record = () => ({
    id: 17,
    task_id: last.id,
    status: 'partial',
    label: 'Original',
    kind: 'batch',
    action: 'export',
    count: 20,
    repeatable: true,
    items: [],
    targets: [{ id: 'Akali', skins: [2] }],
    options: { unique_only: true, format: 'wem' },
  });
  Object.assign(backend.extensions, {
    profile: async () => ({ settings: { ui_language: 'en', format: 'wem' }, favorites: [], directory: 'sample' }),
    library: async () => {
      throw Error('确认不可扫描媒体库');
    },
    libraryUsage: async () => ({ count: 0, bytes: 0, warnings: [], warning_details: [] }),
    task: async () => last ?? null,
    exports: async () => [record()],
    taskDetail: async () => record(),
    clearExports: async () => {
      throw Error('不可清除记录');
    },
    retry: async (input) => {
      log.retry = input;
      return { id: 'retry', status: 'ok' };
    },
    retryFailed: async (input) => {
      log.retryFailed = input;
      return { id: 'failed-only', status: 'ok' };
    },
    repeat: async (input) => {
      log.repeat = input;
      return { id: 'repeat', status: 'ok' };
    },
    batchMusic: async () => [],
    skinFamily: async () => family,
    skinSharing: async () => sharing,
    familyMedia: async () => {
      throw Error('单选不应请求两个模式的目录');
    },
    items: async () => {
      log.items++;
      return { stamp: 'sample', items: [], hints: [], matched: 0, total: 0 };
    },
    itemIcon: async () => null,
    exportPreview: async (input) => {
      log.previews.push(input);
      if (log.previewError) throw new Error('read unavailable');
      if (log.empty === 'first' || (log.empty === 'unique' && input.unique_only)) return [];
      return [{ folder: 'sample', stem: 'first', suffix: '.wem' }];
    },
  });
  backend.deliver = async ({ task }) => {
    log.starts.push(task);
    last = {
      ...task,
      id: task.submission,
      status: 'partial',
      retryable: { targets: 1, files: 2 },
      result: { action: task.action, status: 'partial', output: 'old/target', targets: [] },
    };
    return { status: 'accepted', task: last };
  };
  return backend;
}

export async function runSources(env) {
  const { click, until, query, check, report, ready, mount, watchSearch, choose, text, sleep } = env;
  const log = (report.choices = { reads: [], starts: [], previews: [], items: 0, steps: [] });
  const step = (name) => log.steps.push([name, Math.round(performance.now()), log.items, log.reads.length]);
  const doc = await mount(setup(report, log));
  await until('英雄名单', () => query('[data-entry=Akali]'));
  step('cold');
  check(
    !query('[data-cat=classic]') &&
      !/\d/.test(text('#categories')) &&
      !query('.roster-item[data-entry=Jade_Akali]'),
    '经典重复或顶层分类仍有数字',
  );
  check(!log.items && !log.reads.length, '冷开为计数发起读取');
  const done = watchSearch('装备按需读取', { short: true });
  await click('[data-cat=item]');
  await until('装备目录', () => query('.roster-note'));
  await ready();
  done();
  step('items');
  await click('[data-cat=champion]');
  step('return');
  check(log.items === 1 && log.reads.length === 1, '装备没有按需加载一次');
  await click('[data-action=reload]');
  await until('刷新装备', () => log.items === 2);
  await ready();
  step('refresh');
  check(log.reads.length === 2 && log.reads[1].known_stamp === 'sample', '刷新装备没有复用来源凭据');
  await click('[data-cat=champion]');
  await choose('Akali');
  await ready();
  await until('普通和经典大厅', () => doc.querySelectorAll('.sound-row .row-source').length >= 4);
  const lobby = () =>
    [...doc.querySelectorAll('.sound-row')].filter((el) => el.textContent.includes('Champion-wide'));
  check(
    lobby().length === 4 && log.reads.filter((q) => q.lobby).every((q) => !q.skin_ids),
    '大厅未按真实位置合并',
  );
  await click('#skin');
  await until('核对完成', () => query('#skin-mode:enabled'));
  const rows = () => [...doc.querySelectorAll('.skin-row')];
  for (const skin of [301, 302])
    check(
      rows().some(
        (el) =>
          el.innerText.includes(String(skin)) &&
          /Unique voice/.test(el.innerText) &&
          /Unique SFX/.test(el.innerText),
      ),
      '经典差异类型丢失 ' + skin,
    );
  check(
    rows().some((el) => /303/.test(el.innerText) && !el.querySelector('button').disabled),
    '未知款式不可选',
  );
  check(
    rows().some((el) => el.dataset.unavailable && el.querySelector('.skin-opt').disabled),
    '已核全共用仍可选',
  );
  await click('.skin-opt', /^301/);
  await ready();
  await until('经典切换', () => log.reads.some((q) => !q.lobby && q.champion === 'Jade_Akali'));
  check(/classic/i.test(text('#hero .object-title')), '切换经典后标题未跟随');
  await click('#skin');
  await click('.skin-opt', /2B/);
  await until('B', () => log.reads.some((q) => q.champion === 'Akali' && q.skin_ids?.[0] === 2));
  await ready();
  await until('换肤后仍有四条大厅音频', () => lobby().length === 4);
  const three = [...doc.querySelectorAll('.sound-row')].filter((el) => !lobby().includes(el)).slice(0, 3);
  for (const row of three) row.querySelector('input').click();
  await click('button[data-action=export][data-export-count="3"]');
  await click('#send');
  await until('精确导出', () => log.starts.length === 1);
  const exact = log.starts.shift();
  check(
    exact.kind === 'selection' &&
      !exact.unique_only &&
      !exact.lobby &&
      exact.items.length === 3 &&
      exact.items.every((t) => !t.scope.lobby && t.scope.skin_ids.join() === '2'),
    '勾选三条被附加或筛除',
  );
  await click('#batch-tab');
  await click('[data-b=toggle][data-value=Akali]');
  async function select(pattern) {
    await click('[data-b=skins][data-value=Akali]');
    await click('.skin-opt', pattern);
    await until('皮肤已应用', () => !query('#dialog[open]'));
  }
  await select(/2B/);
  const dialog = 'dialog.batch-skins[open]';
  const button = (value) => dialog + ' button[value=' + value + ']';
  const withLobby = '#batch-lobby [data-value=include]';
  const withoutLobby = '#batch-lobby [data-value=exclude]';
  async function open(include = false, archive = false) {
    const before = log.reads.length,
      count = log.previews.length;
    await click('#batch-go');
    await until('确认按钮', () => query(dialog + ' [data-submit-task]:enabled'));
    check(
      log.previews.length === count + Number(!archive) && log.reads.length === before,
      '确认框额外读取或重复预览',
    );
    if (query(withLobby)) {
      check(
        query(dialog + ' ' + withLobby + '[aria-pressed=true]') && (archive || log.previews.at(-1).lobby),
        '大厅未在唯一确认框内默认包含',
      );
      if (!include) {
        await click(withoutLobby);
        await until(
          '排除大厅',
          () => query(dialog + ' [data-submit-task]:enabled') && (archive || !log.previews.at(-1).lobby),
        );
      }
      check(
        log.previews.length === count + (archive ? 0 : include ? 1 : 2) && log.reads.length === before,
        '变更大厅范围重复请求',
      );
    }
  }
  async function close() {
    await click(dialog + ' .modal-hd button[value=cancel]');
    await until('关闭', () => !query('dialog.batch-skins'));
  }
  async function send(choice, expected) {
    const count = log.starts.length;
    await click(button(choice));
    await until('任务受理', () => log.starts.length > count && !query('dialog.batch-skins'));
    const task = log.starts.at(-1);
    check(
      log.starts.length === count + 1 &&
        task.unique_only === expected &&
        task.targets.length === 1 &&
        task.targets[0].id === 'Akali' &&
        !task.lobby,
      '提交范围错误 ' + choice,
    );
    return task;
  }
  check(!query('#batch-lobby,#batch-unique'), '主区仍有共用或大厅选项');
  await open(true);
  check(
    query(withLobby) && query(button('unique')) && query(button('include')) && !query('#remember-batch')?.checked,
    '未在同一次确认中显示两项范围',
  );
  await click('#remember-batch');
  query(dialog).requestClose();
  await until('原生取消', () => !query('dialog.batch-skins'));
  check(
    !log.starts.length &&
      !localStorage.getItem('lau.batchLobby.native.v2') &&
      !localStorage.getItem('lau.batchAudio.native.v2'),
    '取消仍保存或提交',
  );
  await open();
  check(
    /20 sounds/.test(text(button('unique'))) && /100 sounds/.test(text(button('include'))),
    'B 应导出 20 或 100 条',
  );
  const frame = doc.defaultView.frameElement;
  frame.parentElement.style.width = '320px';
  frame.parentElement.style.height = '540px';
  await sleep(280);
  check(
    doc.documentElement.clientWidth === 320 &&
      ['unique', 'include'].every((key) => {
        const b = query(button(key)),
          box = b.getBoundingClientRect();
        return (
          box.x >= 0 &&
          box.right <= 320 &&
          box.bottom <= 540 &&
          b.scrollWidth <= b.clientWidth + 1 &&
          b.scrollHeight <= b.clientHeight + 1
        );
      }),
    '窄屏导出按钮不可见或文字截断',
  );
  frame.parentElement.style.width = '1100px';
  frame.parentElement.style.height = '720px';
  await sleep(240);
  await click('#remember-batch');
  await close();
  check(!log.starts.length, '关闭仍然提交');
  await click('[data-b=toggle][data-value="map:0"]');
  await open();
  check(query('#remember-batch') && !/20 sounds/.test(text(button('unique'))), '混合批次误报单款数量');
  await click(button('unique'));
  await until('整批受理', () => log.starts.length && !query('dialog.batch-skins'));
  const combined = log.starts.shift();
  check(
    !log.starts.length &&
      combined.unique_only &&
      combined.targets.length === 2 &&
      combined.targets.some((t) => t.id === 'map:0'),
    '同一批被拆分或丢失地图',
  );
  await click('[data-b=toggle][data-value="map:0"]');
  await open();
  check(!query('#remember-batch').checked, '取消保存了偏好');
  await click('#remember-batch');
  const first = await send('unique', true);
  check(first.targets[0].skins.join() === '2', 'B 提交了错误的款式');
  log.empty = 'unique';
  const noMatch = log.starts.length;
  await click('#batch-go');
  await until('仅独有无文件', () => query('#try-shared:enabled'));
  check(query(dialog + ' [data-submit-task]:disabled') && !query('#remember-batch'), '未核共用时可交空');
  await click('#try-shared');
  await until(
    '更换为空范围之外的路径',
    () => query(button('apply') + ':enabled') && !log.previews.at(-1).unique_only,
  );
  check(log.starts.length === noMatch && /shared/i.test(text(dialog)), '空预览直接提交');
  await close();
  log.empty = '';
  await open();
  check(!query('#batch-lobby,#remember-batch') && !log.previews.at(-1).lobby, '未沿用排除大厅');
  await send('apply', true);
  await select(/1A/);
  await open();
  check(!query('#remember-batch') && /Export shared/.test(text(button('apply'))), '全共用未保护');
  await send('apply', false);
  log.empty = 'first';
  await click('#batch-go');
  await until('筛选无匹配', () => /No audio matches/.test(text(dialog)));
  check(query(button('apply') + ':disabled'), '不含共用和包含共用都为空仍可提交');
  await close();
  log.empty = '';
  await click('#batch-library-only');
  await open(false, true);
  check(
    !query('#remember-batch') && /Save shared/.test(text(button('apply'))) && /no|nothing/i.test(text(dialog)),
    '仅保存全共用时错误沿用独有',
  );
  const archived = await send('apply', false);
  check(
    archived.action === 'archive' && !('format' in archived) && !('output' in archived),
    '例外保存带出导出参数',
  );
  await select(/2B/);
  await open();
  await send('apply', true);
  async function restore(resetLobby = true) {
    await click('#settings');
    await click('[data-page=delivery]');
    await click('#batch-audio [data-value=ask]');
    if (resetLobby) await click('#batch-lobby-choice [data-value=ask]');
    await click('#save');
    await until('设置关闭', () => !query('#dialog[open]'));
  }
  await restore(false);
  await open();
  check(!query('#batch-lobby') && query(button('unique')), '共用偏好改变了大厅设置');
  await click('#remember-batch');
  await send('include', false);
  await open();
  await send('apply', false);
  await restore();
  await click('#batch-library-only');
  await open(false, true);
  check(
    /Save.*20 sounds/.test(text(button('unique'))) &&
      /100 sounds/.test(text(button('include'))) &&
      !query('#batch-preview'),
    '仅保存混入导出预览或文件数',
  );
  await close();
  await select(/1A/);
  await open(true, true);
  check(
    /Save lobby only/.test(text(button('unique'))) && /All in-game audio is shared/.test(text(dialog)),
    '仅余大厅未提示',
  );
  const lobbyStart = log.starts.length;
  query(button('unique')).click();
  query(button('unique'))?.click();
  await until('仅保存大厅一次', () => log.starts.length > lobbyStart && !query('dialog.batch-skins'));
  const lobbyTask = log.starts.at(-1);
  check(
    log.starts.length === lobbyStart + 1 &&
      lobbyTask.action === 'archive' &&
      lobbyTask.lobby &&
      lobbyTask.unique_only &&
      lobbyTask.targets[0].skins.join() === '1',
    '大厅被重复提交、扩选或错误排除',
  );
  await click('[data-b=toggle][data-value=Akali]');
  await click('[data-b=toggle][data-value=Akali]');
  log.empty = 'first';
  await open();
  check(
    !query(button('unique')) && query(withLobby) && log.previews.at(-1).targets.length === 2,
    '全选无差异仍提问或丢失模式',
  );
  log.empty = '';
  const beforeAll = log.starts.length;
  await click(button('apply'));
  await until('同一英雄一次提交', () => log.starts.length > beforeAll && !query('dialog.batch-skins'));
  const whole = log.starts.at(-1);
  check(
    log.starts.length === beforeAll + 1 &&
      !whole.separate &&
      !whole.lobby &&
      whole.targets.length === 2 &&
      whole.targets.every((t) => t.object === 'Akali' && t.skins === null),
    '全选漏款或按模式另存了副本',
  );
  // 按提交目标展开固定样本，独立核对范围。真实交付去重还须在本机服务验证。
  function positions(id, ids) {
    const target = whole.targets.find((t) => t.id === id);
    const set = new Map();
    if (target)
      for (const skin of target.skins ?? ids) {
        for (let i = 0; i < 100; i++) {
          const t = sampleTrack(skin, i);
          if (!whole.unique_only || !t.base) set.set(t.position, t.type);
        }
      }
    return [...set.values()];
  }
  const extra = positions('Jade_Akali', [301, 302]);
  check(
    positions('Akali', [0, 1, 2, 3]).length === 220 &&
      extra.filter((x) => x === 'VO').length === 41 &&
      extra.filter((x) => x === 'SFX').length === 59,
    '整选未覆盖 220 个位置及一组经典新增',
  );
  for (const filter of ['VO', 'SFX', 'onlyLobby']) {
    await click('[data-b=filter][data-value=' + filter + ']');
    await open(true);
    const p = log.previews.at(-1);
    check(
      filter === 'onlyLobby' ? !query('#batch-lobby,#remember-batch') : !!query(withLobby),
      '仅选人被再次询问或匹配大厅不可排除 ' + filter,
    );
    check(
      p.lobby && (filter === 'onlyLobby' ? p.category === 'Lobby' : p.filter === filter),
      '大厅类型错误 ' + filter,
    );
    await close();
  }
  await sleep(30);
  step('batch');
  check(log.items === 2, '批量中重新读取装备');
  await click('#batch-finished [data-receipt-details]');
  await until('记录操作', () => query('[data-record-write=retryFailed]'));
  check(
    /1 target.*2 (?:files|items).*old\/target/.test(text('[data-retry-scope]')),
    '失败重试缺原范围、数量或去向',
  );
  await click('[data-record-write=retry]');
  await until('整批重做', () => query('dialog.confirm-action[open]'));
  check(
    /old\/target/.test(text('dialog.confirm-action')) && /report/.test(text('dialog.confirm-action')),
    '整批重试缺原路径与报告提示',
  );
  await click('dialog.confirm-action button[value=back]');
  await until('取消整批重试', () => !query('dialog.confirm-action'));
  check(!log.retry, '未经确认整批重试');
  await click('[data-record-write=retryFailed]');
  await until('按原任务重试', () => log.retryFailed);
  check(
    Object.keys(log.retryFailed).join() === 'id' && log.retryFailed.id === log.starts.at(-1).submission,
    '重试被新范围覆盖',
  );
  await click('[data-record-write=repeat]');
  await until('历史重做', () => query('dialog.confirm-action[open]'));
  check(
    /report/.test(text('dialog.confirm-action')) && /existing files/.test(text('dialog.confirm-action')),
    '重做未说明文件和报告影响',
  );
  await click('dialog.confirm-action button[value=yes]');
  await until('按记录重跑', () => log.repeat);
  check(
    log.repeat.id === 17 && Object.keys(log.repeat).sort().join() === 'id,output,submission',
    '重跑修改了原范围',
  );
  step('history');
  // 新挂载模拟切换到另一份来源。先前的单款计数和待提交对话框不能跨来源生效。
  async function openSource(provider) {
    await mount(provider);
    await until('新来源名单', () => query('[data-entry=Akali]'));
    await click('#batch-tab');
    await click('[data-b=toggle][data-value=Akali]');
    check(!query('#batch-lobby,#batch-unique'), '新来源主区仍显示范围开关');
  }
  await openSource(setup(report, log));
  await select(/2B/);
  await open();
  check(query(button('unique')) && !/20 sounds/.test(text(button('unique'))), '跨来源沿用旧目录数量');
  const stale = query(button('unique'));
  await click('#remember-batch');
  const submitted = log.starts.length;
  const other = setup(report, log);
  // 只模拟一条 98/40 的关联证据，不代表已取得实际拉克丝目录。
  other.extensions.skinFamily = async () => ({
    ...family,
    links: family.links.map((link) =>
      link.skin === 302 ? { ...link, positions: 98, unique_positions: 40 } : link,
    ),
  });
  await openSource(other);
  stale.click();
  await select(/^302/);
  await open();
  check(
    log.starts.length === submitted &&
      /40 sounds/.test(text(button('unique'))) &&
      /98 sounds/.test(text(button('include'))) &&
      !query('#remember-batch')?.checked,
    '新来源受旧操作影响或经典计数错误',
  );
  await close();
  await select(/^303/);
  await open();
  check(
    !query(button('unique')) &&
      /unverified/i.test(text(dialog)) &&
      /remember.*lobby/i.test(text(dialog)) &&
      !log.previews.at(-1).unique_only,
    '未知被当成全共用或静默筛除',
  );
  await close();
  log.previewError = true;
  await open(true);
  check(
    /preview unavailable/i.test(text(dialog)) && !/No audio matches/.test(text(dialog)),
    '目录读取失败误报无匹配',
  );
  await close();
  log.previewError = false;
  const service = setup(report, log);
  const describe = service.describe;
  service.describe = async () => {
    const info = await describe();
    info.capabilities.features = info.capabilities.features.filter((name) => name !== 'lobby');
    return info;
  };
  await openSource(service);
  await select(/2B/);
  await open();
  check(
    !query('#batch-lobby,[data-value=onlyLobby]') && !log.previews.at(-1).lobby && query(button('unique')),
    '缺大厅能力仍显示选择或连带丢失共用范围',
  );
  const storage = query(dialog).ownerDocument.defaultView.Storage.prototype;
  let writes = 0;
  storage.setItem = () => {
    writes++;
    throw new DOMException('denied', 'QuotaExceededError');
  };
  await click('#remember-batch');
  await send('include', false);
  check(writes === 1 && /could not be saved/.test(text('body')), '偏好不可写未提示或干扰本次提交');
  await open();
  check(query(button('unique')) && !query('#remember-batch').checked, '保存失败后仍读取临时偏好');
  await close();
  step('blocked');
  step('source');
}
