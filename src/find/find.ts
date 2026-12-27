import { onReconnect } from '../shared/http';
import { capabilities, has, invalidateListing, lifetime } from '../shared/runtime';
import { cancelRead } from '../shared/read-progress';
import { t } from '../shared/i18n';
import { renderRoster, type CatalogEntry } from './FindRoster';
import { defaultChampion, isLargeCdnMap, type Section } from './roster-model';
import type { FreshCatalog } from './source-cache';
import { activateSkinSession, loadSkinSharing } from '../skins/skin-session';
import { rosterName } from '../shared/roster';
import { nameOf } from '../skins/skin-model';
import { mode, searchMode } from '../shared/navigation';
import { renderHeader } from './FindHeader';
import { trackActions, type TrackActionContext } from './track-actions';
import { confirmMapLoad, rememberMapLoad, startTransition } from './SearchTransition';
import {
  prepareSearch,
  checkSource,
  openSkins,
  type Choice,
  type LoadReason,
  type Review,
  type Search,
} from './search-session';
import { renderSelectionBar } from './SelectionBar';
import { filterResults, type Selection } from './filter-results';
import { searchCatalog, scopeFor, readSource, clearSources } from './find-source';
import { renderEmptyRoster, renderPendingResults, renderResults, reveal } from './Results';
import { $, toast } from '../shared/common';
import { championEntries, checkClassics, needsCheck, type ClassicWarning } from '../shared/classic-champions';
import { available, choice, selectionGroups, syncFamilyChoices } from './sound-selection';
import { flattenGroups, retainFocus, trackTitle } from './find-rows';
import { bindNavigation } from './playback-navigation';
import { watchParameters } from './parameters';
import { revealChange } from '../shared/interaction';
import { type PlaybackState, stop, toggle, refreshFavorite } from '../player/player';
import {
  openFavorites,
  isFavorite,
  toggleFavorite,
  favoriteRows,
  highlightFavorite,
  revealFavorite,
  refreshLibrary,
} from '../library/favorites';

import type { Source } from './find-source';
import type { Row, Group } from '../shared/track-types';
import type { Entry } from '../library/library-query';
import type { settings } from '../settings/preferences';

export type FindContext = TrackActionContext & {
  source: Source | null;
  save(changes: Partial<typeof settings>): void;
  refresh(group: 'delivery'): void;
  openGameSource(): void;
  openLibrarySource(): void;
};

type Parameters = ReturnType<typeof watchParameters>;
let ctx: FindContext;
let catalog: ReturnType<typeof searchCatalog>;
let recent: CatalogEntry[] = [];
let model: Search | undefined;
let browsing: Section | undefined;
let classicList: AbortController | undefined;
let classicNotice: ClassicWarning | undefined;
let selected: Row | undefined;
let rows: Row[] = [];
let list: Group[] = [];
let audio: PlaybackState | undefined;
let controller: AbortController;
let favoriteFocus: Row | undefined;
let favoriteParameters: Parameters | undefined;
let showHints = false;
let rosterQuery = '',
  revealEntry = 0;
const focused = () => (searchMode === 'find' ? selected : favoriteFocus);
const entryScope = (entry: CatalogEntry) => scopeFor(entry, catalog.source);

const { cart, chosen, favoriteTrack, deliverFavorites, inspect, renderExport, openMenu } = trackActions(
  () => ({ ctx, model, label: catalog?.source.label, selected, favoriteFocus, favoriteParameters, rows, audio }),
  selectionChanged,
  select,
  selectFavorite,
  toggleReview,
  (skin) => {
    if (!model) return;
    const alias = model.scope.champion;
    if (alias && !model.signal.aborted && !model.review && !model.mixed)
      void enter(model.entry, model.selection ? new Map([[alias, [skin]]]) : [skin], 'skin');
  },
  onAudio,
);

