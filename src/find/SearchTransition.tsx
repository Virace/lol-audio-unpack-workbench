import { createRoot } from 'react-dom/client';
import { $ } from '../shared/common';
import { localeName } from '../shared/game-locales';
import { t, useLanguage } from '../shared/i18n';
import { Icon } from '../shared/Icon';
import { OrbitProgress } from '../shared/OrbitProgress';
import { rosterName } from '../shared/roster';
import type { ReadStage, Source, SourceModel } from './find-source';

const root = createRoot($('result-progress'));
const stages = {
  details: () => t('正在读取皮肤列表', 'Loading skins'),
  media: () => t('正在加载声音目录', 'Loading audio catalog'),
  sharing: () => t('正在核对共享声音', 'Checking shared audio'),
  items: () => t('正在读取装备列表', 'Loading items'),
  events: () => t('正在关联声音事件', 'Linking audio events'),
};

type Props = { entry: SourceModel['entry']; source: Source; start: number; stage: ReadStage };
function SearchProgress({ entry, source, start, stage }: Props) {
  const lang = useLanguage();
  return (
    <OrbitProgress
      start={start}
      title={
        <>
          <b>{rosterName(entry, lang)}</b> {stages[stage]()}
        </>
      }
      detail={
        <>
          <Icon name={source.manifest ? 'cdn' : 'folder'} size={15} />
          {source.manifest ? 'Riot CDN' : t('游戏目录', 'Game folder')} · {localeName(source.locale)} ·
        </>
      }
    />
  );
}

export function startTransition(current: SourceModel, source: Source, initial: boolean) {
  const { classic, scope, signal } = current;
  const entry = classic && scope.champion === classic.id ? classic : current.entry;
  const find = $('find');
  const results = $('results');
  const start = performance.now();
  const opener = document.querySelector<HTMLButtonElement>('#cover-controls button:focus, #open-roster:focus');
  // 只锁定旧内容，保留状态提示和左侧目录供辅助技术访问。
  const locked = document.querySelectorAll<HTMLElement>(
    '#find .col-mid > :not(.result-stage), #results, #inspector',
  );
  for (const element of locked) element.inert = true;
  results.setAttribute('aria-busy', 'true');
  find.classList.toggle('loading-source', initial);

  let stage: ReadStage = 'media';
  let shown = false;
  let closed = false;
  const render = () => root.render(<SearchProgress {...{ entry, source, start, stage }} />);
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
