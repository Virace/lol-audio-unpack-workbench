import { sourceFixture } from './fixture.mjs';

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
  const describe = backend.describe;
  backend.describe = async () => {
    const info = await describe();
    info.capabilities.sources.push('library');
    info.capabilities.features.push('library', 'batch', 'tasks', 'history', 'retry');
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
    task = {
      ...input,
      id: input.submission,
      status: 'ok',
      result: { action: input.action, status: 'ok', targets: [] },
    };
    return { status: 'accepted', task };
  };
  await mount(backend);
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
  await click(format('wem'));
  check(query('[data-field=hardlink]').checked, 'WAV 导出清除了原件硬链接偏好');
  const original = await send();
  check(
    original.format === 'wem' && original.hardlink && !('sample_format' in original) && !prefs.length,
    '原件导出污染默认选项',
  );
  await click('#batch-history-link');
  await until('旧记录', () => query('[data-scope]'));
  check(
    /Jade_Ashe/.test(text('.record-detail')) &&
      !query('[data-record-write]') &&
      /event links/.test(text('.record-detail')),
    '旧诊断误作导出或丢失检查对象',
  );
  report.deliveryDone = true;
}
