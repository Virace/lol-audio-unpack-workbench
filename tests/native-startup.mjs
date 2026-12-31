import assert from 'node:assert/strict';
import test from 'node:test';
import { paired, result, versions } from '../contract/v1/examples/riot-cdn.ts';
import { manifestUpload } from '../src/adapters/manifest-upload.ts';
import { manifestLocale, selectedVersion, validChoice, versionRows } from '../src/shared/manifests.ts';
import { isUpgrade } from '../src/updates/upgrade.ts';
import {
  acceptStartup,
  applyClientSelection,
  applyLibrarySelection,
  changedRevisions,
  clientLocale,
  initialSource,
  initOptions,
  rememberWindowSource,
} from '../src/settings/native-startup.ts';

function navigation() {
  return {
    state: { page: 'workbench' },
    replaceState(next) {
      this.state = structuredClone(next);
    },
  };
}

const startup = {
  gamePath: '/games/A',
  explicitGame: true,
  client: { path: '/games/A' },
  locale: 'zh_CN',
  preselection: { id: 'launch-1', kind: 'game', output: '/clips' },
  settings_revision: { game: 'g1', storage: 's1' },
  custom: '',
  paths: { root: '/data', library: '/data/library', output: '/clips' },
};

test('工作台窗口分别接受一次启动来源，刷新和重启不会串用预选', () => {
  const first = navigation();
  const second = navigation();
  assert.deepEqual(initOptions(true, false, first), { discover: false });
  assert.equal(initialSource(startup, 'library', acceptStartup(startup, first)), 'game');
  rememberWindowSource('library', first);
  assert.deepEqual(initOptions(true, false, first), { discover: false, accepted_preselection: 'launch-1' });
  assert.deepEqual(initOptions(true, true, second), {});
  acceptStartup(startup, second);
  rememberWindowSource('cdn', second);
  const saved = { accepted_preselection: 'launch-1', gamePath: '/games/B', locale: 'en_US' };
  assert.equal(initialSource(saved, 'game', acceptStartup(saved, first)), 'library');
  assert.equal(initialSource(saved, 'game', acceptStartup(saved, second)), 'choose');
  rememberWindowSource('game', second);
  assert.equal(initialSource(saved, 'library', acceptStartup(saved, second)), 'game');
  assert.deepEqual(first.state, { page: 'workbench', lauStartup: { id: 'launch-1', source: 'library' } });
  const restarted = { ...startup, preselection: { id: 'launch-2', kind: 'cdn' } };
  assert.equal(initialSource(restarted, 'library', acceptStartup(restarted, first)), 'cdn');
  assert.deepEqual(initOptions(true, true, first), { accepted_preselection: 'launch-2' });
  assert.deepEqual(initOptions(false, false, first), { discover: false });
  first.state.openLibrary = true;
  assert.equal(acceptStartup({ accepted_preselection: 'launch-2' }, first), 'library');
  assert.equal(acceptStartup({ accepted_preselection: 'launch-2' }, first), undefined);
  assert.equal(acceptStartup({}, first), undefined);
  assert.deepEqual(first.state, { page: 'workbench' });
});

test('不可用的游戏、待确认位置和孤立配音都留在选择流程，单独指定导出位置沿用启动偏好', () => {
  const invalid = { ...startup, preselection: { ...startup.preselection, error: { error: 'invalid' } } };
  assert.equal(initialSource(invalid, 'library'), 'folder');
  assert.equal(initialSource({ ...startup, onboarding: true }, 'library'), 'folder');
  assert.equal(initialSource({ ...startup, locale: null }, 'library'), 'folder');
  assert.equal(initialSource({ ...startup, preselection: { kind: 'locale' } }, 'library'), 'choose');
  assert.equal(
    initialSource({ ...startup, explicitGame: false, preselection: { kind: 'output' } }, 'library'),
    'default',
  );
  assert.equal(initialSource({ ...startup, explicitGame: false, preselection: undefined }, 'game'), 'game');
});

test('首次确认按服务端返回的目录高亮实际提交的配音，不能依赖 HTTP 两个对象相同', () => {
  const row = { path: '/games/A', locales: ['zh_CN', 'en_US'] };
  const boot = JSON.parse(JSON.stringify({ ...startup, client: row, clients: [row, { path: '/games/B' }] }));
  assert.deepEqual(
    boot.clients.map((item) => clientLocale(item, boot.client, boot.locale)),
    ['zh_CN', undefined],
  );
  assert.equal(clientLocale(boot.clients[0], boot.client, ''), '');
});

