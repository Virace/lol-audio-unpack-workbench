import { memo, useLayoutEffect, useRef } from 'react';
import { Icon } from '../shared/Icon';
import { t as tr, useLanguage } from '../shared/i18n';
import { label } from '../shared/labels';
import type { SoundHighlight } from '../shared/interaction';
import type { Row, Track } from '../shared/track-types';
import { errorWithId } from '../shared/http';
import { followPlayback } from '../player/player';
import { playControl, usePreviewActivity } from '../player/preview-activity';
import { basename, size } from './catalog';
import { choice } from './sound-selection';
import { TrackDuration } from './AudioInfo';
import { SoundType } from './SoundType';
import { skinLabels } from './skin-use';
import { Locked } from '../shared/Locked';
import { capabilities, has } from '../shared/runtime';

export type SoundView = {
  review: boolean;
  selected?: Row;
  playing?: string;
  chosen: ReadonlySet<string>;
  multi: boolean;
  hideBase: boolean;
  parameters: { observe: (node: HTMLElement, track: Track) => void; unobserve: (node: HTMLElement) => void };
  label: (row: Row, index: number) => string;
  isFavorite: (track: Track) => boolean;
  onChoose: (row: Row) => void;
  onFavorite: (row: Row) => void;
  onPlay: (row: Row) => void;
  onMenu: (event: React.MouseEvent<HTMLElement>, row: Row, checked: boolean) => void;
};

type SoundProps = {
  row: Row;
  offset: number;
  view: SoundView;
  highlight?: SoundHighlight;
  showType: boolean;
  groupedLobby: boolean;
};

export const SoundRow = memo(function SoundRow({
  row,
  offset,
  view,
  highlight,
  showType,
  groupedLobby,
}: SoundProps) {
  useLanguage();
  const ref = useRef<HTMLDivElement>(null);
  const { t, index } = row,
    { parameters } = view;
  useLayoutEffect(() => {
    const el = ref.current!;
    parameters.observe(el, t);
    return () => parameters.unobserve(el);
  }, [parameters, t, row]);
  const active = view.selected?.index === index;
  useLayoutEffect(() => {
    if (active) return highlight?.(ref.current!);
  }, [active, highlight]);
  const activeKey = active ? view.selected?.t.key : undefined;
  const playing = active && view.playing === activeKey;
  const activity = usePreviewActivity(activeKey);
  const action = playControl(activity ?? (playing ? 'playing' : 'idle'), true);
  useLayoutEffect(() => {
    if (activeKey) return followPlayback(ref.current!, activeKey);
  }, [activeKey]);
  // 搜索和共享过滤都会改变可见行号，声音序号始终来自事件原始关联。
  const ordinal = row.e ? row.e.tracks.indexOf(t) : offset;
  const title = view.label(row, ordinal);
  const liked = has('favorites') && view.isFavorite(t);
  const checked = view.chosen.has(choice(t));
  const numbered = row.e && !t.lobby;
  const caption = numbered ? label(t.type || 'sound') + ' ' + String(ordinal + 1).padStart(2, '0') : title;
  const usage = view.multi && !t.lobby ? skinLabels(t.skinUse) : undefined;
  const shared = !usage?.suffix && (t.inherited || t.ordinary || (t.base && view.hideBase));
  const info = [
    t.lobby && !groupedLobby ? tr('大厅', 'Lobby') : '',
    t.fragment ? tr('预加载片段', 'Preloaded clip') : '',
    t.multiple && !t.lobby ? basename(t.source) : '',
    t.mode ? label(t.mode) : shared ? tr('共用', 'Shared') : '',
  ]
    .filter(Boolean)
    .join(' · ');
  return (
    <div
      ref={ref}
      data-sound={index}
      data-lobby={t.lobby}
      onClick={() => {
        if (!t.issue) view.onPlay(row);
      }}
      onContextMenu={(event) => view.onMenu(event, row, checked)}
      className={[
        'sound-row',
        active ? 'selected' : '',
        playing ? 'playing' : '',
        t.issue ? 'missing-row' : '',
      ].join(' ')}
    >
      {!has('setup') && !capabilities.delivery.multiple && (
        <Locked className="row-select" compact icon="square" label={tr('多选音频', 'Select multiple sounds')} />
      )}
      {capabilities.delivery.multiple && (
        <input
          type="checkbox"
          aria-label={(view.review ? tr('移除 ', 'Remove ') : tr('勾选 ', 'Select ')) + title}
          checked={checked}
          disabled={!!t.issue}
          onClick={(event) => event.stopPropagation()}
          onChange={() => view.onChoose(row)}
        />
      )}
      <button
        className="play-btn"
        aria-label={action.label + ' ' + title}
        data-tip={activity && action.label}
        disabled={!!t.issue}
      >
        <Icon name={action.icon} size={14} />
      </button>
      {has('favorites') && (
        <button
          className="quick-favorite"
          data-action="favorite"
          onClick={(event) => {
            event.stopPropagation();
            view.onFavorite(row);
          }}
          aria-pressed={liked}
          disabled={!!t.issue}
          aria-label={
            liked
              ? tr('取消收藏 ' + title, 'Remove ' + title + ' from favorites')
              : tr('收藏 ' + title, 'Add ' + title + ' to favorites')
          }
          data-tip={liked ? tr('取消收藏', 'Remove from favorites') : tr('加入收藏', 'Add to favorites')}
        >
          <Icon name="heart" size={16} filled={liked} />
        </button>
      )}
      <b title={title} data-audio={showType && numbered ? t.type : undefined}>
        {showType && !numbered && <SoundType kind={t.type} inline />}
        {caption}
      </b>
      <small
        className="row-source"
        data-usage={usage && 'skin'}
        title={[usage?.detail, info].filter(Boolean).join(' · ')}
      >
        {usage && <span className="skin-credit">{usage.short}</span>}
        {usage?.suffix && <span className="shared-skins">{usage.suffix}</span>}
        {info && (
          <span>
            {usage && ' · '}
            {info}
          </span>
        )}
      </small>
      <small className="media-number">
        {t.lobby ? tr('英雄 ', 'Champion ') : ''}
        {t.id}
      </small>
      {t.issue ? (
        <span className="error">{(t.issue_detail && errorWithId(t.issue_detail)) || t.issue}</span>
      ) : (
        <TrackDuration track={t} />
      )}
      {view.review ? (
        <button
          className="btn btn-ghost btn-xs"
          data-action="remove-choice"
          disabled={!!t.issue}
          onClick={(event) => {
            event.stopPropagation();
            view.onChoose(row);
          }}
          aria-label={tr('从清单移除 ' + title, 'Remove ' + title + ' from selection')}
        >
          {tr('移除', 'Remove')}
        </button>
      ) : (
        <small className="file-size">
          {size(t.bytes)} · {t.source.split('.').at(-1)?.toUpperCase()}
        </small>
      )}
    </div>
  );
});
