import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Icon } from './Icon';
import { ProgressText } from './ReadFeedback';
import './orbit.css';

function Record() {
  const host = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const element = host.current!;
    const reduce = matchMedia('(prefers-reduced-motion: reduce)');
    const controller = new AbortController();
    let observer: MutationObserver | undefined;
    // 加载时只预留尺寸。分块失败才启用静态图，正常路径不会先闪过网站图标。
    void import('./orbit-art').then(
      ({ waitingOrbit }) => {
        if (controller.signal.aborted) return;
        const draw = () => element.replaceChildren(waitingOrbit(reduce.matches));
        draw();
        observer = new MutationObserver(draw);
        observer.observe(document.body, { attributes: true, attributeFilter: ['data-theme'] });
        reduce.addEventListener('change', draw, { signal: controller.signal });
      },
      () => {
        if (!controller.signal.aborted) element.classList.add('brand-logo');
      },
    );
    return () => {
      observer?.disconnect();
      controller.abort();
    };
  }, []);
  return <div className="progress-art" aria-hidden="true" ref={host} />;
}

export function Elapsed({ start }: { start: number }) {
  const elapsed = () => Math.floor((performance.now() - start) / 1000);
  const [seconds, setSeconds] = useState(elapsed);
  useEffect(() => {
    const timer = window.setInterval(() => setSeconds(elapsed()), 1000);
    return () => clearInterval(timer);
  }, [start]);
  return (
    <span className="progress-time" aria-hidden="true">
      <Icon name="watch" size={13} />
      {Math.floor(seconds / 60)}:{String(seconds % 60).padStart(2, '0')}
    </span>
  );
}

type Props = {
  start: number;
  title: string;
  detail: ReactNode;
  name?: string;
  children?: ReactNode;
  hint?: string;
};

// 只更新标题与反馈，不重新挂载唱片或计时器。数值采样不放进阶段的实时播报。
export function OrbitProgress({ start, title, detail, name, children, hint }: Props) {
  return (
    <div className="orbit-theme orbit-progress">
      <div className="progress-content">
        <Record />
        <div className="progress-message">
          <div className="progress-title" role="status" aria-atomic="true">
            {name && <b title={name}>{name}</b>}
            <span className="progress-stage">
              <ProgressText phase={title}>{title}</ProgressText>
            </span>
          </div>
          <div className="progress-detail">
            {detail}
            <Elapsed key={start} start={start} />
          </div>
          {children}
          {hint && <small>{hint}</small>}
        </div>
      </div>
    </div>
  );
}
