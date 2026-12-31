import { useLayoutEffect, useRef, useSyncExternalStore } from 'react';
import { formatNumber, t, useLanguage } from '../shared/i18n';
import { localizedError, requestSuffix } from '../shared/http';
import { batchActionLabel, historyError, statusText } from './task-view';
import { failureStage, linkConflictHint } from './task-report';
import type { Task, TaskResult } from './task-types';

type Receipt = {
  id: string;
  batch: boolean;
  result?: TaskResult;
  status: Task['status'];
  action: Task['action'];
  issue: () => string;
  open?: () => void;
  library?: () => void;
  details?: () => void;
};

// 只保留当前主任务的回执。切页和改语言时可重读，下一次受理后旧报告已不可查询。
let current: Receipt | undefined;
const listeners = new Set<() => void>();
function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}
export function clearReceipt(nextId?: string) {
  if (!current || current.id === nextId) return;
  current = undefined;
  listeners.forEach((notify) => notify());
}
export function publishReceipt(task: Task, actions: Pick<Receipt, 'open' | 'library' | 'details'>) {
  const { id, kind, action, status, result, request_id } = task;
  current = {
    id,
    batch: kind === 'batch',
    action,
    status,
    result,
    ...actions,
    issue: () => {
      const reason =
        historyError(result) || historyError(task) || localizedError(task) || (result && localizedError(result));
      return reason || status === 'failed' ? (reason || '') + requestSuffix(request_id) : '';
    },
  };
  listeners.forEach((notify) => notify());
}

function libraryCount(added: number, reused: number) {
  const a = formatNumber(added),
    r = formatNumber(reused);
  return t(`新增 ${a} · 复用 ${r}`, `${a} new · ${r} reused`);
}

function summary({ status, action, result }: Receipt) {
  const counts = result?.totals?.batch;
  const parts: string[] = [];
  if (status !== 'ok') parts.push(statusText(status));
  if (counts && Number.isInteger(counts.completed)) {
    const n = formatNumber(counts.completed);
    if (action === 'archive') {
      parts.push(
        t(`已保存 ${n} 条`, `Saved ${n} ${counts.completed === 1 ? 'track' : 'tracks'}`),
        libraryCount(counts.written, counts.reused),
      );
    } else {
      parts.push(t(`已导出 ${n} 个文件`, `Exported ${n} ${counts.completed === 1 ? 'file' : 'files'}`));
      if (counts.reused) parts.push(t('文件复用 ', 'Files reused ') + formatNumber(counts.reused));
    }
  } else {
    parts.push(batchActionLabel(action));
    if (status === 'ok') parts.push(statusText(status));
  }
  let added = 0,
    reused = 0;
  const issues = new Set<string>();
  for (const row of result?.targets ?? []) {
    if (row.originals) {
      added += row.originals.added;
      reused += row.originals.reused;
    }
    if (row.unavailable) issues.add(t('未取到', 'Unavailable'));
    for (const e of row.archive_errors ?? []) issues.add(failureStage(e.stage) || t('入库失败', 'Library errors'));
    for (const e of row.export_errors ?? []) {
      issues.add(failureStage(e.stage) || t('文件导出失败', 'Export errors'));
      const guidance = linkConflictHint(e.error_code);
      if (guidance) issues.add(guidance);
      if (e.error_code === 'hardlink_creation_failed') issues.add(localizedError(e));
    }
  }
  if (action === 'export' && (added || reused))
    parts.push(t('媒体库', 'Library') + ' · ' + libraryCount(added, reused));
  if (!issues.size && counts?.unavailable)
    issues.add(t('未完成 ', 'Not completed ') + formatNumber(counts.unavailable));
  return [...parts, ...issues].join(' · ');
}

export function TaskReceipt({ batch = false, compact = false }: { batch?: boolean; compact?: boolean }) {
  useLanguage();
  const receipt = useSyncExternalStore(subscribe, () => current);
  const panel = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    // 只复位右栏明细，不移动声音列表或抢走焦点。
    const details = panel.current?.closest('#details');
    if (details) details.scrollTop = 0;
  }, [receipt?.id]);
  if (!receipt || receipt.batch !== batch) return null;
  const { status, open, library, details, issue } = receipt;
  const failed = status === 'partial' || status === 'failed';
  return (
    <div
      ref={panel}
      className="task-receipt"
      id={batch ? 'batch-finished' : compact ? 'mini-finished' : 'find-finished'}
      role="status"
    >
      <span>{summary(receipt)}</span>
      <span className="batch-error">{issue()}</span>
      <div>
        {open && (
          <button data-folder="" onClick={open}>
            {t('打开目录', 'Open folder')}
          </button>
        )}
        {library && (
          <button data-library="" onClick={library}>
            {t('查看媒体库', 'View library')}
          </button>
        )}
        {details && (
          <button data-receipt-details="" onClick={details}>
            {failed ? t('失败明细', 'Failure details') : t('查看记录', 'History')}
          </button>
        )}
        <button onClick={() => clearReceipt()}>{t('关闭', 'Dismiss')}</button>
      </div>
    </div>
  );
}