// 新的授权请求可以取消，旧目录只有在确实离开时才释放。批量页换源也要停止后台检索。
function leaveListing(reason: 'source' | 'selection' | 'user' = 'selection') {
  stopClassicList();
  invalidateListing();
  if (controller) cancelRead(controller, reason);
  controller = new AbortController();
  if (capabilities.selection === 'listing') cart.reset();
  favoriteParameters = favoriteFocus = selected = undefined;
  rows = [];
  list = [];
  stop(false, reason);
  audio = undefined;
  return controller.signal;
}

export function suspendFind() {
  clearSources();
  cart.reset();
  leaveListing('source');
  model = undefined;
  renderRoster();
  renderHeader();
  renderSelectionBar();
  renderEmptyRoster();
  inspect();
}

export function mountFind(context: FindContext, target: Entry | null = null) {
  ctx = context;
  if (has('library'))
    openFavorites(
      selectFavorite,
      () => {
        refreshFavorite();
        if (searchMode === 'find') drawResults();
        if (favoriteFocus) {
          const key = favoriteFocus.t.key;
          favoriteFocus = { ...favoriteFocus, index: favoriteRows.findIndex((row) => row.t.key === key) };
        }
        renderExport();
      },
      deliverFavorites,
      () => ctx.refresh('delivery'),
      openMenu,
    );
  if (!ctx.source) return suspendFind();
  clearSources();
  cart.reset();
  catalog = searchCatalog(ctx.source);
  showHints = false;
  recent = [];
  resumeGame(target, true);
}

export function gameEntry(): Entry | null {
  if (!model?.entry || catalog.source !== ctx.source) return null;
  const entry = model.entry.group === 'item' ? catalog.entries.find((e) => e.id === 'map:0') : model.entry;
  if (!entry || (entry.group !== 'champion' && entry.group !== 'map')) return null;
  // 大厅原件属于英雄。切到媒体库时套用当前皮肤会把刚收藏的大厅语音排除。
  const lobby = selected?.t.lobby && selected.t.scope.champion === entry.id;
  return { ...entry, group: entry.group, numbers: lobby ? [] : model.numbers };
}

function waitForEntry(reason: 'source' | 'selection' | 'user') {
  leaveListing(reason);
  model = undefined;
  activateSkinSession();
  roster();
  renderHeader();
  renderSelectionBar();
  renderEmptyRoster(catalog.entries);
  inspect();
}

function requestLoad(entry: CatalogEntry, load: () => void) {
  if (!isLargeCdnMap(catalog.source, entry)) return load();
  const { signal } = controller;
  confirmMapLoad(entry, () => {
    if (!signal.aborted && !lifetime.aborted) load();
  });
}

export function resumeGame(target: Entry | null, initial = false) {
  rosterQuery = '';
  browsing = undefined;
  revealEntry++;
  const { entries } = catalog;
  const previous = initial ? undefined : model;
  const id = target?.id?.toLowerCase().replace(/^map-/, 'map:');
  const match = id && entries.find((e) => e.id.toLowerCase() === id);
  const entry =
    match ||
    (id && target ? { ...target, unavailable: true } : previous?.entry) ||
    (initial && catalog.source.manifest && defaultChampion(entries));
  if (!entry) {
    // 目录来源或没有普通英雄的清单仍等用户选择，不自动读取地图或装备。
    return waitForEntry(initial ? 'source' : 'selection');
  }
  const numbers = target?.numbers?.length ? target.numbers : undefined;
  if (
    entry !== previous?.entry ||
    previous.signal.aborted ||
    previous.busy ||
    previous.interrupted ||
    (numbers && numbers.join() !== previous.numbers.join())
  ) {
    const previousChoice =
      entry === previous?.entry ? previous.selection || previous.requested || previous.numbers : undefined;
    // 从媒体库返回且旧列表已失效时，取消确认后仍能在新来源中选择对象。
    if ((initial || previous?.signal.aborted) && isLargeCdnMap(catalog.source, entry)) {
      browsing = 'map';
      waitForEntry(initial ? 'source' : 'selection');
    }
    requestLoad(entry, () => void enter(entry, numbers || previousChoice, initial ? 'source' : 'entry'));
  } else {
    const filters = { q: '', group: '', tag: '', raw: '', subject: '', division: '', type: 'ALL' };
    const filtered =
      previous.review ||
      (Object.keys(filters) as (keyof typeof filters)[]).some((key) => previous[key] !== filters[key]);
    Object.assign(previous, filters, { review: undefined });
    roster();
    if (filtered) refresh();
    else drawResults();
  }
}

