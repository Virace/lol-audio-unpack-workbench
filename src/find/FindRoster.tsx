import { Icon } from '../shared/Icon';
import { t, type Language } from '../shared/i18n';
import { useEffect, useMemo, useLayoutEffect, useRef, useState, memo } from 'react';
import { createRoot } from 'react-dom/client';
import { Portrait } from '../shared/Portrait';
import { Segments } from '../shared/Segments';
import { rosterName, rosterTitle, rosterSubtitle, useRosterLanguage } from '../shared/roster';
import { revealChange } from '../shared/interaction';
import { showLocationSearch } from './Locate';
import { capabilities, has } from '../shared/runtime';
import { Locked } from '../shared/Locked';
import { GameNameToggle } from '../shared/GameNameToggle';
import type { Source } from '../shared/game-source';
import { classicLimit, needsCheck, type ClassicWarning } from '../shared/classic-champions';
import { PortraitStatus } from '../source/Preparation';
import { gameLocales, nameFallback, nameLanguage, useGameNames } from '../shared/game-names';
import type { TrackScope } from '../shared/track-types';
import { FindDialog, useMobileFind } from './MobileFind';
import { QueryInput } from './QueryInput';
import { groupedEntries, isLargeCdnMap, section, type CatalogEntry, type Section } from './roster-model';

export type { CatalogEntry } from './roster-model';

const sections = {
  champion: ['英雄', 'Champions'],
  classic: ['经典', 'Classic'],
  map: ['地图', 'Maps'],
  item: ['装备', 'Items'],
} as const;
type Equipment = { items: unknown[]; hints: unknown[]; matched: number; total: number };
type Props = {
  source: Source;
  entries: CatalogEntry[];
  entry?: CatalogEntry;
  browsing?: Section;
  classicNotice?: ClassicWarning;
  onBrowse(category: Section): void;
  recent: CatalogEntry[];
  showRecent: boolean;
  showHints: boolean;
  equipment?: Equipment | null;
  query: string;
  reveal: number;
  onQuery(text: string): void;
  onChoose(entry: CatalogEntry, reveal?: boolean, skin?: number, media?: string): void;
  onHints(hints: boolean): void;
  entryScope(entry: CatalogEntry): TrackScope;
};

function Alphabet({ box, keys }: { box: React.RefObject<HTMLDivElement | null>; keys: string[] }) {
  const rail = useRef<HTMLElement>(null);
  const [index, mark] = useState(0);
  const [near, setNear] = useState(false);
  // 目录排在列表前面，必须等两个兄弟节点都挂载后才能绑定滚动监听。
  useEffect(() => {
    if (keys.length < 2) return;
    const nav = rail.current!;
    const roster = box.current!;
    const wrap = roster.parentElement!;
    function move(e: PointerEvent) {
      if (e.pointerType !== 'touch') setNear(wrap.getBoundingClientRect().right - e.clientX < 50);
    }
    function leave() {
      setNear(false);
    }
    function wheel(e: WheelEvent) {
      if (e.ctrlKey || nav.scrollHeight > nav.clientHeight) return;
      roster.scrollTop += e.deltaY;
      e.preventDefault();
    }
    function sync() {
      if (!roster.clientHeight) return;
      let current = roster.children.length - 1;
      // 末组不足一屏时停在自然底部。其他组按容器定位，避开吸顶标题的偏移。
      if (!roster.scrollTop || roster.scrollTop + roster.clientHeight < roster.scrollHeight - 1) {
        while (current > 0 && (roster.children[current] as HTMLElement).offsetTop > roster.scrollTop + 1)
          current--;
      }
      mark(current);
    }
    sync();
    const resize = new ResizeObserver(sync);
    resize.observe(roster);
    roster.addEventListener('scroll', sync, { passive: true });
    wrap.addEventListener('pointermove', move);
    wrap.addEventListener('pointerleave', leave);
    nav.addEventListener('wheel', wheel, { passive: false });
    return () => {
      resize.disconnect();
      roster.removeEventListener('scroll', sync);
      wrap.removeEventListener('pointermove', move);
      wrap.removeEventListener('pointerleave', leave);
      nav.removeEventListener('wheel', wheel);
    };
  }, [box, keys]);
  useLayoutEffect(() => {
    const nav = rail.current!;
    const button = nav.children[index] as HTMLElement;
    if (button && !nav.contains(document.activeElement) && nav.scrollHeight > nav.clientHeight)
      nav.scrollTop = button.offsetTop - (nav.clientHeight - button.offsetHeight) / 2;
  }, [index, keys]);
  function jump(i: number) {
    const roster = box.current!;
    const group = roster.children[i] as HTMLElement;
    roster.scrollTop = group.offsetTop;
    revealChange(roster);
    if (!matchMedia('(prefers-reduced-motion: reduce)').matches)
      group.firstElementChild?.animate(
        [{ backgroundColor: 'var(--active-bg)' }, { backgroundColor: 'transparent' }],
        { duration: 420, easing: 'ease-out' },
      );
  }
  return (
    <nav
      className={'az-rail' + (near ? ' near' : '')}
      id="alphabet"
      aria-label={t('按首字母定位', 'Jump to a letter')}
      ref={rail}
      hidden={keys.length < 2}
    >
      {keys.map((key, i) => (
        <button
          key={key}
          className="az-btn"
          tabIndex={i === index ? 0 : -1}
          data-letter={key}
          aria-current={i === index ? 'location' : undefined}
          onKeyDown={(event) => {
            const next: Record<string, number> = {
              ArrowUp: i - 1,
              ArrowDown: i + 1,
              Home: 0,
              End: keys.length - 1,
            };
            if (!Object.hasOwn(next, event.key)) return;
            event.stopPropagation();
            event.preventDefault();
            (rail.current!.children[next[event.key]] as HTMLElement | undefined)?.focus();
          }}
          onClick={() => jump(i)}
        >
          {key}
        </button>
      ))}
    </nav>
  );
}