test('本机新清单多配音不沿用另一来源，保留同一清单选择和浏览器原有推荐', () => {
  const manifest = { locales: ['zh_CN', 'en_US'], locale: 'zh_CN' };
  for (const current of ['zh_CN', 'en_US', undefined]) {
    assert.equal(manifestLocale(manifest, true, undefined, undefined, current), '');
  }
  assert.equal(manifestLocale(manifest, true, undefined, 'en_US', 'zh_CN'), 'en_US');
  assert.equal(manifestLocale(manifest, true, 'zh_CN', 'en_US'), 'zh_CN');
  assert.equal(manifestLocale({ locales: ['ja_JP'] }, true), 'ja_JP');
  assert.equal(manifestLocale(manifest, false, undefined, undefined, 'en_US'), 'en_US');
});

test('切库提交完成时只刷新原选择窗口，迟到响应不覆盖新选择', async () => {
  const pending = Promise.withResolvers();
  const api = { setup: () => pending.promise };
  const controller = new AbortController();
  const nav = navigation();
  let reloads = 0;
  const page = { reload: () => ++reloads };
  const submit = (signal) => applyLibrarySelection(api, startup, '/library', signal, nav, page);
  const previous = submit(controller.signal);
  controller.abort();
  pending.resolve({ paths: startup.paths });
  await previous;
  assert.equal(reloads, 0);
  assert.deepEqual(nav.state, { page: 'workbench' });
  await submit(new AbortController().signal);
  assert.equal(reloads, 1);
  assert.deepEqual(nav.state, { page: 'workbench', openLibrary: true });
});

test('预选只打开目录，首次确认只写存储位置，用户另选客户端才保存游戏', async () => {
  const calls = [];
  const source = { locale: 'en_US' };
  const api = {
    async open(input) {
      calls.push(['open', input]);
      return source;
    },
    async setup(input) {
      calls.push(['setup', input]);
      return { paths: { output: '/data/exports' }, source };
    },
  };
  const signal = new AbortController().signal;
  const selected = await applyClientSelection(api, startup, '/games/A', 'en_US', undefined, signal);
  assert.equal(selected.temporary, true);
  assert.equal(selected.paths.output, '/clips');
  assert.deepEqual(calls.splice(0), [['open', { path: '/games/A', locale: 'en_US' }]]);
  const first = await applyClientSelection(api, startup, '/games/A', 'en_US', '/data', signal);
  assert.equal(first.source, source);
  assert.deepEqual(calls.splice(0), [
    ['open', { path: '/games/A', locale: 'en_US' }],
    [
      'setup',
      {
        action: 'output',
        root: '/data',
        onboarding: true,
        previous_root: '',
        settings_revision: { game: 'g1', storage: 's1' },
      },
    ],
  ]);
  await applyClientSelection(api, startup, '/games/B', 'en_US', undefined, signal);
  assert.deepEqual(calls.splice(0), [
    [
      'setup',
      { action: 'client', path: '/games/B', locale: 'en_US', settings_revision: { game: 'g1', storage: 's1' } },
    ],
  ]);
  const legacy = { client: startup.client };
  await applyClientSelection(api, legacy, '/games/A', 'zh_CN', '/root', signal);
  assert.deepEqual(calls, [['setup', { action: 'onboard', path: '/games/A', locale: 'zh_CN', root: '/root' }]]);
});

test('预选打开失败或取消后收到旧响应，不继续保存或切换', async () => {
  const controller = new AbortController();
  const complete = Promise.withResolvers();
  let writes = 0;
  const api = { open: () => complete.promise, setup: () => ++writes };
  const run = () => applyClientSelection(api, startup, '/games/A', 'en_US', '/data', controller.signal);
  const pending = run();
  controller.abort();
  complete.resolve({ locale: 'en_US' });
  assert.equal(await pending, undefined);
  api.open = () => Promise.reject(new Error('unavailable'));
  await assert.rejects(run(), /unavailable/);
  assert.equal(writes, 0);
});

test('首次确认在可取消的打开完成后才锁定提交，迟到的客户端保存结果不切源', async () => {
  const opening = Promise.withResolvers();
  const writing = Promise.withResolvers();
  const controller = new AbortController();
  let committing = false;
  let lockedOnWrite;
  const api = {
    open: () => opening.promise,
    setup: () => {
      lockedOnWrite = committing;
      return writing.promise;
    },
  };
  const pending = applyClientSelection(api, startup, '/games/A', 'zh_CN', '/data', controller.signal, () => {
    committing = true;
  });
  assert.equal(committing, false);
  opening.resolve({ locale: 'zh_CN' });
  await opening.promise;
  controller.abort();
  writing.resolve({ paths: startup.paths });
  assert.equal(await pending, undefined);
  assert.equal(lockedOnWrite, true);
});