function canReuse(entry: CatalogEntry, mediaId: string) {
  return entry === model?.entry && !model.interrupted && !model.warning && !favoriteFocus && !mediaId;
}

function chooseEntry(entry: CatalogEntry, reveal = false, skin?: number, mediaId = '') {
  stopClassicList();
  if (reveal || rosterQuery) revealEntry++;
  browsing = undefined;
  rosterQuery = '';
  if (entry.group === 'item' && !entry.events) showHints = false;
  if (canReuse(entry, mediaId)) {
    if (model?.review) toggleReview();
    if (model) void discoverHero(model);
    roster();
  } else void enter(entry, skin, 'entry', mediaId);
}

function chooseFromRoster(entry: CatalogEntry, reveal = false, skin?: number, mediaId = '') {
  // 切换分类和取消确认时保留手机目录。只有选定具体对象才收起目录并清空搜索。
  function choose() {
    document.querySelector<HTMLDialogElement>('#roster-dialog[open]')?.close();
    chooseEntry(entry, reveal, skin, mediaId);
  }
  if (canReuse(entry, mediaId)) choose();
  else requestLoad(entry, choose);
}

function stopClassicList() {
  classicList?.abort();
  classicList = classicNotice = undefined;
}

// 保留已加载的装备和普通条目的对象身份，换数组使分类与排序缓存失效。
function refreshClassics() {
  const entries = championEntries(catalog.source);
  if (entries === catalog.source.entries) return;
  const known = new Set(catalog.entries.map((e) => e.id));
  const added = entries.filter((e) => !known.has(e.id));
  if (added.length) catalog.entries = [...catalog.entries, ...added];
  if (
    model &&
    !model.signal.aborted &&
    !model.classic &&
    has('family') &&
    has('multiSkin') &&
    model.entry.group === 'champion'
  ) {
    const { id } = model.entry;
    const classic = entries.find((e) => e.prime_alias === id);
    if (classic) {
      model.classic = classic;
      activateSkinSession(model, false, true);
      if (!model.review) header(model, model.busy);
    }
  }
}

async function discoverHero(current: Search) {
  const { entry, signal } = current;
  if (entry.group !== 'champion' || entry.special || entry.unavailable || current.classic || signal.aborted)
    return;
  if (current.discovery) return current.discovery;
  const { source } = catalog;
  if (needsCheck(source, entry.id)) {
    current.discovery = checkClassics(source, signal, entry.id).then((warning) => {
      current.discovery = undefined;
      if (signal.aborted || lifetime.aborted) return;
      if (warning) toast(warning());
      refreshClassics();
      roster();
    });
    return current.discovery;
  }
  refreshClassics();
}

