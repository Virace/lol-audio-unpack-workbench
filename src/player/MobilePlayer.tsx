import { useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Icon } from '../shared/Icon';
import { t } from '../shared/i18n';
import { ReadFeedback } from '../shared/ReadFeedback';
import type { PreviewState } from '../../contract/v1/playback';

const inspector = document.getElementById('inspector')!;
const heading = inspector.querySelector<HTMLElement>('.right-hd')!;
const panel = inspector.querySelector<HTMLElement>('.listening-panel')!;
const mobile = window.matchMedia('(max-width: 679px)');
const reduced = window.matchMedia('(prefers-reduced-motion: reduce)');
let collapse: (() => void) | undefined;

export function closeMobilePlayer() {
  collapse?.();
}

function clock(seconds: number) {
  return Math.floor(seconds / 60) + ':' + String(Math.floor(seconds % 60)).padStart(2, '0');
}

function statusText({ phase, position, duration }: PreviewState) {
  if (phase === 'loading') return t('加载中', 'Loading');
  if (phase === 'blocked') return t('点击播放继续', 'Tap Play to continue');
  if (phase === 'failed') return t('试听失败', 'Playback failed');
  // 很多音效不足一秒，短片段保留和列表相同的百分秒精度。
  if (duration && duration < 60) return position.toFixed(2) + ' / ' + duration.toFixed(2) + t(' 秒', ' s');
  return clock(position) + ' / ' + (duration ? clock(duration) : '–:––');
}

type Props = { title: string; state: PreviewState; progress: number; signal?: AbortSignal };

// 标题按钮挂在检视栏的固定栏头，展开和收起共用原有的播放器、详情和导出操作。
export function MobilePlayer({ title, state, progress, signal }: Props) {
  const [expanded, setExpanded] = useState(false);
  const button = useRef<HTMLButtonElement>(null);
  const slide = useRef<Animation | null>(null);
  function dismiss() {
    const motion = slide.current;
    if (!motion || reduced.matches) return closeMobilePlayer();
    if (motion.playbackRate < 0) return;
    inspector.classList.add('player-moving');
    motion.reverse();
  }
  useLayoutEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    let start: Touch | undefined;
    function begin(event: TouchEvent) {
      start = undefined;
      if (!mobile.matches || event.touches.length !== 1 || !(event.target instanceof Element)) return;
      // 详情区从顶部下拉才收起。滚动途中、拖动波形和调整音量都留给原控件。
      if (expanded && !heading.contains(event.target)) {
        if (!panel.contains(event.target) || panel.scrollTop > 0) return;
        if (event.target.closest('button, input, select, a, .big-wave-wrap, [role="slider"]')) return;
      }
      start = event.touches[0];
    }
    function end(event: TouchEvent) {
      const from = start;
      start = undefined;
      const to = event.changedTouches[0];
      if (!from || !to || from.identifier !== to.identifier || event.touches.length || !mobile.matches) return;
      const dy = to.clientY - from.clientY;
      if (Math.abs(dy) < 40 || Math.abs(dy) < Math.abs(to.clientX - from.clientX) * 1.25) return;
      if (event.cancelable) event.preventDefault();
      if (expanded && dy > 0) dismiss();
      if (!expanded && dy < 0) setExpanded(true);
    }
    inspector.addEventListener('touchstart', begin, { passive: true, signal });
    inspector.addEventListener('touchend', end, { passive: false, signal });
    inspector.addEventListener('touchcancel', () => (start = undefined), { signal });
    return () => controller.abort();
  }, [expanded]);
  useLayoutEffect(() => {
    if (!expanded) return;
    inspector.classList.add('player-expanded');
    panel.scrollTop = 0;
    button.current?.focus({ preventScroll: true });
    collapse = () => {
      if (inspector.contains(document.activeElement)) button.current?.focus({ preventScroll: true });
      setExpanded(false);
    };
    // 展开与收起沿用同一段位移，途中按返回键也能从当前位置折返。
    if (!reduced.matches) {
      inspector.classList.add('player-moving');
      const motion = inspector.animate(
        [{ translate: '0 calc(100% - var(--mini-player-height))' }, { translate: '0 0' }],
        { duration: 260, easing: 'cubic-bezier(.4,0,.2,1)', fill: 'backwards' },
      );
      slide.current = motion;
      motion.onfinish = () => {
        if (motion.playbackRate < 0) closeMobilePlayer();
        else inspector.classList.remove('player-moving');
      };
    }
    function onEscape(event: KeyboardEvent) {
      if (event.key !== 'Escape' || event.defaultPrevented) return;
      if (document.querySelector('dialog[open], [popover="auto"]:popover-open')) return;
      event.preventDefault();
      dismiss();
    }
    document.addEventListener('keydown', onEscape);
    mobile.addEventListener('change', closeMobilePlayer);
    return () => {
      document.removeEventListener('keydown', onEscape);
      mobile.removeEventListener('change', closeMobilePlayer);
      slide.current?.cancel();
      slide.current = null;
      inspector.classList.remove('player-expanded', 'player-moving');
      collapse = undefined;
    };
  }, [expanded]);
  return createPortal(
    <>
      <button
        ref={button}
        className="mobile-player-toggle"
        type="button"
        aria-expanded={expanded}
        aria-controls="cover player details"
        aria-describedby={expanded ? undefined : 'mini-player-status'}
        aria-label={
          expanded ? t('收起播放器', 'Collapse player') : t('展开播放器', 'Expand player') + ' · ' + title
        }
        onClick={() => (expanded ? dismiss() : setExpanded(true))}
      >
        <Icon name="chevronDown" size={17} />
        <span className="mini-caption">
          <b>{title}</b>
          <small id="mini-player-status">
            {!expanded && state.phase === 'loading' && signal ? (
              <ReadFeedback signal={signal} layout="compact" fallback={statusText(state)} />
            ) : (
              statusText(state)
            )}
          </small>
        </span>
      </button>
      <span className="mini-meter" aria-hidden="true">
        <span style={{ transform: `scaleX(${progress})` }} />
      </span>
    </>,
    heading,
  );
}
