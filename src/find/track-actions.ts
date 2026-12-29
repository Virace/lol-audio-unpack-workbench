import { $, toast } from '../shared/common';
import { t as tr } from '../shared/i18n';
import { eventLabel } from './catalog';
import { searchMode } from '../shared/navigation';
import { capabilities, has, listingSignal } from '../shared/runtime';
import { renderCover } from './Cover';
import { openTrackMenu } from './TrackMenu';
import { renderDetails, renderActions } from './Inspector';
import { trackTitle, exportTrack } from './find-rows';
import {
  isFavorite,
  toggleFavorite,
  favoriteRows,
  favoriteSelection,
  favoriteSelectionCount,
} from '../library/favorites';
import { mountPlayer, stop, type PlaybackState } from '../player/player';
import type { Track, Row, SelectionItem } from '../shared/track-types';
import type { Search } from './search-session';
import { showSelectionLimit } from './SelectionLimit';
import { SoundSelection } from './sound-selection';
import type { watchParameters } from './parameters';
import type { ExportFormat } from '../delivery/formats';
import type { settings } from '../settings/preferences';

export type TrackActionContext = {
  settings: typeof settings;
  deliver(items: SelectionItem[], format: ExportFormat, picked?: boolean, favorites?: boolean): void;
  quickExport(items: SelectionItem[]): void;
  allowed(count: number): boolean;
  blocked(): boolean;
};

type View = {
  ctx: TrackActionContext;
  model?: Search;
  label: string;
  selected?: Row;
  favoriteFocus?: Row;
  favoriteParameters?: ReturnType<typeof watchParameters>;
  rows: Row[];
  audio?: PlaybackState;
};

