import { useEffect, useRef, useState } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { has, lifetime } from '../shared/runtime';
import { formatNumber, t, useLanguage } from '../shared/i18n';
import { sourceLabel } from '../shared/track-labels';
import type { Task } from './task-types';
import { active, modeText, progressCount } from './task-view';

function taskTitle(task: Task) {
  if (task.disconnected) return t('任务状态待确认', 'Task status unknown');
  if (task.status === 'cancelling') return t('正在取消', 'Cancelling');
  if (!task.overall?.total) return t('正在准备任务', 'Preparing task');
  return (
    {
      archive: t('正在入库', 'Saving to library'),
      export: t('正在导出', 'Exporting'),
      audit: t('正在检查事件', 'Checking events'),
    }[task.action] || t('处理中', 'Processing')
  );
}

function currentItem(task: Task) {
  if (task.disconnected) return t('恢复连接后核对任务', 'Check the task after reconnecting');
  const { target, phase, total = 0, completed = 0, merged = 0, unavailable = 0 } = task.progress ?? {};
  const media =
    phase === 'media' && (total || merged)
      ? `${t('媒体', 'Media')} ${formatNumber(completed + merged + unavailable)}/${formatNumber(total + merged)}`
      : '';
  const name = task.overall?.object_name || target;
  return [name && sourceLabel(name), modeText(task.overall?.mode), media].filter(Boolean).join(' · ');
}

type Props = { task?: Task | null; inspect?: () => void; cancel?: () => void };

// 总进度按界面对象或清单条数计，媒体计数只出现在当前处理项。
export function TaskProgress({ task, inspect, cancel }: Props) {
  useLanguage();
  if (!task || !active(task)) return null;
  const now = currentItem(task);
  const title = taskTitle(task);
  const overall = task.overall;
  const count = task.disconnected ? '' : progressCount(overall);
  const seconds = task.elapsed;
  return (
    <>
      {inspect && has('history') && has('batch') && (
        <button
          className="run-details"
          type="button"
          aria-label={t('查看任务记录', 'View task history')}
          onClick={inspect}
        />
      )}
      <div className="run-main" data-disconnected={task.disconnected || undefined}>
        <strong id={inspect ? 'global-task-title' : undefined} role="status" title={title}>
          {title}
        </strong>
        {count && (
          <span className="run-count" title={count}>
            {count}
          </span>
        )}
      </div>
      <progress
        className="loading-meter"
        aria-label={t('任务总进度', 'Overall task progress')}
        max={overall?.total || undefined}
        value={overall?.total ? overall.completed : undefined}
        aria-valuetext={count ? t('已处理 ', 'Processed ') + count : undefined}
      />
      <div className="run-now">
        <span title={now}>{now}</span>
        {seconds != null && (
          <time>
            {Math.floor(seconds / 60)}:{String(Math.floor(seconds % 60)).padStart(2, '0')}
          </time>
        )}
        <button
          type="button"
          className="btn btn-ghost btn-xs"
          data-stop=""
          aria-label={t('取消任务', 'Cancel task')}
          title={t('取消任务', 'Cancel task')}
          hidden={!has('cancel') || !cancel}
          disabled={task.status !== 'running' || !!task.disconnected}
          onClick={cancel}
        >
          {t('取消', 'Cancel')}
        </button>
      </div>
    </>
  );
}

function FloatingTask({ host, ...props }: Props & { host: HTMLElement }) {
  useLanguage();
  const [expanded, expand] = useState(false);
  const card = useRef<HTMLElement>(null);
  const handle = useRef<HTMLButtonElement>(null);
  const drag = useRef<{ id: number; start: number; top: number; moved: boolean } | null>(null);

  // 触屏没有悬停。点外部收起浮层，同一次点击仍交给下面的控件。
  useEffect(() => {
    if (!expanded) return;
    const outside = (event: PointerEvent) => {
      if (!host.contains(event.target as Node)) expand(false);
    };
    document.addEventListener('pointerdown', outside, true);
    return () => document.removeEventListener('pointerdown', outside, true);
  }, [expanded, host]);

  // 纵向位置只保留到当前工作台卸载，轮询和临时切回批量页都不重置。
  function move(top: number) {
    host.style.setProperty('--task-top', Math.max(0, Math.min(top, host.clientHeight)) + 'px');
  }

  const hint = t('上下拖动或用上下方向键移动', 'Drag vertically or use the Up and Down arrow keys');
  return (
    <aside
      ref={card}
      id="global-task"
      className="live-task"
      aria-labelledby="global-task-title"
      data-expanded={expanded}
      onPointerLeave={(event) => {
        if (
          event.pointerType === 'mouse' &&
          !event.currentTarget.querySelector(':focus-visible:not(.task-handle)')
        )
          expand(false);
      }}
      onFocus={(event) => {
        if (event.target.matches(':focus-visible')) expand(true);
      }}
      onBlur={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget)) expand(false);
      }}
      onKeyDown={(event) => {
        if (event.key !== 'Escape') return;
        event.stopPropagation();
        handle.current?.focus({ preventScroll: true });
        expand(false);
      }}
    >
      <button
        type="button"
        ref={handle}
        className="task-handle"
        title={hint}
        aria-label={
          expanded ? t('收起任务进度', 'Collapse task progress') : t('展开任务进度', 'Expand task progress')
        }
        aria-description={hint}
        aria-expanded={expanded}
        onPointerEnter={(event) => {
          if (event.pointerType === 'mouse' && !event.buttons) expand(true);
        }}
        onPointerDown={(event) => {
          if (!event.isPrimary || event.button !== 0) return;
          event.currentTarget.setPointerCapture(event.pointerId);
          drag.current = { id: event.pointerId, start: event.clientY, top: card.current!.offsetTop, moved: false };
        }}
        onPointerMove={(event) => {
          const origin = drag.current;
          if (origin?.id !== event.pointerId || !event.currentTarget.hasPointerCapture(event.pointerId)) return;
          const dy = event.clientY - origin.start;
          if (!origin.moved && Math.abs(dy) < 4) return;
          origin.moved = true;
          move(origin.top + dy);
        }}
        onClick={(event) => {
          if (!event.detail || !drag.current?.moved) expand(!expanded);
        }}
        onKeyDown={(event) => {
          if (event.key !== 'ArrowUp' && event.key !== 'ArrowDown') return;
          event.preventDefault();
          event.stopPropagation();
          move(card.current!.offsetTop + (event.key === 'ArrowUp' ? -24 : 24));
        }}
      />
      <TaskProgress {...props} />
    </aside>
  );
}

let overlay: { host: HTMLElement; root: Root } | undefined;

function mountProgress() {
  const host = document.createElement('div');
  host.className = 'task-anchor';
  host.hidden = true;
  document.body.append(host);
  const root = createRoot(host);
  lifetime.addEventListener(
    'abort',
    () => {
      root.unmount();
      host.remove();
      overlay = undefined;
    },
    { once: true },
  );
  return { host, root };
}

export function globalProgress(
  task: Props['task'],
  batch: boolean,
  inspect: Props['inspect'],
  cancel: Props['cancel'],
) {
  if (!has('tasks') || lifetime.aborted) return;
  const { host, root } = (overlay ??= mountProgress());
  host.hidden = batch || !active(task);
  root.render(host.hidden ? null : <FloatingTask host={host} task={task} inspect={inspect} cancel={cancel} />);
}
