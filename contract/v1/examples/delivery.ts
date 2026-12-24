import type {
  CallContext,
  DeliveryFailure,
  DeliveryPreview,
  DeliveryProgress,
  DeliveryReport,
  DirectDelivery,
  DirectPreview,
  Position,
} from '../index';

// 合成位置仅用于说明关联关系。实际调用须原样保留 media 返回的位置和来源身份。
const items: Position[] = Array.from({ length: 500 }, (_, index) => ({
  scope: { source_ref: 'example', source_stamp: 'example-16.24', locale: 'zh_CN', champion: 'Example' },
  stamp: 'example-listing',
  id: 94 + index,
  source: 'example-source',
}));

export const preview: DirectPreview = {
  target: 'download',
  items,
  format: 'wav',
  naming_language: 'zh',
  zip: true,
  allowPartial: true,
};
export const submit: DirectDelivery = { ...preview, submission: 'unique-for-this-click' };
export const events: DeliveryProgress[] = [
  { stage: 'planning', unit: 'positions', processed: 0, total: 500 },
  {
    stage: 'reading',
    unit: 'positions',
    processed: 7,
    retry: { attempt: 2, maxAttempts: 3, resource: 'bundle', error_code: 'short_read' },
  },
  { stage: 'converting', unit: 'positions', processed: 315, total: 500, failed: 1 },
  { stage: 'packing', unit: 'files', processed: 320, total: 499 },
  { stage: 'finalizing', unit: 'files', processed: 499, total: 499 },
];
export function reportProgress(ctx: CallContext, event: DeliveryProgress) {
  ctx.signal.throwIfAborted();
  ctx.onProgress?.(event);
}

const failure: DeliveryFailure = {
  index: 7,
  version: '16.24',
  object: 'Example',
  id: 101,
  format: 'wav',
  path: 'Example/101.wav',
  stage: 'converting',
  attempts: 1,
  error_code: 'decode_failed',
  error: '无法解码',
};
export const plan: DeliveryPreview = {
  archive: 'Example.zip',
  skipped: 0,
  files: items.map(({ id }) => ({ folder: 'Example', stem: String(id), suffix: '.wav' })),
};
// 另一种情况：规划时已经发现一个坏位置。提交依然使用完整的 items。
export const isolatedPlan: DeliveryPreview = {
  ...plan,
  files: plan.files.filter((_, index) => index !== failure.index),
  failures: [{ ...failure, stage: 'planning', error_code: 'item_unavailable', error: '位置不可用' }],
};
export const partial: DeliveryReport = {
  status: 'download_started',
  count: 1,
  outcome: 'partial',
  succeeded: 499,
  failed: 1,
  skipped: 0,
  failures: [failure],
  report: 'failures.json',
};
export const complete: DeliveryReport = {
  status: 'download_started',
  count: 1,
  outcome: 'complete',
  succeeded: 500,
  failed: 0,
  skipped: 0,
};
// 仅提交第 8 条，索引相对于这次单项请求。
export const failed: DeliveryReport = {
  status: 'failed',
  count: 0,
  outcome: 'failed',
  succeeded: 0,
  failed: 1,
  skipped: 0,
  failures: [{ ...failure, index: 0 }],
};
export const empty: DeliveryReport = {
  status: 'failed',
  count: 0,
  outcome: 'empty',
  succeeded: 0,
  failed: 0,
  skipped: 500,
};
