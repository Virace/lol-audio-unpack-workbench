import type {
  CallContext,
  DeliveryFailure,
  DeliveryPreview,
  DeliveryProgress,
  DeliveryReport,
  DeliveryStage,
  DirectPreview,
} from '../../contract/v1';

const stages: Record<DeliveryStage, [string, string]> = {
  planning: ['规划输出', 'Planning files'],
  preparing: ['准备音频', 'Preparing audio'],
  reading: ['读取音频', 'Reading audio'],
  converting: ['转换音频', 'Converting audio'],
  packing: ['写入 ZIP', 'Adding files to ZIP'],
  finalizing: ['正在封包', 'Finalizing ZIP'],
};

export function stageLabel(stage: DeliveryStage) {
  return stages[stage];
}

function count(value: number | undefined): value is number {
  return value !== undefined && Number.isSafeInteger(value) && value >= 0;
}

function displayName(value: string | undefined) {
  return (
    value === undefined ||
    (typeof value === 'string' &&
      !!value.trim() &&
      !/^(?:[a-z][\w+.-]*:|[/\\])|(?:^|[/\\])\.\.(?:[/\\]|$)|[\r\n\0]/i.test(value))
  );
}

function validProgress(event: DeliveryProgress) {
  const { stage, unit, processed, total, failed, skipped, current, retry } = event;
  return (
    Object.hasOwn(stages, stage) &&
    (unit === 'positions' || unit === 'files') &&
    count(processed) &&
    (total === undefined || (count(total) && processed <= total)) &&
    (failed === undefined || (count(failed) && failed <= processed)) &&
    (skipped === undefined || count(skipped)) &&
    displayName(current) &&
    (retry === undefined ||
      (!!retry &&
        count(retry.attempt) &&
        count(retry.maxAttempts) &&
        retry.attempt >= 2 &&
        retry.attempt <= retry.maxAttempts &&
        displayName(retry.resource) &&
        displayName(retry.error_code)))
  );
}

// 每个调用独立存放最后一帧。只订阅进度区，避免逐条重新渲染整张导出表单。
export function trackDownload(ctx: CallContext) {
  let current: DeliveryProgress | undefined;
  let pending: DeliveryProgress | undefined;
  let last = 0;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let finished = false;
  const listeners = new Set<() => void>();
  function flush() {
    clearTimeout(timer);
    timer = undefined;
    if (finished || ctx.signal.aborted || !pending) return;
    current = pending;
    pending = undefined;
    last = performance.now();
    for (const notify of listeners) notify();
  }
  function finish() {
    finished = true;
    clearTimeout(timer);
    pending = undefined;
    listeners.clear();
    ctx.signal.removeEventListener('abort', finish);
  }
  ctx.signal.addEventListener('abort', finish, { once: true });
  ctx.onProgress = (event) => {
    if (finished || ctx.signal.aborted || !event || !validProgress(event)) return;
    pending = event;
    const delay = 200 - (performance.now() - last);
    if (
      delay <= 0 ||
      current?.stage !== event.stage ||
      current.unit !== event.unit ||
      event.retry ||
      event.processed === event.total
    )
      flush();
    else timer ??= setTimeout(flush, delay);
  };
  return {
    finish,
    snapshot: () => current,
    subscribe(notify: () => void) {
      listeners.add(notify);
      return () => listeners.delete(notify);
    },
  };
}

export type DownloadProgress = ReturnType<typeof trackDownload>;

function validFailures(failures: DeliveryFailure[], input: DirectPreview) {
  return (
    Array.isArray(failures) &&
    failures.every((entry) => {
      if (!entry || !count(entry.index)) return false;
      const item = input.items[entry.index];
      return (
        !!item &&
        (entry.id === undefined || entry.id === item.id) &&
        Object.hasOwn(stages, entry.stage) &&
        typeof entry.error === 'string' &&
        !!entry.error.trim() &&
        typeof entry.error_code === 'string' &&
        !!entry.error_code.trim() &&
        (entry.format === undefined ||
          ((entry.format === 'wav' || entry.format === 'wem') &&
            (input.format === 'both' || input.format === entry.format))) &&
        (entry.attempts === undefined || count(entry.attempts)) &&
        (displayName(entry.object) || (typeof entry.object === 'string' && /^map:\d+$/.test(entry.object))) &&
        displayName(entry.version) &&
        displayName(entry.path)
      );
    })
  );
}

export function validPlan(plan: DeliveryPreview, input: DirectPreview) {
  if (!plan || !Array.isArray(plan.files) || !count(plan.skipped) || plan.skipped > input.items.length)
    return false;
  if (plan.skipped === input.items.length && (plan.files.length || plan.failures?.length)) return false;
  if (plan.failures === undefined) return true;
  return (
    validFailures(plan.failures, input) &&
    (!plan.failures.length || (input.allowPartial && (!plan.files.length || !!plan.archive)))
  );
}

// 回执可能晚于浏览器下载。矛盾或缺失的结果不能据此报成功，更不能重新触发下载。
export function validReport(result: DeliveryReport, input: DirectPreview) {
  const { outcome, status, succeeded, failed, skipped, failures = [] } = result;
  if (
    input.target !== 'download' ||
    !input.allowPartial ||
    !count(succeeded) ||
    !count(failed) ||
    !count(skipped) ||
    skipped > input.items.length ||
    (skipped === input.items.length && (succeeded > 0 || failed > 0)) ||
    !validFailures(failures, input) ||
    failed !== failures.length
  )
    return false;
  if (status === 'download_started' && result.count === 1 && succeeded > 0)
    return (
      (outcome === 'complete' && !failed) || (outcome === 'partial' && failed > 0 && displayName(result.report))
    );
  return (
    status === 'failed' &&
    result.count === 0 &&
    !succeeded &&
    ((outcome === 'empty' && !failed) || (outcome === 'failed' && failed > 0))
  );
}
