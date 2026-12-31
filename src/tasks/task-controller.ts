import { problem, toast } from '../shared/dialog';
import { errorWithId, localizedError, requestSuffix, type ErrorRecord } from '../shared/http';
import { initOptions } from '../settings/native-startup';
import { t } from '../shared/i18n';
import { directories } from '../shared/paths';
import { updateAvailability } from './ExportButton';
import { globalProgress } from './TaskProgress';
import { clearReceipt, publishReceipt } from './TaskReceipt';
import { confirmCancel, confirmCopy, confirmRepeat, confirmRetry } from './TaskConfirmation';
import { checkHardlinks, linkReason, type LinkConflict } from '../delivery/Hardlinks';
import { updateTask, refreshHistory } from '../batch/batch';
import { active, canSaveOne, historyError, statusText, taskLabel } from './task-view';
import { operations } from '../shared/operations';
import { capabilities, has, lifetime } from '../shared/runtime';
import { singleQuery, startQuery, type SelectionPayload, type StartTask } from './submission';
import type { Task, TaskRecord, TaskResult } from './task-types';

type Host = {
  task: Task | null;
  history: () => void;
  showLibrary: () => void;
  settings: { open_after_export: boolean; output: string };
  openFolder: (path: string, file?: string) => void;
};

// 独立另存不会替换主任务；保留这次失败的最小信息，切换语言时仍可显示原因和排错编号。
class SaveError extends Error {
  constructor(
    private readonly issue: ErrorRecord,
    private readonly partial: boolean,
    readonly requestId?: string,
  ) {
    super();
  }
  override get message() {
    const prefix = this.partial
      ? t('部分完成，', 'Partially complete. ')
      : t('单条另存失败，', 'Could not save the track. ');
    return (
      prefix +
      (localizedError(this.issue) || t('请查看导出目录', 'Check the export folder.')) +
      requestSuffix(this.requestId)
    );
  }
}

const canOpenFolder = () => has('folder') && directories.desktop;

// 只有这两种 400 能确定服务在登记任务之前拒绝了硬链接。断线和任务内的失败不能改为复制。
function rejectedLink(error: unknown): LinkConflict | undefined {
  if (
    !has('hardlinkPreview') ||
    !error ||
    typeof error !== 'object' ||
    !('status' in error) ||
    error.status !== 400
  )
    return;
  const record = 'record' in error ? error.record : error;
  if (!record || typeof record !== 'object' || !('error_code' in record)) return;
  if (record.error_code === 'hardlink_volume_mismatch') return 'different_volume';
  if (record.error_code === 'hardlink_unsupported') return 'unsupported';
}

function historyConflict(status: LinkConflict) {
  return new Error(
    linkReason(status) +
      t(
        '历史任务保留原选项。请恢复原目录的硬链接条件，或按副本新建导出。',
        ' History keeps the original options. Restore hard link support for the folder or start a new export using copies.',
      ),
  );
}

function openResult(ctx: Host, result: TaskResult) {
  const path = result.folder || result.output;
  if (path && canOpenFolder()) ctx.openFolder(path, result.reveal_file);
}

function revealExport(ctx: Host, result?: TaskResult) {
  if (ctx.settings.open_after_export && result?.action === 'export' && result.folder) openResult(ctx, result);
}

function announceResult(ctx: Host, task: Task, batch: boolean) {
  const result = task.result;
  if (has('library') && (result?.action === 'archive' || result?.action === 'export'))
    window.dispatchEvent(new Event('library-changed'));
  if (task.action === 'audit') return;
  const open =
    canOpenFolder() && task.action === 'export' && (result?.folder || result?.output)
      ? () => openResult(ctx, result)
      : undefined;
  const details = has('history') && has('batch') ? ctx.history : undefined;
  const library =
    has('library') && (task.action === 'archive' || result?.targets?.some((row) => row.originals))
      ? ctx.showLibrary
      : undefined;
  publishReceipt(task, { open, details, library });
  if ((task.kind === 'batch') !== batch && task.status !== 'cancelled')
    toast(taskLabel(task) + ' · ' + statusText(task.status), open);
}