function roster() {
  renderRoster({
    ...catalog,
    entry: model?.entry,
    browsing,
    classicNotice,
    recent,
    showRecent: ctx.settings.recent,
    showHints,
    query: rosterQuery,
    reveal: revealEntry,
    entryScope,
    onChoose: chooseFromRoster,
    onBrowse(category) {
      stopClassicList();
      // 切换分类本身不等于选择了第一行。装备目录随「全部装备事件」取得。
      const items = category === 'item' && catalog.entries.find((e) => e.id === 'items');
      if (items && (!catalog.equipment || model?.entry.group !== 'item')) return chooseEntry(items);
      browsing = category;
      rosterQuery = '';
      if (category === 'classic' && needsCheck(catalog.source)) {
        classicList = new AbortController();
        const { signal } = classicList;
        classicNotice = () => t('正在核对经典模式…', 'Checking Classic mode…');
        void checkClassics(catalog.source, signal).then((warning) => {
          if (signal.aborted || lifetime.aborted) return;
          classicNotice = warning;
          refreshClassics();
          if (!warning && !catalog.entries.some((e) => e.special)) {
            browsing = 'champion';
            toast(t('此来源没有经典模式条目。', 'This source has no Classic entries.'));
          }
          roster();
        });
      }
      roster();
    },
    onQuery(text) {
      rosterQuery = text;
      roster();
    },
    onHints(hints) {
      showHints = hints;
      roster();
    },
  });
}

function recentEntries() {
  if (!model) return;
  const { entry } = model;
  if (!ctx.settings.recent) recent = [];
  else if (!entry.unavailable)
    recent = [
      entry,
      ...recent.filter((e) => e.id !== entry.id && catalog.entries.some((t) => e.id === t.id)),
    ].slice(0, 4);
  roster();
}

async function enter(
  entry: CatalogEntry,
  number?: Choice,
  reason: LoadReason = 'entry',
  mediaId = '',
  provided?: FreshCatalog,
) {
  if (lifetime.aborted) return;
  const initial = reason === 'source' || !model;
  const reloading = reason === 'reload';
  const keep = reloading || reason === 'skin';
  const signal = leaveListing(reason === 'source' ? 'source' : 'selection');
  const prepared = prepareSearch(catalog, signal, entry, number, keep ? model : undefined, mediaId, reloading);
  const { current } = prepared;
  const immutable = !!catalog.source.manifest;
  activateSkinSession(current, !immutable && reloading && provided?.directory.stamp !== model?.stamp, immutable);
  model = current;
  const transition = startTransition(current, catalog.source, () => {
    if (signal.aborted || model !== current) return;
    browsing ??= 'map';
    waitForEntry('user');
  });
  if (entry.events) showHints = !!entry.hint;
  roster();
  document.querySelector<HTMLElement>('#find .mid-hero-hd')!.hidden = false;
  renderPendingResults();
  renderSelection();
  let described = false;
  function showTarget() {
    if (signal.aborted) return;
    described = true;
    header(current, true);
    if (searchMode === 'find') inspect();
  }
  function present() {
    if (signal.aborted) return;
    recentEntries();
    transition.present(refresh);
    // 仅计当前地图交出的可用声音。复核勾选时的列表可能来自其他对象。
    if (mode === 'find' && !current.review && current.available.length && isLargeCdnMap(catalog.source, entry))
      rememberMapLoad();
  }
  const reading = readSource(current, catalog, {
    number: prepared.number,
    mediaId,
    delay: !initial && !keep,
    known: prepared.known,
    provided,
    reload: reloading,
    hideBase: ctx.settings.hide_base,
    onStage: transition.onStage,
    onDetails: showTarget,
    onMedia: present,
    onSharing() {
      if (signal.aborted || !current.empty || current.review) return;
      // 核对结果晚于列表时只更新标识。用户已主动选择隐藏共享时才重新筛选。
      if (current.hideShared) return refresh({ offset: scrollPosition() });
      header(current);
      drawResults();
      renderSelection();
    },
  });
  // 切换已知款式时 onDetails 可同步给出目标，避免先清空旧图再请求；未知目标仍立即显示名称。
  if (!described) showTarget();
  if (reason === 'entry') void discoverHero(current);
  await reading;
  if (signal.aborted) return;
  if (current.interrupted && !current.tracks.length) {
    onReconnect(signal, () => {
      if (searchMode === 'find' && !current.review) void enter(entry, number, 'reload', mediaId);
    });
  }
  // 关联信息稍后到达时，保持已在浏览的媒体列表、滚动位置和播放控件。
  if (current.empty && current.view === 'media' && list.length && !current.q && !current.warning) {
    if (!current.review) header(current);
    renderSelection();
    if (searchMode === 'find') inspect();
  } else present();
}