// 两个来源共用右栏、导出入口和上下文菜单，异步菜单操作须在执行时重查当前列表。
export function trackActions(
  view: () => View,
  selectionChanged: () => void,
  select: (row: Row, play: boolean) => void,
  selectFavorite: (row: Row, play: boolean) => void,
  toggleReview: () => void,
  changeSkin: (skin: number) => void,
  onAudio: (state: PlaybackState) => void,
) {
  const cart = new SoundSelection(favoriteTrack, selectionChanged, showSelectionLimit);
  const chosen = cart.chosen;
  function favoriteTrack(row: Pick<Row, 't' | 'e'>): Track {
    const { model, label } = view();
    const { t, e } = row;
    if (t.preferred || t.version) return t;
    const event = e || t.events?.[0];
    const declaration = event && 'tracks' in event ? (event as NonNullable<Row['e']>) : undefined;
    const localized = t.localized && { ...t.localized };
    if (declaration && localized) {
      for (const lang of ['zh', 'en'] as const) {
        const data = localized[lang];
        if (data) localized[lang] = { ...data, event: eventLabel(declaration, 'zh', lang) };
      }
    }
    return {
      ...t,
      // 收藏保留旧记录的默认说明和稳定标签。换语言只改标题呈现，不重写选择快照。
      title: trackTitle(row, e ? e.tracks.indexOf(t) : 0, 'favorite'),
      version: label,
      object:
        t.object ||
        (model?.classic && t.scope.champion === model.classic.id ? model.classic.name : model?.entry.name),
      preferred: event?.name,
      group: event?.group,
      tag: event?.tag,
      category: event?.category,
      detail: event?.detail,
      event: declaration ? eventLabel(declaration, 'zh', 'audio') : event?.label,
      localized,
    };
  }

  function deliver(tracks: SelectionItem[], picked = false, library = false) {
    const { ctx } = view();
    const { targets, formats, multiple } = capabilities.delivery;
    if (!tracks.length || !formats.length || (!multiple && tracks.length > 1)) return;
    const format =
      (targets.includes('task') || has('browserPreferences')) && formats.includes(ctx.settings.format)
        ? ctx.settings.format
        : formats[0];
    ctx.deliver(tracks, format, picked, library);
  }
  const deliverFavorites = (tracks: SelectionItem[]) => deliver(tracks, true, true);

  function inspect() {
    const current = view();
    const { model, selected, favoriteFocus, favoriteParameters } = current;
    const row = favoriteFocus ?? selected;
    const track = row?.t;
    renderExport();
    renderCover(favoriteFocus ? undefined : model, selected?.t, changeSkin);
    renderDetails(
      row,
      !favoriteFocus && !!model?.mixed,
      !!favoriteFocus || (!row && searchMode === 'favorites'),
      !!model?.busy,
    );
    if (!track || !row) {
      stop();
      return;
    }
    if (favoriteFocus) favoriteParameters?.select(track);
    else if (searchMode === 'find') model?.parameters.select(track);
    mountPlayer($('player'), favoriteFocus ? track : favoriteTrack(row), onAudio, toast);
  }

  function renderExport() {
    const { model, selected, favoriteFocus, rows } = view();
    const library = searchMode === 'favorites';
    if (!library && (!model || (model.busy && !model.empty))) return renderActions();
    const count = library ? favoriteSelectionCount() : chosen.size;
    const row = library ? favoriteFocus : favoriteFocus || (model?.review && !count) ? undefined : selected;
    renderActions({
      library,
      index: row?.index,
      total: library ? favoriteRows.length : rows.length,
      count,
      track: row?.t,
      review: !library && !!model?.review,
      onReview: toggleReview,
      onExport() {
        if (library !== (searchMode === 'favorites')) return;
        if (!library && (!model || model.signal.aborted || model !== view().model)) return;
        if (library) {
          const items = favoriteSelection();
          deliverFavorites(items.length ? items : favoriteFocus ? [favoriteFocus.t] : []);
        } else if (chosen.size) deliver([...chosen.values()], true);
        else if (!favoriteFocus && selected) exportOne(selected);
      },
    });
  }

  function exportOne(row: Row) {
    deliver([exportTrack(row)]);
  }

  function openMenu(
    event: React.MouseEvent<HTMLElement>,
    row: Row,
    checked: boolean,
    toggleChecked?: (checked: boolean) => void,
  ) {
    const { ctx, selected, audio } = view();
    event.preventDefault();
    const library = toggleChecked !== undefined;
    const target = event.currentTarget;
    const signal = listingSignal();
    const index = row.index;
    const { t, e } = row;
    const current =
      audio?.key === t.key || (!library && selected?.index === row.index && audio?.key === selected.t.key);
    // 虚拟行和库内分页都可能复用同一行号。操作时仍须指向打开菜单的那一条。
    const guarded = (action: () => void) => () => {
      if (signal.aborted || !target.isConnected || (library ? favoriteRows : view().rows)[index] !== row) return;
      action();
    };
    // 同一位置可挂多个事件。菜单标为“已选”时，即使只勾了一条也不能改用右键行的事件。
    const selection = () => (library ? favoriteSelection() : [...chosen.values()]);
    const tracks = checked ? selection() : [library ? t : exportTrack(row)];
    openTrackMenu({
      x: event.clientX,
      y: event.clientY,
      target,
      id: t.id,
      lobby: !!t.lobby,
      canExport: ctx.allowed(1),
      singleSave: ctx.blocked(),
      names: e ? [e.name] : t.preferred ? [t.preferred] : [...new Set(t.events?.map((ev) => ev.name))],
      checked,
      favorite: has('favorites') && isFavorite(t),
      playable: !t.issue,
      playing: current && !!audio?.playing,
      loading: current && !!audio?.loading,
      play: guarded(() => (library ? selectFavorite : select)(row, true)),
      choose: guarded(() => {
        if (capabilities.delivery.multiple) library ? toggleChecked(!checked) : cart.update([row]);
      }),
      collect: guarded(() => {
        if (has('favorites')) toggleFavorite(library ? t : favoriteTrack(row));
      }),
      quickCount: tracks.length,
      quickFormat: ctx.settings.format,
      quickExport: guarded(() => {
        if (ctx.blocked() || !ctx.allowed(tracks.length) || !tracks.length) return;
        const current = checked ? selection() : tracks;
        if (current.length !== tracks.length || current.some((track, i) => track !== tracks[i]))
          return toast(tr('勾选已变化，请重新选择', 'The selection changed. Select the sounds again.'));
        ctx.quickExport(tracks);
      }),
      deliver: guarded(() => (library ? deliverFavorites([t]) : exportOne(row))),
    });
  }

  return { cart, chosen, favoriteTrack, deliverFavorites, inspect, renderExport, openMenu };
}
