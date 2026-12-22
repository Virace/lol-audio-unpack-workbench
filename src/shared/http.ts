import { useSyncExternalStore } from 'react';
import { language, t } from './i18n';

import { resources } from './resources';
import type { ErrorRecord } from '../../contract/v1';
export type { ErrorRecord } from '../../contract/v1';

export function localizedMessage(code: string | undefined, fallback: string, params?: object): string {
  const entry = code && resources?.messages[code];
  if (!entry) return fallback;
  const text = entry[language()] || entry.en || entry.zh;
  if (!text) return fallback;
  const values = (params ?? {}) as Record<string, unknown>;
  let missing = false;
  const result = text.replace(/\{(\w+)\}/g, (_, key: string) => {
    if (!Object.hasOwn(values, key)) missing = true;
    const value = values[key];
    if (Array.isArray(value)) return value.length ? value.join(t('、', ', ')) : t('无', 'none');
    return String(value);
  });
  return missing ? fallback : result;
}

export function localizedError(record: ErrorRecord): string {
  const reason = localizedMessage(record.error_code, record.error || record.error_code || '', record.error_params);
  return record.cause ? [reason, localizedError(record.cause)].filter(Boolean).join(' ') : reason;
}

export function requestSuffix(number?: string | null) {
  return number ? t(' · 编号 ', ' · ID ') + number : '';
}

export function errorWithId(record: ErrorRecord) {
  return localizedError(record) + requestSuffix(record.request_id);
}

export const $ = (id: string) => {
  const element = document.getElementById(id);
  if (!element) throw new Error(t('缺少工作台挂载点 ', 'Missing workbench element ') + id);
  return element;
};
export let online = true;
export function connection(connected: boolean) {
  if (online === connected) return;
  online = connected;
  window.dispatchEvent(new CustomEvent('workbench-connection', { detail: { connected } }));
}

function subscribe(listener: () => void) {
  window.addEventListener('workbench-connection', listener);
  return () => window.removeEventListener('workbench-connection', listener);
}

// 只恢复仍属于当前视图的读取。换页或切换对象会先取消对应的监听。
export function onReconnect(signal: AbortSignal, read: () => void) {
  if (!online) window.addEventListener('workbench-connection', read, { signal, once: true });
}

export function useOnline() {
  return useSyncExternalStore(subscribe, () => online);
}

// 断连由顶部统一提示。提交没有回包时，任务控制器仍需按 status 0 核实提交结果。
export class ServiceDisconnected extends Error {
  readonly status = 0;
  constructor(readonly requestId?: string | null) {
    super(t('本机服务未连接', 'Disconnected from the local service'));
  }
}

export function errorText(error: unknown, prefix = '') {
  if (error instanceof ServiceDisconnected) return '';
  // 页面与适配器可处于不同窗口，对方的 Error 不一定通过本窗口的 instanceof。
  if (error && typeof error === 'object') {
    if ('error_code' in error || 'error' in error) {
      const reason = errorWithId(error as ErrorRecord);
      if (reason) return prefix + reason;
    }
    if ('message' in error && typeof error.message === 'string' && error.message) return prefix + error.message;
  }
  return (
    prefix + (typeof error === 'string' && error ? error : t('操作失败，请重试。', 'Operation failed. Try again.'))
  );
}

// 保留服务端错误码和参数，弹窗切换语言时读取当前说明。旧服务仍可提供安全的后备文本。
export class RequestFailure extends Error {
  constructor(
    readonly record: ErrorRecord,
    readonly status: number,
    readonly requestId?: string | null,
  ) {
    super();
  }
  override get message() {
    return localizedError(this.record) + requestSuffix(this.requestId);
  }
}

export function failure(message: string, status: number, number?: string | null) {
  return new RequestFailure({ error: message }, status, number);
}
