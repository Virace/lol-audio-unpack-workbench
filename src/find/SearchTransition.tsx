import { createRoot } from 'react-dom/client';
import { $ } from '../shared/common';
import { localeName } from '../shared/game-locales';
import { t, useLanguage } from '../shared/i18n';
import { Icon } from '../shared/Icon';
import { Elapsed, OrbitFrame } from '../shared/OrbitProgress';
import { ProgressText, ReadFeedback, useDisplayStage } from '../shared/ReadFeedback';
import { rosterName } from '../shared/roster';
import { nameOf } from '../skins/skin-model';
import type { ReadStage, Source, SourceModel } from './find-source';

const root = createRoot($('result-progress'));
const stages = {
  details: () => t('正在读取皮肤列表', 'Loading skins'),
  media: () => t('正在加载声音目录', 'Loading audio catalog'),
  items: () => t('正在读取装备列表', 'Loading items'),
  events: () => t('正在关联声音事件', 'Linking audio events'),
  lobby: () => t('正在读取大厅声音', 'Loading lobby audio'),
};

type Props = { current: SourceModel; source: Source; start: number; stage: ReadStage };
function SearchProgress({ current, source, start, stage }: Props) {
  const lang = useLanguage();
  const visibleStage = useDisplayStage(stage);
  const { classic, scope, signal, numbers, skins } = current;
  const entry = classic && scope.champion === classic.id ? classic : current.entry;
  const skin = numbers.length === 1 && skins.find((s) => s.skin === numbers[0]);
  const name = skin && skin.skin ? nameOf(skin) : rosterName(entry, lang);
  const origin = (source.manifest ? 'Riot CDN' : t('游戏目录', 'Game folder')) + ' · ' + localeName(source.locale);
  return (
    <OrbitFrame>
      <div className="progress-message search-progress">
        <div className="progress-title" role="status" aria-atomic="true">
          <b title={name}>{name}</b>
          <span className="search-step">
            <ProgressText phase={visibleStage} slide>
              {stages[visibleStage]()}
            </ProgressText>
          </span>
        </div>
        <div className="progress-detail">
          <Icon name={source.manifest ? 'cdn' : 'folder'} size={15} />
          <span className="search-origin" title={origin}>
            {origin}
          </span>
          <Elapsed key={start} start={start} />
        </div>
        <div className="progress-transfer">
          <ReadFeedback signal={signal} grouped />
        </div>
      </div>
    </OrbitFrame>
  );
}

export function startTransition(current: SourceModel, source: Source) {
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
  const render = () => root.render(<SearchProgress key={start} {...{ current, source, start, stage }} />);
  const timer = window.setTimeout(() => {
    shown = true;
    render();
  }, 230);
  function onStage(next: ReadStage) {
    if (closed || stage === next) return;
    stage = next;
    if (shown) render();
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
  return { onStage, finish };
}
