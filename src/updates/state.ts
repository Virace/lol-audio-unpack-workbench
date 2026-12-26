import { useSyncExternalStore } from 'react';
import type { LauUpdateStatus, LauUpdateReminder, LauUpdateSettings } from '../../contract/v1';
import { online, RequestFailure } from '../shared/http';
import { t } from '../shared/i18n';
import { operations } from '../shared/operations';
import { description, lifetime } from '../shared/runtime';

export type Available = Extract<LauUpdateStatus, { result: 'available' }>;
type State = { status?: LauUpdateStatus; pending?: 'read' | 'check' | 'settings' | 'reminder'; issue?: unknown };
let state: State = {};
let timer: number | undefined;
const listeners = new Set<() => void>();
function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}
function publish(next: State) {
  state = next;
  for (const listener of listeners) listener();
}
export function useUpdates() {
  return useSyncExternalStore(subscribe, () => state);
}

export function https(value: string | null | undefined) {
  if (!value || !/^https:\/\//i.test(value) || /[?#\\\s]/.test(value)) return;
  try {
    const url = new URL(value);
    if (!url.username && !url.password) return url;
  } catch {
    // 输入中的前缀可能尚未写完。
  }
}

// 版本、签名和平台由 LAU 决定。页面只复核同一快照中的附件与线路，不推测浏览器系统。
export function matchesAsset(status: Available) {
  const { platform, package: kind, asset, release, route } = status;
  const url = https(asset?.download_url);
  const preview = https(route.options.find((option) => option.id === route.selected)?.preview);
  if (
    !url ||
    !preview ||
    status.stale ||
    status.error ||
    status.phase !== 'idle' ||
    !['win-amd64', 'linux-x86_64', 'macos-arm64'].includes(platform) ||
    !['cli', 'full'].includes(kind) ||
    !release?.version ||
    release.version === description.backend.version ||
    !Number.isSafeInteger(asset.bytes) ||
    asset.bytes <= 0 ||
    !/^[\da-f]{64}$/i.test(asset.sha256)
  )
    return false;
  const suffix = platform === 'win-amd64' ? '.zip' : '.tar.gz';
  const filename = `lol-audio-unpack-${release.version}-${platform}-${kind}${suffix}`;
  if (asset.filename !== filename || !url.pathname.endsWith('/' + filename)) return false;
  const github = `https://github.com/Virace/lol-audio-unpack/releases/download/v${release.version}/${filename}`;
  if (route.selected === 'github') return url.href === github;
  if (route.selected === 'cnb') return url.origin === preview.origin;
  return (
    url.origin === preview.origin &&
    url.href.endsWith(github) &&
    (route.selected === 'custom'
      ? !!route.prefix && url.href.startsWith(route.prefix)
      : route.selected.startsWith('preset-'))
  );
}

function validate(status: LauUpdateStatus) {
  if (
    !status?.revision ||
    !Array.isArray(status.route?.options) ||
    !status.route.options.some((option) => option.id === status.route.selected) ||
    !status.reminder ||
    !['idle', 'checking'].includes(status.phase) ||
    ![null, 'offline', 'failed', 'available', 'up_to_date', 'no_match'].includes(status.result) ||
    (status.phase === 'checking' && status.result !== null) ||
    (status.result !== 'available' && (status.release !== null || status.asset !== null)) ||
    (status.result === 'offline' || status.result === 'failed'
      ? !status.error?.error_code
      : status.error !== null) ||
    (status.result === 'available' && (!status.release || !status.asset))
  ) {
    throw new Error(t('更新状态不完整，请重试。', 'Incomplete update status. Try again.'));
  }
  return status;
}

export function changed(error: unknown) {
  const record = error instanceof RequestFailure ? error.record : error;
  return (
    !!record && typeof record === 'object' && 'error_code' in record && record.error_code === 'lau_update_changed'
  );
}

function schedule() {
  window.clearTimeout(timer);
  if (!document.hidden && online && !lifetime.aborted && !state.pending && state.status?.phase === 'checking')
    timer = window.setTimeout(() => void refreshUpdates(), 1000);
}

// 本页状态操作串行。断连会替换 state，重连后不能接收上一连接的迟到响应。
async function request(
  pending: NonNullable<State['pending']>,
  run: () => Promise<LauUpdateStatus>,
  issue?: unknown,
) {
  if (state.pending || lifetime.aborted || !online) return;
  window.clearTimeout(timer);
  const active = { status: state.status, pending, issue };
  publish(active);
  try {
    const status = validate(await run());
    if (lifetime.aborted || state !== active) return;
    publish({ status, issue });
    return status;
  } catch (error) {
    if (lifetime.aborted || state !== active) return;
    if (pending !== 'read' && changed(error)) {
      // 只取当前快照，不重放过时的设置和提醒。
      publish({ issue: error });
      await refreshUpdates(error);
    } else {
      const preserve = pending === 'settings' || pending === 'reminder';
      publish({ status: preserve ? active.status : undefined, issue: error });
    }
  } finally {
    schedule();
  }
}

export const refreshUpdates = (issue?: unknown) => request('read', () => operations.lauUpdateStatus(), issue);
export const checkUpdate = () => request('check', () => operations.checkLauUpdate());
export const updateSettings = (input: LauUpdateSettings) =>
  request('settings', () => operations.lauUpdateSettings(input));
export const remind = (input: LauUpdateReminder) => request('reminder', () => operations.lauUpdateReminder(input));

export function startUpdates() {
  const options = { signal: lifetime };
  const resume = () => {
    if (!document.hidden) void refreshUpdates();
    else window.clearTimeout(timer);
  };
  document.addEventListener('visibilitychange', resume, options);
  window.addEventListener('focus', resume, options);
  window.addEventListener(
    'workbench-connection',
    () => {
      if (online) void refreshUpdates();
      else {
        window.clearTimeout(timer);
        publish({});
      }
    },
    options,
  );
  lifetime.addEventListener('abort', () => window.clearTimeout(timer), { once: true });
  void refreshUpdates();
}
