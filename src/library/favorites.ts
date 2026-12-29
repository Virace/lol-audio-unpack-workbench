import { operations } from '../shared/operations';
import { errorText, ServiceDisconnected, onReconnect } from '../shared/http';
import { formatNumber, t } from '../shared/i18n';
import { toast } from '../shared/common';
import { mode } from '../shared/navigation';
import type { SoundHighlight } from '../shared/interaction';
import { has, capabilities } from '../shared/runtime';
import type { Favorite } from '../../contract/v1';
import { savedTrack, Favorites, filterFavorites, type FavoriteGroup } from './favorite-store';
import { renderLibrary, storageUsage } from './LibraryBrowser';
import type { Menu, Table } from './LibraryRows';
import {
  checkedSelection,
  directoryQuery,
  editionKey,
  initialFilters,
  locationKey,
  pageQuery,
  type Directory,
  type Filters,
  type LibraryWarnings,
  type SavedSkins,
} from './library-query';
import type { Row, SelectionItem, Track } from '../shared/track-types';

// 播放器、右栏导出和媒体库共用这份查询状态，不从列表行号或控件值反推选择。
const favorites = new Favorites();
const chosen = new Map<string, SelectionItem>();
const pending = new Map<string, Promise<boolean>>();
export let favoriteRows: Row[] = [];

let filters = initialFilters();
let directory: Directory = { versions: [], targets: [] };
let directoryScope = '';
let groups: FavoriteGroup[] = [];
let available: SavedSkins = {};
let page = 0,
  pages = 0,
  total = 0;
let loading = false,
  failed = false;
let warnings: LibraryWarnings = { warnings: [] };
let loadError: unknown;
let request: AbortController | undefined, selectionRequest: AbortController | undefined;
let pageLoad: Promise<boolean> | undefined;
let searchDelay: number | undefined, refreshDelay: number | undefined;
let current: string | undefined,
  playing = false;
let focus = 0,
  sourceKey = 0,
  focusTarget = false;
let reveal: Table['reveal'];
let actions: Table['actions'];
let changed: (() => void) | undefined;
let storage: () => void;

const visible = () => mode === 'favorites' && has('library');

export function openFavorites(
  play: Table['actions']['play'],
  onChange: () => void,
  deliver: (tracks: SelectionItem[]) => void,
  openStorage: () => void,
  menu: Menu,
) {
  changed = onChange;
  storage = () => storageUsage(openStorage);
  actions = {
    play,
    menu,
    turnPage,
    selectPage,
    selectResults,
    toggle: toggleFavorite,
    reset: resetFilters,
    refresh: refreshProfile,
    check(row, checked) {
      if (favoriteRows[row.index] !== row || row.t.issue) return;
      selectRows([row], checked);
    },
    clear() {
      chosen.clear();
      selectRows([], false);
    },
    deliver() {
      if (chosen.size) deliver(favoriteSelection());
    },
  };
}

function emptyState(): Table['empty'] {
  if (failed) return 'error';
  const { section, version, locale, tag, group, kind, search, starred } = filters;
  if (section && !directory.targets.some((t) => t.id === section)) return 'missing';
  if (section || version || locale || tag || group || kind !== 'ALL' || search.trim()) return 'filtered';
  return starred ? 'starred' : 'library';
}

function render() {
  if (!visible() || !actions) return;
  const { starred, section, order, group, version, locale, recent } = filters;
  // 跨页全选可能包含整库。只处理当前页，旧收藏重复指向同一位置时按导出位置计数。
  const selected = new Set<string>(),
    marked = new Set<string>();
  const visibleKeys = new Set<string>();
  let selectedHere = 0;
  for (const { t } of favoriteRows) {
    const key = locationKey(t);
    if (!t.issue) {
      if (chosen.has(key)) {
        selected.add(t.key);
        if (!visibleKeys.has(key)) selectedHere++;
      }
      visibleKeys.add(key);
    }
    if (isFavorite(t)) marked.add(t.key);
  }
  renderLibrary(
    {
      ...directory,
      filters,
      groups,
      available,
      favoriteLocales: favorites.locales,
      favoriteCount: favorites.count,
      entry: directory.targets.find((t) => t.id === section)?.entry ?? null,
      focus,
      storage,
      choose: chooseTarget,
      update: updateFilters,
    },
    {
      actions,
      rows: favoriteRows,
      selected,
      starred: marked,
      selectedTotal: chosen.size,
      selectedHere,
      enabled: visibleKeys.size,
      directory: JSON.stringify([starred, section, order, group, version, locale, page]),
      recent: !starred && recent,
      current,
      playing,
      reveal,
      loading,
      selecting: !!selectionRequest,
      page,
      pages,
      loadError,
      warnings,
      empty: emptyState(),
      total: starred ? favoriteRows.length : total,
    },
    sourceKey,
  );
}

