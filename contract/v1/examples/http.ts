/**
 * 同源 POST 的 JSON 正文和成功值。相互独立的快照，所有路径、编号与标记均为示意。
 * 图片以响应类型和长度代替真实字节。此处没有发起网络请求，也不分发游戏文件。
 */
import type {
  Entry,
  Favorite,
  LocalSource,
  Operations,
  RawEvent,
  RawTrack,
  Skin,
  Task,
  TaskSummary,
  LegacyStartQuery,
  PreviewStreamRequest,
  PreviewStreamResponse,
} from '../operations';
import { updates } from './lau-update';
import { classic, oneChampion } from './riot-cdn';

type ImageDescription = { mime: 'image/png' | 'image/jpeg'; length: number };
type Examples = Operations<ImageDescription>;
const client = '/example/game';
const locale = 'zh_CN';
const scope = { client, locale };
const paths = { root: '/example/audio', library: '/example/audio/library', output: '/example/audio/out' };
const builds = { code: '1.2.3.code.public', content: '1.2.3.content.public' };
const inspected = { path: client, version: '1.2.3', edition: '示例', locales: [locale], builds };
const entry: Entry = {
  id: 'Example',
  group: 'champion',
  number: 7,
  name: '示例英雄',
  title: '星辰使者',
  name_en: "O'Vela Star",
  title_en: 'the Star Herald',
  localized: {
    zh: { name: '示例英雄', title: '星辰使者' },
    en: { name: "O'Vela Star", title: 'the Star Herald' },
  },
};
const source: LocalSource = {
  scope,
  source_stamp: 'client-v1',
  builds,
  label: '示例 · 1.2.3 · zh_CN',
  entries: [
    entry,
    {
      id: 'map:12',
      group: 'map',
      number: 12,
      name: '随机地图',
      title: '极地大乱斗',
      name_en: 'Random Map',
      title_en: 'ARAM',
      localized: { zh: { name: '随机地图', title: '极地大乱斗' }, en: { name: 'Random Map', title: 'ARAM' } },
    },
  ],
  locale,
  locales: [locale],
  metadata_locale: locale,
  name_locales: { source: locale, zh: locale, en: 'en_US' },
};
const hero = { ...scope, champion: entry.id };
const base = { ...hero, skin_ids: [0] };
const family = { ...hero, classic: 'Jade_Example' };
const skins: Skin[] = [{ id: 7000, skin: 0, name: '原皮肤', parent: null }];
const sharing = { shared: {}, independent: { 0: [] } };
const stamp = 'directory-v1';
const location = { id: 42, source: 'Example.wad.client/Example_Base_VO_audio.wpk' };
const track: RawTrack = { ...location, bytes: 8024, type: 'VO', position: 'position-a', multiple: true };
const event: RawEvent = {
  name: 'Play_vo_Example_R',
  category: 'Example_Base_VO',
  tag: 'R',
  group: 'ability',
  status: 'complete',
  actions: [1027],
  targets: [[location.id, location.source]],
};
const directory = { stamp, origin: 'package-a', tracks: [track], events: [event] };
const item = { ...location, scope: base, stamp, preferred: event.name };
const key = { key: 'preview-a' };
const audio = { duration: 1, channels: 1, rate: 44100 };
const png = { mime: 'image/png', length: 1536 } satisfies ImageDescription;
const config = '/example/config';
const version = 'auto-000000000000000000000001';
const saved = { ...hero, library: version };
const favorite: Favorite = { ...item, key: 'favorite-a', type: 'VO', bytes: track.bytes };
const stored = { ...favorite, scope: { ...base, library: version } };
const warnings = { warnings: [], warning_details: [] };
const output = paths.output;
const label = '导出已选位置';
const at = '2026-01-02T10:30:00+08:00';
const id = 'task-a';
const submission = 'submission-a';
const request_id = 'request-a';
const exportOne = {
  kind: 'selection',
  action: 'export',
  label,
  format: 'wem',
  name_language: 'zh',
  items: [item],
} satisfies Omit<Examples['save-single']['input'], 'output' | 'save_as' | 'alongside'>;
const overall = { total: 1, completed: 0, unit_id: 'tracks', unit: '条' } satisfies Task['overall'];
const initial: Task = {
  id,
  label,
  at,
  request_id,
  status: 'running',
  kind: 'selection',
  action: 'export',
  format: 'wem',
  naming_language: 'zh',
  name_language: 'zh',
  count: 1,
  object_count: 1,
  side_busy: false,
  progress: {},
  overall,
  elapsed: 0,
};
const running: Task = { ...initial, submission };
const retry: Task = { ...initial, id: 'task-b', request_id: 'request-b', retry_of: id };
const finished = { ...overall, completed: 1 };
const file = { ...location, file: 'Example - 42.wem', format: 'wem', bytes: track.bytes, reused: false } as const;
const result = {
  action: 'export',
  status: 'ok',
  output,
  folder: output,
  reveal_file: file.file,
  targets: [{ target: 'Example-0-zh_CN', status: 'ok', positions: 1, files: [file] }],
  totals: { planned: 1, unstarted: 0, statuses: { ok: 1 }, positions: 1 },
} satisfies NonNullable<Task['result']>;
const summary: TaskSummary = {
  id: 3,
  task_id: id,
  status: 'ok',
  label,
  at,
  count: 1,
  kind: 'selection',
  action: 'export',
  elapsed: 1,
  repeatable: true,
  format: 'wem',
  naming_language: 'zh',
  name_language: 'zh',
};

