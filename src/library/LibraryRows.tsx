import { settings } from '../settings/preferences';
import { has, capabilities } from '../shared/runtime';
import { Icon } from '../shared/Icon';
import { memo, useLayoutEffect, useRef, type MouseEvent } from 'react';
import { errorWithId } from '../shared/http';
import { formatNumber, t as text, uiLocale } from '../shared/i18n';
import { localizedName, useGameNames } from '../shared/game-names';
import { label } from '../shared/labels';
import { sourceLabel, trackContext, trackEvent, trackName, trackOwner } from '../shared/track-labels';
import { ExportButton } from '../tasks/ExportButton';
import { revealChange, type SoundHighlight } from '../shared/interaction';
import { followPlayback } from '../player/player';
import { versionLabel } from '../settings/preferences';
import type { Row, Track } from '../shared/track-types';

export type Menu = (
  event: MouseEvent<HTMLDivElement>,
  row: Row,
  checked: boolean,
  toggle: (checked?: boolean) => void,
) => void;

type RowActions = {
  play: (row: Row, play: boolean) => void;
  toggle: (t: Track) => void;
  check: (row: Row, checked: boolean) => void;
  menu: Menu;
};

export type Table = {
  rows: Row[];
  selected: Set<string>;
  starred: Set<string>;
  selectedTotal: number;
  selectedHere: number;
  enabled: number;
  current?: string;
  playing: boolean;
  recent: boolean;
  loading: boolean;
  selecting: boolean;
  message: string;
  count: string;
  page: number;
  pages: number;
  empty: 'missing' | 'filtered' | 'starred' | 'library' | 'error';
  directory: string;
  reveal?: { index: number; highlight?: SoundHighlight };
  actions: RowActions & {
    reset: () => void;
    clear: () => void;
    selectPage: (checked: boolean) => void;
    selectResults: () => void;
    refresh: () => void;
    deliver: () => void;
    turnPage: (delta: number) => void;
  };
};

function rowLabels(t: Track) {
  const skins = t.scope.skin_ids;
  const owner =
    trackOwner(t) ||
    localizedName({ name: t.object || '', localized: t.localized }) ||
    t.scope.champion ||
    text('未知对象', 'Unknown source');
  const separator = text('、', ', ');
  const skinLabel =
    skins && skins.length > 4
      ? skins.slice(0, 3).join(separator) +
        text(' 等 ' + skins.length + ' 款', ' and ' + (skins.length - 3) + ' more')
      : skins?.join(separator);
  const mode = t.mode && label(t.mode);
  const source = [owner, mode && !owner.includes(mode) && mode, skins && skins.length > 1 && skinLabel]
    .filter(Boolean)
    .join(' · ');
  const event = trackEvent(t) || t.preferred || label('unlinked_events');
  const original = !t.event || t.preferred === t.event ? t.category : t.preferred;
  const title = trackName(t);
  const caption =
    title === label(t.type) || title === event
      ? ''
      : title.startsWith(event + ' · ')
        ? title.slice(event.length + 3)
        : title;
  const name =
    t.lobby && caption && source.endsWith(' · ' + event) ? caption : [event, caption].filter(Boolean).join(' · ');
  const includesId = name === String(t.id) || name.endsWith(' · ' + t.id);
  const description = [source, name, includesId ? undefined : String(t.id)].filter(Boolean).join(' · ');
  return { source, name, original, description };
}

type Item = {
  row: Row;
  checked: boolean;
  favorite: boolean;
  current: boolean;
  playing: boolean;
  recent: boolean;
  version: string;
  dateLocale: string;
  nameRevision: number;
  actions: RowActions;
};

