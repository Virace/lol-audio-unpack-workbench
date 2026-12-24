import { createRoot } from 'react-dom/client';
import { $ } from '../shared/common';
import { localeName } from '../shared/game-locales';
import { t, useLanguage } from '../shared/i18n';
import { Icon } from '../shared/Icon';
import { OrbitProgress } from '../shared/OrbitProgress';
import { ReadFeedback } from '../shared/ReadFeedback';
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
  const { classic, scope, signal, numbers, skins } = current;
  const entry = classic && scope.champion === classic.id ? classic : current.entry;
  const skin = numbers.length === 1 && skins.find((s) => s.skin === numbers[0]);
  return (
    <OrbitProgress
      start={start}
      title={
        <>
          <b>{skin && skin.skin ? nameOf(skin) : rosterName(entry, lang)}</b> {stages[stage]()}
        </>
      }
      detail={
        <>
          <Icon name={source.manifest ? 'cdn' : 'folder'} size={15} />
          {source.manifest ? 'Riot CDN' : t('游戏目录', 'Game folder')} · {localeName(source.locale)}
          <ReadFeedback signal={signal} compact />
        </>
      }
    />
  );
}

export function startTransition(current: SourceModel, source: Source, initial: boolean) {
  const { signal } = current;
  const find = $('find');
  const results = $('results');
  const start = performance.now();
  const opener = document.querySelector<HTMLButtonElement>('#cover-controls button:focus, #open-roster:focus');
  // 保留目录、已就绪的皮肤选择器和翻页操作；新目标尚未取得媒体凭据时不开放勾选和筛选。
  const locked = [$('selection-bar'), results];
  for (const element of locked) element.inert = true;
  results.setAttribute('aria-busy', 'true');
  find.classList.toggle('loading-source', initial);

  let stage: ReadStage = 'media';
  let shown = false;
  let closed = false;
  const render = () => root.render(<SearchProgress {...{ current, source, start, stage }} />);
  const timer = window.setTimeout(() => {
    shown = true;
    find.classList.add('source-wait');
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
    find.classList.remove('loading-source', 'source-wait');
    results.removeAttribute('aria-busy');
    for (const element of locked) element.inert = false;
    if (signal.aborted) return;
    if (opener && document.activeElement === document.body) opener.focus({ preventScroll: true });
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    for (const id of ['hero', 'results', 'details']) {
      document.getElementById(id)?.animate([{ opacity: shown || initial ? 0.42 : 0.78 }, { opacity: 1 }], {
        duration: 165,
        easing: 'ease-out',
      });
    }
  }
  signal.addEventListener('abort', finish, { once: true });
  return { onStage, finish };
}