export function taskController(ctx: Host, inBatch: () => boolean) {
  let timer: number | undefined;
  let menuAction: string | undefined;
  let generation = 0,
    preparing = false,
    pending = false,
    saving = false,
    checking = false;
  // 只在发起页响应本次提交。其他页会收到进度，刷新后的页面也会恢复任务。
  let ownTask: string | undefined, ownSubmission: string | undefined;
  const channel =
    has('tasks') && typeof BroadcastChannel === 'function' ? new BroadcastChannel('lau-tasks') : null;
  const blocked = () =>
    preparing ||
    pending ||
    checking ||
    saving ||
    active(ctx.task) ||
    !!ctx.task?.side_busy ||
    !!ctx.task?.disconnected;
  const allowed = (count: number) =>
    (count === 1 || capabilities.delivery.multiple === true) &&
    (!blocked() || (count === 1 && !preparing && !pending && !checking && !saving && canSaveOne(ctx.task)));

  function syncExport() {
    // 另一窗口也可能开始或结束任务，已展开的菜单不继续提供旧操作。
    const action = !allowed(1) ? 'wait' : canSaveOne(ctx.task) ? 'save-as' : 'export';
    const menu = document.getElementById('track-menu');
    if (menuAction !== action && menu?.matches(':popover-open')) menu.hidePopover();
    menuAction = action;
    updateAvailability({
      blocked: blocked(),
      singleSave: canSaveOne(ctx.task),
      singleAllowed: allowed(1),
      taskId: ctx.task?.id,
    });
  }

  function render() {
    if (lifetime.aborted || !has('tasks')) return;
    const batch = inBatch();
    if (batch) updateTask(ctx.task);
    globalProgress(ctx.task, batch, ctx.history, cancel);
    syncExport();
  }

  function showTask(task: Task | null, announce = true, submitted = false) {
    if (lifetime.aborted || !has('tasks')) return;
    clearTimeout(timer);
    const old = ctx.task;
    ctx.task = task;
    clearReceipt(task?.id);
    render();
    if (task && (active(task) || task.side_busy)) timer = window.setTimeout(poll, task.disconnected ? 2000 : 450);
    if (task && !active(task) && (task.id === ownTask || (ownSubmission && task.submission === ownSubmission))) {
      ownTask = ownSubmission = undefined;
      if (task.status === 'ok') revealExport(ctx, task.result);
    }
    if (!announce || (!submitted && !active(old))) return;
    if (!task) {
      toast(
        t(
          '本机服务已重启，无法确认上次任务结果，请核对导出目录',
          'The local service restarted. Check the export folder to verify the last task.',
        ),
      );
    } else if (!active(task) && (submitted || task.id === old?.id)) {
      announceResult(ctx, task, inBatch());
    }
  }

  async function poll() {
    if (pending || lifetime.aborted || !has('tasks')) return;
    // 切回前台会提前查询，断线重试也始终只保留一个计时器。
    clearTimeout(timer);
    const request = ++generation;
    let next: Task | null;
    try {
      next = await operations.task();
    } catch {
      if (request !== generation) return;
      const task = ctx.task;
      if (task && (active(task) || task.side_busy)) showTask({ ...task, disconnected: true });
      else timer = window.setTimeout(poll, 2000);
      return;
    }
    if (request === generation) {
      // 回包丢失的短任务可能在首次查到时就已结束，仍需刷新媒体库并提示结果。
      const recovered = checking && !!ownSubmission && next?.submission === ownSubmission;
      checking = false;
      showTask(next, true, recovered);
    }
  }

  async function submit(run: () => Promise<Task>, submission?: string, cancelling = false) {
    if (lifetime.aborted || !has('tasks'))
      throw new Error(t('当前工作台不支持提交任务。', 'Tasks are unavailable in this workbench.'));
    if (pending || checking)
      throw new Error(t('正在确认上次提交，请稍候', 'Checking the previous submission. Please wait.'));
    if (!cancelling && blocked()) throw new Error(t('请等待当前任务结束', 'Wait for the current task to finish.'));
    pending = true;
    if (!cancelling) {
      ownTask = undefined;
      ownSubmission = submission;
    }
    clearTimeout(timer);
    ++generation;
    render();
    let result: Task;
    try {
      result = await run();
    } catch (error) {
      // 未收到提交回包时先取回当前状态，不自动再发一次写入。
      pending = false;
      if (lifetime.aborted) throw error;
      if (rejectedLink(error)) {
        ownSubmission = undefined;
        render();
        throw error;
      }
      checking = true;
      await poll();
      if (lifetime.aborted) throw error;
      if (checking) render();
      if (
        error instanceof Error &&
        'status' in error &&
        error.status === 0 &&
        submission &&
        ctx.task?.submission === submission
      ) {
        channel?.postMessage('refresh');
        return ctx.task;
      }
      throw error;
    }
    pending = false;
    if (lifetime.aborted) return result;
    if (!cancelling) ownTask = result.id;
    showTask(result, true, !cancelling);
    channel?.postMessage('refresh');
    return result;
  }

  async function cancel() {
    const task = ctx.task;
    if (!has('cancel') || task?.status !== 'running' || pending || task.disconnected) return;
    const yes = await confirmCancel(task);
    if (!yes || ctx.task?.id !== task.id || ctx.task.status !== 'running') return;
    try {
      await submit(() => operations.cancel({ id: task.id }), undefined, true);
    } catch (err) {
      problem(err);
    }
  }

  const start: StartTask = async (payload, signal, onCopy) => {
    const submission = crypto.randomUUID();
    const query = startQuery(payload, submission);
    if (signal.aborted || lifetime.aborted || blocked()) return 'cancel';
    if (query.action !== 'export' || !query.hardlink || !has('hardlinkPreview')) {
      await submit(() => operations.start(query), submission);
      return 'started';
    }
    preparing = true;
    render();
    try {
      let status = await checkHardlinks({ output: query.output }, signal);
      if (signal.aborted || lifetime.aborted) return 'cancel';
      if (status === 'available' || status === 'unknown') {
        preparing = false;
        try {
          await submit(() => operations.start(query), submission);
          return 'started';
        } catch (error) {
          const conflict = rejectedLink(error);
          if (!conflict) throw error;
          status = conflict;
          preparing = true;
          render();
        }
      }
      if (signal.aborted || lifetime.aborted) return 'cancel';
      const choice = await confirmCopy(status, query.output, AbortSignal.any([signal, lifetime]));
      if (choice !== 'yes') return choice === 'back' ? 'change' : 'cancel';
      if (signal.aborted || lifetime.aborted) return 'cancel';
      onCopy?.();
      preparing = false;
      const copy = { ...query, hardlink: false };
      await submit(() => operations.start(copy), submission);
      return 'started';
    } finally {
      if (preparing) {
        preparing = false;
        render();
      }
    }
  };

  async function retry(record: TaskRecord, failedOnly: boolean) {
    if (
      !has('retry') ||
      ctx.task?.id !== record.task_id ||
      record.action === 'audit' ||
      ctx.task.action === 'audit'
    )
      throw new Error(
        t('当前任务已变化，请重新选择任务记录', 'The task has changed. Select it again in Task history.'),
      );
    if (failedOnly ? !ctx.task.retryable : !(await confirmRetry(record, ctx.task))) return;
    if (lifetime.aborted || ctx.task?.id !== record.task_id || blocked()) return;
    const run = failedOnly ? operations.retryFailed : operations.retry;
    const output = ctx.task.result?.output;
    if (has('hardlinkPreview') && (record.hardlink ?? record.options.hardlink) && output) {
      const status = await checkHardlinks({ output }, lifetime);
      if (status === 'different_volume' || status === 'unsupported') throw historyConflict(status);
      if (ctx.task?.id !== record.task_id || blocked()) return;
    }
    try {
      return await submit(() => run({ id: record.task_id }));
    } catch (error) {
      const conflict = rejectedLink(error);
      throw conflict ? historyConflict(conflict) : error;
    }
  }

  async function independent(payload: SelectionPayload, taskId: string) {
    if (lifetime.aborted || !allowed(1) || ctx.task?.id !== taskId || !canSaveOne(ctx.task))
      throw new Error(t('当前任务已变化，请重新打开导出窗口', 'The task has changed. Reopen the export dialog.'));
    const query = singleQuery(payload, taskId);
    saving = true;
    render();
    try {
      const result = await operations.saveSingle(query);
      if (lifetime.aborted) return;
      if (has('library')) window.dispatchEvent(new Event('library-changed'));
      if (result.status !== 'ok') {
        const row = result.targets?.[0];
        const { error, error_code, error_params, cause } = row?.error ? row : row?.export_errors?.[0] || result;
        throw new SaveError(
          { error, error_code, error_params, cause },
          result.status === 'partial',
          result.request_id,
        );
      }
      revealExport(ctx, result);
      const issue = historyError(result);
      if (issue) toast(issue + requestSuffix(result.request_id));
      else toast(t('单条另存完成', 'Track saved'), canOpenFolder() ? () => openResult(ctx, result) : undefined);
    } finally {
      saving = false;
      if (!lifetime.aborted) {
        render();
        channel?.postMessage('refresh');
        if (has('history')) {
          channel?.postMessage('records');
          refreshHistory();
        }
        void poll();
      }
    }
  }

  async function repeat(record: TaskRecord) {
    if (blocked() || !has('history') || !record.repeatable || record.action !== 'export') return;
    const { id } = record;
    if (!id)
      throw new Error(t('这条任务记录已不存在，请刷新列表', 'This record no longer exists. Refresh the list.'));
    // 默认目录的历史重跑只接受当前服务配置，不受本窗口首次接收的 --output 影响。
    let destination = ctx.settings.output;
    if (!record.save_as && has('hardlinkPreview')) {
      preparing = true;
      render();
      try {
        const info = await operations.init(initOptions(has('preselection')), lifetime);
        if (info.moving)
          throw new Error(t('媒体库正在迁移，请稍后重试。', 'The library is moving. Try again later.'));
        if (info.output_error || info.outputError)
          throw new Error(info.output_error ? errorWithId(info.output_error) : info.outputError);
        destination = info.paths.output;
      } finally {
        preparing = false;
        render();
      }
    }
    if (lifetime.aborted || blocked()) return;
    const output = await confirmRepeat(record, destination);
    if (!output || blocked()) return;
    const submission = crypto.randomUUID();
    try {
      return await submit(() => operations.repeat({ id, output, submission }), submission);
    } catch (error) {
      const conflict = rejectedLink(error);
      throw conflict ? historyConflict(conflict) : error;
    }
  }

  if (channel)
    channel.onmessage = (event) => {
      if (event.data === 'records' && has('history')) refreshHistory();
      if (event.data === 'refresh') void poll();
    };
  if (has('tasks')) {
    window.addEventListener('focus', poll, { signal: lifetime });
    document.addEventListener(
      'visibilitychange',
      () => {
        if (!document.hidden) void poll();
      },
      { signal: lifetime },
    );
    // 服务已受理的任务不因页面关闭而取消。这里只停掉本页拥有的轮询和跨页通知。
    lifetime.addEventListener(
      'abort',
      () => {
        ++generation;
        clearTimeout(timer);
        clearReceipt();
        channel?.close();
      },
      { once: true },
    );
  }
  const commands = {
    start,
    blocked,
    cancel,
    syncExport,
    repeat,
    independent,
    allowed,
    recordsChanged: () => {
      if (!lifetime.aborted && has('history')) channel?.postMessage('records');
    },
    retryFailed: (r: TaskRecord) => retry(r, true),
    retry: (r: TaskRecord) => retry(r, false),
  };
  return { commands, render, showTask, poll };
}
