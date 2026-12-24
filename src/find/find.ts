import { onReconnect } from '../shared/http';
import { capabilities, has, invalidateListing, lifetime } from '../shared/runtime';
import { t } from '../shared/i18n';
import { renderRoster, type CatalogEntry } from './FindRoster';
import { searchMode } from '../shared/navigation';
import { renderHeader } from './FindHeader';
import { trackActions, type TrackActionContext } from './track-actions';
import { startTransition } from './SearchTransition';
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
import { renderResults, reveal } from './Results';
import { $ } from '../shared/common';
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
let model: Search;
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
    const alias = model.scope.champion;
    if (alias && !model.signal.aborted && !model.review && !model.mixed)
      void enter(model.entry, model.selection ? new Map([[alias, [skin]]]) : [skin], 'skin');
  },
  onAudio,
);

// 新的授权请求可以取消，旧目录只有在确实离开时才释放。批量页换源也要停止后台检索。
function leaveListing(keepPanel = false) {
  invalidateListing();
  controller?.abort();
  controller = new AbortController();
  if (capabilities.selection === 'listing') cart.reset();
  favoriteParameters = favoriteFocus = selected = undefined;
  rows = [];
  list = [];
  stop(keepPanel);
  audio = undefined;
  return controller.signal;
}

export function suspendFind() {
  clearSources();
  cart.reset();
  leaveListing();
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

export function resumeGame(target: Entry | null, initial = false) {
  rosterQuery = '';
  revealEntry++;
  const { entries } = catalog;
  const previous = initial ? null : model?.entry;
  const id = target?.id?.toLowerCase().replace(/^map-/, 'map:');
  const match = id && entries.find((e) => e.id.toLowerCase() === id);
  const entry =
    match ||
    (id && target ? { ...target, unavailable: true } : previous) ||
    entries.find((e) => e.id.toLowerCase() === 'yasuo') ||
    entries[0];
  const numbers = target?.numbers?.length ? target.numbers : undefined;
  if (
    entry !== previous ||
    model.signal.aborted ||
    model.busy ||
    model.interrupted ||
    (numbers && numbers.join() !== model.numbers.join())
  ) {
    const previousChoice =
      entry === previous && model.signal.aborted ? model.selection || model.numbers : undefined;
    enter(entry, numbers || previousChoice, initial ? 'source' : 'entry');
  } else {
    const filters = { q: '', group: '', tag: '', raw: '', subject: '', division: '', type: 'ALL' };
    const filtered =
      model.review ||
      (Object.keys(filters) as (keyof typeof filters)[]).some((key) => model[key] !== filters[key]);
    Object.assign(model, filters, { review: undefined });
    roster();
    if (filtered) refresh();
    else drawResults();
  }
}

function chooseEntry(entry: CatalogEntry, reveal = false, skin?: number, mediaId = '') {
  if (reveal || rosterQuery) revealEntry++;
  rosterQuery = '';
  if (entry.group === 'item' && !entry.events) showHints = false;
  if (entry === model.entry && !model.interrupted && !model.warning && !favoriteFocus && !mediaId) {
    if (model.review) toggleReview();
    roster();
  } else enter(entry, skin, 'entry', mediaId);
}

function roster() {
  renderRoster({
    ...catalog,
    entry: model.entry,
    recent,
    showRecent: ctx.settings.recent,
    showHints,
    query: rosterQuery,
    reveal: revealEntry,
    entryScope,
    onChoose: chooseEntry,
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
  const { entry } = model;
  if (!ctx.settings.recent) recent = [];
  else if (!entry.unavailable)
    recent = [
      entry,
      ...recent.filter((e) => e.id !== entry.id && catalog.entries.some((t) => e.id === t.id)),
    ].slice(0, 4);
  roster();
}

async function enter(entry: CatalogEntry, number?: Choice, reason: LoadReason = 'entry', mediaId = '') {
  if (lifetime.aborted) return;
  const initial = reason === 'source' || !$('results').childElementCount;
  const reloading = reason === 'reload';
  const keep = reloading || reason === 'skin';
  const signal = leaveListing(true);
  const prepared = prepareSearch(catalog, signal, entry, number, keep ? model : undefined, mediaId, reloading);
  const { current, previousSharing } = prepared;
  model = current;
  const transition = startTransition(current, catalog.source, initial);
  if (entry.events) showHints = !!entry.hint;
  roster();
  // 新来源已确认，旧列表、勾选和导出目标应同时消失，不等待首批音频读完。
  if (reason === 'source') {
    if (current.busy && current.view === 'events') header();
    refresh();
  }
  function present() {
    if (signal.aborted) return;
    recentEntries();
    refresh();
    transition.finish();
  }
  await readSource(current, catalog, {
    number: prepared.number,
    mediaId,
    delay: !initial && !keep,
    previousSharing,
    hideBase: ctx.settings.hide_base,
    onStage: transition.onStage,
    onMedia: present,
  });
  if (signal.aborted) return;
  if (current.interrupted && !current.tracks.length) {
    onReconnect(signal, () => {
      if (searchMode === 'find' && !current.review) void enter(entry, number, 'reload', mediaId);
    });
  }
  // 关联信息稍后到达时，保持已在浏览的媒体列表、滚动位置和播放控件。
  if (current.empty && current.view === 'media' && list.length && !current.q && !current.warning) {
    if (!current.review) header();
    renderSelection();
    if (searchMode === 'find') inspect();
  } else present();
}

function applyFilter(next: Partial<Selection & { view: string }>) {
  if (model.signal.aborted) return;
  if (next.group === 'music' || next.tag === 'music' || next.type === 'MUS') {
    next = { type: 'MUS', group: '', tag: '', raw: '', subject: '' };
  }
  Object.assign(model, next);
  if (next.hideShared !== undefined && !model.ordinary && !model.inherited && !model.numbers.includes(0)) {
    ctx.save({ hide_base: next.hideShared });
  }
  refresh();
}

function header() {
  const { entry, skins, classic, selection, mixed, busy } = model;
  const results = filterResults(model);
  Object.assign(model, results.selection);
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
    onSkins: () => openSkins(model, catalog, enter),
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
  const before = m.filters;
  const previous = selected;
  const review = !!m.review;
  document.querySelector<HTMLElement>('#find .mid-hero-hd')!.hidden = review;
  let groups: Omit<Group, 'start'>[];
  if (review) {
    groups = selectionGroups(chosen);
  } else {
    if (m.mixed) syncFamilyChoices(m.tracks, chosen);
    groups = m.busy && m.view === 'events' ? [] : header();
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
      model.parameters.select(selected.t);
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
      multi: !model.review && model.numbers.length > 1,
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
        model.hideShared = false;
        refresh();
      },
    },
    model.empty,
  );
}

window.addEventListener('density', drawResults, { signal: lifetime });
lifetime.addEventListener(
  'abort',
  () => {
    controller?.abort();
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
  else model.parameters.played(state);
}

export function showFavorites(open: boolean, switching: boolean) {
  if (!has('library')) return;
  $('favorites').hidden = !open;
  $('find').classList.toggle('show-favorites', open);
  if (switching && controller) {
    if (open) {
      model?.parameters.select(null);
      if (capabilities.selection === 'listing') leaveListing();
      $('inspector').inert = false;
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
  if (!row || row.t.issue || rows[row.index] !== row) return;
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
  scope: () => model.scope,
  reviewing: () => !!model.review,
  chosen,
  select,
  selectFavorite,
  openLibrary: () => ctx.openLibrarySource(),
  openGame: () => ctx.openGameSource(),
  review: toggleReview,
  reset(event) {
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
  const { available: pool, review, scope, stamp, signal } = model;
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
  const { warning: sourceWarning, lobbyWarning } = model;
  const warning = () =>
    [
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
    warning,
    summary: model.summary,
    available: pool.length,
    count,
    total: chosen.size,
    review: !!review,
    busy: model.busy,
    checking: !!model.checking,
    canUndo: cart.canUndo,
    onAll: (checked) => {
      if (capabilities.delivery.multiple && !signal.aborted) cart.update(pool, checked);
    },
    onReview: toggleReview,
    onUndo: () => cart.undo(),
    onClear: () => cart.clear(),
    onReload: () => checkSource(model, enter, renderSelection),
  });
}

const scrollPosition = () => $('results').querySelector('.sound-scroll')?.scrollTop || 0;

function selectionChanged() {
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
  if (!capabilities.delivery.multiple) return;
  const restore = model.review;
  model.review = restore ? undefined : { selected, offset: scrollPosition() };
  refresh({ restore, offset: restore?.offset });
}

function changeQuery(query: string) {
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
