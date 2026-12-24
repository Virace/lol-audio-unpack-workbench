import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Icon } from '../shared/Icon';
import { t, useLanguage } from '../shared/i18n';
import { locationHighlight } from '../shared/interaction';
import type { Mode } from '../shared/navigation';
import { has, lifetime } from '../shared/runtime';
import { chapterTitle, tourSteps, type Chapter, type TourRequest } from './tour-steps';
import './tour.css';

const key = 'lau.tour.v1';
const requests = new EventTarget();

export function requestTour(chapter: TourRequest) {
  requests.dispatchEvent(new CustomEvent('start', { detail: chapter }));
}

const navigation: Record<Chapter, string[]> = {
  find: ['#mobile-mode', '#game-source', '#find-tab'],
  favorites: ['#mobile-mode', '#library-source', '#find-tab'],
  batch: ['#mobile-mode', '#batch-tab'],
};

function visibleTarget(selector: string, container?: Element) {
  const bounds = container?.getBoundingClientRect();
  return Array.from(document.querySelectorAll(selector)).find((node) => {
    const { width, height, left, top, right, bottom } = node.getBoundingClientRect();
    if (bounds && (top < bounds.top || bottom > bounds.bottom)) return false;
    return width && height && right > 0 && left < innerWidth && bottom > 0 && top < innerHeight;
  });
}

// 只用 CDN 且尚未入库时，本机服务可能持续处于首次配置状态。
const canRememberTour = () => has('browserPreferences') || has('setup');

function firstVisit() {
  if (!canRememberTour()) return true;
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

function Walkthrough({ request, finish }: { request: TourRequest; finish: () => void }) {
  const language = useLanguage();
  const [index, step] = useState(0);
  const steps = tourSteps(request);
  const { selector, title, body, chapter, offline } = steps[index];
  const ordinal = index - steps.findIndex((item) => item.chapter === chapter) + 1;
  const last = index === steps.length - 1;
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
    // 章节可从任何页面重播。没有对应控件时指向入口，不切换真实来源或移动列表。
    const observer = new ResizeObserver(measure);
    // 头像进度收起或最近名单出现时，选中行会移动，行高本身没有变。
    const roster = chapter === 'find' && ordinal === 1 ? visibleTarget('#roster') : undefined;
    if (roster) observer.observe(roster);
    const highlight = locationHighlight();
    let clearHighlight: (() => void) | undefined;
    let current: Element | undefined;
    function measure() {
      const active = roster ? visibleTarget('#roster .roster-item.active', roster) : undefined;
      const target =
        visibleTarget(`#offline-page [data-chapter="${chapter}"] li:nth-child(${ordinal})`) ??
        active ??
        visibleTarget(selector) ??
        (chapter === 'find' ? visibleTarget('#results') : undefined) ??
        navigation[chapter].map((id) => visibleTarget(id)).find(Boolean) ??
        document.querySelector('.topbar')!;
      if (current !== target) {
        if (current) observer.unobserve(current);
        if (target === active) clearHighlight = highlight(target);
        observer.observe(target);
        current = target;
      }
      place(target, focus.current!, panel.current!);
    }
    measure();
    observer.observe(panel.current!);
    window.addEventListener('resize', measure);
    return () => {
      clearHighlight?.();
      observer.disconnect();
      window.removeEventListener('resize', measure);
    };
  }, [selector, chapter, ordinal, language]);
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
            <small>{chapterTitle(chapter)}</small>
            <small>
              {index + 1} / {steps.length}
            </small>
          </div>
          <b id="tour-title">{title}</b>
          <p id="tour-text">
            {body}
            {offline && <strong>{t('离线版专属功能', 'Offline app only')}</strong>}
          </p>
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
  const [active, open] = useState<TourRequest>();
  const tried = useRef(false);
  useEffect(() => {
    function start(event: Event) {
      tried.current = true;
      open((event as CustomEvent<TourRequest>).detail);
    }
    requests.addEventListener('start', start, { signal: lifetime });
    return () => requests.removeEventListener('start', start);
  }, []);
  useEffect(() => {
    if (tried.current || mode === 'welcome' || mode === 'batch') return;
    if ((has('setup') && !onboarding) || !firstVisit()) {
      tried.current = true;
      return;
    }
    // 首次选择目录时可能另有资料语言提示。等它关闭，再启动这一轮教程。
    function start() {
      if (tried.current || lifetime.aborted || document.querySelector('dialog[open]')) return;
      tried.current = true;
      open('all');
    }
    const frame = requestAnimationFrame(start);
    document.addEventListener('close', start, true);
    return () => {
      cancelAnimationFrame(frame);
      document.removeEventListener('close', start, true);
    };
  }, [mode, onboarding]);
  return (
    active && (
      <Walkthrough
        request={active}
        finish={() => {
          open(undefined);
          if (canRememberTour()) {
            try {
              localStorage.setItem(key, 'done');
            } catch {
              /* 禁用站点存储时本次挂载仍只自动展示一次。 */
            }
          }
        }}
      />
    )
  );
}
