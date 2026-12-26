import type { CallContext, ReadProgress } from '../../contract/v1';
import { beginRead, type CancelCause, type ReadResult } from './read-trace';
export type { CancelCause as Cancellation } from './read-trace';

const cancellations = new WeakMap<DOMException, CancelCause>();
export function cancellationOf(signal: AbortSignal) {
  return cancellations.get(signal.reason);
}
export function cancelRead(controller: AbortController, cause: CancelCause) {
  const reason = new DOMException('Aborted', 'AbortError');
  cancellations.set(reason, cause);
  controller.abort(reason);
}

type Snapshot = Pick<ReadProgress, 'role' | 'phase' | 'attempt' | 'max_attempts' | 'completed' | 'total'> & {
  bytes: number;
};
const count = (n: unknown): n is number => Number.isSafeInteger(n) && Number(n) >= 0;
const phases = ['waiting', 'reading', 'processing', 'retrying', 'cached'];

let volatile = false;
const storageListeners = new Set<() => void>();
export const memoryOnly = () => volatile;
export function onCacheChange(listener: () => void) {
  storageListeners.add(listener);
  return () => storageListeners.delete(listener);
}

// 一个界面动作可以串行或并发发起多个调用。进度只通知该动作的小块文字，避免重建整个名单。
class ReadMeter {
  private listeners = new Set<() => void>();
  private snapshot?: Snapshot;
  private dirty = false;
  private timer?: number;
  private samples: { at: number; bytes: number }[] = [];
  private lastTransfer?: string;
  private speed?: number;
  private executions = new Map<string, number>();
  private bytes = 0;
  private current?: ReadProgress;
  private pending = new Map<string, ReadProgress | undefined>();

  subscribe = (fn: () => void) => {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  };
  read = () => this.snapshot;
  // 网速按操作采样，独立于单个请求的开始和结束。
  rate = () => this.speed;
  start(ctx: CallContext) {
    this.pending.set(ctx.request_id, undefined);
  }
  finish(ctx: CallContext) {
    this.pending.delete(ctx.request_id);
    // 已经退出的订阅不能继续显示为本批次的阶段，尚未回报的请求也不能假定为读取中。
    if (this.current?.request_id === ctx.request_id) {
      this.current = undefined;
      for (const active of this.pending.values()) {
        if (active) this.current = active;
        if (active?.phase === 'reading') break;
      }
      if (!this.pending.size) this.samples.length = 0;
      this.refresh();
    }
  }

  accept(event: ReadProgress, delta: number) {
    const { execution_id: key, execution_bytes: loaded } = event;
    if (typeof key === 'string' && key && key.length <= 160 && count(loaded)) {
      const before = this.executions.get(key) ?? 0;
      delta = Math.max(0, loaded - before);
      this.executions.set(key, Math.max(before, loaded));
      if (this.executions.size > 4096) this.executions.delete(this.executions.keys().next().value!);
    }
    const previous = this.current;
    this.pending.set(event.request_id, event);
    this.current = event;
    // 单个请求离开读取阶段后重新积累样本。并发读取中只让实际传输方的重试中断采样。
    if (
      event.phase !== 'reading' &&
      (this.pending.size === 1 || (event.phase === 'retrying' && event.request_id === this.lastTransfer))
    ) {
      this.samples.length = 0;
      this.speed = undefined;
    }
    if (event.storage === 'memory' && !volatile) {
      volatile = true;
      for (const listener of storageListeners) listener();
    }
    if (delta > 0 && event.phase !== 'cached') {
      this.bytes += delta;
    }
    if (delta > 0 && event.phase === 'reading') {
      this.lastTransfer = event.request_id;
      const at = performance.now();
      const last = this.samples.at(-1);
      if (last && at - last.at < 80) last.bytes = this.bytes;
      else this.samples.push({ at, bytes: this.bytes });
      while (this.samples.length && at - this.samples[0].at > 2000) this.samples.shift();
    }
    if (this.timer === undefined || (previous?.phase !== event.phase && this.pending.size === 1)) this.refresh();
    else this.dirty = true;
  }

  private refresh = () => {
    clearTimeout(this.timer);
    this.timer = undefined;
    this.dirty = false;
    let event = this.current;
    const now = performance.now();
    const first = this.samples[0];
    const last = this.samples.at(-1);
    // 聚合时只让仍在读取的请求携带速度。单个操作进入等待、处理、缓存或重试即撤掉旧读速。
    const recent = last && now - last.at < 1250;
    if (recent && event?.phase !== 'reading' && event?.phase !== 'retrying' && this.pending.size > 1) {
      const transfer = this.lastTransfer && this.pending.get(this.lastTransfer);
      if (transfer && transfer.phase === 'reading') event = transfer;
    }
    if (!recent || event?.phase !== 'reading') {
      this.speed = undefined;
      if (!recent) this.samples.length = 0;
    } else if (now - first.at >= 250 && last.bytes > first.bytes)
      this.speed = ((last.bytes - first.bytes) * 1000) / (now - first.at);
    this.snapshot = event && {
      phase: event.phase,
      role: event.role === 'GAME' || event.role === 'LCU' ? event.role : undefined,
      attempt: count(event.attempt) ? event.attempt : undefined,
      max_attempts: count(event.max_attempts) ? event.max_attempts : undefined,
      completed: count(event.completed) ? event.completed : undefined,
      total: count(event.total) ? event.total : undefined,
      bytes: this.bytes,
    };
    for (const listener of this.listeners) listener();
    if (event || this.speed != null)
      this.timer = window.setTimeout(() => {
        this.timer = undefined;
        if (this.dirty || recent) this.refresh();
      }, 160);
  };
}