function applyFilter(next: Partial<Selection & { view: string }>) {
  if (!model || model.signal.aborted) return;
  if (next.group === 'music' || next.tag === 'music' || next.type === 'MUS') {
    next = { type: 'MUS', group: '', tag: '', raw: '', subject: '' };
  }
  Object.assign(model, next);
  if (next.hideShared !== undefined && !model.ordinary && !model.inherited && !model.numbers.includes(0)) {
    ctx.save({ hide_base: next.hideShared });
  }
  refresh();
}

function header(model: Search, pending = false) {
  const { entry, skins, classic, selection, mixed, busy } = model;
  const results = filterResults(pending ? { ...model, tracks: [], events: [], lobbyTracks: [] } : model);
  if (!pending) Object.assign(model, results.selection);
  renderHeader({
    filters: results.props,
    abilities: model.abilities,
    ability_names: model.ability_names,
    entry,
    skins,
    classic,
    selection,
    mixed: !!mixed,
    busy,
    pending,
    onSkins: async () => {
      await discoverHero(model);
      if (!model.signal.aborted && !lifetime.aborted && searchMode === 'find' && !$('find').hidden)
        openSkins(model, catalog, enter);
    },
    onApply: applyFilter,
    onQuery: changeQuery,
    onView(view) {
      if (model.view !== view) applyFilter({ view });
    },
  });
  return results.selected;
}

function refresh({ restore, offset = 0 }: { restore?: Review; offset?: number } = {}) {
  const m = model;
  if (!m || m.signal.aborted) return;
  const before = m.filters;
  const previous = selected;
  const review = !!m.review;
  document.querySelector<HTMLElement>('#find .mid-hero-hd')!.hidden = review;
  let groups: Omit<Group, 'start'>[];
  if (review) {
    groups = selectionGroups(chosen);
  } else {
    if (m.mixed) syncFamilyChoices(m.tracks, chosen);
    groups = m.busy && m.view === 'events' ? [] : header(m);
  }
  const result = flattenGroups(m, groups);
  list = result.list;
  rows = result.rows;
  const target = restore && !restore.changed ? restore.selected : previous;
  const keep = !favoriteFocus && (restore?.changed || audio?.playing || audio?.loading || audio?.progress);
  selected = retainFocus(rows, target, !!keep);
  m.available = result.available;
  m.summary = result.summary;
  m.empty = result.empty;
  m.offset = offset;
  renderSelection();
  m.parameters.reset();
  drawResults();
  m.filters = JSON.stringify([
    m.view,
    m.type,
    m.group,
    m.tag,
    m.subject,
    m.raw,
    m.division,
    m.hideShared,
    m.showEmpty,
    review,
    m.showFragments,
  ]);
  if (before && before !== m.filters) {
    revealChange($('results'));
    revealChange(document.getElementById('filters'));
  }
  if (searchMode === 'find') {
    if (!review && !restore && selected && previous?.t === selected.t && previous.e === selected.e) {
      renderExport();
      m.parameters.select(selected.t);
    } else inspect();
  }
}

function drawResults() {
  if (!model?.empty || model.signal.aborted) return;
  const { signal } = model;
  renderResults(
    {
      list,
      rows,
      offset: model.offset,
      review: !!model.review,
      selected,
      chosen: new Set(chosen.keys()),
      playing: audio?.playing && !favoriteFocus ? audio.key : undefined,
      multi: !model.review && (!!model.mixed || model.numbers.length > 1),
      hideBase: !model.review && !!model.hasBase,
      dense: ctx.settings.dense,
      parameters: model.parameters,
      label: trackTitle,
      isFavorite,
      onPlay: (row) => select(row, true),
      onChoose: (row) => {
        if (capabilities.delivery.multiple && !signal.aborted) cart.update([row]);
      },
      onGroup: (tracks, e) => {
        if (capabilities.delivery.multiple && !signal.aborted) cart.update(tracks.map((t) => ({ t, e })));
      },
      onFavorite: (row) => {
        if (has('favorites') && !signal.aborted) toggleFavorite(favoriteTrack(row));
      },
      onMenu: openMenu,
      onReveal: () => {
        if (!model || signal.aborted) return;
        model.hideShared = false;
        refresh();
      },
    },
    model.empty,
  );
}

