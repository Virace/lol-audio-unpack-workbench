import { ServiceDisconnected } from '../shared/http';
import { operations } from '../shared/operations';
import { gameLocales, ownerNames } from '../shared/game-names';
import { has } from '../shared/runtime';
import { activateSkinSession, clearSkinSessions, type SkinReview } from '../skins/skin-session';
import { t } from '../shared/i18n';
import { SearchError, warningFor, warningsFor, type Warning } from './warnings';
import { readFamily } from './family-view';
import { loadLobby, resetLobby } from './lobby-sounds';
import { attachEvents, indexPositions } from './catalog';
import { rosterEntries, type CatalogEntry } from './roster-model';
import { markSharing, watchSharing } from './skin-evidence';
import { skinClaims, skinUse } from './skin-use';
import {
  cacheKey,
  probeCatalog,
  recentSources,
  rememberSource,
  sameScope,
  wantsEvents,
  type FreshCatalog,
} from './source-cache';
import type {
  Details,
  Directory,
  Item,
  ItemDirectory,
  Relations,
  Skin,
  SkinSharing,
  SourceScope,
} from '../../contract/v1/operations';
import type { Model } from './filter-results';
import type { TrackScope } from '../shared/track-types';

import type { Source } from '../shared/game-source';
export type { Source } from '../shared/game-source';

export type SourceModel = Model & {
  scope: TrackScope & SourceScope;
  entry: CatalogEntry;
  classic?: CatalogEntry;
  selection?: Map<string, number[]>;
  skins: Skin[];
  abilities: Record<string, string>;
  ability_names?: Details['ability_names'];
  sharing?: SkinSharing | null;
  sharingReview?: SkinReview;
  stamp?: string;
  warning?: Warning;
  failed?: boolean;
  interrupted?: boolean;
  lobbyWarning?: Warning;
  lobbyClassic?: string;
  parentEvents?: Set<string>;
  mixed?: boolean;
  busy: boolean;
};

export type SearchCatalog = { source: Source; entries: CatalogEntry[]; equipment?: ItemDirectory };
export type ReadStage = 'details' | 'media' | 'items' | 'events' | 'lobby';
type ReadOptions = {
  onStage: (stage: ReadStage) => void;
  onDetails: () => void;
  onMedia: () => void;
  onSharing: () => void;
  known?: Details;
  number?: number | number[];
  mediaId?: string;
  delay?: boolean;
  provided?: FreshCatalog;
  reload?: boolean;
  hideBase?: boolean;
};

// 客户端、版本和勾选快照共用这些原始说明；界面统一由 shared/track-labels 按语言显示。
const summary = (numbers: number[]) =>
  numbers.length > 4 ? numbers.slice(0, 3).join('、') + ' 等 ' + numbers.length + ' 款' : numbers.join('、');

export function clearSources() {
  recentSources.clear();
  clearSkinSessions();
}

export function scopeFor(entry: CatalogEntry, source: Source) {
  const scope: TrackScope & Source['scope'] = { ...source.scope };
  if (entry.group === 'champion') scope.champion = entry.id;
  if (entry.group === 'map') scope.map = entry.number;
  if (entry.group === 'item') {
    scope.map = 0;
    scope.category = 'ITEMS_Global';
  }
  return scope;
}

export function searchCatalog(source: Source): SearchCatalog {
  return { entries: rosterEntries(source), source };
}

async function loadItems(current: SourceModel, catalog: SearchCatalog) {
  const { signal } = current;
  const data = await operations.items(catalog.source.scope, signal);
  if (signal.aborted) return;
  if (data.stamp !== current.stamp)
    throw new SearchError('装备来源发生变化，请刷新', 'The item source changed. Refresh the list.');
  const entries = catalog.entries.filter((e) => !e.events);
  for (const hint of [false, true]) {
    for (const row of hint ? data.hints : data.items)
      entries.push({
        ...row,
        hint,
        id: (hint ? 'hint:' : 'item:') + row.id,
        number: row.id,
        group: 'item',
        title: (hint ? '编号线索 · ' : '') + 'ID ' + row.id,
      });
  }
  catalog.entries = entries;
  catalog.equipment = data;
}

function selectSkins(current: SourceModel, info: Details, number: ReadOptions['number']) {
  current.skins = info.skins;
  current.abilities = info.abilities;
  current.ability_names = info.ability_names;
  const requested = Array.isArray(number) ? number : number === undefined ? [] : [number];
  if (requested.length > 1 && !has('multiSkin'))
    throw new SearchError('当前来源一次只能查看一款皮肤。', 'This source supports one skin at a time.');
  current.numbers = info.skins.map((s) => s.skin).filter((n) => requested.includes(n));
  if (requested.length !== current.numbers.length) {
    current.numbers = [];
    delete current.scope.skin_ids;
    throw new SearchError('当前版本皮肤名单已变化，请重新选择', 'The skin list changed. Choose the skins again.');
  }
  if (!current.numbers.length && info.skins.length) {
    current.numbers = [info.skins.some((s) => s.skin === 0) ? 0 : info.skins[0].skin];
  }
  if (current.numbers.length) current.scope.skin_ids = current.numbers;
}

