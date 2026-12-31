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
export const family = {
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
export function sampleTrack(skin, n) {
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

export function setup(report, log) {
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