window.addEventListener('density', drawResults, { signal: lifetime });
window.addEventListener(
  'resume-find',
  () => {
    if (!catalog || catalog.source !== ctx.source || championEntries(catalog.source) === catalog.source.entries)
      return;
    refreshClassics();
    roster();
  },
  { signal: lifetime },
);
lifetime.addEventListener(
  'abort',
  () => {
    if (controller) cancelRead(controller, 'closed');
    cart.reset();
    clearSources();
  },
  { once: true },
);

function onAudio(state: PlaybackState) {
  const changed = audio?.playing !== state.playing || state.key !== audio?.key;
  audio = state;
  if (focused()?.t.key !== state.key) return;
  if (model?.review && !favoriteFocus && state.playing && model.review.selected?.t.key !== state.key) {
    model.review.changed = true;
  }
  if (changed) {
    if (has('library')) highlightFavorite(state.key, state.playing);
    drawResults();
  }
  if (favoriteFocus) favoriteParameters?.played(state);
  else model?.parameters.played(state);
}

export function showFavorites(open: boolean, switching: boolean) {
  if (!has('library')) return;
  $('favorites').hidden = !open;
  $('find').classList.toggle('show-favorites', open);
  if (switching && controller) {
    if (open) {
      model?.parameters.select(null);
      if (capabilities.selection === 'listing') leaveListing();
    } else {
      favoriteParameters?.reset();
      favoriteFocus = undefined;
      if (model?.signal.aborted && ctx.source) resumeGame(null);
    }
    inspect();
  }
  const loaded = refreshLibrary(open && switching);
  if (open) highlightFavorite(focused()?.t.key, audio?.playing);
  renderExport();
  return loaded;
}

function selectFavorite(row: Row, play: boolean) {
  model?.parameters.select(null);
  favoriteFocus = row;
  favoriteParameters ??= watchParameters(controller.signal);
  inspect();
  revealFavorite(row.index);
  if (play) toggle();
}

function select(row: Row, play: boolean) {
  if (!model || model.signal.aborted || !row || row.t.issue || rows[row.index] !== row) return;
  if (model.review) model.review.changed = true;
  if (play && selected === row && audio?.key === row.t.key) {
    reveal(row.index);
    return toggle();
  }
  if (play && selected?.index === row.index && selected.t.key !== row.t.key && audio?.key === selected.t.key) {
    return toggle();
  }
  selected = row;
  drawResults();
  reveal(row.index);
  inspect();
  if (play) toggle();
}

bindNavigation({
  current: focused,
  libraryRow: () => favoriteFocus,
  rows: () => rows,
  playing: () => !!audio?.playing,
  scope: () => model?.scope,
  reviewing: () => !!model?.review,
  chosen,
  select,
  selectFavorite,
  openLibrary: () => ctx.openLibrarySource(),
  openGame: () => ctx.openGameSource(),
  review: toggleReview,
  reset(event) {
    if (!model) return;
    Object.assign(model, {
      q: '',
      group: '',
      tag: '',
      subject: '',
      type: 'ALL',
      division: '',
      raw: '',
      hideShared: false,
      showFragments: true,
    });
    model.view = event ? 'events' : 'media';
    refresh();
  },
});

