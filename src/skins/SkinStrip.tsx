import { useCallback, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { t } from '../shared/i18n';
import './skin-strip.css';

type Props = {
  count: number;
  active: number;
  square: boolean;
  onActive: (index: number) => void;
  renderCard: (index: number) => ReactNode;
};

const clamp = (value: number, max: number) => Math.max(0, Math.min(value, max));

// 以卡片为单位保存滚动位置。缩放窗口时保留浏览进度，连续滚轮事件在上次目标上累加。
function useStripPosition(limit: number, columns: number, active: number) {
  const [position, setPosition] = useState(() => clamp(active - columns + 1, limit));
  const scroll = useRef({ position, target: position, frame: 0 });
  const move = useCallback(
    (to: number, smooth = true) => {
      const state = scroll.current;
      const target = clamp(to, limit);
      if (smooth && target === state.target) return;
      cancelAnimationFrame(state.frame);
      state.target = target;
      const start = state.position;
      const update = (value: number) => {
        state.position = value;
        setPosition(value);
      };
      // 首尾循环时直接定位，避免在过渡中请求全部路过的皮肤图片。
      if (
        !smooth ||
        Math.abs(start - target) > columns ||
        matchMedia('(prefers-reduced-motion: reduce)').matches
      ) {
        update(target);
        return;
      }
      const time = performance.now();
      function tick(now: number) {
        const progress = clamp((now - time) / 180, 1);
        update(target + (start - target) * (1 - progress) ** 3);
        if (progress < 1) state.frame = requestAnimationFrame(tick);
      }
      state.frame = requestAnimationFrame(tick);
    },
    [limit, columns],
  );

  const reveal = useCallback(
    (index: number) => {
      const from = scroll.current.target;
      move(Math.max(index - columns + 1, Math.min(index, from)));
    },
    [columns, move],
  );
  useLayoutEffect(() => {
    const state = scroll.current;
    move(state.target, false);
    return () => cancelAnimationFrame(state.frame);
  }, [move]);
  useLayoutEffect(() => reveal(active), [active, reveal]);
  return { position, scroll, move, reveal };
}

export function SkinStrip({ count, active, square, onActive, renderCard }: Props) {
  const strip = useRef<HTMLDivElement>(null);
  const drag = useRef<{ id: number; start: number; from: number } | null>(null);
  const pendingFocus = useRef<{ index: number; control: string } | null>(null);
  const [width, setWidth] = useState(0);
  useLayoutEffect(() => {
    const node = strip.current!;
    const measure = () => setWidth(node.clientWidth);
    measure();
    const resize = new ResizeObserver(measure);
    resize.observe(node);
    return () => resize.disconnect();
  }, []);
  const columns = !width || width >= 568 ? 4 : width >= 410 ? 3 : 2;
  const gap = columns === 2 ? 8 : 10;
  const stride = (width + gap) / columns;
  const limit = Math.max(0, count - columns);
  const { position, scroll, move, reveal } = useStripPosition(limit, columns, active);

  useLayoutEffect(() => {
    if (!limit) return;
    const node = strip.current!;
    function wheel(event: WheelEvent) {
      if (event.ctrlKey) return;
      const delta = Math.abs(event.deltaX) > Math.abs(event.deltaY) ? event.deltaX : event.deltaY;
      const unit = event.deltaMode === 1 ? 24 : event.deltaMode === 2 ? width : 1;
      const from = scroll.current.target;
      move(from + (delta * unit) / stride);
      if (from !== scroll.current.target) event.preventDefault();
    }
    node.addEventListener('wheel', wheel, { passive: false });
    return () => node.removeEventListener('wheel', wheel);
  }, [limit, move, scroll, stride, width]);

  function focusPending() {
    const next = pendingFocus.current;
    if (!next) return;
    const control = strip.current!.querySelector<HTMLElement>(
      `[data-strip-index="${next.index}"] ${next.control}`,
    );
    if (!control || control.closest('[inert]')) return;
    pendingFocus.current = null;
    control.focus({ preventScroll: true });
  }
  useLayoutEffect(focusPending);

  // 两端各预取一张。缓动期间只有进出窗口的卡片需要重新渲染。
  const first = Math.max(0, Math.floor(position) - 1);
  const end = Math.min(count, Math.ceil(position) + columns + 1);
  const cards = useMemo(() => {
    if (!width) return [];
    return Array.from({ length: end - first }, (_, i) => renderCard(first + i));
  }, [first, end, width, renderCard]);

  return (
    <div ref={strip} className="skin-strip" role="group" aria-label={t('皮肤预览', 'Skin previews')}>
      <div
        className="skin-strip-viewport"
        style={{ height: (stride - gap) * (square ? 1 : 1.14) }}
        onDragStart={(event) => event.preventDefault()}
        onPointerDown={(event) => {
          if (!limit || !event.isPrimary || event.button !== 0) return;
          move(position, false);
          drag.current = { id: event.pointerId, start: event.clientX, from: position };
        }}
        onPointerMove={(event) => {
          const start = drag.current;
          if (!start || start.id !== event.pointerId) return;
          const distance = start.start - event.clientX;
          const node = event.currentTarget;
          if (!node.hasPointerCapture(event.pointerId)) {
            if (Math.abs(distance) < 6 || !event.buttons) return;
            node.setPointerCapture(event.pointerId);
          }
          move(start.from + distance / stride, false);
        }}
        onPointerUp={() => (drag.current = null)}
        onPointerCancel={() => (drag.current = null)}
        onPointerLeave={() => (drag.current = null)}
        onKeyDown={(event) => {
          if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) return;
          event.preventDefault();
          event.stopPropagation();
          const target = event.target as HTMLElement;
          const index = Number(target.closest<HTMLElement>('[data-strip-index]')!.dataset.stripIndex);
          const next =
            event.key === 'Home'
              ? 0
              : event.key === 'End'
                ? count - 1
                : clamp(index + (event.key === 'ArrowLeft' ? -1 : 1), count - 1);
          if (next === index) return;
          pendingFocus.current = { index: next, control: target.matches('input') ? 'input' : '.skin-thumb' };
          reveal(next);
          focusPending();
          onActive(next);
        }}
      >
        <div
          className="skin-strip-line"
          style={{ gap, transform: `translate3d(${(first - position) * stride}px, 0, 0)` }}
        >
          {cards.map((card, i) => {
            const index = first + i;
            return (
              <div
                className="skin-strip-slot"
                key={index}
                data-strip-index={index}
                style={{ width: stride - gap }}
                inert={index + 1 <= position || index >= position + columns}
                onClick={() => reveal(index)}
                onFocus={(event) => {
                  if (event.target.matches(':focus-visible')) reveal(index);
                }}
              >
                {card}
              </div>
            );
          })}
        </div>
      </div>
      {!!limit && (
        <input
          className="skin-strip-bar"
          type="range"
          min={0}
          max={limit}
          step="any"
          value={position}
          aria-label={t('横向滚动皮肤列表', 'Scroll skin previews')}
          aria-valuetext={Math.round((100 * position) / limit) + '%'}
          style={
            {
              '--skin-thumb': Math.max(32, (width * width) / (stride * count - gap)) + 'px',
            } as React.CSSProperties
          }
          onChange={(event) => move(event.currentTarget.valueAsNumber, false)}
          onKeyDown={(event) => {
            const delta: Record<string, number> = {
              ArrowLeft: -1,
              ArrowRight: 1,
              ArrowUp: 1,
              ArrowDown: -1,
              PageUp: columns,
              PageDown: -columns,
              Home: -limit,
              End: limit,
            };
            if (!Object.hasOwn(delta, event.key)) return;
            event.preventDefault();
            event.stopPropagation();
            move(scroll.current.target + delta[event.key]);
          }}
        />
      )}
    </div>
  );
}
