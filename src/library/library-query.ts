import type { Entry as CatalogEntry, LibrarySelection, Skin } from '../../contract/v1';
import { settings } from '../settings/preferences';
import { localizedError, requestSuffix, type ErrorRecord } from '../shared/http';
import { t, type Language } from '../shared/i18n';
import type { Row, SelectionItem, Track } from '../shared/track-types';

export type Entry = CatalogEntry & { numbers?: number[] };
export type Target = { id: string; label: string; count: number; entry: Entry };
export type Edition = { id: string; locale: string; patch?: string | null; label: string; count: number };
export type Directory = { targets: Target[]; versions: Edition[] };
export type LibraryWarnings = {
  warnings: string[];
  warning_details?: (ErrorRecord & { request_id?: string })[];
};
export type SavedSkins = Record<string, Skin>;

// 库内可以同时有不同版本和配音。只比较库内随记录保存的名称，不借用当前游戏的资料。
export function hasAlternateNames(targets: Target[], skins: SavedSkins, rows: Row[], lang: Language) {
  return (
    targets.some(({ entry }) => {
      const names = entry.localized?.[lang];
      const original = entry.special ? entry.name.replace(/ · 经典$/, '') : entry.name;
      return names && (names.name !== original || (names.title && names.title !== entry.title));
    }) ||
    Object.values(skins).some(({ skin, name, localized }) => {
      const names = localized?.[lang];
      return skin && names && names.name !== name;
    }) ||
    rows.some(({ t }) => {
      if (t.name_locales?.source && t.name_locales[lang] === t.name_locales.source) return false;
      const names = t.localized?.[lang];
      return (
        names &&
        (names.name !== t.object ||
          (names.owner && names.owner !== t.owner) ||
          (names.event && names.event !== t.event))
      );
    })
  );
}

export function warningText({ warnings, warning_details }: LibraryWarnings) {
  return warnings
    .map((warning, i) => {
      const detail = warning_details?.[i];
      return detail ? (localizedError(detail) || warning) + requestSuffix(detail.request_id) : warning;
    })
    .join(' · ');
}

export type Filters = {
  starred: boolean;
  order: string;
  group: string;
  version: string;
  locale: string;
  mode: '' | 'ordinary' | 'classic' | 'map';
  section: string;
  skins: number[];
  kind: Track['type'];
  tag: string;
  search: string;
  recent: boolean;
};

export function initialFilters(): Filters {
  return {
    starred: false,
    order: 'hero',
    group: '',
    version: '',
    locale: '',
    mode: '',
    section: '',
    skins: [],
    kind: 'ALL',
    tag: '',
    search: '',
    recent: false,
  };
}

export function editionKey(edition: Edition) {
  return settings.ignore_revision && edition.patch ? edition.patch : edition.id;
}

export function directoryQuery({ version, locale, mode }: Filters) {
  return { version, locale, mode, group_modes: true };
}

export function pageQuery(filters: Filters) {
  const { section, recent, kind, tag, skins, search } = filters;
  return {
    ...directoryQuery(filters),
    target: section,
    recent,
    search,
    type: kind === 'ALL' ? '' : kind,
    tag,
    skins,
  } as const;
}

type Location = Pick<Track, 'id' | 'source' | 'scope'>;
// 同一份声音可能对应不同版本、对象和容器。旧收藏缺少入库凭据时只认原查询的 key。
export function locationKey(track: Location & { key?: string }, identity = track.scope.library) {
  if (!identity) {
    if (!track.key)
      throw new Error(
        t('媒体库缺少版本信息，请刷新后重新选择', 'Missing library version. Refresh and select the audio again.'),
      );
    return track.key;
  }
  const object = track.scope.champion?.toLowerCase() ?? 'map-' + track.scope.map;
  return JSON.stringify([identity, object, track.id, track.source]);
}

// 服务端只返回位置和首选事件。核对整批完成后再合并，取消或失效不能更改已有勾选。
export function checkedSelection(result: LibrarySelection, count: number, rows: Row[]) {
  const mismatch = t(
    '媒体库已变化，请刷新后重新选择',
    'The library has changed. Refresh and select the audio again.',
  );
  if (result.warnings.length || result.total !== count) throw new Error(warningText(result) || mismatch);
  const items = new Map<string, SelectionItem>();
  for (const { scope, sources, name_locales } of result.selection) {
    for (const [source, numbers] of Object.entries(sources)) {
      for (const [id, preferred] of numbers) {
        const item = { scope, source, id, preferred, stamp: scope.library, name_locales };
        items.set(locationKey(item), item);
      }
    }
  }
  if (items.size !== count || rows.some(({ t }) => !items.has(locationKey(t)))) throw new Error(mismatch);
  return items;
}