export const http = {
  ...updates,
  init: {
    input: { discover: false },
    output: {
      directories: { desktop: false, separator: '/' },
      clients: [],
      client: null,
      gamePath: client,
      explicitGame: false,
      locale,
      onboarding: false,
      configured: false,
      paths,
      default: '/example/default',
      custom: paths.root,
      outputError: '',
      output_error: null,
      stored: true,
      task: null,
    },
  },
  profile: {
    input: {},
    output: {
      settings: { theme: 'clean', display_names: 'ui', export_names: 'ui' },
      favorites: [stored],
      directory: config,
    },
  },
  'profile-update': { input: { favorite, active: true }, output: { ok: true, favorite: stored } },
  'archive-favorite': { input: { key: favorite.key }, output: stored },
  'inspect-client': { input: { path: client }, output: inspected },
  open: { input: { path: client, locale }, output: source },
  setup: {
    input: { action: 'client', path: client, locale },
    output: { paths, custom: paths.root, source },
  },
  'storage-preview': { input: { root: paths.root }, output: { moving: false, paths } },
  'hardlink-preview': { input: { library: paths.library, output }, output: { status: 'available' } },
  migration: { input: {}, output: { status: 'running', done: 8, total: 12 } },
  pick: { input: { kind: 'directory' }, output },
  folder: { input: { path: output, file: file.file }, output: true },
  diagnostics: {
    input: {},
    output: { level: 'warning', folder: '/example/config/logs', issue: '', issue_type: '' },
  },
  'page-error': {
    input: { kind: 'error', page: 'find', name: 'TypeError', frames: ['main.js:30:6'] },
    output: { request_id },
  },

  details: {
    input: hero,
    output: {
      skins,
      abilities: { R: '示例技能' },
      ability_names: { zh: { R: '示例技能' }, en: { R: 'Sample ability' } },
    },
  },
  media: {
    input: { ...base, with_events: true },
    output: {
      ...directory,
      tracks: [track, { ...track, source: 'Example.wad.client/second.wpk', position: 'position-b' }],
    },
  },
  relations: { input: base, output: { stamp, events: [event] } },
  'skin-sharing': {
    input: hero,
    output: { shared: { 2: 0 }, independent: { 2: [] } },
  },
  'classic-champions': { input: oneChampion, output: classic },
  'skin-family': {
    input: family,
    output: {
      ordinary: { alias: hero.champion, skins, sharing },
      classic: { alias: family.classic, skins: [{ skin: 0, id: 9000, name: '经典' }], sharing },
      links: [
        {
          skin: 0,
          prime: 0,
          same: true,
          events_same: true,
          independent: [],
          unique_positions: 0,
          same_skin_positions: 1,
          positions: 1,
          prime_positions: 1,
        },
      ],
    },
  },
  'family-media': {
    input: { ...family, champion_skins: [0], classic_skins: [0] },
    output: [
      { ...directory, tracks: [{ ...track, multiple: false, audio_group: 0 }] },
      { ...directory, stamp: 'classic-v1', tracks: [{ ...track, multiple: false, audio_group: 0 }] },
    ],
  },
  items: {
    input: scope,
    output: {
      stamp: 'items-v1',
      total: 1,
      matched: 1,
      hints: [],
      items: [
        {
          id: 2001,
          name: '示例物品',
          english: 'Sample',
          icon: true,
          active: true,
          events: ['Play_sfx_2001'],
          positions: 1,
        },
      ],
    },
  },
  ownership: {
    input: base,
    output: [
      {
        wad: 'Example.wad.client',
        path: 'Example_Base_VO_audio.wpk',
        hash: '0000000000000001',
        owner: 7000,
        declared_by: [7000, 7002],
        category: event.category,
      },
    ],
  },
  locate: {
    input: { scope: hero, id: 42 },
    output: [
      { source: track.source, skins: [0, 2] },
      { source: 'Example.wad.client/second.wpk', skins: [0] },
    ],
  },
  portrait: { input: hero, output: png },
  cover: { input: base, output: { mime: 'image/jpeg', length: 65000 } },
  'item-icon': { input: { ...scope, id: 2001 }, output: png },
  parameters: { input: { scope: base, stamp, items: [location] }, output: [{ ...audio, format: 'FLOAT' }] },
  pcm: {
    input: item,
    output: {
      channels: 1,
      rate: audio.rate,
      format: 'FLOAT',
      play_samples: 44100,
      first_frames: 4096,
      ready_ms: 4.25,
      ignore_loop: true,
      played: false,
    },
  },
  preview: { input: { ...item, save: true }, output: key.key },
  waveform: { input: key, output: { peaks: [] } },
  'preview-save': { input: key, output: { status: 'saved' } },
  release: { input: key, output: null },

  library: {
    input: { locale, selection: true, type: 'VO' },
    output: {
      ...warnings,
      total: 1,
      selection: [{ scope: saved, sources: { [track.source]: [[42, event.name]] } }],
    },
  },
  'library-usage': { input: {}, output: { ...warnings, count: 1, bytes: track.bytes } },
  'batch-music': {
    input: { scope, source_stamp: source.source_stamp, targets: [{ id: entry.id }] },
    output: { [entry.id]: { skins: [] } },
  },
  'export-preview': {
    input: { item, format: 'both' },
    output: [
      { folder: '', stem: 'Example - 42', suffix: '.wem' },
      { folder: '', stem: 'Example - 42', suffix: '.wav' },
    ],
  },
  start: { input: { ...exportOne, output, submission }, output: running },
  'save-single': {
    input: { ...exportOne, alongside: 'batch-a', output, save_as: true, submission: 'submission-c' },
    output: { ...result, request_id: 'request-c', task_id: 'task-c', record_id: 4 },
  },
  task: { input: {}, output: { ...running, status: 'ok', result, overall: finished, elapsed: 1, record_id: 3 } },
  cancel: { input: { id }, output: { ...running, status: 'cancelling' } },
  retry: { input: { id }, output: retry },
  'retry-failed': { input: { id }, output: { ...retry, retry_failed: true } },
  repeat: {
    input: { id: 3, submission: 'submission-d' },
    output: { ...running, id: 'task-d', request_id: 'request-d', submission: 'submission-d' },
  },
  log: {
    input: { id },
    output: [
      { at, phase: 'submitted' },
      { at, phase: 'finished', status: 'ok', error: null },
    ],
  },
  report: { input: { id, target: 0, section: 'files', page: 0 }, output: { pages: 1, records: [file] } },
  exports: { input: {}, output: [summary] },
  'task-detail': {
    input: { id: 3 },
    output: {
      ...summary,
      kind: 'selection',
      action: 'export',
      count: 1,
      options: { format: 'wem', naming_language: 'zh', name_language: 'zh' },
      items: [{ scope: { locale, champion: entry.id }, ...location, preferred: event.name }],
      targets: [],
      overall: finished,
      totals: result.totals,
    },
  },
  'clear-exports': { input: {}, output: { ok: true } },
} satisfies Examples;