function setTracks(current: SourceModel, media: Directory, label: string, options: ReadOptions) {
  const { scope, entry, classic, selection } = current;
  const { tracks, origin, stamp } = media;
  const skinId = current.numbers[0];
  const skin = current.skins.find((s) => s.skin === skinId);
  const variant = current.numbers.length > 1 ? '多款皮肤' : skin?.skin === 0 ? '原皮肤' : skin?.name;
  const target = classic && scope.champion === classic.id ? classic : entry;
  const object = target.name;
  const localized = ownerNames(target, skin, current.numbers.length > 1 ? '多款皮肤' : undefined);
  const owner = variant?.includes(object) ? variant : [object, variant].filter(Boolean).join(' · ');
  const context = [
    label,
    entry.hint ? entry.title : object,
    scope.skin_ids ? '皮肤 ' + summary(scope.skin_ids) : '',
  ]
    .filter(Boolean)
    .join(' · ');
  const classicScope = entry.special || (classic && scope.champion === classic.id);
  const claims = current.numbers.length > 1 ? skinClaims(current.skins, current.numbers) : undefined;
  current.tracks = tracks.map((t) => ({
    ...t,
    base: !classicScope && t.base,
    origin: t.origin ?? origin,
    contextSource: label,
    localized,
    name_locales: gameLocales(),
    context,
    object,
    owner,
    scope,
    stamp,
    events: [],
    skins: t.skins?.filter((n) => current.numbers.includes(n)),
    skinUse: claims && skinUse(claims, t.skins),
    key: JSON.stringify([scope, stamp, t.id, t.source]),
  }));
  markSharing(current);
  current.warning = warningsFor(media)[0];
  current.ordinary = current.tracks.some((t) => t.ordinary);
  current.hasBase = current.numbers.some(Boolean) && current.tracks.some((t) => t.base);
  current.hideShared =
    !selection &&
    !options.mediaId &&
    (!current.sharingReview || !!current.sharing) &&
    !current.noIndependent &&
    (!current.ordinary || current.tracks.some((t) => !t.ordinary)) &&
    (current.ordinary ||
      !!current.inherited ||
      (current.hasBase && !current.numbers.includes(0) && options.hideBase !== false));
}

function describeItems(current: SourceModel, equipment: ItemDirectory) {
  const { entry } = current;
  const names = new Map<string, Item>();
  for (const item of equipment.items) for (const event of item.events) names.set(event, item);
  for (const e of current.events) {
    if (entry.hint) {
      e.itemHint = entry.number;
      e.words +=
        ' ' +
        [entry.name, entry.english, entry.localized?.zh?.name, entry.localized?.en?.name].join(' ').toLowerCase();
      continue;
    }
    const item = names.get(e.name);
    if (!item) continue;
    e.itemName = item.name;
    e.itemNames = item.localized;
    e.words +=
      ' ' +
      [item.name, item.english, item.id, item.localized?.zh?.name, item.localized?.en?.name]
        .join(' ')
        .toLowerCase();
  }
}

function attachLinks(
  current: SourceModel,
  links: Relations,
  positions: ReturnType<typeof indexPositions>,
  itemEvents: string[] | undefined,
  equipment?: ItemDirectory,
) {
  const { entry, stamp } = current;
  if (links.stamp !== stamp)
    throw new SearchError(
      '来源在查询期间发生变化，请刷新',
      'The source changed during the search. Refresh the list.',
    );
  current.warning ||= warningsFor(links)[0];
  if (itemEvents) {
    const matched = new Set(itemEvents);
    if (entry.hint)
      current.warning ||= () =>
        t(
          '仅按编号前缀列出声音，可能含历史版本事件。请核对原名后再导出。',
          'These matches use only the ID prefix and may include older events. Check the original names before exporting.',
        );
    attachEvents(
      current,
      links.events.filter((e) => matched.has(e.name)),
      positions,
    );
    current.tracks = current.tracks.filter((t) => t.events?.length);
  } else attachEvents(current, links.events, positions);
  if (entry.group === 'item' && equipment && equipment.stamp === stamp) describeItems(current, equipment);
  if (current.numbers.length > 1) {
    const claims = skinClaims(current.skins, current.numbers);
    for (const e of current.events) {
      if (e.skins) e.skins = e.skins.filter((n) => claims.has(n));
      e.skinUse = skinUse(claims, e.skins);
    }
  }
  if (!current.events.some((e) => e.tracks.length)) current.view = 'media';
  if (![current.tracks, current.lobbyTracks].some((rows) => rows.some((t) => t.type === current.type)))
    current.type = 'ALL';
}