function publish(scroll = false) {
  if (focusTarget) focus++;
  focusTarget = false;
  if (scroll) reveal = { index: -1 };
  render();
  changed?.();
}

function showFavorites(scroll = false) {
  const result = filterFavorites(favorites.items, directory.versions, filters);
  filters = { ...filters, group: result.group };
  favoriteRows = result.rows;
  groups = result.groups;
  available = {};
  page = pages = total = 0;
  loading = failed = false;
  publish(scroll);
}

export function setFavorites(items: Favorite[]) {
  favorites.replace(items.map(savedTrack));
  if (filters.starred) showFavorites();
  else publish();
}

export async function archiveFavorites() {
  const { failed, saved } = await favorites.archiveLegacy();
  if (saved) refreshLibrary();
  if (failed)
    toast(
      t(
        formatNumber(failed) + ' 条旧收藏未能入库，已保留原记录。请检查客户端和存储位置。',
        'Could not save ' +
          formatNumber(failed) +
          (failed === 1 ? ' older favorite' : ' older favorites') +
          ' to the library. The original records are intact. Check your client and storage location.',
      ),
    );
}

export function isFavorite(track: Track) {
  return !!favorites.find(track);
}

export function toggleFavorite(track: Track) {
  if (!has('favorites')) return Promise.resolve(false);
  const original = favorites.find(track);
  const item = original ?? track;
  const task = pending.get(item.key);
  if (task) return task;
  const update = favorites
    .save(item, !original)
    .then(
      () => {
        if (filters.starred) {
          if (original) chosen.delete(locationKey(original));
          showFavorites();
        } else publish();
        return !original;
      },
      (error) => {
        toast(errorText(error, t('收藏更新失败 · ', 'Could not update favorites · ')));
        return isFavorite(track);
      },
    )
    .finally(() => pending.delete(item.key));
  pending.set(item.key, update);
  return update;
}

export function highlightFavorite(key?: string, active = false) {
  if (current === key && playing === active) return;
  current = key;
  playing = active;
  render();
}

// 主动定位才允许缩小检索。等待正在打开的库，按实际位置找回，不能沿用另一页的行号。
export async function locateFavorite(track: Track, highlight: SoundHighlight) {
  const loaded = pageLoad;
  if (loading && loaded && !(await loaded)) return;
  if (loaded !== pageLoad || !visible() || current !== track.key) return;
  const key = locationKey(track);
  const index = () => favoriteRows.findIndex((row) => locationKey(row.t) === key);
  if (index() < 0) {
    clearFilters();
    if (!filters.starred || !favorites.find(track)) {
      filters.starred = false;
      filters.search = String(track.id);
    }
    if (!(await refreshLibrary(true)) || current !== track.key || !visible()) return;
  }
  const row = index();
  if (row < 0) return toast(t('未在当前媒体库找到这条声音', 'This sound was not found in the current library.'));
  revealFavorite(row, highlight);
}

export function revealFavorite(index: number, highlight?: SoundHighlight) {
  if (index < 0) return;
  reveal = { index, highlight };
  render();
}

export function favoriteSelectionCount() {
  return chosen.size;
}

export function favoriteSelection() {
  return [...chosen.values()];
}

function cancelSelection() {
  selectionRequest?.abort();
  selectionRequest = undefined;
}

function selectRows(rows: Row[], checked: boolean) {
  cancelSelection();
  for (const { t } of rows) {
    if (t.issue) continue;
    const key = locationKey(t);
    if (checked) chosen.set(key, t);
    else chosen.delete(key);
  }
  publish();
}

function selectPage(checked: boolean) {
  selectRows(favoriteRows, checked);
}

async function selectResults() {
  if (
    !capabilities.delivery.multiple ||
    capabilities.selection !== 'session' ||
    selectionRequest ||
    loading ||
    filters.starred ||
    pages < 2
  )
    return;
  const controller = (selectionRequest = new AbortController());
  render();
  try {
    const result = await operations.library({ ...pageQuery(filters), selection: true }, controller.signal);
    if (controller.signal.aborted || !visible()) return;
    if (!('selection' in result)) throw new Error(t('媒体库没有返回选择。', 'Missing library selection.'));
    const all = checkedSelection(result, total, favoriteRows);
    for (const [key, track] of all) chosen.set(key, track);
    selectPage(true);
  } catch (error) {
    if (!controller.signal.aborted) toast(errorText(error));
  } finally {
    if (selectionRequest === controller) {
      selectionRequest = undefined;
      render();
    }
  }
}