const LibraryRow = memo(function LibraryRow({
  row,
  checked,
  favorite,
  current,
  playing,
  recent,
  version,
  dateLocale,
  actions,
}: Item) {
  const ref = useRef<HTMLDivElement>(null);
  const { t, index } = row;
  const { source, name, original, description } = rowLabels(t);
  const issue = t.issue_detail ? errorWithId(t.issue_detail) : t.issue;
  const action = favorite ? text('取消收藏', 'Remove from favorites') : text('加入收藏', 'Add to favorites');
  useLayoutEffect(() => {
    if (current) return followPlayback(ref.current!, t.key);
  }, [current, t.key]);
  return (
    <div
      className={current ? 'favorite-row current' : 'favorite-row'}
      ref={ref}
      onContextMenu={(event) => {
        if (!t.issue) actions.menu(event, row, checked, (next = !checked) => actions.check(row, next));
      }}
    >
      <input
        type="checkbox"
        hidden={!capabilities.delivery.multiple}
        data-choose={index}
        aria-label={text('勾选 ', 'Select ') + description}
        aria-description={issue}
        checked={checked}
        disabled={!!t.issue}
        onChange={(e) => actions.check(row, e.target.checked)}
      />
      <button
        className="favorite-play"
        data-play={index}
        aria-label={(playing ? text('暂停 ', 'Pause ') : text('试听 ', 'Play ')) + description}
        aria-description={issue}
        title={issue}
        disabled={!!t.issue}
        onClick={() => actions.play(row, true)}
      >
        <span aria-hidden="true" className="favorite-icon">
          <Icon name={playing ? 'pause' : 'play'} size={14} />
        </span>
        <span className="saved-sound">
          <span className="event-kind">{label(t.type) || text('音频', 'Audio')}</span>
          <small>ID {t.id}</small>
        </span>
        <span className="saved-event">
          <b title={name}>{name}</b>
          {original && <small title={original}>{original}</small>}
        </span>
        <span className="saved-source" title={t.context ? trackContext(t) : source}>
          {source}
          <small>{t.version ? sourceLabel(version) : version}</small>
          {recent && (
            <small>
              {t.saved_at
                ? new Date(t.saved_at).toLocaleString(dateLocale, { hour12: false })
                : text('旧记录 · 时间未知', 'Older record · Time unknown')}
            </small>
          )}
          {!t.scope.library && <small>{text('尚未入库', 'Not saved to library')}</small>}
        </span>
      </button>
      <button
        hidden={!has('favorites')}
        data-forget={index}
        aria-pressed={favorite}
        data-tip={action}
        aria-label={action + ' ' + description}
        onClick={() => actions.toggle(t)}
      >
        <Icon name="heart" filled={favorite} />
      </button>
    </div>
  );
});

function Empty({ empty, actions }: Table) {
  if (empty === 'error') return null;
  if (empty === 'starred')
    return (
      <p className="empty">
        {text(
          '点声音列表或播放器上的爱心，收藏想留用的声音。',
          'Click the heart on a track or in the player to add it to your favorites.',
        )}
      </p>
    );
  if (empty === 'library')
    return (
      <div className="empty">
        <b>{text('这里还没有保存的声音', 'Your library is empty')}</b>
        <p>
          {has('retainWem') && settings.save_visible && settings.save_preview
            ? text(
                '浏览时加载成功的游戏音频会保存在这里。',
                'Game audio loaded successfully as you browse is saved here.',
              )
            : text(
                '收藏或导出后，可以在这里找回原件。',
                'The original audio appears here when you favorite or export a track.',
              )}
          {has('batch') && (
            <>
              <br />
              {text(
                '想保留整套声音，在批量处理的“导出类型”中选择“仅保存到媒体库”。',
                'To keep a whole set, select “Save to library only” in Batch.',
              )}
            </>
          )}
        </p>
      </div>
    );
  return (
    <p className="empty">
      {empty === 'missing'
        ? text('当前范围尚未保存这个对象的声音', 'No audio saved for this entry in the selected scope.')
        : text('没有匹配的声音', 'No matching tracks.')}{' '}
      <button className="btn btn-sec btn-xs" data-reset="" onClick={actions.reset}>
        {text('清除筛选', 'Clear filters')}
      </button>
    </p>
  );
}