test('偏好只校验和合并本次修改项，不把别的窗口的格式版本当作本页基线', () => {
  const old = { format: 'f1', volume: 'v1', ui_language: 'u1' };
  assert.deepEqual(changedRevisions(undefined, { format: 'both' }), {});
  assert.deepEqual(changedRevisions(old, { format: 'both' }), { settings_revision: { format: 'f1' } });
  const updated = changedRevisions({ format: 'f2', volume: 'v2' }, { volume: 0.5 });
  assert.deepEqual({ ...old, ...updated.settings_revision }, { format: 'f1', volume: 'v2', ui_language: 'u1' });
});

test('清单预选只提交本次引用，修正其中一侧保留另一侧的文件角色及输入', async () => {
  const ref = { preselection: 'launch-1' };
  assert.deepEqual(manifestUpload({ preselection_id: 'launch-1' }), { preselection_id: 'launch-1' });
  const single = manifestUpload({ game: ref });
  assert.deepEqual([...single], [['game_preselection', 'launch-1']]);
  const corrected = manifestUpload({ game: ref, lcu: paired.lcu, bundle_url: 'https://example.org/bundles/' });
  assert.deepEqual(
    [...corrected],
    [
      ['game_preselection', 'launch-1'],
      ['lcu_manifest_id', '02E01938AE89B069'],
      ['bundle_url', 'https://example.org/bundles/'],
    ],
  );
  const bytes = new Uint8Array([1, 2, 3]);
  const swapped = manifestUpload({ game: { file: bytes }, lcu: ref });
  assert.deepEqual([...swapped.keys()], ['game_file', 'lcu_preselection']);
  assert.equal(swapped.get('lcu_preselection'), 'launch-1');
  assert.deepEqual(new Uint8Array(await swapped.get('game_file').arrayBuffer()), bytes);
  assert.equal(validChoice({ game: ref, lcu: paired.lcu }, result), true);
  assert.equal(validChoice({ game: ref, lcu: paired.lcu }, { ...result, lcu: undefined }), false);
  assert.equal(
    validChoice({ game: ref, lcu: paired.lcu }, { ...result, lcu: { ...result.lcu, version: '16.23' } }),
    false,
  );
  assert.equal(
    validChoice(
      { game: ref, lcu: paired.lcu },
      { ...result, lcu: { ...result.lcu, manifest_id: '0123456789ABCDEF' } },
    ),
    false,
  );
  assert.equal(validChoice({ game: ref }, result), false);
});

test('正式服和 PBE 可同补丁，版本不存在时不替换，过期快照只能使用正式服', () => {
  const pbe = {
    channel: 'pbe',
    game: { manifest_id: '0123456789ABCDEF', version: '16.24' },
    lcu: { manifest_id: 'FEDCBA9876543210', version: '16.24' },
  };
  const pairs = [pbe, ...versions.pairs];
  const rows = versionRows({ pairs });
  assert.equal(selectedVersion(rows, '16.24').manifest_id, '71598DE0893FA296');
  assert.equal(selectedVersion(rows, 'pbe').manifest_id, '0123456789ABCDEF');
  assert.equal(selectedVersion(rows, '16.23'), undefined);
  assert.throws(() => versionRows({ pairs, stale: true }), /Invalid manifest versions/);
  assert.equal(versionRows({ ...versions, stale: true }).length, 1);
});

test('更新按检查渠道选择更高版本，稳定安装可升预览版，不提供降版链接', () => {
  assert.equal(isUpgrade('4.1.0', '4.2.0-pre.1', 'preview'), true);
  assert.equal(isUpgrade('4.1.0', '4.2.0-pre.1', 'stable'), false);
  assert.equal(isUpgrade('4.1.0-pre.1', '4.1.0', 'stable'), true);
  assert.equal(isUpgrade('4.1.0-pre.1', '4.1.0', 'preview'), false);
  assert.equal(isUpgrade('4.1.0-pre.2', '4.1.0-pre.10', 'preview'), true);
  assert.equal(isUpgrade('4.1.0-pre.1', '4.0.9', 'stable'), false);
  assert.equal(isUpgrade('4.1.0', '4.1.0-pre.9', 'preview'), false);
  assert.equal(isUpgrade('4.1.0', '4.1.0', 'stable'), false);
  assert.equal(isUpgrade('4.1.0', '4.1.1', 'unknown'), false);
});
