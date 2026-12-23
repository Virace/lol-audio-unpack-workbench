import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Icon } from '../shared/Icon';
import { t, useLanguage } from '../shared/i18n';
import type { Mode } from '../shared/navigation';
import { has, lifetime } from '../shared/runtime';
import { tourSteps } from './tour-steps';
import './tour.css';

const key = 'lau.tour.v1';

function firstVisit() {
  if (!has('browserPreferences')) return true;
  try {
    return localStorage.getItem(key) !== 'done';
  } catch {
    return true;
  }
}

// 高亮和提示均在模态层内。只读取目标区域的尺寸，不移动工作台节点或修改当前选择。
function place(target: Element, focus: HTMLElement, panel: HTMLElement) {
  const rect = target.getBoundingClientRect();
  const x = Math.max(3, rect.left),
    y = Math.max(3, rect.top);
  const right = Math.min(innerWidth - 3, rect.right),
    bottom = Math.min(innerHeight - 3, rect.bottom);
  const width = right - x,
    height = bottom - y;
  const w = panel.offsetWidth,
    h = panel.offsetHeight;
  const gap = 14;
  let left = x + (width - w) / 2,
    top = y + (height - h) / 2;
  if (bottom + h + gap <= innerHeight - 8) top = bottom + gap;
  else if (y - h - gap >= 8) top = y - h - gap;
  else if (right + w + gap <= innerWidth - 8) left = right + gap;
  else if (x - w - gap >= 8) left = x - w - gap;
  else top = y + height / 2 > innerHeight / 2 ? 8 : innerHeight - h - 8;
  Object.assign(focus.style, {
    left: x + 'px',
    top: y + 'px',
    width: Math.max(width, 0) + 'px',
    height: Math.max(height, 0) + 'px',
  });
  panel.style.left = Math.max(8, Math.min(left, innerWidth - w - 8)) + 'px';
  panel.style.top = Math.max(8, Math.min(top, innerHeight - h - 8)) + 'px';
}

function Walkthrough({ mode, finish }: { mode: Mode; finish: () => void }) {
  const language = useLanguage();
  const [index, step] = useState(0);
  // 已选清单和任务记录会替换部分面板。每轮固定可见步骤，语言更新时只重读文案。
  const steps = tourSteps(mode);
  const [visible] = useState(() =>
    steps
      .filter(({ selector }) => document.querySelector(selector)?.getClientRects().length)
      .map(({ selector }) => selector),
  );
  const { selector, title, body } = steps.find((item) => item.selector === visible[index]) ?? steps[0];
  const last = index >= visible.length - 1;
  const dialog = useRef<HTMLDialogElement>(null);
  const focus = useRef<HTMLDivElement>(null);
  const panel = useRef<HTMLElement>(null);
  const next = useRef<HTMLButtonElement>(null);
  useLayoutEffect(() => {
    const node = dialog.current!;
    node.showModal();
    next.current?.focus({ preventScroll: true });
    return () => node.close();
  }, []);
  useLayoutEffect(() => {
    const target = document.querySelector(selector) ?? document.querySelector('.topbar')!;
    const measure = () => {
      // 小窗下检索中栏会纵向滚动，批量面板会横向滚动。先露出目标再读取坐标。
      target.scrollIntoView({ block: 'nearest', inline: 'nearest', behavior: 'instant' });
      place(target, focus.current!, panel.current!);
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(target);
    observer.observe(panel.current!);
    window.addEventListener('resize', measure);
    return () => {
      observer.disconnect();
      window.removeEventListener('resize', measure);
    };
  }, [mode, selector, language]);
  function forward() {
    if (last) finish();
    else step(index + 1);
  }
  return createPortal(
    <dialog
      ref={dialog}
      id="tour"
      aria-labelledby="tour-title"
      aria-describedby="tour-text"
      onCancel={(e) => {
        e.preventDefault();
        finish();
      }}
      onKeyDown={(e) => {
        if (e.key === 'ArrowRight') {
          e.preventDefault();
          forward();
        }
        if (e.key === 'ArrowLeft') {
          e.preventDefault();
          step(Math.max(0, index - 1));
        }
      }}
    >
      <div className="tour-highlight" aria-hidden="true" ref={focus} />
      <section ref={panel}>
        <div aria-live="polite" aria-atomic="true">
          <div className="line">
            <b id="tour-title">{title}</b>
            <small>
              {index + 1} / {Math.max(1, visible.length)}
            </small>
          </div>
          <p id="tour-text">{body}</p>
        </div>
        <footer>
          {!last && (
            <button className="btn btn-sm btn-ghost" onClick={finish}>
              {t('跳过教程', 'Skip tour')}
            </button>
          )}
          {index > 0 && (
            <button className="btn btn-sm btn-sec" onClick={() => step(index - 1)}>
              {t('上一步', 'Back')}
            </button>
          )}
          <button className="btn btn-sm btn-primary" ref={next} onClick={forward}>
            {last ? t('完成', 'Done') : t('下一步', 'Next')}
            {!last && <Icon name="forward" size={14} />}
          </button>
        </footer>
      </section>
    </dialog>,
    document.body,
  );
}

export function Tour({ mode, onboarding }: { mode: Mode; onboarding: boolean }) {
  useLanguage();
  const [active, open] = useState<Mode>();
  const tried = useRef(false);
  useEffect(() => {
    if (tried.current || mode === 'welcome' || mode === 'batch') return;
    tried.current = true;
    if (has('setup') ? !onboarding : !firstVisit()) return;
    const frame = requestAnimationFrame(() => {
      if (!lifetime.aborted && !document.querySelector('dialog[open]')) open(mode);
    });
    return () => cancelAnimationFrame(frame);
  }, [mode, onboarding]);
  const label = t('使用教程', 'Take a tour');
  return (
    <>
      <button
        className="btn btn-ghost btn-sm"
        id="guide"
        aria-label={label}
        data-tip={label}
        aria-haspopup="dialog"
        onClick={() => open(mode)}
      >
        <Icon name="help" />
        <span>{t('教程', 'Tour')}</span>
      </button>
      {active === mode && (
        <Walkthrough
          mode={mode}
          finish={() => {
            open(undefined);
            if (mode !== 'welcome' && has('browserPreferences')) {
              try {
                localStorage.setItem(key, 'done');
              } catch {
                /* 禁用站点存储时本次挂载仍只自动展示一次。 */
              }
            }
          }}
        />
      )}
    </>
  );
}