async function readLinks(
  current: SourceModel,
  catalog: SearchCatalog,
  media: Directory,
  { onMedia, onStage }: ReadOptions,
) {
  const { entry, signal, scope } = current;
  const positions = indexPositions(current.tracks);
  if (entry.group === 'item' && (catalog.equipment?.stamp !== media.stamp || !entry.events)) {
    try {
      onStage('items');
      await loadItems(current, catalog);
    } catch (error) {
      if (signal.aborted) return;
      if (error instanceof ServiceDisconnected) throw error;
      current.failed = true;
      current.warning = warningFor(error);
    }
  }
  if (signal.aborted) return;
  const itemEvents = entry.events ? catalog.entries.find((e) => e.id === entry.id)?.events : undefined;
  if (entry.events && (!itemEvents || catalog.equipment?.stamp !== media.stamp)) {
    throw new SearchError(
      '当前来源无法确认此装备，请重新选择',
      'Could not verify this item in the current source. Choose it again.',
    );
  }
  if (!entry.events && current.view === 'media' && current.tracks.length) onMedia();
  if (!media.events && !has('relations')) {
    current.view = 'media';
    current.warning ||= () =>
      t('未取得事件关系，已保留媒体目录。', 'Event links were unavailable. Showing media.');
    return;
  }
  if (!media.events) onStage('events');
  const links: Relations = media.events
    ? { stamp: media.stamp, events: media.events }
    : await operations.relations(scope, signal);
  if (!signal.aborted) attachLinks(current, links, positions, itemEvents, catalog.equipment);
}

// 先显示可用媒体，再补充事件。切换对象后，不把旧响应交给新的目录或视图。
export async function readSource(current: SourceModel, catalog: SearchCatalog, options: ReadOptions) {
  const { entry, signal, scope, selection, classic } = current;
  const { number, mediaId, delay, onStage, onDetails, reload } = options;
  let { provided } = options;
  const { source } = catalog;
  const key = cacheKey(current, source, number, mediaId);
  if (reload) resetLobby(source);
  const cached = key && !reload && !provided && recentSources.get(key);
  if (delay && !cached && !provided) {
    await new Promise((resolve) => setTimeout(resolve, 55));
    if (signal.aborted) return;
  }
  let lobbyReady: Promise<void> | undefined;
  let lobbyPending = false;
  function startLobby() {
    lobbyPending = true;
    lobbyReady = loadLobby(current, source).finally(() => {
      lobbyPending = false;
    });
  }
  try {
    if (entry.unavailable) {
      current.view = 'media';
      current.warning = () =>
        t(
          '当前游戏目录没有这个对象，请在左侧重新选择。',
          'This entry is unavailable in the current game folder. Choose another on the left.',
        );
      return;
    }
    if (selection?.size === 2) {
      startLobby();
      onStage('media');
      await readFamily(current, classic, source.label);
      return;
    }
    if (scope.champion && options.known) {
      // 同英雄先按已知名单展示目标。可变目录仍会按该皮肤请求详情，在使用音频前核实范围。
      selectSkins(current, options.known, number);
      onDetails();
    }
    if (cached && key) {
      onStage('media');
      provided = await probeCatalog(current, cached);
      if (signal.aborted) return;
      if (!provided) {
        Object.assign(current, cached, { hideShared: cached.ordinary && cached.tracks.some((t) => !t.ordinary) });
        for (const t of current.tracks) if (t.info && 'error' in t.info && t.info.error) delete t.info;
        if (!current.events.some((e) => e.tracks.length)) current.view = 'media';
        onDetails();
        onStage('lobby');
        await loadLobby(current, source);
        return;
      }
      if (!source.manifest && cached.stamp !== provided.directory.stamp) activateSkinSession(current, true);
    }
    if (key) recentSources.delete(key);
    if (provided && !sameScope(scope, provided.scope)) {
      throw new SearchError('目录来源已变化，请重新选择。', 'The source changed. Choose the entry again.');
    }
    if (scope.champion) {
      // 同一清单和配音内的英雄资料不随皮肤改变；本机可变目录和新签发的目录仍逐次核实。
      const known = source.manifest && !provided && !reload ? options.known : undefined;
      if (!known) {
        onStage('details');
        const info = await operations.details(provided?.scope ?? scope, signal);
        if (signal.aborted) return;
        selectSkins(current, info, number);
        onDetails();
      }
      if (provided && (provided.scope.skin_ids ?? []).join() !== current.numbers.join())
        throw new SearchError('目录皮肤已变化，请重新选择。', 'The selected skins changed. Choose again.');
      startLobby();
    }
    if (!provided) onStage('media');
    watchSharing(current, options.onSharing);
    const media =
      provided?.directory ?? (await operations.media({ ...scope, with_events: wantsEvents(current) }, signal));
    if (signal.aborted) return;
    current.stamp = media.stamp;
    setTracks(current, media, source.label, options);
    if (lobbyPending) onStage('lobby');
    await lobbyReady;
    if (!signal.aborted) await readLinks(current, catalog, media, options);
  } catch (err) {
    if (signal.aborted) return;
    if (err instanceof ServiceDisconnected) current.interrupted = true;
    else {
      current.failed = true;
      current.warning = warningFor(err);
    }
    if (entry.events) current.tracks = [];
    if (current.tracks.length) current.view = 'media';
  } finally {
    if (lobbyPending && !signal.aborted) onStage('lobby');
    await lobbyReady;
    if (!signal.aborted) {
      current.busy = false;
      rememberSource(key, current);
    }
  }
}
