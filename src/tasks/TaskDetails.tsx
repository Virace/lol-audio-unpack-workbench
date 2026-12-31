import { errorText, localizedError, ServiceDisconnected } from '../shared/http';
import { operations } from '../shared/operations';
import { has } from '../shared/runtime';
import type { LogEntry } from '../../contract/v1/operations';
import { formatNumber, t, useLanguage } from '../shared/i18n';
import { Fragment, useEffect, useMemo, useRef, useState } from 'react';
import { CopyNumber } from '../shared/dialog';
import { Icon } from '../shared/Icon';
import { directories, displayFolder } from '../shared/paths';
import { active, historyError, progressCount, statusText, targetCount, taskLabel } from './task-view';
import { date, optionsFor, scopeRows, text, type Names } from './task-history';
import { resultInfo } from './task-report';
import { retryDestination } from './TaskConfirmation';
import { TaskReport } from './TaskReport';
import type { Task, TaskContext, TaskRecord, TaskStatus } from './task-types';

export function Badge({ status }: { status: TaskStatus }) {
  const tone = status === 'ok' ? 'b-ok' : status === 'failed' ? 'b-err' : 'b-CTRL';
  return <span className={'badge ' + tone}>{statusText(status)}</span>;
}

function Log({ id }: { id: string }) {
  const [lines, setLines] = useState<LogEntry[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<unknown>();
  const phases: Record<string, string> = {
    submitted: t('已提交', 'Submitted'),
    start: t('开始处理', 'Started'),
    done: t('来源处理结束', 'Source processed'),
    cancelling: t('已请求取消', 'Cancellation requested'),
    finished: t('任务结束', 'Task ended'),
  };
  const request = useRef<AbortController | null>(null);
  useEffect(() => () => request.current?.abort(), []);
  async function toggle(open: boolean) {
    request.current?.abort();
    setLoading(open);
    if (!open) return;
    const controller = (request.current = new AbortController());
    try {
      const rows = await operations.log({ id }, controller.signal);
      if (!controller.signal.aborted) {
        setError(undefined);
        setLines(rows);
      }
    } catch (err) {
      if (!controller.signal.aborted) setError(err);
    } finally {
      if (!controller.signal.aborted) setLoading(false);
    }
  }
  return (
    <details className="record-log" onToggle={(e) => toggle(e.currentTarget.open)}>
      <summary>
        <span className="loading-label" aria-busy={loading || undefined}>
          {t('本次过程', 'Task activity')}
          {loading && <Icon name="spinner" size={13} />}
        </span>
      </summary>
      <div>
        {error
          ? errorText(error)
          : lines.map((row, index) => (
              <div key={index}>
                {text([
                  date(row.at, true),
                  row.target,
                  phases[row.phase] || row.phase,
                  row.status && statusText(row.status),
                  localizedError({ ...row, error: row.error ?? undefined }),
                ])}
              </div>
            ))}
      </div>
    </details>
  );
}

function Selection({ record, names }: { record: TaskRecord; names: Names }) {
  const [limit, setLimit] = useState(40);
  const lang = useLanguage();
  const { rows, count } = useMemo(() => scopeRows(record, names, limit), [record, names, limit, lang]);
  const n = formatNumber(count);
  return (
    <section data-scope="">
      <div className="record-line">
        <b>{record.retry_failed ? t('重试范围', 'Retry scope') : t('当时选择', 'Original selection')}</b>
        <span>
          {record.targets.length
            ? targetCount(count)
            : t(`${n} 条声音`, `${n} ${count === 1 ? 'track' : 'tracks'}`)}
        </span>
      </div>
      <div className="record-scopes">
        {rows.map(({ name, parts }, index) => (
          <div key={index}>
            <strong>{name}</strong>
            <small>
              {parts.map((part, i) => (
                <Fragment key={i}>
                  {i > 0 && <br />}
                  {part}
                </Fragment>
              ))}
            </small>
          </div>
        ))}
      </div>
      <button className="btn btn-ghost btn-xs" hidden={limit >= count} onClick={() => setLimit((n) => n + 40)}>
        {t('显示更多', 'Show more')}
      </button>
    </section>
  );
}

type Props = { record: TaskRecord; task?: Task | null; ctx: TaskContext; blocked: boolean; names: Names };
type Action = 'repeat' | 'retryFailed' | 'retry';

function Actions({ record, task, ctx, blocked }: Omit<Props, 'names'>) {
  const [error, setError] = useState<{ cause: unknown; requestId?: string }>();
  if (record.action === 'audit')
    return (
      <p className="batch-hint">
        {t(
          '旧版事件检查按目标核对事件与音频的关联，未生成导出文件。',
          'This earlier audit checked event links for each target. It produced no exported files.',
        )}
      </p>
    );
  const { output, folder, reveal_file } = task?.result ?? {};
  const failedNames = task?.result?.targets
    ?.filter(
      (row) =>
        row.status === 'failed' ||
        row.archive_errors?.length ||
        row.export_errors?.length ||
        row.details?.archive_errors ||
        row.details?.export_errors,
    )
    .map((row) => row.object_name || row.target)
    .filter(Boolean);
  const retry = task && ['cancelled', 'failed', 'partial'].includes(record.status);
  async function send(action: Action) {
    if (ctx.blocked()) return;
    setError(undefined);
    try {
      await ctx[action](record);
    } catch (err) {
      if (err instanceof ServiceDisconnected) return;
      const requestId =
        err instanceof Error && 'requestId' in err && typeof err.requestId === 'string'
          ? err.requestId
          : undefined;
      setError({ cause: err, requestId });
    }
  }
  const button = (action: Action, title: string) => (
    <button
      className={'btn btn-sm ' + (action === 'repeat' ? 'btn-primary' : 'btn-sec')}
      data-record-write={action}
      disabled={blocked}
      title={blocked ? t('请等待当前任务结束', 'Wait for the current task to finish') : ''}
      onClick={() => send(action)}
    >
      {title}
    </button>
  );
  return (
    <>
      {has('retry') && task?.retryable && (
        <p data-retry-scope="" className="batch-hint">
          {t('仅补原任务失败项', 'Retry failed items only')} · {targetCount(task.retryable.targets)}
          {!!task.retryable.files &&
            ' · ' + formatNumber(task.retryable.files) + t(' 项', task.retryable.files === 1 ? ' item' : ' items')}
          {' · '}
          {retryDestination(task)}
          {!!failedNames?.length &&
            ' · ' + failedNames.slice(0, 3).join(t('、', ', ')) + (failedNames.length > 3 ? '…' : '')}
        </p>
      )}
      <div className="record-actions">
        {record.action === 'export' && record.repeatable && button('repeat', t('重新执行', 'Repeat export'))}
        {has('retry') && task?.retryable && button('retryFailed', t('仅重试失败项', 'Retry failed items only'))}
        {has('retry') && retry && button('retry', t('按原范围重试', 'Retry original selection'))}
        {has('folder') && directories.desktop && output && (
          <button
            className="btn btn-sec btn-sm"
            data-folder=""
            onClick={() => ctx.openFolder(folder || output, reveal_file)}
          >
            {t('打开所在文件夹', 'Open folder')}
          </button>
        )}
        {has('library') &&
          (record.action === 'archive' || task?.result?.targets?.some((row) => row.originals)) && (
            <button className="btn btn-sec btn-sm" data-library="" onClick={ctx.showLibrary}>
              {t('查看媒体库', 'View library')}
            </button>
          )}
      </div>
      <div className="batch-error" role="alert" data-action-error="">
        {error && errorText(error.cause)}
        {error?.requestId && <CopyNumber number={error.requestId} />}
      </div>
    </>
  );
}

// 归档只保留选择与汇总。过程日志、重试及逐项报告只属于同编号的当前主任务。
export function TaskDetails({ record, task, ctx, blocked, names }: Props) {
  const issue =
    task &&
    (historyError(task.result) ||
      historyError(task) ||
      localizedError(task) ||
      (task.result && localizedError(task.result)));
  const requestId = (issue || ['partial', 'failed'].includes(record.status)) && task?.request_id;
  const overall = record.overall;
  const stats = resultInfo(record.totals || {});
  const duration = record.elapsed
    ? t(`耗时 ${formatNumber(record.elapsed)} 秒`, `Elapsed ${formatNumber(record.elapsed)} s`)
    : t('耗时不足 1 秒', 'Less than 1 s');
  const count = progressCount(overall);
  const progress = !active(record) && count && t('已处理 ', 'Processed ') + count;
  // 只有当前任务持有实际成品路径，不能拿新语言或当前默认目录重建旧记录的去向。
  const saved = task?.result?.folder;
  const filename = task?.result?.reveal_file;
  return (
    <>
      <div className="record-heading">
        <div className="record-line">
          <strong>{taskLabel(record)}</strong>
          <Badge status={record.status} />
        </div>
        <div className="record-meta">
          {text([
            date(record.at),
            !active(record) && record.elapsed != null && duration,
            record.retry_of && t('重试', 'Retry'),
          ])}
        </div>
        <div className="record-options">
          {optionsFor(record).map((line, i) => (
            <div key={i}>{line}</div>
          ))}
        </div>
        {saved && (
          <div>
            {t('已保存到', 'Saved to')}
            <div className="mono">{filename ? displayFolder(saved, filename) : saved}</div>
          </div>
        )}
        {issue && <div className="batch-error">{issue}</div>}
        <div className="record-number">
          {requestId && (
            <>
              {t('排错编号', 'Diagnostic ID')} {requestId} <CopyNumber number={requestId} />
            </>
          )}
        </div>
        <Actions ctx={ctx} record={record} task={task} blocked={blocked} />
      </div>
      {(progress || !!stats.length) && (
        <div className="record-totals">
          {progress}
          {stats.map((line) => (
            <div key={line} className="batch-hint">
              {line}
            </div>
          ))}
        </div>
      )}
      <Selection record={record} names={names} />
      <section data-report="">
        {has('reports') && task?.result?.targets?.length ? (
          <TaskReport id={task.id} result={task.result} rows={task.result.targets} />
        ) : null}
      </section>
      {has('reports') && task && <Log id={task.id} />}
    </>
  );
}