const RosterItem = memo(function RosterItem({
  entry,
  large,
  active,
  lang,
  onChoose,
}: {
  entry: CatalogEntry;
  large: boolean;
  active: boolean;
  lang: Language;
  onChoose: Props['onChoose'];
}) {
  useGameNames();
  const hero = entry.group === 'champion';
  const subtitle = rosterSubtitle(entry, lang);
  const detail = hero
    ? lang === 'zh' && rosterTitle(entry, lang)
    : entry.positions
      ? entry.positions + t(' 条', entry.positions === 1 ? ' sound' : ' sounds')
      : '';
  return (
    <button
      className={'roster-item' + (active ? ' active' : '')}
      data-entry={entry.id}
      onClick={() => onChoose(entry)}
    >
      <span className="roster-main">
        <Portrait entry={entry} />
        <span className="entry-name">
          {rosterName(entry, lang)}
          {subtitle && <small title={subtitle}>{subtitle}</small>}
        </span>
      </span>
      {large && (
        <span className="map-size-hint">
          <Icon name="cdn" size={14} />
          {t('可能消耗较多流量', 'May use a lot of data')}
        </span>
      )}
      {detail && <span className="muted">{detail}</span>}
    </button>
  );
});

function Roster({
  source,
  entries,
  entry,
  browsing,
  classicNotice,
  onBrowse,
  recent,
  showRecent,
  showHints,
  equipment,
  query,
  reveal,
  onQuery,
  onChoose,
  onHints,
  entryScope,
}: Props) {
  const box = useRef<HTMLDivElement>(null);
  const { lang, revision } = useRosterLanguage(box);
  const missing = nameFallback();
  const category =
    browsing ??
    (entry
      ? section(entry)
      : ((Object.keys(sections) as Section[]).find((key) => entries.some((e) => section(e) === key)) ??
        'champion'));
  const q = query.toLowerCase().trim();
  const items = category === 'item';
  const canLocate = has('locate') && !items && /^\d+$/.test(q) && Number(q) <= 4294967295;
  const { pool, groups } = useMemo(
    () => groupedEntries(entries, category, q, showHints, lang),
    [entries, category, q, showHints, lang, revision],
  );
  const locales = gameLocales();
  const partial =
    !missing &&
    locales?.[lang] &&
    locales.source !== locales[lang] &&
    nameLanguage() !== 'audio' &&
    pool.some((e) => e.id !== 'items' && e.number !== 0 && !e.hint && !e.localized?.[lang]?.name);
  const keys = useMemo(() => [...groups.keys()], [groups]);
  const strip = useRef<HTMLDivElement>(null);
  const prevCategory = useRef(category);
  useLayoutEffect(() => {
    strip.current!.scrollLeft = 0;
  }, [recent]);
  useLayoutEffect(() => {
    if (prevCategory.current !== category) {
      prevCategory.current = category;
      revealChange(box.current);
    }
    box.current!.scrollTop = 0;
  }, [category, q, showHints]);
  useLayoutEffect(() => {
    box.current?.querySelector('.roster-item.active')?.scrollIntoView({ block: 'nearest' });
  }, [reveal]);

  const lockedCategory = (key: string) =>
    !has('setup') &&
    ((key === 'map' && !capabilities.targets.includes('map')) ||
      (key === 'item' && (!has('items') || !capabilities.targets.includes('item'))));
  const categories = (Object.keys(sections) as Section[]).flatMap((key): [Section, string][] => {
    const label = sections[key];
    const count = entries.filter((item) => section(item) === key).length;
    if (key === 'classic' && needsCheck(source)) return [[key, t(label[0], label[1]) + '\n…']];
    if (!count && lockedCategory(key)) return [[key, t(label[0], label[1])]];
    if (!count) return [];
    const amount = key === 'item' ? equipment?.items.length : count;
    const suffix = amount === undefined ? '' : '\n' + amount;
    return [[key, t(label[0], label[1]) + suffix]];
  });
  const item = (e: CatalogEntry) => (
    <RosterItem
      key={e.id}
      entry={e}
      lang={lang}
      large={isLargeCdnMap(source, e)}
      active={e.id === entry?.id}
      onChoose={onChoose}
    />
  );
  const notice = category === 'classic' ? classicNotice : category === 'champion' && classicLimit(source);
  const results = groups.size ? (
    [...groups].map(([key, members]) => (
      <section key={key} className="letter-group">
        <div className="letter-hd" id={'letter-' + key}>
          {key}
        </div>
        {members.map(item)}
      </section>
    ))
  ) : pool.length ? (
    pool.map(item)
  ) : notice && category === 'classic' ? null : (
    <p className="empty">{t('当前分类没有匹配对象', 'No matches in this category.')}</p>
  );
  const locate = () => {
    box.current?.closest('dialog')?.close();
    showLocationSearch(
      Number(q),
      entries.filter((e) => e.group !== 'item'),
      entry,
      entryScope,
      onChoose,
    );
  };
  return (
    <>
      <div className="cat-tabs" id="categories">
        <Segments
          options={categories}
          value={category}
          attribute="cat"
          className="cat-tab"
          lockedHint={(key) =>
            lockedCategory(key)
              ? t('当前版本不支持此分类。', 'This category is unavailable in this version.')
              : undefined
          }
          onChange={onBrowse}
        />
      </div>
      <div className="left-search-box">
        <div className="name-search-line">
          <QueryInput
            className="input"
            id="roster-search"
            type="search"
            aria-label={t('搜索目录', 'Search the roster')}
            placeholder={items ? t('装备名或 ID', 'Item or ID') : t('名称或 ID', 'Name or ID')}
            title={
              items
                ? t('搜装备名称、英文名或装备 ID', 'Item name or ID')
                : has('locate')
                  ? t('搜名称、外号、拼音或媒体 ID', 'Name or media ID')
                  : t('搜名称、外号或拼音', 'Name or alias')
            }
            value={query}
            onQuery={onQuery}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && canLocate) locate();
            }}
          />
          <GameNameToggle />
        </div>
        {(missing || partial) && (
          <small className="names-note">
            {missing ||
              t('部分名称缺少译名，已保留原名。', 'Some names lack translations. Original names are shown.')}
          </small>
        )}
        {notice && (
          <small role="status" className="names-note">
            {notice()}
          </small>
        )}
        {!has('setup') && !has('locate') && !items && /^\d+$/.test(q) && (
          <Locked className="id-hit" label={t('在此来源查找 ID', 'Find ID in this source')} />
        )}
        {canLocate && (
          <button className="id-hit" id="locate" onClick={locate}>
            {t('在此来源查找 ID ', 'Find ID ')}
            {q} <Icon name="forward" size={14} />
          </button>
        )}
        <div ref={strip} id="recent" className="recent-strip" hidden={!showRecent}>
          {showRecent && (
            <>
              <span className="muted">{t('最近', 'Recent')}</span>
              {recent.map((e) => (
                <button
                  key={e.id}
                  className={'recent-pill' + (e.id === entry?.id ? ' active' : '')}
                  data-entry={e.id}
                  onClick={() => onChoose(e, true)}
                >
                  <Portrait entry={e} size={16} /> {rosterName(e, lang)}
                </button>
              ))}
            </>
          )}
        </div>
      </div>
      <PortraitStatus source={source} />
      <div className="roster-wrap">
        <Alphabet box={box} keys={keys} />
        <div id="roster" ref={box} className="roster-scroll">
          {items && equipment ? (
            <>
              <div className="roster-note">
                <div className="seg" hidden={!equipment.hints.length}>
                  <Segments
                    options={[
                      ['known', t('已匹配 ', 'Matched ') + equipment.items.length],
                      ['hint', t('编号线索 ', 'ID hints ') + equipment.hints.length],
                    ]}
                    value={showHints ? 'hint' : 'known'}
                    attribute="items"
                    onChange={(key) => onHints(key === 'hint')}
                  />
                </div>
                <div>
                  {showHints
                    ? t(
                        '事件名以装备编号开头，可能沿用旧版名称。请核对原始事件。',
                        'Event names start with an item ID and may refer to an older version. Check the original names.',
                      )
                    : t(
                        `按编号或完整名称匹配 ${equipment.matched} / ${equipment.total} 条有媒体的事件`,
                        `Matched ${equipment.matched} of ${equipment.total} events with audio by ID or full name.`,
                      )}
                </div>
              </div>
              <div>{results}</div>
            </>
          ) : (
            results
          )}
        </div>
      </div>
    </>
  );
}

function RosterPanel(props: Props) {
  const mobile = useMobileFind();
  const content = <Roster {...props} />;
  return mobile ? (
    <FindDialog id="roster-dialog" title={t('切换对象', 'Choose an entry')}>
      {content}
    </FindDialog>
  ) : (
    content
  );
}
const root = createRoot(document.querySelector('#find .col-left')!);
export function renderRoster(props?: Props) {
  root.render(props ? <RosterPanel {...props} /> : null);
}