/** 提交前仅按输出目录复核生效库，确认可用后显式请求原件硬链接。 */
export const linkedExport = {
  'hardlink-preview': { input: { output }, output: { status: 'available' } },
  start: { input: { ...exportOne, output, hardlink: true, submission }, output: running },
} satisfies Pick<Examples, 'hardlink-preview' | 'start'>;

/** skinArt 请求沿用 cover，皮肤号使用序号。 */
export const skinImage = {
  input: { ...hero, skin_ids: [0], skin_art: 'loading' },
  output: { mime: 'image/jpeg', length: 82000 },
} satisfies Examples['cover'];

export const skinPreviewPreferences = {
  input: { settings: { skin_preview: true, skin_preview_art: 'tile' } },
  output: { ok: true },
} satisfies Examples['profile-update'];

export const previewBytes = {
  input: { ...key, range: 'bytes=0-3' },
  output: { status: 206, contentRange: 'bytes 0-3/88244', body: new Uint8Array([82, 73, 70, 70]) },
} satisfies { input: PreviewStreamRequest; output: PreviewStreamResponse };

/** 普通分页读取与上面的跨页全选使用同一版本和位置。 */
export const page = {
  input: { locale, page: 0, recent: true },
  output: {
    ...warnings,
    page: 0,
    pages: 1,
    total: 1,
    skins: {},
    versions: [{ id: version, label: source.label, locale, patch: null, count: 1 }],
    targets: [{ id: 'example', entry, label: entry.name, count: 1 }],
    tracks: [
      {
        ...location,
        key: 'library-row-a',
        scope: saved,
        stamp: version,
        target: 'example',
        object: entry.name,
        owner: '示例英雄 · 原皮肤',
        context: '1.2.3 · 示例英雄 · 原皮肤',
        title: '语音',
        type: 'VO',
        bytes: track.bytes,
        version: source.label,
        saved_at: 1767349800000,
        preferred: event.name,
        events: [{ name: event.name, category: event.category }],
      },
    ],
  },
} satisfies Examples['library'];

