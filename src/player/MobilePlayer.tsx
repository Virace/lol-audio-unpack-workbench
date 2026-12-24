import { useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Icon } from '../shared/Icon';
import { t } from '../shared/i18n';
import { ReadFeedback } from '../shared/ReadFeedback';
import type { PreviewState } from '../../contract/v1/playback';

const inspector = document.getElementById('inspector')!;
const heading = inspector.querySelector<HTMLElement>('.right-hd')!;
const mobile = window.matchMedia('(max-width: 679px)');
let collapse: (() => void) | undefined;

export function closeMobilePlayer() {
  collapse?.();
}

function clock(seconds: number) {
  return Math.floor(seconds / 60) + ':' + String(Math.floor(seconds % 60)).padStart(2, '0');
}

function statusText({ phase, position, duration }: PreviewState) {
  if (phase === 'loading') return t('加载中…', 'Loading…');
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
  useLayoutEffect(() => {
    if (!expanded) return;
    inspector.classList.add('player-expanded');
    inspector.querySelector<HTMLElement>('.listening-panel')!.scrollTop = 0;
    button.current?.focus({ preventScroll: true });
    collapse = () => {
      if (inspector.contains(document.activeElement)) button.current?.focus({ preventScroll: true });
      setExpanded(false);
    };
    function onEscape(event: KeyboardEvent) {
      if (event.key !== 'Escape' || event.defaultPrevented) return;
      if (document.querySelector('dialog[open], [popover="auto"]:popover-open')) return;
      event.preventDefault();
      closeMobilePlayer();
    }
    document.addEventListener('keydown', onEscape);
    mobile.addEventListener('change', closeMobilePlayer);
    return () => {
      document.removeEventListener('keydown', onEscape);
      mobile.removeEventListener('change', closeMobilePlayer);
      inspector.classList.remove('player-expanded');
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
        onClick={() => setExpanded(!expanded)}
      >
        <Icon name="chevronDown" size={17} />
        <span className="mini-caption">
          <b>{title}</b>
          <small id="mini-player-status">
            {statusText(state)}
            {!expanded && state.phase === 'loading' && signal && <ReadFeedback signal={signal} compact />}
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