function chooseTarget(id: string) {
  const starred = id === 'starred';
  focusTarget = true;
  updateFilters({
    starred,
    section: starred ? '' : id,
    group: '',
    tag: '',
    skins: [],
  });
}

function updateFilters(patch: Partial<Filters>) {
  filters = { ...filters, ...patch };
  page = 0;
  if (patch.search !== undefined && !filters.starred) {
    cancelRequests();
    loading = true;
    render();
    searchDelay = window.setTimeout(() => refreshLibrary(true), 220);
  } else refreshLibrary(true);
}

function clearFilters() {
  filters = { ...initialFilters(), recent: filters.recent, order: filters.order, starred: filters.starred };
  sourceKey++;
  page = 0;
}

// 每次进库回到完整目录。上次已在全部已保存时沿用列表位置，不把游戏的英雄或皮肤带进来。
export function prepareLibrary() {
  const { starred, section, version, locale, tag, group, kind, search, skins } = filters;
  if (
    starred ||
    section ||
    version ||
    locale ||
    tag ||
    group ||
    kind !== 'ALL' ||
    search ||
    skins.length ||
    page
  ) {
    clearFilters();
    filters.starred = false;
    favoriteRows = [];
    reveal = { index: -1 };
  }
  focusTarget = true;
}

function resetFilters() {
  clearFilters();
  refreshLibrary(true);
}

function cancelRequests() {
  clearTimeout(searchDelay);
  clearTimeout(refreshDelay);
  request?.abort();
  cancelSelection();
}

// 目录仅随来源、版本、语言改变。切回收藏时列表立即可用，按需刷新侧栏。
async function loadPage(scroll: boolean) {
  request = new AbortController();
  const { signal } = request;
  const { starred } = filters;
  const query = starred ? directoryQuery(filters) : pageQuery(filters);
  const scope = JSON.stringify(directoryQuery(filters));
  loadError = undefined;
  warnings = { warnings: [] };
  if (starred) {
    if (scope !== directoryScope) {
      directoryScope = '';
      directory = { ...directory, targets: [] };
    }
    showFavorites(scroll);
    if (scope === directoryScope) return true;
  } else {
    loading = true;
    render();
  }
  try {
    const result = await operations.library({ ...query, directory: true, page }, signal);
    if (signal.aborted) return false;
    if (!('tracks' in result)) throw new Error(t('媒体库没有返回当前页。', 'Missing library page.'));
    directory = { versions: result.versions, targets: result.targets };
    directoryScope = scope;
    warnings = { warnings: result.warnings, warning_details: result.warning_details };
    if (starred) showFavorites();
    else {
      page = result.page;
      pages = result.pages;
      total = result.total;
      available = Object.fromEntries(
        Object.entries(result.skins).map(([id, name]) => [
          id,
          { skin: Number(id), name, localized: result.skin_localized?.[id] },
        ]),
      );
      favoriteRows = result.tracks.map((t, index) => ({ t, index }));
      loading = failed = false;
      publish(scroll);
    }
    return true;
  } catch (error) {
    if (signal.aborted) return false;
    if (error instanceof ServiceDisconnected) onReconnect(signal, () => refreshLibrary(scroll));
    loadError = error;
    if (!starred) {
      loading = false;
      failed = true;
      pages = 0;
      available = {};
      favoriteRows = [];
    }
    publish();
    return false;
  }
}

export function refreshLibrary(scroll = false) {
  cancelRequests();
  pageLoad = visible() ? loadPage(scroll) : undefined;
  return pageLoad;
}

export async function turnPage(delta: number, autoPlay = false, wrap = false) {
  if (!visible() || filters.starred || loading || pages < 2) return false;
  const next = page + delta;
  if ((next < 0 || next >= pages) && !wrap) return false;
  page = (next + pages) % pages;
  if ((await refreshLibrary(true)) && autoPlay && visible()) {
    const row = favoriteRows.at(delta > 0 ? 0 : -1);
    if (row) actions.play(row, true);
  }
  return true;
}

async function refreshProfile() {
  if (!has('favorites')) return refreshLibrary();
  try {
    const profile = await operations.profile();
    directoryScope = '';
    setFavorites(profile.favorites);
    refreshLibrary();
  } catch (error) {
    toast(errorText(error));
  }
}

window.addEventListener('preferences', () => {
  directoryScope = '';
  const { version } = filters;
  if (!version || directory.versions.some((v) => editionKey(v) === version)) return;
  const selected = directory.versions.find((v) => v.id === version);
  filters = { ...filters, version: selected ? editionKey(selected) : '' };
  page = 0;
});

window.addEventListener('library-changed', () => {
  directoryScope = '';
  if (!visible() || filters.starred) return;
  clearTimeout(refreshDelay);
  refreshDelay = window.setTimeout(() => refreshLibrary(), 300);
});
