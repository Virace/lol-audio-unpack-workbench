import type { ReadTrace } from '../../contract/v1';

export type ReadResult = 'success' | 'empty' | 'partial' | 'failed' | 'cancelled' | 'needs_action';
export type CancelCause = 'out-of-view' | 'dialog' | 'selection' | 'source' | 'playback' | 'closed' | 'user';
type Call = {
  request: string;
  action: string;
  start: number;
  result?: ReadResult;
  duration?: number;
  cancelledBy?: CancelCause;
};
type Attempt = Omit<ReadTrace, 'request_id' | 'execution_id'> & {
  execution: number;
  consumers: Map<Call, ReadTrace['outcome']>;
};

const requests: Call[] = [];
const attempts = new Map<string, Attempt>();
let serial = 0;
const integer = (n: unknown): n is number => Number.isSafeInteger(n) && Number(n) >= 0;

// 只留本窗口近期记录。物理请求按执行标识归并，订阅方另列。禁止把业务载荷、URL 或错误正文写入记录。
export function beginRead(action: string, request: string) {
  const call: Call = { request, action, start: Date.now() };
  requests.push(call);
  if (requests.length > 256) requests.shift();
  function trace(event: ReadTrace) {
    if (
      !event ||
      event.request_id !== request ||
      typeof event.execution_id !== 'string' ||
      !event.execution_id ||
      event.execution_id.length > 160 ||
      !integer(event.received_bytes) ||
      !integer(event.attempt) ||
      !['started', 'success', 'cancelled', 'retry', 'failed', 'cached'].includes(event.outcome)
    )
      return;
    const key = event.execution_id;
    const row: Attempt = attempts.get(key) ?? {
      execution: ++serial,
      consumers: new Map(),
      attempt: event.attempt,
      received_bytes: 0,
      outcome: event.outcome,
    };
    const prior = row.consumers.get(call);
    if (prior === 'started' || (!prior && row.consumers.size < 64)) row.consumers.set(call, event.outcome);
    if (event.role === 'GAME' || event.role === 'LCU') row.role = event.role;
    if (typeof event.bundle === 'string' && /^[\da-f]{16}(\.bundle)?$/i.test(event.bundle))
      row.bundle = event.bundle;
    if (integer(event.start) && integer(event.end) && event.end >= event.start) {
      row.start = event.start;
      row.end = event.end;
    }
    if (integer(event.status) && event.status >= 100 && event.status < 600) row.status = event.status;
    row.received_bytes = Math.max(row.received_bytes, event.received_bytes);
    // 退出订阅可以早于物理读取结束。迟到的取消不能覆盖已经确认的失败、重试或成功。
    if (row.outcome === 'started' || (row.outcome === 'cancelled' && event.outcome !== 'started')) {
      row.outcome = event.outcome;
      row.reason =
        event.reason &&
        ['caller', 'source', 'closed', 'timeout', 'network', 'http', 'invalid', 'storage'].includes(event.reason)
          ? event.reason
          : undefined;
    }
    attempts.delete(key);
    attempts.set(key, row);
    if (attempts.size > 512) attempts.delete(attempts.keys().next().value!);
  }
  function end(result: ReadResult, cause?: CancelCause) {
    call.result = result;
    if (cause) call.cancelledBy = cause;
    call.duration = Math.max(0, Date.now() - call.start);
  }
  return { trace, end };
}

// 诊断由用户主动查看。导出只含白名单字段，内部执行标识映射为窗口内序号。
export function readHistory() {
  return {
    requests: requests.map((call) => ({ ...call })).reverse(),
    attempts: Array.from(attempts.values(), ({ consumers, ...row }) => {
      // 只调整当前快照。还有调用方等待同一次响应时，取消原因仅属于离开的调用方。
      if (
        row.outcome === 'cancelled' &&
        [...consumers].some(([call, state]) => !call.result && state === 'started')
      ) {
        row.outcome = 'started';
        delete row.reason;
      }
      return {
        ...row,
        consumers: Array.from(consumers.keys(), ({ action, request, result, cancelledBy }) => ({
          action,
          request,
          result,
          cancelledBy,
        })),
      };
    }).reverse(),
  };
}
