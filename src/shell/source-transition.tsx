import { useLayoutEffect, useRef, type CSSProperties } from 'react';
import { createRoot } from 'react-dom/client';
import { Icon } from '../shared/Icon';
import { t, useLanguage } from '../shared/i18n';
import { lifetime } from '../shared/runtime';
import type { createOrbit } from './source-orbit';
import '../shared/orbit.css';
import './source-transition.css';

const transitions = {
  library: { motion: 'wave', duration: 1180, icon: 'library' },
  game: { motion: 'flip', duration: 980, icon: 'folder' },
} as const;
type Source = keyof typeof transitions;
type Transition = { source: Source; id: number; orbit: ReturnType<typeof createOrbit> };

const root = createRoot(document.getElementById('source-transition')!);
const reduced = matchMedia('(prefers-reduced-motion: reduce)');
let revision = 0;

function SourceTransition({ source, id, orbit }: Transition) {
  useLanguage();
  const artwork = useRef<HTMLDivElement>(null);
  const { motion, duration, icon } = transitions[source];

  useLayoutEffect(() => {
    const host = artwork.current!;
    const { svg, draw } = orbit;
    // 只有这个空容器内的 SVG 由逐帧绘制管理，切换语言不重启动画。
    host.replaceChildren(svg);
    const start = performance.now();
    let frame: number;
    function paint(now: number) {
      if (id !== revision) return;
      const progress = Math.max(0, (now - start) / duration);
      if (progress >= 1) return clearSourceTransition();
      draw(progress);
      frame = requestAnimationFrame(paint);
    }
    paint(start);
    return () => {
      cancelAnimationFrame(frame);
      svg.remove();
    };
  }, [id, orbit, duration]);

  return (
    <div
      className="source-transition orbit-theme"
      data-source={source}
      data-motion={motion}
      aria-hidden="true"
      style={{ '--duration': duration + 'ms' } as CSSProperties}
    >
      <div className="source-emblem">
        <div className="source-artwork" ref={artwork} />
        <div className="source-caption">
          <Icon name={icon} size={20} />
          <b>{source === 'library' ? t('媒体库', 'Library') : t('游戏目录', 'Game')}</b>
        </div>
      </div>
    </div>
  );
}

export function clearSourceTransition() {
  revision++;
  root.render(null);
}

export async function playSourceTransition(source: Source) {
  if (reduced.matches || lifetime.aborted || document.hidden) return;
  const id = ++revision;
  try {
    // 首次加载期间可能已经换源、切到批量页或关闭工作台。旧动画不能盖住新页面。
    const { createOrbit } = await import('./source-orbit');
    if (id !== revision) return;
    const orbit = createOrbit(transitions[source].motion);
    root.render(<SourceTransition key={id} source={source} id={id} orbit={orbit} />);
  } catch (error) {
    // 来源已经切换成功。动效资源不可用时保留顶栏的选中状态。
    if (id === revision) console.warn('Source transition unavailable', error);
  }
}

reduced.addEventListener('change', clearSourceTransition, { signal: lifetime });
document.addEventListener('visibilitychange', clearSourceTransition, { signal: lifetime });
