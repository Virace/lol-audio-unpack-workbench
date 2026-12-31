import { directory, sourceFixture } from './fixture.mjs';

// 目录和库为同一服务。空配置仅保留原件硬链接偏好，不替用户指定格式。
export async function runSources(env) {
  const { click, until, check, ready, query, mount, watchSearch, text, report, choose, sleep } = env;
  const { backend } = sourceFixture(
    report,
    [{ id: 'Ashe', name: '艾希', group: 'champion', number: 22 }],
    true,
    true,
    '16.24',
  );
  backend.media = async () => {
    const data = directory('Ashe');
    const event = data.events[0];
    data.events = ['A', 'B'].map((name) => ({ ...event, name: 'Play_Ashe_R_' + name }));
    return data;
  };
  const describe = backend.describe;
  backend.describe = async () => {
    const info = await describe();
    info.capabilities.sources.push('library');
    info.capabilities.features.push('library', 'batch', 'tasks', 'history', 'retry', 'folder');
    info.capabilities.delivery = {
      targets: ['task'],
      formats: ['wem', 'wav', 'both'],
      samples: ['pcm16', 'pcm24'],
      multiple: true,
      keepOgg: true,
    };
    return info;
  };
  const starts = (report.starts = []);
  const prefs = (report.prefs = []);
  const previews = (report.previews = []);
  const audit = {
    id: 7,
    task_id: 'legacy',
    action: 'audit',
    kind: 'batch',
    label: 'Old audit',
    status: 'partial',
    object_count: 1,
    targets: [{ id: 'Ashe' }, { id: 'Jade_Ashe' }],
    items: [],
    options: {},
    totals: {},
    overall: {},
    count: 2,
    repeatable: true,
  };
  let task;
  Object.assign(backend.extensions, {
    profile: async () => ({ settings: { ui_language: 'en', hardlink: true }, favorites: [], directory: 'config' }),
    profileUpdate: async ({ settings }) => {
      prefs.push(settings);
      return { ok: true };
    },
    folder: async (input) => {
      report.revealed = input;
      return true;
    },
    task: async () => task ?? null,
    batchMusic: async () => [],
    library: async () => {
      throw Error('不应查询库');
    },
    libraryUsage: async () => ({ count: 0, bytes: 0, warnings: [], warning_details: [] }),
    exports: async () => [audit],
    taskDetail: async () => audit,
    clearExports: async () => {
      throw Error('不应清除记录');
    },
    repeat: async () => {
      throw Error('不应重跑诊断');
    },
    retry: async () => {
      throw Error('不应重试诊断');
    },
    retryFailed: async () => {
      throw Error('不应重试诊断');
    },
    exportPreview: async (input) => {
      previews.push(input);
      return [{ folder: 'sample', stem: 'a', suffix: '.wav' }];
    },
  });
  backend.deliver = async ({ task: input }) => {
    starts.push(input);
    const archive = input.action === 'archive';
    const partial = input.kind === 'batch' && input.format === 'wav';
    const completed = input.kind === 'selection' ? input.items.length : 3;
    const status = partial ? 'partial' : 'ok';
    const result = {
      action: input.action,
      status,
      ...(!archive && { output: 'out', folder: 'out/actual', reveal_file: 'one.wav' }),
      totals: {
        batch: {
          total: completed + (partial ? 3 : 0),
          completed,
          written: completed - 1,
          reused: 1,
          unavailable: partial ? 3 : 0,
          merged: 2,
        },
      },
      targets: [
        {
          target: 'Ashe',
          status,
          originals: { added: 1, reused: 1, version: '16.24' },
          ...(partial && {
            archive_errors: [{ id: 2, source: 'a', stage: 'archive' }],
            export_errors: [
              { id: 3, source: 'a', stage: 'locate', file: '' },
              { id: 4, source: 'a', stage: 'write', file: 'four.wav' },
            ],
          }),
        },
      ],
    };
    task = {
      ...input,
      id: input.submission,
      status,
      result,
    };
    return { status: 'accepted', task };
  };
  let doc = await mount(backend);
  await until('名单', () => query('[data-entry=Ashe]'));
  const end = watchSearch('导出前读取艾希', { short: true });
  await choose('Ashe');
  await ready();
  await until('声音行', () => query('.sound-row input'));
  end();
  await click('#batch-tab');
  await until('导出栏', () => query('#batch-go'));
  check(
    !query('[data-b=action]') && !/Audit|Archive/.test(text('#batch-options')),
    '不应再提供任务类型或事件检查',
  );
  check(query('#batch-go').disabled && text('#batch-blocked').includes('target'), '空选择缺少原因');
  const format = (key) => '[data-b=format][data-value=' + key + ']';
  check(
    query(format('wav'))?.getClientRects().length && query(format('wav')).ariaPressed === 'true',
    '缺省格式应直接显示 WAV',
  );
  await click('[data-b=toggle][data-value=Ashe]');
  const save = format('archive');
  check(
    doc.querySelectorAll('[data-b=format]').length === 4 &&
      text(save) === 'Save to library only' &&
      text(format('both')) === 'WAV + originals',
    '批量导出类型须同时列出四个互斥选项',
  );
  const dialog = 'dialog.batch-skins[open]';
  const close = async () => {
    await click(dialog + ' button[value=cancel]');
    await until('取消', () => !query('dialog.batch-skins'));
  };
  const send = async () => {
    const n = starts.length;
    await click('#batch-go');
    await click(dialog + ' [data-submit-task]');
    await until('一批一次', () => starts.length === n + 1 && !query('dialog.batch-skins'));
    return starts[n];
  };
  await click(format('both'));
  await click('.batch-advanced summary');
  await click('[data-field=group_event]');
  await click('[data-field=hardlink]');
  await click('#batch-go');
  await close();
  check(!starts.length && !prefs.length, '取消不得提交或保存批量草稿');
  await click(save);
  check(
    !query('#batch-output') &&
      query(save).ariaPressed === 'true' &&
      query(format('both')).ariaPressed === 'false' &&
      !query('#batch-sample-format') &&
      !query('[data-field=hardlink]') &&
      !query('[data-field=group_event]') &&
      text('#batch-go').includes('Save to library'),
    '仅保存时仍有导出控件',
  );
  await click(format('both'));
  check(
    query(format('both')).ariaPressed === 'true' &&
      query('[data-field=group_event]').checked &&
      !query('[data-field=hardlink]').checked,
    '切回未恢复本次草稿',
  );
  await click(save);
  const before = previews.length;
  const stored = await send();
  check(
    stored.action === 'archive' &&
      stored.kind === 'batch' &&
      stored.targets[0].id === 'Ashe' &&
      stored.source_stamp === '16.24' &&
      !!stored.submission &&
      ![
        'format',
        'sample_format',
        'hardlink',
        'output',
        'save_as',
        'group_type',
        'group_event',
        'organized',
        'include_version',
        'ignore_revision',
        'name_language',
        'separate',
      ].some((k) => k in stored) &&
      previews.length === before,
    '仅保存请求混入了导出预览或输出参数',
  );
  check(query(save).ariaPressed === 'false' && query(format('wav')).ariaPressed === 'true', '仅保存沿用到下次');
  check(
    /Saved 3 tracks.*2 new.*1 reused/.test(text('#batch-finished')) &&
      query('#batch-finished [data-library]') &&
      !query('#batch-finished [data-folder]'),
    '入库未按实际新增和复用反馈',
  );
  await click(format('wav'));
  const wav = await send();
  check(
    wav.action === 'export' &&
      wav.format === 'wav' &&
      wav.sample_format === 'pcm16' &&
      !('hardlink' in wav) &&
      wav.output === 'out',
    '纯 WAV 携带原件选项或落点错误',
  );
  check(
    /Exported 3 files.*Library.*1 new.*1 reused/.test(text('#batch-finished')) &&
      ['Unavailable', 'Library errors', 'Export errors', 'Failure details'].every((part) =>
        text('#batch-finished').includes(part),
      ),
    '部分完成混淆文件、原件、读取和写入错误',
  );
  if (query('#batch-finished [data-folder]')) {
    await click('#batch-finished [data-folder]');
    await until('打开落盘目录', () => report.revealed);
  }
  check(report.revealed?.path === 'out/actual' && report.revealed?.file === 'one.wav', '未定位已交付结果');
  await click(format('wem'));
  check(query('[data-field=hardlink]').checked, 'WAV 导出清除了原件硬链接偏好');
  const original = await send();
  check(
    original.format === 'wem' && original.hardlink && !('sample_format' in original) && !prefs.length,
    '原件导出污染默认选项',
  );
  await click('#find-tab');
  const rows = () => [...doc.querySelectorAll('.sound-row')];
  const pickA = async () => {
    await until('同一位置挂两个事件', () => rows().length === 4);
    rows()[0].querySelector('input').click();
    await until('另一个事件相同位置随之勾选', () => rows()[2].querySelector('input').checked);
  };
  async function menu(index, action, label) {
    rows()[index].dispatchEvent(
      new doc.defaultView.MouseEvent('contextmenu', { bubbles: true, cancelable: true }),
    );
    const button = '#track-menu button:has([data-icon=' + action + '])';
    await until('菜单', () => query(button)?.getClientRects().length);
    check(label.test(text(button)), '菜单未说明操作范围或格式 ' + text(button));
    await click(button);
  }
  async function exported(perform, expected, format = 'wav', number = 1) {
    const n = starts.length;
    await perform();
    await until('导出声音', () => starts.length === n + 1 && !query('#send'));
    const task = starts[n];
    check(
      task.kind === 'selection' &&
        task.items.length === 1 &&
        task.items[0].id === 2200 + number &&
        task.items[0].source === 'Ashe/' + number &&
        task.items[0].preferred === 'Play_Ashe_R_' + expected &&
        task.items[0].stamp === 'Ashe-stamp' &&
        !task.unique_only &&
        !task.lobby,
      '首选事件或位置有误 ' + JSON.stringify(task.items),
    );
    check(
      task.format === format &&
        task.output === 'out' &&
        !task.group_event &&
        (format === 'wav' ? !('hardlink' in task) : task.hardlink) &&
        (format === 'wem' ? !('sample_format' in task) : task.sample_format === 'pcm16'),
      '快导或正常导出未沿用默认',
    );
  }
  check(!query('#find-finished'), '批量结果占用检索操作区');
  await pickA();
  const picked = 'button[data-action=export][data-export-count="1"]';
  await click(picked);
  await click('#advanced');
  check(query('#format').value === 'wav' && !query('#group_event').checked, '批量草稿污染检索默认');
  query('#format').value = 'both';
  query('#format').dispatchEvent(new doc.defaultView.Event('change', { bubbles: true }));
  await click('#group_event');
  await click('#hardlink');
  await click('#back');
  await exported(() => menu(2, 'bolt', /1 selected.*WAV/), 'A');
  await until('快导回执', () => query('#find-finished')?.getClientRects().length);
  check(
    /Exported 1 file\b/.test(text('#find-finished')) && query('#find-finished [data-folder]'),
    '快导缺少成品数量或目录 ' + text('#find-finished'),
  );
  await click('#batch-tab');
  await click('#find-tab');
  check(query('#find-finished')?.getClientRects().length, '切页丢失快导结果');
  await exported(async () => {
    await click(picked);
    await click('#send');
  }, 'A');
  await exported(async () => {
    await menu(2, 'download', /this sound/);
    await click('#send');
  }, 'B');
  await exported(() => menu(3, 'bolt', /this sound.*WAV/), 'B', 'wav', 2);
  check(rows()[0].querySelector('input').checked && !rows()[3].querySelector('input').checked, '快导此条改变勾选');
  // 两个事件共用两个位置。只按“全选”时，不应由事件排序替服务指定文件名。
  async function selectAll(first, second) {
    await click('#select-results');
    await until('选中两个位置', () => query('#select-results').checked);
    const n = starts.length;
    await click('button[data-action=export][data-export-count="2"]');
    await click('#send');
    await until('提交所选位置', () => starts.length === n + 1 && !query('#send'));
    const items = starts[n].items;
    check(
      items.length === 2 &&
        [first, second].every((name, i) => {
          const item = items.find((it) => it.id === 2201 + i && it.source === 'Ashe/' + (i + 1));
          return item && item.stamp === 'Ashe-stamp' && (name ? item.preferred === name : !('preferred' in item));
        }),
      '全选改写手选事件或把首行当作指定事件 ' + JSON.stringify(items),
    );
    await click('#select-results');
    await until('清空勾选', () => !rows().some((row) => row.querySelector('input').checked));
  }
  await selectAll('Play_Ashe_R_A', undefined);
  await selectAll();
  const win = doc.defaultView;
  const search = query('#search');
  const filter = (value) => {
    Object.getOwnPropertyDescriptor(win.HTMLInputElement.prototype, 'value').set.call(search, value);
    search.dispatchEvent(new win.Event('input', { bubbles: true }));
  };
  filter('Play_Ashe_R_B');
  await until('只保留 B 事件', () => rows().length === 2);
  await selectAll('Play_Ashe_R_B', 'Play_Ashe_R_B');
  filter('');
  await until('恢复事件列表', () => rows().length === 4);
  await click('#views [data-view=media]');
  await until('切至媒体', () => rows().length === 2);
  await selectAll();
  check(!prefs.length, '检索取消或提交覆盖了默认');
  await click('#batch-tab');
  check(
    query(format('wav')).ariaPressed === 'true' && !query('[data-field=group_event]').checked,
    '检索草稿污染批量',
  );
  await click('#batch-history-link');
  await until('旧记录', () => query('[data-scope]'));
  check(
    /Jade_Ashe/.test(text('.record-detail')) &&
      !query('[data-record-write]') &&
      /event links/.test(text('.record-detail')),
    '旧诊断误作导出或丢失检查对象',
  );
  const readProfile = backend.extensions.profile;
  for (const explicit of ['wem', 'both', undefined]) {
    backend.extensions.profile = async () => {
      const profile = await readProfile();
      profile.settings.format = explicit ?? 'wem';
      if (!explicit) delete profile.settings.hardlink;
      return profile;
    };
    task = null;
    doc = await mount(backend);
    await choose('Ashe');
    await ready();
    await pickA();
    if (!explicit) {
      const n = starts.length;
      await menu(2, 'bolt', /Original files/);
      await until('旧服务缺省快导', () => starts.length === n + 1);
      check(!starts.at(-1).hardlink && !prefs.length, '旧服务未保存过硬链接时应默认关闭');
      break;
    }
    await exported(
      () => menu(2, 'bolt', explicit === 'wem' ? /1 selected.*Original files/ : /1 selected.*WAV \+ originals/),
      'A',
      explicit,
    );
    await click('#batch-tab');
    await until('批量默认格式', () => query(format(explicit))?.ariaPressed === 'true');
  }
  // 复用前面的双事件目录。服务端给出卷判定，故意让同一个路径先后返回不同结果。
  const probes = [];
  const writes = [];
  const saved = { ui_language: 'en', format: 'both', sample_format: 'pcm24' };
  let status = 'different_volume';
  let conflict = true;
  let rejectStart;
  let loseResponse = false;
  let alongside;
  const native = backend.describe;
  const init = backend.extensions.init;
  const accept = backend.deliver;
  const rejected = [];
  const delayed = Promise.withResolvers();
  const pendingQuick = Promise.withResolvers();
  let configured = '/clips';
  backend.describe = async () => {
    const info = await native();
    info.capabilities.features.push('hardlinkPreview', 'saveSingle');
    return info;
  };
  Object.assign(backend.extensions, {
    init: async () => ({
      ...(await init()),
      paths: { root: '/home', library: '/collection', output: configured },
      task,
    }),
    profile: async () => ({
      settings: { ...saved },
      directory: '/config',
      favorites: [],
      settings_revision: { hardlink: 'h1', format: 'f1' },
    }),
    profileUpdate: async (input) => {
      writes.push(input);
      if (conflict) throw Error('settings changed');
      Object.assign(saved, input.settings);
      return { ok: true, settings_revision: { hardlink: 'h2' } };
    },
    storagePreview: async ({ root }) => ({
      paths: { root, library: '/resolved', output: '/configured' },
      moving: false,
    }),
    hardlinkPreview: async (input, context) => {
      probes.push({ input, signal: context.signal });
      if (input.output === '/slow') return delayed.promise;
      if (status === 'pending') return pendingQuick.promise;
      if (status === 'denied') throw Error('read denied');
      return { status };
    },
    saveSingle: async (input) => {
      alongside = input;
      return { status: 'ok', action: 'export' };
    },
  });
  backend.deliver = async (input) => {
    if (rejectStart) {
      rejected.push(input.task);
      const error_code = rejectStart;
      rejectStart = undefined;
      throw { status: 400, error_code };
    }
    const accepted = await accept(input);
    if (loseResponse) {
      loseResponse = false;
      task.status = task.result.status = 'partial';
      task.result.targets[0].export_errors = [
        { stage: 'write', error_code: 'hardlink_creation_failed', error: 'Link failed' },
        { stage: 'write', error_code: 'hardlink_target_conflict', error: 'Name in use' },
      ];
      throw Object.assign(new doc.defaultView.Error('Reply lost'), { status: 0 });
    }
    return accepted;
  };
  const input = (selector, value) => {
    const win = doc.defaultView;
    const field = query(selector);
    Object.getOwnPropertyDescriptor(win.HTMLInputElement.prototype, 'value').set.call(field, value);
    field.dispatchEvent(new win.Event('input', { bubbles: true }));
  };
  async function restart(current = null) {
    task = current;
    doc = await mount(backend);
    await choose('Ashe');
    await ready();
    await pickA();
  }
  const warning = 'dialog.confirm-action[open]';
  const change = warning + ' [value=back]';
  const proceed = warning + ' [value=yes]';
  const quick = () => menu(2, 'bolt', /selected.*WAV \+ originals/);
  const base = starts.length;
  await restart();
  await click('#settings');
  await click('[data-page=delivery]');
  check(query('#hardlink')?.checked && !writes.length, '新版服务未默认勾选或启动时写回了缺省值');
  query('#format').value = 'wav';
  query('#format').dispatchEvent(new doc.defaultView.Event('change', { bubbles: true }));
  input('#output', '/draft');
  await until('设置草稿的跨卷说明', () => /different volumes/.test(text('.storage-paths .hardlink-hint')));
  const draft = probes.at(-1).input;
  check(
    !query('#hardlink') && draft.library === '/resolved' && draft.output === '/configured',
    'WAV 设置未按解析后的两条路径提示',
  );
  await click('#cancel-settings');
  await click('#select-results');
  await until('跨事件全选', () => query('#select-results').checked);
  status = 'pending';
  await quick();
  await until('等待快导检查', () => probes.at(-1).input.output === '/clips');
  const stale = probes.at(-1);
  await click('#settings');
  await until('设置已打开', () => query('#cancel-settings'));
  pendingQuick.resolve({ status: 'different_volume' });
  await sleep(40);
  check(stale.signal.aborted && !query(warning), '旧快导确认覆盖了新窗口');
  await click('#cancel-settings');
  status = 'different_volume';
  const mark = probes.length;
  for (let i = 0; i < 2; ++i) {
    await quick();
    await until('每次快导重新提示', () => query(warning));
    query(warning).requestClose();
    await until('取消快导', () => !query('dialog.confirm-action'));
  }
  check(starts.length === base && !writes.length, '关闭确认提交了任务或偏好');
  check(
    probes.length === mark + 2 &&
      probes.slice(mark).every(({ input }) => input.output === '/clips' && Object.keys(input).join() === 'output'),
    '每次快导都应只按实际输出目录复核',
  );
  await quick();
  await click(change);
  await until('保留选择改目录', () => query('#destination')?.value === '/clips');
  check(
    query('#hardlink').checked && query('#keep-folders').checked && /2 selected/.test(text('#dialog-title')),
    '改目录丢失快导范围或分组',
  );
  input('#destination', '/slow');
  await until('发出慢检查', () => probes.at(-1).input.output === '/slow');
  const slow = probes.at(-1);
  status = 'available';
  input('#destination', '/same/new');
  await until('复查同卷', () => probes.at(-1).input.output === '/same/new');
  delayed.resolve({ status: 'different_volume' });
  await sleep(40);
  check(
    slow.signal.aborted && !query('.export-form .hardlink-hint') && query('#hardlink').checked,
    '旧路径结果污染新目录',
  );
  status = 'denied';
  await click('#send');
  await until('检查失败保留操作', () => /read denied/.test(text('#problem')));
  check(!writes.length && starts.length === base && !query(warning), '检查失败不应改为副本');
  status = 'unknown';
  await click('#send');
  await until('未能确认能力仍按原请求导出', () => starts.length === base + 1 && !query('#send'));
  const changed = starts.at(-1);
  check(
    changed.hardlink &&
      changed.output === '/same/new' &&
      changed.items.length === 2 &&
      changed.items[0].preferred === 'Play_Ashe_R_A' &&
      !writes.length,
    '改目录后没有保留硬链接和原勾选',
  );
  // 模拟服务已受理但回包丢失。必须按 submission 找回部分成功的回执，不得再启动副本任务。
  loseResponse = true;
  await quick();
  await until('恢复含硬链接失败的原任务', () => text('#find-finished').includes('Link failed'));
  check(
    starts.length === base + 2 &&
      !writes.length &&
      !query(warning) &&
      text('#find-finished').includes('different file name'),
    '受理后错误地自动重跑、降级或漏掉同名冲突提示',
  );
  check(starts.at(-1).output === '/clips' && starts.at(-1).hardlink, '另存改变了默认目录');
  status = 'available';
  rejectStart = 'hardlink_unsupported';
  await quick();
  await until('提交时能力变化', () => /file system/.test(text(warning)));
  await click(proceed);
  await until('偏好冲突留在当前操作', () => /settings changed/.test(text(warning)));
  check(
    rejected.length === 1 && rejected[0].hardlink && starts.length === base + 2 && writes.length === 1,
    '偏好保存冲突仍继续或重复提交',
  );
  conflict = false;
  await click(proceed);
  await until('副本只受理一次', () => starts.length === base + 3 && !query(warning));
  const copy = starts.at(-1);
  check(
    writes.length === 2 &&
      writes.every(
        ({ settings, settings_revision }) =>
          Object.keys(settings).join() === 'hardlink' &&
          settings.hardlink === false &&
          Object.keys(settings_revision).join() === 'hardlink' &&
          settings_revision.hardlink === 'h1',
      ),
    '关闭未按键提交偏好和原修订',
  );
  check(
    copy.hardlink === false &&
      !('library' in copy) &&
      copy.output === '/clips' &&
      copy.sample_format === 'pcm24' &&
      JSON.stringify(copy.items) === JSON.stringify(changed.items),
    '副本丢失选项或混入库草稿',
  );
  await restart();
  const count = probes.length;
  await quick();
  await until('重开按副本快导', () => starts.length === base + 4);
  check(!starts.at(-1).hardlink && probes.length === count, '已保存关闭仍要求快导检查');
  await click('#batch-tab');
  await click('[data-b=toggle][data-value=Ashe]');
  check(!query('[data-field=hardlink]').checked, '关闭未同步批量页');
  await click('[data-field=hardlink]');
  status = 'different_volume';
  await click('#batch-go');
  await click(dialog + ' [data-submit-task]');
  await click(change);
  await until('批量可在确认框修正', () => query('#batch-change-output'));
  const planned = previews.length;
  input('#batch-change-output', '/another');
  await click(dialog + ' [data-submit-task]');
  await click(proceed);
  await until('临时选链接只撤销本次', () => !query('dialog.batch-skins') && starts.length === base + 5);
  check(
    !starts.at(-1).hardlink &&
      starts.at(-1).output === '/another' &&
      starts.at(-1).targets[0].id === 'Ashe' &&
      planned === previews.length &&
      writes.length === 2,
    '临时开启错误写回或丢失目标',
  );
  // 历史重跑以配置目录和原记录为准，即使当前页的默认路径和硬链接偏好都不同。
  const past = {
    ...audit,
    id: 17,
    task_id: 'past',
    label: 'Past export',
    action: 'export',
    hardlink: true,
    format: 'wem',
    options: { format: 'wem', hardlink: true },
  };
  let repeated;
  configured = '/new-default';
  Object.assign(backend.extensions, {
    exports: async () => [past],
    taskDetail: async () => past,
    repeat: async (query) => {
      repeated = query;
      return task;
    },
  });
  await click('#batch-history-link');
  await click('[data-record-write=repeat]');
  await until('历史使用当前生效的配置', () => text(warning).includes(configured));
  await click(proceed);
  await until('历史引导改默认目录', () => /Change the default/.test(text(warning + ' .batch-error')));
  check(!repeated && probes.at(-1).input.output === configured, '历史错误地采用了副本偏好或窗口路径');
  status = 'available';
  await click(proceed);
  await until('历史恢复链接后重跑', () => repeated);
  check(
    repeated.id === 17 &&
      repeated.output === configured &&
      Object.keys(repeated).sort().join() === 'id,output,submission' &&
      writes.length === 2,
    '历史重跑改写请求或默认偏好',
  );
  let retried;
  backend.extensions.retryFailed = async (input) => {
    retried = input;
    return { id: 'replacement', status: 'ok', action: 'export', kind: 'batch' };
  };
  await restart({
    ...past,
    id: past.task_id,
    retryable: { targets: 1, files: 1 },
    result: { status: 'partial', action: 'export', output: '/previous', targets: [] },
  });
  await click('#batch-tab');
  await click('#batch-history-link');
  status = 'unsupported';
  await click('[data-record-write=retryFailed]');
  await until('失败项保留原路径', () => /Restore hard link support/.test(text('[data-action-error]')));
  check(!retried && probes.at(-1).input.output === '/previous' && !query(warning), '失败项重试改用了新偏好');
  status = 'available';
  await click('[data-record-write=retryFailed]');
  await until('按原 ID 重试失败项', () => retried);
  check(retried.id === 'past' && Object.keys(retried).join() === 'id', '失败项扩大了重试范围');
  saved.hardlink = true;
  await restart({
    id: 'busy',
    status: 'running',
    kind: 'batch',
    action: 'export',
    overall: {},
    progress: {},
    label: 'Batch',
  });
  const previous = probes.length;
  await menu(2, 'download', /Save this sound/);
  input('#destination', '/independent');
  check(!query('#hardlink'), '批量期间另存出现硬链接');
  await click('#send');
  await until('旁路独立另存', () => alongside && !query('#send'));
  check(
    alongside.alongside === 'busy' &&
      !('hardlink' in alongside) &&
      probes.length === previous &&
      writes.length === 2,
    '旁路另存检查或请求了硬链接',
  );
  const linked = backend.describe;
  backend.describe = async () => {
    const info = await linked();
    info.capabilities.features.push('lobby');
    return info;
  };
  task = null;
  doc = await mount(backend);
  await click('#batch-tab');
  await click('[data-b=toggle][data-value=Ashe]');
  await until('显式开启重启后仍勾选', () => query('[data-field=hardlink]')?.checked);
  await click(format('wav'));
  await click('#batch-go');
  await until('WAV 默认包含大厅', () => query('#batch-lobby [data-value=include][aria-pressed=true]'));
  const beforeMixed = probes.length;
  await click(dialog + ' [data-submit-task]');
  await until('混合大厅的批量 WAV', () => !query('dialog.batch-skins') && starts.length === base + 6);
  const mixed = starts.at(-1);
  check(
    mixed.lobby &&
      mixed.format === 'wav' &&
      !('hardlink' in mixed) &&
      probes.length === beforeMixed &&
      writes.length === 2,
    '含 OGG 的 WAV 请求触发了硬链接或改变了偏好',
  );
  report.deliveryDone = true;
}
