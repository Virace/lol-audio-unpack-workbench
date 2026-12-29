import { directory, sourceFixture } from './fixture.mjs';

// 目录和库为同一服务。空配置仅保留原件硬链接偏好，不替用户指定格式。
export async function runSources(env) {
  const { click, until, check, ready, query, mount, watchSearch, text, report, choose } = env;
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
  const save = '#batch-library-only';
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
      !query(format('both')) &&
      !query('[data-field=hardlink]') &&
      !query('[data-field=group_event]') &&
      text('#batch-go').includes('Save to library'),
    '仅保存时仍有导出控件',
  );
  await click(save);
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
  check(!query(save).checked, '仅保存沿用到下次');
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
  for (const explicit of ['wem', 'both']) {
    backend.extensions.profile = async () => {
      const profile = await readProfile();
      profile.settings.format = explicit;
      return profile;
    };
    task = null;
    doc = await mount(backend);
    await choose('Ashe');
    await ready();
    await pickA();
    await exported(
      () => menu(2, 'bolt', explicit === 'wem' ? /1 selected.*Original$/ : /1 selected.*Original and WAV/),
      'A',
      explicit,
    );
    await click('#batch-tab');
    await until('批量默认格式', () => query(format(explicit))?.ariaPressed === 'true');
  }
  report.deliveryDone = true;
}