function SelectionTools({
  actions,
  enabled,
  selectedHere,
  selectedTotal,
  loading,
  selecting,
  pages,
  count,
}: Table) {
  const all = useRef<HTMLInputElement>(null);
  const checked = !!selectedHere && selectedHere === enabled;
  const hidden = selectedTotal - selectedHere;
  const acrossPages = capabilities.delivery.multiple && capabilities.selection === 'session' && pages > 1;
  const pageCount = pages > 1 && !loading ? formatNumber(enabled) : '';
  useLayoutEffect(() => {
    all.current!.indeterminate = selectedHere > 0 && !checked;
  }, [selectedHere, checked]);
  return (
    <div className="favorite-tools line">
      <label className="line" hidden={!capabilities.delivery.multiple}>
        <input
          id="favorite-all"
          type="checkbox"
          ref={all}
          disabled={loading || !enabled}
          checked={checked}
          onChange={(e) => actions.selectPage(e.target.checked)}
        />
        <span id="library-all-label">
          {pages <= 1
            ? text('全选结果', 'Select all')
            : pageCount
              ? text(`全选本页 ${pageCount} 条`, `Select page (${pageCount})`)
              : text('全选本页', 'Select page')}
        </span>
      </label>
      <span id="favorite-count" className="muted" role="status">
        {loading ? (
          <span className="loading-label">
            <Icon name="spinner" size={13} />
            {count}
          </span>
        ) : acrossPages ? null : (
          count
        )}
        {acrossPages && (
          <button
            id="library-select-all"
            className="btn btn-ghost btn-xs"
            disabled={selecting || loading}
            aria-busy={selecting || undefined}
            onClick={actions.selectResults}
          >
            <span aria-hidden={selecting}>
              {loading
                ? text('选择全部结果', 'Select all results')
                : text(`选择全部结果（${count}）`, `Select all ${count}`)}
            </span>
            {selecting && (
              <span className="loading-label">
                <Icon name="spinner" size={13} />
                {text('正在选择', 'Selecting')}
              </span>
            )}
          </button>
        )}
      </span>
      <span
        id="favorite-selected"
        className="muted"
        aria-live="polite"
        title={hidden ? formatNumber(hidden) + text(' 条未在本页显示', ' selected elsewhere') : ''}
      >
        {selectedTotal
          ? text('已选 ' + formatNumber(selectedTotal) + ' 条', formatNumber(selectedTotal) + ' selected')
          : ''}
      </span>
      <button
        hidden={!capabilities.delivery.multiple}
        id="favorite-clear"
        className="btn btn-ghost btn-xs"
        disabled={!selectedTotal}
        onClick={actions.clear}
      >
        {text('清空选择', 'Clear selection')}
      </button>
      <button id="library-refresh" className="btn btn-ghost btn-xs" onClick={actions.refresh}>
        {text('刷新', 'Refresh')}
      </button>
      <ExportButton
        hidden={!capabilities.delivery.multiple}
        id="favorite-export"
        className="btn btn-primary btn-sm"
        count={selectedTotal}
        onClick={actions.deliver}
      >
        {text('导出所选…', 'Export selected…')}
      </ExportButton>
    </div>
  );
}

export function LibraryRows(props: Table) {
  const {
    rows,
    selected,
    starred,
    current,
    playing,
    recent,
    loading,
    message,
    page,
    pages,
    actions,
    directory,
    reveal,
  } = props;
  const list = useRef<HTMLDivElement>(null);
  const dateLocale = uiLocale();
  const nameRevision = useGameNames();
  useLayoutEffect(() => {
    revealChange(list.current);
  }, [directory]);
  useLayoutEffect(() => {
    if (!reveal) return;
    if (reveal.index < 0) list.current!.scrollTop = 0;
    else {
      const row = list.current!.children[reveal.index];
      if (!row) return;
      row.scrollIntoView({ block: 'nearest' });
      return reveal.highlight?.(row);
    }
  }, [reveal]);
  return (
    <>
      <div id="library-warning" className="warning" role="status" hidden={!message}>
        {message}
      </div>
      <SelectionTools {...props} />
      <div id="favorite-list" ref={list} aria-busy={loading || undefined}>
        {rows.map((row) => {
          const { t } = row;
          return (
            <LibraryRow
              key={t.key}
              row={row}
              current={current === t.key}
              playing={current === t.key && playing}
              actions={actions}
              recent={recent}
              version={versionLabel(t.version || (t.context ? trackContext(t) : '')) || t.scope.locale || ''}
              dateLocale={dateLocale}
              nameRevision={nameRevision}
              checked={selected.has(t.key)}
              favorite={starred.has(t.key)}
            />
          );
        })}
        {!rows.length && !loading && <Empty {...props} />}
        {!rows.length && loading && <div className="library-skeleton" aria-hidden="true" />}
      </div>
      <div
        id="library-pagination"
        className="line"
        hidden={!capabilities.delivery.multiple || capabilities.selection !== 'session' || pages <= 1}
      >
        <button
          id="library-prev"
          className="btn btn-sec btn-xs"
          disabled={loading || page === 0}
          onClick={() => actions.turnPage(-1)}
        >
          {text('上一页', 'Previous')}
        </button>
        <span id="library-page" className="muted">
          {text('第 ', 'Page ')}
          {formatNumber(page + 1)} / {formatNumber(pages)}
          {text(' 页', '')}
        </span>
        <button
          id="library-next"
          className="btn btn-sec btn-xs"
          disabled={loading || page + 1 >= pages}
          onClick={() => actions.turnPage(1)}
        >
          {text('下一页', 'Next')}
        </button>
      </div>
    </>
  );
}