function renderSelection() {
  const m = model;
  if (!m || m.signal.aborted) return;
  const { available: pool, review, scope, stamp, signal } = m;
  const count = pool.filter(({ t }) => chosen.has(choice(t))).length;
  const changed =
    stamp &&
    [...chosen.values()].some(
      (t) =>
        t.scope.client === scope.client &&
        t.scope.source_ref === scope.source_ref &&
        t.scope.locale === scope.locale &&
        t.scope.champion === scope.champion &&
        t.scope.map === scope.map &&
        // 会话中的大厅、不同皮肤和重新打开的目录各有凭据。提交时由后端核验原目录和位置。
        (capabilities.selection === 'session' && scope.source_ref
          ? t.scope.source_stamp !== scope.source_stamp
          : t.stamp !== stamp),
    );
  const { warning: sourceWarning, lobbyWarning } = m;
  const target = () => {
    const skin = m.numbers.length === 1 && m.skins.find((s) => s.skin === m.numbers[0]);
    return skin && skin.skin ? nameOf(skin) : rosterName(m.entry);
  };
  const warning = () =>
    [
      !review && (m.failed || m.reloadWarning) && target(),
      !review && m.reloadWarning?.(),
      !review && sourceWarning?.(),
      !review && lobbyWarning?.(),
      changed &&
        t(
          '部分已选声音的来源已变化，请在清单中移除并重新勾选。',
          'Some selected sources changed. Remove those sounds from the list and select them again.',
        ),
    ]
      .filter(Boolean)
      .join(' · ');
  renderSelectionBar({
    parameters: m.parameters,
    sharing: !review && (!m.busy || pool.length > 0) && !m.sharing ? m.sharingReview : undefined,
    onRetrySharing() {
      if (!signal.aborted) void loadSkinSharing(m, true).catch(() => {});
    },
    signal,
    retry: !review && (m.failed || !!lobbyWarning || !!m.reloadWarning),
    warning,
    summary: m.summary,
    available: pool.length,
    count,
    total: chosen.size,
    review: !!review,
    busy: m.busy,
    checking: !!m.checking,
    canUndo: cart.canUndo,
    onAll: (checked) => {
      if (capabilities.delivery.multiple && !signal.aborted) cart.update(pool, checked);
    },
    onReview: toggleReview,
    onUndo: () => cart.undo(),
    onClear: () => cart.clear(),
    onReload: () => requestLoad(m.entry, () => checkSource(m, enter, renderSelection)),
  });
}

const scrollPosition = () => $('results').querySelector('.sound-scroll')?.scrollTop || 0;

function selectionChanged() {
  if (!model || model.signal.aborted) return;
  if (model.review) return refresh({ offset: scrollPosition() });
  if (model.mixed) {
    syncFamilyChoices(model.tracks, chosen);
    model.available = available(rows);
  }
  renderSelection();
  renderExport();
  drawResults();
}

// 清单只替换中栏，查找范围、筛选和已有播放流都留在原处。
function toggleReview() {
  if (!model || model.signal.aborted || !capabilities.delivery.multiple) return;
  const restore = model.review;
  model.review = restore ? undefined : { selected, offset: scrollPosition() };
  refresh({ restore, offset: restore?.offset });
}

function changeQuery(query: string) {
  if (!model || model.signal.aborted) return;
  model.q = query;
  const term = model.q.trim();
  if (
    /^id[:：]/i.test(term) ||
    (/^\d+$/.test(term) && model.tracks.some((t) => String(t.id) === term && !t.events?.length))
  )
    model.view = 'media';
  refresh();
}

window.addEventListener(
  'preferences',
  () => {
    if (focused()?.t) inspect();
    if (!model && ctx?.source && catalog?.source === ctx.source) roster();
    if (!model?.empty || model.signal.aborted) return;
    recentEntries();
    const value =
      model.ordinary || model.inherited
        ? model.hideShared
        : Boolean(ctx.settings.hide_base && !model.numbers.includes(0) && model.hasBase);
    if (value !== model.hideShared) {
      model.hideShared = value;
      refresh();
    }
  },
  { signal: lifetime },
);
