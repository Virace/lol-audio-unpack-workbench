import { Icon } from '../shared/Icon';
import { useOnline } from '../shared/http';
import { has } from '../shared/runtime';
import { memo, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { Portrait } from '../shared/Portrait';
import { Segments } from '../shared/Segments';
import { revealChange } from '../shared/interaction';
import { formatNumber, t, useLanguage } from '../shared/i18n';
import { label } from '../shared/labels';
import { rosterName, rosterTitle } from '../shared/roster';
import { nameOf } from '../skins/skin-model';
import {
  onlyLobby,
  onlyMusic,
  type BatchDraft,
  type BatchState,
  type Entry,
  type ObjectRange,
  type Patch,
} from './batch-model';
import type { BatchRange, Music } from './batch-range';
import type { ClassicSelection } from './use-classic-selection';
import { scanSummary, scopeLabel } from './batch-labels';

type TargetProps = {
  draft: BatchDraft;
  state: BatchState;
  range: BatchRange;
  groups: Map<string, Entry[]>;
  entries: Entry[];
  music: Music;
  patch: Patch;
  resetKey: number;
  historyLink: ReactNode;
  retry: () => void;
  paste: () => void;
  chooseSkins: (group: Entry[]) => void;
  selection: ClassicSelection;
};

function scopeOptions({ groups, state, entries, range, music, selection }: TargetProps) {
  const heroes = [...groups.values()].filter(([e]) => e.group === 'champion');
  const maps = onlyLobby(state) ? 0 : range.maps;
  const classics = entries.filter((e) => e.special);
  const choices: [string, string, string][] = [['all', label('ALL'), t('全部对象', 'All targets')]];
  if (heroes.length) choices.push(['champion', t('英雄', 'Champions'), t('全部英雄', 'All champions')]);
  if (maps) choices.push(['map', label('map'), t('全部地图', 'All maps')]);

  // 快捷选择重设整个范围。未查过的分组不预报数量，也不为了显示数量发起额外查询。
  function musicCount(items: Entry[][]) {
    if (!onlyMusic(state)) return items.length;
    if (items.some((group) => group.some((e) => !music.get(e.id)?.skins))) return null;
    return items.filter((group) => group.some((e) => music.get(e.id)?.skins?.length)).length;
  }
  const heroCount = musicCount(heroes);
  const counts: Record<string, number | null> = {
    all: heroCount == null ? null : heroCount + maps,
    champion: heroCount,
    map: maps,
  };
  const presets = choices.map(([id, , label]) => ({
    id,
    label,
    count: counts[id],
  }));
  if (classics.length || selection.more)
    presets.push({
      id: 'classic',
      label: t('仅经典模式', 'Classic only'),
      count: selection.more ? null : musicCount(classics.map((e) => [e])),
    });
  const tabs: [string, string][] = choices.map(([id, label]) => {
    const count = range.available.filter(({ group }) => id === 'all' || group[0].group === id).length;
    const unknown = onlyMusic(state) && id !== 'map' && (range.pending || range.incomplete);
    return [id, label + ' (' + (unknown ? '…' : formatNumber(count)) + ')'];
  });
  const selected = range.waiting ? '…' : formatNumber(range.selected.length);
  tabs.push(['selected', t('已选', 'Selected') + ' (' + selected + ')']);
  return { presets, tabs, hasClassics: !!classics.length || selection.more };
}

function ScanNotice({ state, range, retry }: Pick<TargetProps, 'state' | 'range' | 'retry'>) {
  const { pending, requests, found, hidden, failures, maps } = range;
  const total = requests.length;
  const online = useOnline();
  const [lobbyNotice, setLobbyNotice] = useState(false);
  const filter = state.action === 'audit' ? '' : state.filter;
  useLayoutEffect(() => {
    if (filter !== 'onlyLobby' || !maps) return setLobbyNotice(false);
    setLobbyNotice(true);
    const timer = setTimeout(() => setLobbyNotice(false), 3800);
    return () => clearTimeout(timer);
  }, [filter, maps]);
  // 扫描、重试和结果使用同一行空间，完成后不再定时将对象列表推回上方。
  const result = filter === 'MUS' && total ? { found, hidden } : lobbyNotice ? { maps } : null;
  const error = !pending && failures.length > 0;
  const summary = scanSummary(range, result);
  return (
    <div id="batch-scan" data-filter={filter} hidden={!pending && !error && !result}>
      {pending ? (
        <>
          <div className="scan-line">
            <strong role="status">
              {online ? t('正在查找英雄音乐', 'Checking champion music') : t('查找已暂停', 'Search paused')}
            </strong>
            <span>
              {formatNumber(total - pending)} / {formatNumber(total)}
            </span>
          </div>
          <progress
            className="loading-meter"
            aria-label={t('查找英雄音乐', 'Checking champion music')}
            aria-valuetext={online ? summary : undefined}
            max={total}
            value={total - pending}
          />
          <small>{t('已找到 ' + formatNumber(found) + ' 位', formatNumber(found) + ' found')}</small>
        </>
      ) : (
        <div className="scan-line">
          <span
            role="status"
            data-tip={error ? failures.map((f) => f.id + ' · ' + f.error()).join('\n') : undefined}
          >
            {summary}
          </span>
          <button className="btn btn-ghost btn-xs" data-b="recheck" hidden={!error} onClick={retry}>
            {t('重试', 'Retry')}
          </button>
        </div>
      )}
    </div>
  );
}

type TileProps = Pick<TargetProps, 'state' | 'selection' | 'chooseSkins' | 'music'> & { item: ObjectRange };

function Tile({ item, state, music, selection, chooseSkins }: TileProps) {
  const { group, targets } = item;
  const [entry, classic] = group;
  const map = entry.group === 'map';
  const name = rosterName(entry);
  const info = [
    name,
    rosterTitle(entry),
    entry.special && label(entry.special),
    entry.id !== name && entry.id,
    classic && t('含经典模式 ', 'Includes Classic mode ') + classic.id,
    entry.number != null && '#' + entry.number,
  ]
    .filter(Boolean)
    .join(' · ');
  const selected = group.some((e) => state.selected.has(e.id));
  const songs =
    !map && onlyMusic(state)
      ? targets.flatMap((t) => music.get(t.id)?.skins?.filter((s) => t.skins?.includes(s.skin)) ?? [])
      : null;
  const scope = songs ? songs.map((s) => '#' + s.skin).join(t('、', ', ')) : scopeLabel(group, state.selected);
  const chooseLabel = t('选择' + name + '的皮肤', 'Choose skins for ' + name) + ' · ' + scope;
  return (
    <div className={map ? 'batch-tile map' : 'batch-tile'}>
      <label data-tip={info}>
        <input
          type="checkbox"
          data-b="toggle"
          data-value={entry.id}
          aria-label={name}
          checked={selected}
          disabled={selection.pending}
          onChange={(event) => selection.toggle([item], event.currentTarget.checked)}
        />
        <Portrait entry={entry} size={56} />
        <span className="batch-name">{name}</span>
        {!map && (
          <span
            className="batch-music"
            hidden={!songs}
            data-tip={songs?.map((s) => nameOf(s) + ' #' + s.skin).join(' · ')}
          >
            {songs?.map(nameOf).join('\n')}
          </span>
        )}
      </label>
      {!map && has('multiSkin') && (
        <button
          className="skin-pill-btn"
          data-b="skins"
          data-value={entry.id}
          hidden={!selected}
          disabled={selection.pending}
          aria-label={chooseLabel}
          data-tip={chooseLabel}
          onClick={() => chooseSkins(group)}
        >
          <span>{scope}</span>
          <Icon name="chevronDown" />
        </button>
      )}
    </div>
  );
}

function TargetGrid({ state, range, draft, resetKey, selection, chooseSkins, music }: TargetProps) {
  const online = useOnline();
  const list = useRef<HTMLDivElement>(null);
  const lastFocus = useRef<{ element: HTMLElement; index: number } | null>(null);
  const tab = useRef(state.tab);
  useLayoutEffect(() => {
    const node = list.current!;
    node.scrollTop = draft.scroll;
    if (tab.current !== state.tab) revealChange(node);
    tab.current = state.tab;
  }, [draft, resetKey, state.tab]);
  useLayoutEffect(() => {
    // 在“已选”页用键盘取消时，焦点跟随到下一项，最后一项消失后退回当前页签。
    const previous = lastFocus.current;
    if (!previous || previous.element.isConnected) return;
    lastFocus.current = null;
    if (document.activeElement !== document.body) return;
    const index = Math.min(previous.index, range.visible.length - 1);
    const next =
      list.current?.children[index]?.querySelector('input') ??
      document.querySelector<HTMLElement>('#batch-tabs .active');
    next?.focus({ preventScroll: true });
  }, [range.visible]);
  return (
    <div
      className="mid-scroll"
      id="batch-list"
      ref={list}
      data-tab={state.tab}
      onScroll={(event) => {
        draft.scroll = event.currentTarget.scrollTop;
      }}
      onFocus={(event) => {
        const tile = event.target.closest('.batch-tile');
        if (tile)
          lastFocus.current = { element: event.target, index: [...event.currentTarget.children].indexOf(tile) };
      }}
    >
      {range.visible.length ? (
        range.visible.map((item) => (
          <Tile
            key={item.group[0].id}
            item={item}
            state={state}
            music={music}
            selection={selection}
            chooseSkins={chooseSkins}
          />
        ))
      ) : (
        <div className="batch-label">
          {range.pending
            ? online && (
                <span className="loading-label">
                  <Icon name="spinner" size={14} />
                  {t('正在查找有音乐的英雄', 'Looking for champions with music')}
                </span>
              )
            : range.failures.length
              ? t('读取未完成，请重试失败项。', 'Some sources could not be read. Retry the failed sources.')
              : t('没有符合条件的对象', 'No matching targets')}
        </div>
      )}
    </div>
  );
}

export const BatchTargets = memo(function BatchTargets(props: TargetProps) {
  useLanguage();
  const { state, range, patch, retry, paste, historyLink, selection } = props;
  const { tabs, presets, hasClassics } = scopeOptions(props);
  const { preset } = selection;
  return (
    <>
      <aside className="col col-left">
        <div className="right-hd">
          <b>{t('选择范围', 'Scope')}</b>
        </div>
        <div className="roster-scroll">
          <div className="batch-label">{t('快速选择', 'Quick selection')}</div>
          <div id="batch-presets">
            {presets.map(({ id, label, count }) => (
              <button
                key={id}
                className={'roster-item' + (state.preset === id ? ' active' : '')}
                data-b="preset"
                data-value={id}
                disabled={count === 0}
                onClick={() => preset(id)}
              >
                <span>{label}</span>
                <span className="mono">{count != null ? formatNumber(count) : '…'}</span>
              </button>
            ))}
          </div>
          <div
            className="batch-label"
            id="batch-preset-hint"
            hidden={!onlyMusic(state) && (!hasClassics || !has('family') || !has('multiSkin'))}
          >
            {onlyMusic(state)
              ? t(
                  '快捷选择会重选完整范围。只勾选当前音乐结果，请用「全选当前」。',
                  'Quick selection replaces your entire selection. Use “Select shown” for the current music results only.',
                )
              : t(
                  '有经典模式时，勾选整位英雄会一并选上。点头像下的皮肤按钮可单独选择。',
                  'Selecting a champion includes Classic mode when available. Use the skin button below the portrait to pick individual skins or modes.',
                )}
          </div>
          <button
            className="btn btn-sec btn-sm batch-paste"
            data-b="paste"
            disabled={selection.pending}
            onClick={paste}
          >
            {t('粘贴多个 ID…', 'Paste IDs…')}
          </button>
          <div className="history-nav">{historyLink}</div>
        </div>
      </aside>
      <div className="resize resize-left" />
      <div className="resize resize-right" />
      <section className="col col-mid">
        <div className="mid-hero-hd">
          <div className="hero-row">
            <b>{t('选择对象', 'Targets')}</b>
            <div className="batch-line">
              <input
                className="input"
                type="search"
                aria-label={t('搜索批量对象', 'Search champions or maps by name, title or ID')}
                placeholder={t('搜英雄、外号或地图…', 'Name, title or ID…')}
                data-field="search"
                value={state.search}
                onChange={(event) => patch({ search: event.currentTarget.value })}
              />
              <button
                className="btn btn-sec btn-xs"
                data-b="add"
                disabled={!!range.pending || selection.pending}
                onClick={() => selection.toggle(range.visible, true)}
              >
                {t('全选当前', 'Select shown')}
              </button>
              <button
                className="btn btn-ghost btn-xs"
                data-b="remove"
                disabled={!!range.pending || selection.pending}
                onClick={() => selection.toggle(range.visible, false)}
              >
                {t('取消当前', 'Deselect shown')}
              </button>
              <button
                className="btn btn-ghost btn-xs"
                data-b="preset"
                data-value="clear"
                onClick={() => preset('clear')}
              >
                {t('清空全部', 'Clear all')}
              </button>
            </div>
          </div>
          <div className="batch-tools">
            <div className="filter-bar" id="batch-tabs" role="group" aria-label={t('筛选对象', 'Filter targets')}>
              <Segments
                options={tabs}
                value={state.tab}
                onChange={(tab) => {
                  if (tab !== state.tab) patch({ tab });
                }}
                className="fchip"
                batchKey="tab"
              />
            </div>
            {selection.pending ? (
              <div id="batch-scan" className="scan-line" role="status">
                {t('正在核对经典模式…', 'Checking Classic mode…')}
                <button className="btn btn-ghost btn-xs" onClick={selection.cancel}>
                  {t('取消', 'Cancel')}
                </button>
              </div>
            ) : (
              <ScanNotice state={state} range={range} retry={retry} />
            )}
          </div>
          {selection.warning && (
            <div className="batch-hint" role="status">
              {selection.warning()}
              {selection.retry && (
                <button className="btn btn-ghost btn-xs" onClick={selection.retry}>
                  {t('重试', 'Retry')}
                </button>
              )}
            </div>
          )}
        </div>
        <TargetGrid {...props} />
      </section>
    </>
  );
});
