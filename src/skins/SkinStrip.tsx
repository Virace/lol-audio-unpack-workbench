import { useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { t } from '../shared/i18n';
import './skin-strip.css';

type Props = {
  keys: string[];
  active: number;
  square: boolean;
  onActive: (index: number) => void;
  renderCard: (index: number, nearby: boolean) => ReactNode;
};

export function SkinStrip({ keys, active, square, onActive, renderCard }: Props) {
  const strip = useRef<HTMLDivElement>(null);
  const drag = useRef<{ x: number; from: number; moved: boolean } | null>(null);
  const anchor = useRef<{ key: string; offset: number } | null>(null);
  const activeKey = keys[active];
  const previous = useRef<string | null>(null);
  const [range, setRange] = useState([0, -1]);

  // 保留轻量卡位供原生惯性滚动、吸附和键盘导航，只有可见项及左右各一张订阅图片。
  useLayoutEffect(() => {
    const node = strip.current!;
    const slots = node.children;
    const pitch = () =>
      slots.length > 1
        ? slots[1].getBoundingClientRect().left - slots[0].getBoundingClientRect().left
        : node.clientWidth;
    function measure() {
      const stride = pitch();
      if (!stride) return;
      // showModal 前卡片宽度为零，等首次有尺寸再把当前皮肤滚入可见区。
      if (previous.current !== activeKey) {
        const target = slots[active] as HTMLElement;
        const delta = target.offsetLeft - node.scrollLeft;
        const dx = delta < 0 ? delta : Math.max(0, delta + target.offsetWidth - node.clientWidth);
        const smooth =
          previous.current &&
          Math.abs(dx) < node.clientWidth &&
          !matchMedia('(prefers-reduced-motion: reduce)').matches;
        previous.current = activeKey;
        if (Math.abs(dx) > 1) node.scrollBy({ left: dx, behavior: smooth ? 'smooth' : 'instant' });
      }
      const position = node.scrollLeft / stride;
      const index = Math.min(keys.length - 1, Math.max(0, Math.floor(position + 0.01)));
      anchor.current = { key: keys[index], offset: position - index };
      const first = index - 1;
      const last = Math.ceil(position + node.clientWidth / stride);
      setRange((current) => (current[0] === first && current[1] === last ? current : [first, last]));
    }
    function wheel(event: WheelEvent) {
      if (event.ctrlKey || Math.abs(event.deltaX) >= Math.abs(event.deltaY)) return;
      const amount = event.deltaY * (event.deltaMode === 1 ? 24 : event.deltaMode === 2 ? node.clientWidth : 1);
      if (amount < 0 ? node.scrollLeft < 1 : node.scrollLeft >= node.scrollWidth - node.clientWidth - 1) return;
      event.preventDefault();
      node.scrollLeft += amount;
    }
    if (previous.current === activeKey && anchor.current) {
      const index = keys.indexOf(anchor.current.key);
      if (index >= 0) node.scrollLeft = (index + anchor.current.offset) * pitch();
      else previous.current = null;
    }
    measure();
    const size = new ResizeObserver(measure);
    size.observe(node);
    node.addEventListener('scroll', measure);
    node.addEventListener('wheel', wheel, { passive: false });
    return () => {
      size.disconnect();
      node.removeEventListener('scroll', measure);
      node.removeEventListener('wheel', wheel);
    };
  }, [keys, active, activeKey]);

  function release() {
    if (strip.current) strip.current.style.scrollSnapType = '';
  }
  return (
    <div
      ref={strip}
      className="skin-strip"
      data-square={square || undefined}
      role="group"
      aria-label={t('皮肤预览', 'Skin previews')}
      onDragStart={(event) => event.preventDefault()}
      onPointerDown={(event) => {
        drag.current = null;
        const node = event.currentTarget;
        if (
          event.pointerType !== 'mouse' ||
          event.button !== 0 ||
          node.scrollWidth <= node.clientWidth ||
          event.clientY - node.getBoundingClientRect().top >= node.clientHeight
        )
          return;
        drag.current = { x: event.clientX, from: node.scrollLeft, moved: false };
      }}
      onPointerMove={(event) => {
        const start = drag.current;
        if (!start || event.pointerType !== 'mouse' || !event.buttons) return;
        const distance = start.x - event.clientX;
        const node = event.currentTarget;
        if (!start.moved) {
          if (Math.abs(distance) < 6) return;
          start.moved = true;
          node.setPointerCapture(event.pointerId);
          node.style.scrollSnapType = 'none';
        }
        node.scrollLeft = start.from + distance;
      }}
      onPointerUp={release}
      onPointerCancel={release}
      onLostPointerCapture={release}
      onClickCapture={(event) => {
        if (event.detail && drag.current?.moved) {
          event.preventDefault();
          event.stopPropagation();
        }
      }}
      onKeyDown={(event) => {
        if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) return;
        const target = event.target as HTMLElement;
        const slot = target.closest<HTMLElement>('[data-strip-index]');
        if (!slot) return;
        event.preventDefault();
        event.stopPropagation();
        const i = Number(slot.dataset.stripIndex);
        const next =
          event.key === 'Home'
            ? 0
            : event.key === 'End'
              ? keys.length - 1
              : Math.max(0, Math.min(keys.length - 1, i + (event.key === 'ArrowLeft' ? -1 : 1)));
        if (next === i) return;
        event.currentTarget.children[next]
          .querySelector<HTMLElement>(target.matches('input') ? 'input' : '.skin-thumb')
          ?.focus({ preventScroll: true });
        onActive(next);
      }}
    >
      {keys.map((key, i) => (
        <div className="skin-strip-slot" key={key} data-strip-index={i}>
          {renderCard(i, i >= range[0] && i <= range[1])}
        </div>
      ))}
    </div>
  );
}
