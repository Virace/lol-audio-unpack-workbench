import { setup, family, sampleTrack } from './family-fixture.mjs';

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
  const lobby = () => [...doc.querySelectorAll('.sound-row[data-lobby]')];
  check(
    (text('#results').match(/Champion-wide/g) ?? []).length === 1 && /Champion-wide/.test(text('.event-head')),
    '大厅分组重复逐行标注',
  );
  check(
    lobby().length === 4 && log.reads.filter((q) => q.lobby).every((q) => !q.skin_ids),
    '大厅未按真实位置合并',
  );
  await click('#views [data-view=media]');
  const search = query('#search');
  const findText = (value) => {
    const win = doc.defaultView;
    Object.getOwnPropertyDescriptor(win.HTMLInputElement.prototype, 'value').set.call(search, value);
    search.dispatchEvent(new win.Event('input', { bubbles: true }));
  };
  findText('84');
  await until('平铺大厅', () => lobby().length && !query('.event-head'));
  check(
    lobby().every(
      (row) =>
        /Lobby/.test(row.querySelector('.row-source').textContent) && !/Champion-wide/.test(row.textContent),
    ),
    '平铺大厅缺少短标',
  );
  findText('');
  await until('清除大厅检索', () => lobby().length === 4 && query('.event-head'));
  await click('#skin');
  await until('核对完成', () => query('#skin-mode:enabled'));
  const rows = () => [...doc.querySelectorAll('.skin-row')];
  check(
    query('#independent-only').checked &&
      query('#collapse-skins').checked &&
      !rows().some((el) => /302/.test(el.innerText)),
    '首次未收起重复的经典款',
  );
  await click('.skin-row:has(.skin-opt[title*="60084301"]) .skin-fold');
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
    !rows().some((el) => el.dataset.unavailable || el.querySelector('.skin-opt').disabled) &&
      /different events/i.test(text('#skin-list')),
    '事件差异被隐藏或全共用被强制禁用',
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
  async function select(pattern, source = '[data-b=skins][data-value=Akali]') {
    await click(source);
    await until('本次皮肤名单', () => query('#skin-mode:enabled'));
    const input = query('#skin-search');
    const win = input.ownerDocument.defaultView;
    const id = pattern.source.match(/\d+/)[0];
    Object.getOwnPropertyDescriptor(win.HTMLInputElement.prototype, 'value').set.call(input, id);
    input.dispatchEvent(new win.Event('input', { bubbles: true }));
    await until(
      '精确搜索',
      () => input.value === id && input.ownerDocument.querySelectorAll('.skin-opt').length === 1,
    );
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
  await click('[data-b=format][data-value=archive]');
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
  await click('[data-b=format][data-value=archive]');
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
      link.skin === 302 ? { ...link, independent: ['VO'], positions: 98, unique_positions: 40 } : link,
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
  // 延长已关闭窗口的退场时间，让下一次打开稳定落在卸载之前。
  const previous = query(dialog);
  const exiting = Promise.withResolvers();
  let exitingStarted = false;
  previous.getAnimations = () => {
    exitingStarted = true;
    return [{ finished: exiting.promise }];
  };
  await click('#remember-batch');
  previous.requestClose();
  await until('上次确认退场', () => exitingStarted && !previous.open);
  await click('#batch-go');
  await until('退场时重新打开确认框', () => query(dialog + ' [data-submit-task]:enabled'));
  exiting.resolve();
  await sleep(60);
  check(
    query(dialog) &&
      query(dialog) !== previous &&
      !query('#remember-batch')?.checked &&
      query(withLobby)?.ariaPressed === 'true' &&
      log.starts.length === submitted,
    '旧确认框状态、迟到卸载或取消操作污染下一次确认',
  );
  await close();
  await open(true);
  check(
    /in-game audio only/i.test(text(dialog)) &&
      /matching lobby sounds are kept/i.test(text(dialog)) &&
      !/40 sounds|98 sounds/.test(text(dialog)),
    '经典独有提示仍剔除大厅或将局内计数当作完整范围',
  );
  await click(button('unique'));
  await until('经典独有保留匹配大厅', () => log.starts.length > submitted && !query(dialog));
  const classic = log.starts.at(-1);
  check(
    log.starts.length === submitted + 1 &&
      classic.targets.length === 1 &&
      classic.targets[0].id === 'Jade_Akali' &&
      classic.targets[0].skins.join() === '302' &&
      classic.unique_only &&
      classic.lobby &&
      classic.filter === 'all',
    '经典独有提交覆盖已选大厅或扩大了目标',
  );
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
  // 国服 16.24 经典拉克丝 302 的证据形态。两端只标明共用位置，未标记不能直接算独有。
  for (const evidence of ['complete', 'missing', 'duplicate']) {
    const provider = setup(report, log);
    provider.extensions.skinFamily = other.extensions.skinFamily;
    const media = provider.media;
    let count = 0;
    provider.media = async (input, ctx) => {
      const value = await media(input, ctx);
      if (input.lobby || input.champion !== 'Jade_Akali' || input.skin_ids?.[0] !== 302) return value;
      count++;
      return {
        ...value,
        tracks: Array.from({ length: 98 }, (_, n) => ({
          ...sampleTrack(302, n),
          type: n < 58 ? 'SFX' : 'VO',
          ...(n < (evidence === 'missing' ? 57 : 58) && { ordinary: true }),
          ...(n === 97 && evidence === 'duplicate' && { position: sampleTrack(302, 96).position }),
        })),
      };
    };
    await mount(provider);
    await choose('Akali');
    await ready();
    await select(/^302/, '#skin');
    await until('分类核对', () => count === 1);
    await ready();
    await click('#batch-tab');
    await click('[data-b=toggle][data-value=Akali]');
    await select(/^302/);
    for (const filter of ['VO', 'SFX']) {
      await click('[data-b=filter][data-value=' + filter + ']');
      await open();
      const note = text(dialog);
      if (evidence !== 'complete')
        check(/unverified/i.test(note) && !query(button('unique')), '标记缺失或位置重复时误认独有');
      else if (filter === 'VO')
        check(
          !/unverified|shared audio this time/i.test(note) && !query(button('unique')),
          '语音 40/40 仍要求手选',
        );
      else
        check(
          /Export shared audio this time/.test(text(button('apply'))) && !/unverified/i.test(note),
          '音效 0/58 未阻止空选',
        );
      await close();
    }
    check(count === 1, '比较类型重取了局内目录');
  }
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
