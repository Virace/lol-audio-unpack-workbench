// 合成目录不需要游戏文件。仅控制公开后端调用的完成顺序，界面、进度聚合和取消均交给实际构建。
const game = { manifest_id: '71598DE0893FA296', version: '16.24.8469498' };
const lcu = { manifest_id: '02E01938AE89B069', version: '16.24.848.5056' };
const entries = [
  ['Amumu', '阿木木', 32],
  ['Ahri', '阿狸', 103],
  ['Ashe', '艾希', 22],
  ['Annie', '安妮', 1],
].map(([id, name, number]) => ({ id, name, number, group: 'champion' }));
const labels = Object.fromEntries(
  ['map_number', 'common_map', 'classic', 'ultimate_ability'].map((k) => [k, { zh: k, en: k }]),
);
const resources = {
  format: 1,
  revision: 'waiting-fixture',
  hero_keywords: { classic: {}, keywords: {} },
  search_terms: {
    heroes: {},
    tags: {},
    media: {},
    related: {},
    saved: {},
    mapNames: {},
    items: {},
    itemActions: {},
  },
  skill_terms: { R: [] },
  messages: {},
  labels,
};

export function directory(hero) {
  const number = entries.find((e) => e.id === hero).number;
  const tracks = [1, 2].map((i) => ({ id: number * 100 + i, source: hero + '/' + i, bytes: 80, type: 'SFX' }));
  return {
    stamp: hero + '-stamp',
    tracks,
    events: [
      {
        name: 'Play_' + hero + '_R',
        category: hero,
        tag: 'R',
        group: 'ability',
        slot: 'R',
        targets: tracks.map((t) => [t.id, t.source]),
      },
    ],
  };
}
export function fixture(report, { relations = false } = {}) {
  const calls = [];
  const hold = (op, input, ctx) => {
    const { promise, resolve, reject } = Promise.withResolvers();
    const data = { op, hero: input.champion, at: Math.round(performance.now()) };
    report.calls.push(data);
    ctx.signal.addEventListener('abort', () => (data.abort = Math.round(performance.now())), { once: true });
    let sequence = 0,
      received = 0;
    const emit = (phase, delta = 0, fields = {}) => {
      received += delta;
      ctx.onReadProgress({
        request_id: ctx.request_id,
        sequence: ++sequence,
        phase,
        received_bytes: received,
        role: 'GAME',
        ...fields,
      });
    };
    calls.push({ op, input, ctx, resolve, reject, emit });
    return promise.finally(() => (data.settled = Math.round(performance.now())));
  };
  const backend = {
    async describe() {
      return {
        api: { major: 1, minor: 3 },
        backend: { name: 'Test', version: '1' },
        resources: { format: 1, revision: resources.revision },
        capabilities: {
          sources: ['game'],
          targets: ['champion'],
          selection: 'session',
          preview: { seek: true },
          riotCdn: { manifests: [], pairs: [{ game, lcu }] },
          features: [
            'readProgress',
            'classicChampions',
            'browserPreferences',
            'exportPreview',
            ...(relations ? ['relations'] : []),
          ],
          delivery: { targets: ['download'], formats: ['wem'], multiple: true, zip: true, progress: true },
        },
      };
    },
    async resources() {
      return resources;
    },
    async chooseSource() {
      return { status: 'unsupported' };
    },
    async inspectManifest() {
      return { ...game, lcu, source_ref: 'test', locale: 'zh_CN', locales: ['zh_CN'] };
    },
    async open({ source_ref, locale }) {
      return {
        source_ref,
        source_stamp: 'sample',
        locale,
        locales: [locale],
        label: '16.24',
        metadata_locale: locale,
        entries,
      };
    },
    async details(input, ctx) {
      if (input.champion === 'Amumu') await hold('details', input, ctx);
      return { skins: [{ skin: 0, name: input.champion }], abilities: { R: 'R' } };
    },
    async media(input, ctx) {
      if (input.champion === 'Ashe') return directory('Ashe');
      return hold('media', input, ctx);
    },
    extensions: {
      ...(relations && { relations: (input, ctx) => hold('relations', input, ctx) }),
      classicChampions: (input, ctx) => hold('classic', input, ctx),
      async exportPreview() {
        return [];
      },
    },
    async previewDelivery({ items }) {
      return {
        files: items.map((t) => ({ folder: '', stem: String(t.id), suffix: '.wem' })),
        skipped: 0,
        archive: 'test.zip',
      };
    },
    deliver: (input, ctx) => hold('download', input, ctx),
    openPreview() {
      throw Error('不应启动试听');
    },
    close() {},
  };
  return { backend, calls };
}

export function sourceFixture(report, entries, native, folder, version) {
  const locales = ['zh_CN', 'en_US'];
  const { backend, calls } = fixture(report);
  const { describe } = backend;
  const game = { version, manifest_id: version === '16.24' ? 'A000000000000001' : 'A000000000000002' };
  const lcu = { version, manifest_id: version === '16.24' ? 'B000000000000001' : 'B000000000000002' };
  backend.describe = async () => {
    const info = await describe();
    info.capabilities.targets.push('map');
    info.capabilities.riotCdn.pairs = [{ game, lcu }];
    if (native) info.capabilities.features = ['setup', 'profile', 'readProgress', 'exportPreview'];
    return info;
  };
  const paths = { root: 'sample', output: 'out', library: 'library' };
  if (native) {
    Object.assign(backend.extensions, {
      init: async () => ({
        directories: { desktop: true, separator: '/' },
        clients: [],
        client: null,
        gamePath: folder ? 'client' : null,
        locale: folder ? 'zh_CN' : null,
        explicitGame: folder,
        configured: true,
        onboarding: false,
        paths,
        custom: '',
        default: paths.root,
        stored: false,
        task: null,
        outputError: '',
        output_error: null,
      }),
      profile: async () => ({ settings: { ui_language: 'en' }, favorites: [], directory: paths.root }),
      profileUpdate: async () => {
        throw Error('不应给本机配置发送额外字段');
      },
      inspectClient: async () => null,
      setup: async () => ({ paths }),
      storagePreview: async () => ({ moving: false, paths }),
    });
  }
  backend.inspectManifest = async () => ({ ...game, lcu, locales, locale: 'zh_CN', source_ref: 'cdn' });
  backend.chooseSource = async () => ({ status: 'chosen', source_ref: 'client', locale: 'zh_CN' });
  backend.open = async ({ source_ref, locale }) => ({
    entries,
    source_ref,
    locale,
    locales,
    source_stamp: version,
    label: version,
    metadata_locale: locale,
  });
  return { backend, calls };
}