/** 全部来自库时可按容器和凭据压缩。示例仅展开一组，事件索引 0 正好指向首选事件。 */
export const compact = {
  kind: 'selection',
  action: 'export',
  label,
  format: 'wem',
  output,
  submission: 'submission-e',
  library_groups: [[saved, track.source, [[track.id, 0]], [event.name]]],
} satisfies Examples['start']['input'];

const range = {
  kind: 'batch',
  scope,
  source_stamp: source.source_stamp,
  filter: 'all',
  lobby: true,
  unique_only: false,
} as const;
export const batch = {
  ...range,
  targets: [{ id: entry.id, skins: [0] }, { id: 'map:0' }],
  action: 'export',
  label: '导出两个目标',
  submission: 'submission-f',
  output,
  format: 'wav',
  sample_format: 'pcm16',
  organized: true,
  group_type: true,
} satisfies Examples['start']['input'];

export const libraryOnly = {
  ...range,
  targets: [{ id: entry.id, skins: [0] }],
  action: 'archive',
  label: '仅保存英雄原件',
  submission: 'submission-g',
} satisfies Examples['start']['input'];

/** 仅筛选经典模式局内的独有内容，仍保留匹配的英雄大厅音频。 */
export const classicWithLobby = {
  ...range,
  targets: [{ id: 'Jade_Lux', skins: [302], object: 'Lux', mode: 'classic' }],
  unique_only: true,
  action: 'archive',
  label: '保存经典独有音频和英雄大厅',
  submission: 'submission-classic',
} satisfies Examples['start']['input'];

/** 旧包与报告仍可能包含诊断。 */
export const audit = {
  kind: 'batch',
  action: 'audit',
  label: '检查两个目标',
  scope,
  source_stamp: source.source_stamp,
  submission: 'legacy-h',
  targets: [{ id: entry.id, skins: [0] }, { id: 'map:0' }],
} satisfies LegacyStartQuery;

export const probeWem = {
  input: { scope: base, stamp, items: [location], save: false, retain_wem: true },
  output: [{ ...audio, retention: { status: 'failed', error: '媒体库不可写' } }],
} satisfies Examples['parameters'];

export const previewWem = {
  input: { ...item, save: false, retain_wem: true },
  output: key.key,
} satisfies Examples['preview'];

export const unchanged = {
  input: { ...base, with_events: true, known_stamp: stamp },
  output: { stamp },
} satisfies Examples['media'];
