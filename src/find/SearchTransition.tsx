import { flushSync } from 'react-dom';
import { useRef, useState } from 'react';
import { mapNotice } from '../settings/operation-choices';
import { createRoot } from 'react-dom/client';
import { $ } from '../shared/common';
import { closeDialog, DialogFooter, showDialog } from '../shared/dialog';
import { localeName } from '../shared/game-locales';
import { t, useLanguage } from '../shared/i18n';
import { Icon } from '../shared/Icon';
import { OrbitProgress } from '../shared/OrbitProgress';
import { ReadFeedback, useDisplayStage } from '../shared/ReadFeedback';
import { rosterName } from '../shared/roster';
import { has } from '../shared/runtime';
import { nameOf } from '../skins/skin-model';
import type { ReadStage, Source, SourceModel } from './find-source';
import { isLargeCdnMap, type CatalogEntry } from './roster-model';

const root = createRoot($('result-progress'));
const stages = {
  details: () => t('正在读取皮肤列表', 'Loading skins'),
  media: () => t('正在加载声音目录', 'Loading audio catalog'),
  items: () => t('正在读取装备列表', 'Loading items'),
  events: () => t('正在关联声音事件', 'Linking audio events'),
  lobby: () => t('正在读取大厅声音', 'Loading lobby audio'),
};

function MapNotice({ load, signal }: { load(): void; signal: AbortSignal }) {
  useLanguage();
  const [skip, setSkip] = useState(false);
  const started = useRef(false);
  return (
    <div className="map-load-notice">
      <strong>
        <Icon name="cdn" size={16} /> Riot CDN
      </strong>
      <p>
        {t(
          '这张地图的资源较大，首次加载可能消耗较多流量，解析也需要一些时间。建议连接 Wi-Fi 后再加载。',
          'This map is large. Loading it for the first time may use a lot of data and take a while. We recommend using Wi-Fi.',
        )}
      </p>
      {(has('setup') || has('browserPreferences')) && (
        <label className="line">
          <input type="checkbox" checked={skip} onChange={(event) => setSkip(event.currentTarget.checked)} />
          {t('下次不再提示', 'Don’t ask again')}
        </label>
      )}
      <DialogFooter>
        <button className="btn btn-sec" onClick={closeDialog}>
          {t('取消', 'Cancel')}
        </button>
        <button
          className="btn btn-primary"
          onClick={() => {
            if (started.current || signal.aborted) return;
            started.current = true;
            closeDialog();
            if (skip) mapNotice.save('skip');
            load();
          }}
        >
          {t('继续加载', 'Continue')}
        </button>
      </DialogFooter>
    </div>
  );
}

export function confirmMapLoad(entry: CatalogEntry, signal: AbortSignal, load: () => void) {
  if (mapNotice.get() === 'skip') return load();
  showDialog(
    () => t(`加载「${rosterName(entry)}」？`, `Load ${rosterName(entry)}?`),
    <MapNotice load={load} signal={signal} />,
  );
}

type Props = { current: SourceModel; source: Source; start: number; stage: ReadStage; cancel(): void };
function SearchProgress({ current, source, start, stage, cancel }: Props) {
  const lang = useLanguage();
  const visibleStage = useDisplayStage(stage);
  const { classic, scope, signal, numbers, skins } = current;
  const entry = classic && scope.champion === classic.id ? classic : current.entry;
  const skin = numbers.length === 1 && skins.find((s) => s.skin === numbers[0]);
  const name = skin && skin.skin ? nameOf(skin) : rosterName(entry, lang);
  const origin = (source.manifest ? 'Riot CDN' : t('游戏目录', 'Game folder')) + ' · ' + localeName(source.locale);
  return (
    <OrbitProgress
      name={name}
      title={stages[visibleStage]()}
      start={start}
      detail={
        <>
          <Icon name={source.manifest ? 'cdn' : 'folder'} size={15} />
          <span className="search-origin" title={origin}>
            {origin}
          </span>
        </>
      }
    >
      <div className="progress-transfer">
        <ReadFeedback signal={signal} layout="center" />
      </div>
      {isLargeCdnMap(source, entry) && (
        <div className="map-load-actions">
          <small>{t('大型地图首次解析可能较慢。', 'Large maps may take a while to load the first time.')}</small>
          <button className="btn btn-sec btn-sm" onClick={cancel}>
            {t('取消加载', 'Cancel loading')}
          </button>
        </div>
      )}
    </OrbitProgress>
  );
}

export function startTransition(current: SourceModel, source: Source, cancel: () => void) {
  const { signal } = current;
  const find = $('find');
  const results = $('results');
  const start = performance.now();
  const opener = document.querySelector<HTMLButtonElement>('#cover-controls button:focus, #open-roster:focus');
  // 保留目录、已就绪的皮肤选择器和翻页操作；新目标尚未取得媒体凭据时不开放勾选和筛选。
  const locked = [$('selection-bar'), results];
  for (const element of locked) element.inert = true;
  results.setAttribute('aria-busy', 'true');
  find.classList.add('loading-source');

  let stage: ReadStage = 'media';
  let shown = false;
  let closed = false;
  const render = () => root.render(<SearchProgress key={start} {...{ current, source, start, stage, cancel }} />);
  const timer = window.setTimeout(() => {
    shown = true;
    render();
  }, 230);
  function onStage(next: ReadStage) {
    if (closed || stage === next) return;
    stage = next;
    if (shown) render();
  }
  function present(update: () => void) {
    // 列表、错误和等待层分属不同的根。只在首次交出可见等待时一起提交，再解除交互锁。
    if (shown && !closed) {
      flushSync(() => {
        update();
        root.render(null);
      });
      shown = false;
    } else update();
    finish();
  }
  // 媒体可以先于事件呈现。取消或首次呈现后不再接管后续检索的锁和动效。
  function finish() {
    if (closed) return;
    closed = true;
    signal.removeEventListener('abort', finish);
    clearTimeout(timer);
    if (shown) root.render(null);
    find.classList.remove('loading-source');
    results.removeAttribute('aria-busy');
    for (const element of locked) element.inert = false;
    if (signal.aborted) return;
    if (opener && document.activeElement === document.body) opener.focus({ preventScroll: true });
  }
  signal.addEventListener('abort', finish, { once: true });
  return { onStage, present };
}