const meters = new WeakMap<AbortSignal, ReadMeter>();
const priority = new Set([
  'media',
  'details',
  'lobby',
  'cover',
  'skin-sharing',
  'skin-family',
  'family-media',
  'relations',
  'items',
  'deliver',
  'open',
  'prepareSource',
]);
const foreground = new Set<CallContext>();
const deferred = new Set<() => void>();
export function deferWhileReading(resume: () => void) {
  if (!foreground.size) return false;
  deferred.add(resume);
  return true;
}
export function cancelDeferred(resume: () => void) {
  deferred.delete(resume);
}
const ends = new WeakMap<CallContext, (result: ReadResult) => void>();
export function readMeter(signal: AbortSignal) {
  let meter = meters.get(signal);
  if (!meter) meters.set(signal, (meter = new ReadMeter()));
  return meter;
}

export function observeCall(ctx: CallContext, action: string, signal: AbortSignal) {
  const meter = readMeter(signal);
  const record = beginRead(action, ctx.request_id);
  let sequence = -1;
  let bytes = 0;
  let idle: number | undefined;
  function release() {
    clearTimeout(idle);
    if (!foreground.delete(ctx) || foreground.size) return;
    const waiting = [...deferred];
    deferred.clear();
    for (const resume of waiting) queueMicrotask(resume);
  }
  function cancel() {
    finishRead(ctx, 'cancelled');
  }
  meter.start(ctx);
  if (priority.has(action)) foreground.add(ctx);
  ends.set(ctx, (result) => {
    ctx.signal.removeEventListener('abort', cancel);
    record.end(result, result === 'cancelled' ? cancellationOf(ctx.signal as AbortSignal) : undefined);
    meter.finish(ctx);
    release();
  });
  ctx.onReadTrace = record.trace;
  ctx.onReadProgress = (event) => {
    if (
      !event ||
      ctx.signal.aborted ||
      !ends.has(ctx) ||
      event.request_id !== ctx.request_id ||
      !count(event.sequence) ||
      event.sequence <= sequence ||
      !phases.includes(event.phase) ||
      !count(event.received_bytes) ||
      event.received_bytes < bytes
    )
      return;
    sequence = event.sequence;
    // 试听会话可能在等播放许可或保留着已缓冲的流。仅在它实际读取时阻止后台任务起跑。
    if (action === 'preview') {
      if (event.phase === 'reading' || event.phase === 'waiting' || event.phase === 'retrying') {
        foreground.add(ctx);
        clearTimeout(idle);
        idle = window.setTimeout(release, 1200);
      } else release();
    }
    meter.accept(event, event.received_bytes - bytes);
    bytes = event.received_bytes;
  };
  if (ctx.signal.aborted) cancel();
  else ctx.signal.addEventListener('abort', cancel, { once: true });
}

export function finishRead(ctx: CallContext, result: ReadResult) {
  const end = ends.get(ctx);
  if (!end) return;
  ends.delete(ctx);
  end(result);
}

// 空图片、无媒体、单项失败与整次读取失败在记录中各自可辨。宿主 Blob 可能来自另一窗口。
function readOutcome(result: unknown): ReadResult {
  if (ArrayBuffer.isView(result)) return result.byteLength ? 'success' : 'empty';
  if (Array.isArray(result)) {
    if (!result.length) return 'empty';
    const failed = result.filter((row) => row?.error).length;
    return failed === result.length ? 'failed' : failed ? 'partial' : 'success';
  }
  if (result && typeof result === 'object') {
    if ('size' in result && result.size === 0 && Object.prototype.toString.call(result) === '[object Blob]')
      return 'empty';
    if ('stamp' in result) {
      if (
        ('warnings' in result && Array.isArray(result.warnings) && result.warnings.length) ||
        ('warning_details' in result && Array.isArray(result.warning_details) && result.warning_details.length)
      )
        return 'partial';
      const rows = 'tracks' in result ? result.tracks : 'events' in result ? result.events : undefined;
      if (Array.isArray(rows) && !rows.length) return 'empty';
    }
  }
  return 'success';
}

export async function readCall<T>(ctx: CallContext, operation: () => Promise<T>): Promise<T> {
  try {
    ctx.signal.throwIfAborted();
    const result = await operation();
    ctx.signal.throwIfAborted();
    if (ends.has(ctx)) finishRead(ctx, readOutcome(result));
    return result;
  } catch (error) {
    finishRead(
      ctx,
      ctx.signal.aborted || (error as { name?: string })?.name === 'AbortError' ? 'cancelled' : 'failed',
    );
    throw error;
  }
}
