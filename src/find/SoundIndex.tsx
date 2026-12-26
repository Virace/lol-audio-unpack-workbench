import { useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore, type RefObject } from 'react';
import { createPortal } from 'react-dom';
import { Icon } from '../shared/Icon';
import { t } from '../shared/i18n';
import { label } from '../shared/labels';

export type SoundAnchor = { group: string; tag: string; at: number; count: number };

// 工具栏和结果列表有各自的 React 根。只共享入口的挂载点，目录状态始终属于当前列表。
let host: HTMLSpanElement | null = null;
const listeners = new Set<() => void>();
function setHost(next: HTMLSpanElement | null) {
  host = next;
  for (const listener of listeners) listener();
}
function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}
export function SoundIndexSlot() {
  return <span className="toc-slot" ref={setHost} />;
}

type Marks = { scroll: RefObject<HTMLDivElement | null>; count: number; active: number };
export function IndexMarks({ scroll, count, active }: Marks) {
  const [visible, show] = useState(true);
  const [near, hover] = useState(false);
  useEffect(() => {
    const list = scroll.current!;
    let timer = window.setTimeout(() => show(false), 1600);
    const flash = () => {
      show(true);
      clearTimeout(timer);
      timer = window.setTimeout(() => show(false), 1000);
    };
    const approach = (event: PointerEvent) => {
      if (event.pointerType === 'mouse') hover(list.getBoundingClientRect().right - event.clientX < 48);
    };
    const leave = () => hover(false);
    list.addEventListener('scroll', flash);
    list.addEventListener('pointermove', approach);
    list.addEventListener('pointerleave', leave);
    return () => {
      clearTimeout(timer);
      list.removeEventListener('scroll', flash);
      list.removeEventListener('pointermove', approach);
      list.removeEventListener('pointerleave', leave);
    };
  }, [scroll]);
  // 细分特别多时按比例合并刻度，展开的目录仍保留所有可跳转项。
  const marks = Math.min(40, count);
  const here = Math.round((active * (marks - 1)) / (count - 1));
  return (
    <div className="toc-marks" aria-hidden="true" data-visible={visible || near}>
      {Array.from({ length: marks }, (_, i) => (
        <span key={i} className={i === here ? 'here' : ''} />
      ))}
    </div>
  );
}

type Props = {
  anchors: SoundAnchor[];
  active: number;
  dock: boolean;
  pin?: (pinned: boolean) => void;
  jump: (at: number) => void;
};
export function SoundIndex({ anchors, active, dock, pin, jump }: Props) {
  const slot = useSyncExternalStore(subscribe, () => host);
  const button = useRef<HTMLButtonElement>(null);
  const panel = useRef<HTMLElement>(null);
  const [open, show] = useState(false);
  const expanded = open || dock;
  const name = t('声音目录', 'Sound index');
  function close() {
    if (dock) pin?.(false);
    show(false);
    button.current?.focus({ preventScroll: true });
  }
  function focusCurrent() {
    const links = panel.current!.querySelector<HTMLElement>('.toc-links')!;
    const current = links.querySelector<HTMLButtonElement>('[aria-current]') ?? links.querySelector('button');
    current?.focus({ preventScroll: true });
    current?.scrollIntoView({ block: 'nearest' });
  }
  useLayoutEffect(() => {
    if (!open) return;
    focusCurrent();
    const outside = (event: Event) => {
      const target = event.target as Node;
      if (!panel.current?.contains(target) && !button.current?.contains(target)) show(false);
    };
    document.addEventListener('pointerdown', outside, true);
    document.addEventListener('focusin', outside);
    return () => {
      document.removeEventListener('pointerdown', outside, true);
      document.removeEventListener('focusin', outside);
    };
  }, [open]);
  return (
    <>
      {slot &&
        createPortal(
          <button
            ref={button}
            className="toc-toggle toolbar-icon"
            aria-label={name}
            data-tip={name}
            aria-controls={expanded ? 'sound-index' : undefined}
            aria-expanded={expanded}
            onClick={() => (expanded ? close() : show(true))}
            onKeyDown={(event) => {
              if (event.key === 'Escape' && expanded) close();
              if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp') return;
              event.preventDefault();
              event.stopPropagation();
              if (expanded) focusCurrent();
              else show(true);
            }}
          >
            <Icon name="tree" />
            <span>{t('目录', 'Index')}</span>
          </button>,
          slot,
        )}
      {expanded && (
        <nav
          ref={panel}
          id="sound-index"
          aria-label={name}
          className={dock ? 'toc dock' : 'toc'}
          onKeyDown={(event) => {
            if (event.key === 'Escape') close();
            if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp') return;
            event.preventDefault();
            const links = Array.from(event.currentTarget.querySelectorAll<HTMLButtonElement>('.toc-links button'));
            const index = links.indexOf(event.target as HTMLButtonElement);
            if (index < 0) focusCurrent();
            else links[index + (event.key === 'ArrowDown' ? 1 : -1)]?.focus();
          }}
        >
          <div className="toc-title">
            <b>{t('声音目录', 'Index')}</b>
            {pin && (
              <button
                className="toolbar-icon"
                aria-label={dock ? t('取消固定', 'Unpin index') : t('固定目录', 'Pin index')}
                onClick={() => {
                  pin(!dock);
                  show(dock);
                }}
              >
                <Icon name={dock ? 'unpin' : 'pin'} />
              </button>
            )}
            <button className="toolbar-icon" aria-label={t('关闭目录', 'Close index')} onClick={close}>
              <Icon name="close" />
            </button>
          </div>
          <div className="toc-links">
            {anchors.map((item, i) => (
              <div key={item.at}>
                {item.group !== anchors[i - 1]?.group && <strong>{label(item.group)}</strong>}
                <button
                  aria-current={i === active ? 'location' : undefined}
                  onClick={() => {
                    jump(item.at);
                    show(false);
                  }}
                >
                  {label(item.tag)}
                  <small>{item.count}</small>
                </button>
              </div>
            ))}
          </div>
        </nav>
      )}
    </>
  );
}
