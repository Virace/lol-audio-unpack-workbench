import { useLayoutEffect, useMemo, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { useVirtualizer } from '@tanstack/react-virtual';
import { useReducedMotion } from 'motion/react';
import { Icon } from '../shared/Icon';
import { t as tr, useLanguage } from '../shared/i18n';
import { IndexMarks, SoundIndex, type SoundAnchor } from './SoundIndex';
import { SoundRow, type SoundView } from './SoundRow';
import { GroupHeading } from './GroupHeading';
import { groupKind, type SoundKind } from './SoundType';
import { revealChange, type SoundHighlight } from '../shared/interaction';
import { openPanel, useMobileFind } from './MobileFind';
import type { CatalogEntry } from './roster-model';

import type { Track, Row, Group, EventInfo } from '../shared/track-types';
import { animateDensity, measureLines } from './row-density';

type Props = SoundView & {
  list: Group[];
  rows: Row[];
  offset: number;
  dense: boolean;
  onGroup: (tracks: Track[], event?: EventInfo) => void;
  onReveal: () => void;
};
type Entry =
  | { head: Group; index: number; kind?: SoundKind }
  | { row: Row; offset: number; showType: boolean; groupedLobby: boolean };

function structure(groups: Group[], rows: Row[]) {
  const entries: Entry[] = [],
    anchors: SoundAnchor[] = [],
    positions: number[] = [];
  for (const [index, head] of groups.entries()) {
    const kind = head.section || head.heading ? groupKind(head.list) : undefined;
    if (head.section) {
      const { group, tag } = head.section;
      const last = anchors.at(-1);
      if (last?.group === group && last.tag === tag) last.count++;
      else anchors.push({ group, tag, at: entries.length, count: 1 });
    }
    if (head.section || head.heading) entries.push({ head, index, kind });
    head.list.forEach((_, offset) => {
      positions[head.start + offset] = entries.length;
      entries.push({
        row: rows[head.start + offset],
        offset,
        showType: !kind || kind === 'mixed',
        groupedLobby: head.section?.group === 'lobby',
      });
    });
  }
  return { entries, anchors, positions };
}

let scrollToRow: ((i: number, highlight?: SoundHighlight) => void) | undefined;
export function reveal(index: number, highlight?: SoundHighlight) {
  scrollToRow?.(index, highlight);
}
type Empty = { message: () => string; reveal: boolean };
function EmptyResults({ message, reveal, onReveal }: Empty & Pick<Props, 'onReveal'>) {
  useLanguage();
  return (
    <div className="empty">
      {message()}
      {reveal && (
        <div>
          <button className="btn btn-sec btn-sm" data-action="reveal" onClick={onReveal}>
            {tr('显示共享声音', 'Show shared audio')}
          </button>
        </div>
      )}
    </div>
  );
}

function Results(view: Props) {
  useLanguage();
  const { entries, anchors, positions } = useMemo(() => structure(view.list, view.rows), [view.list, view.rows]);
  const scroll = useRef<HTMLDivElement>(null);
  const [target, setTarget] = useState<{ row: Row; highlight: SoundHighlight }>();
  const [pinned, pin] = useState(false);
  const mobile = useMobileFind();
  const reduce = useReducedMotion();
  const density = useRef(view.dense);
  const virtual = useVirtualizer({
    count: entries.length,
    getScrollElement: () => scroll.current,
    // 切页时滚动区和可见行同时改变尺寸，避免在尺寸通知中同步重排列表。
    useAnimationFrameWithResizeObserver: true,
    overscan: 6,
    estimateSize: (i) => ('head' in entries[i] ? 38 : view.dense ? 37 : 46),
  });
  useLayoutEffect(() => {
    virtual.measure();
    virtual.scrollToOffset(view.offset);
    scrollToRow = (i, highlight) => {
      const position = positions[i];
      if (position == null) return;
      virtual.scrollToIndex(position, { align: 'auto' });
      if (highlight) setTarget({ row: view.rows[i], highlight });
    };
    return () => {
      scrollToRow = undefined;
    };
  }, [virtual, positions, view.rows, view.offset]);
  useLayoutEffect(() => {
    if (density.current === view.dense) return;
    density.current = view.dense;
    const box = scroll.current!;
    // 样式已经切换，末行可能溢出原有占位高度。以更新前的虚拟总高判断是否到底。
    const atEnd = box.scrollTop > 0 && virtual.getTotalSize() - box.clientHeight - box.scrollTop <= 1;
    const first = virtual.range?.startIndex;
    const before = !reduce && measureLines(box, virtual.getVirtualItems());
    virtual.measure();
    if (first == null) return;
    const align = () => {
      if (atEnd) virtual.scrollToIndex(entries.length - 1, { align: 'end' });
      else virtual.scrollToIndex(first, { align: 'start' });
    };
    align();
    let animations: Animation[] = [];
    const frame = requestAnimationFrame(() => {
      // 展开行高时，浏览器在新总高度提交前会把滚动位置限制在旧底部。
      if (atEnd) align();
      if (before) animations = animateDensity(box, before);
    });
    return () => {
      cancelAnimationFrame(frame);
      for (const animation of animations) animation.cancel();
    };
  }, [view.dense, virtual, entries, reduce]);
  const hasDirectory = anchors.length > 1;
  const dock = pinned && !mobile;
  const end = virtual.getTotalSize() - (virtual.scrollRect?.height ?? 0);
  const active =
    end > 0 && (virtual.scrollOffset ?? 0) >= end - 1
      ? anchors.length - 1
      : anchors.findLastIndex((a) => a.at <= (virtual.range?.startIndex ?? 0));
  return (
    <div className="result-layout">
      <div
        ref={scroll}
        className="sound-scroll"
        role="region"
        aria-label={tr('声音列表', 'Sound list')}
        tabIndex={-1}
      >
        <div className="virtual-space" style={{ height: virtual.getTotalSize() }}>
          {virtual.getVirtualItems().map((v) => {
            const entry = entries[v.index];
            const style = { transform: 'translateY(' + v.start + 'px)' };
            return (
              <div
                className="virtual-line"
                key={v.key}
                style={style}
                ref={virtual.measureElement}
                data-index={v.index}
              >
                {'row' in entry ? (
                  <SoundRow
                    {...entry}
                    view={view}
                    highlight={target?.row === entry.row ? target.highlight : undefined}
                  />
                ) : (
                  <GroupHeading {...entry} view={view} />
                )}
              </div>
            );
          })}
        </div>
        {hasDirectory && !dock && <IndexMarks scroll={scroll} count={anchors.length} active={active} />}
      </div>
      {hasDirectory && (
        <SoundIndex
          anchors={anchors}
          active={active}
          dock={dock}
          pin={mobile ? undefined : pin}
          jump={(at) => {
            virtual.scrollToIndex(at, { align: 'start' });
            revealChange(scroll.current);
            if (!dock) scroll.current?.focus({ preventScroll: true });
          }}
        />
      )}
    </div>
  );
}
const root = createRoot(document.getElementById('results')!);

function ChooseEntry({ entries }: { entries: CatalogEntry[] }) {
  useLanguage();
  const mobile = useMobileFind();
  const heroes = entries.some((e) => e.group === 'champion');
  const maps = entries.some((e) => e.group === 'map');
  const action =
    heroes && maps
      ? tr('选择英雄或地图', 'Choose a champion or map')
      : heroes
        ? tr('选择英雄', 'Choose a champion')
        : tr('选择地图', 'Choose a map');
  return (
    <div className="empty choose-entry">
      <Icon name={heroes ? 'champion' : 'map'} size={38} />
      {!entries.length ? (
        <b>{tr('当前来源没有可浏览的对象。', 'This source contains no available entries.')}</b>
      ) : (
        <>
          <b>
            {mobile
              ? tr('选择对象后即可查看声音', 'Choose an entry to browse sounds')
              : heroes && maps
                ? tr('从左栏选择英雄或地图', 'Choose a champion or map on the left')
                : heroes
                  ? tr('从左栏选择英雄', 'Choose a champion on the left')
                  : tr('从左栏选择地图', 'Choose a map on the left')}
          </b>
          {mobile ? (
            <button
              className="btn btn-primary"
              id="open-roster"
              aria-haspopup="dialog"
              aria-controls="roster-dialog"
              onClick={() => openPanel('roster-dialog')}
            >
              {action}
              <Icon name="chevronDown" size={16} />
            </button>
          ) : (
            <span>
              {tr('可按名称或编号搜索，再选择声音试听。', 'Search by name or ID, then select a sound to listen.')}
            </span>
          )}
        </>
      )}
    </div>
  );
}

export function renderEmptyRoster(entries?: CatalogEntry[]) {
  root.render(entries ? <ChooseEntry entries={entries} /> : null);
}

export function renderPendingResults() {
  root.render(<div className="results-skeleton" aria-hidden="true" />);
}

export function renderResults(view: Props, empty: Empty) {
  root.render(view.list.length ? <Results {...view} /> : <EmptyResults {...empty} onReveal={view.onReveal} />);
}
