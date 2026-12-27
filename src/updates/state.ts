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
  if (typeof value !== 'string' || !/^https:\/\//i.test(value) || /[?#\\\s]/.test(value)) return;
  try {
    const url = new URL(value);
    if (!url.username && !url.password) return url;
  } catch {
    // 输入中的前缀可能尚未写完。
  }
}

// 正式版在同号预览版之后。逐段比较，避免把 pre.10 当作比 pre.2 更早的版本。
function versionParts(version: string) {
  if (typeof version !== 'string') return;
  const match = /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)(?:-pre\.([1-9]\d*))?$/.exec(version);
  if (!match) return;
  const numbers = match.slice(1).filter(Boolean).map(Number);
  if (!numbers.every(Number.isSafeInteger)) return;
  if (numbers.length === 3) numbers.push(Infinity);
  return numbers;
}

function isUpgrade(version: string, channel: Available['channel']) {
  const current = versionParts(description.backend.version);
  const target = versionParts(version);
  if (!current || !target || (channel !== 'stable' && channel !== 'preview')) return false;
  if (target[3] !== Infinity && (channel === 'stable' || current[3] === Infinity)) return false;
  const difference = target.findIndex((part, i) => part !== current[i]);
  return difference >= 0 && target[difference]! > current[difference]!;
}

// 用同一线路的检查地址核对完整代理前缀。只比主机或地址首尾会漏掉中间插入的路径。
function matchesRoute({ route, asset, release, channel }: Available) {
  const selected = route.options.find((option) => option.id === route.selected)?.preview;
  const preview = https(selected);
  const url = https(asset.download_url);
  if (!preview || !url || url.href !== asset.download_url) return false;
  const path = `/releases/download/v${release.version}/${asset.filename}`;
  if (route.selected === 'cnb') {
    const start = preview.pathname.indexOf('/releases/');
    return url.origin === preview.origin && start > 0 && url.pathname === preview.pathname.slice(0, start) + path;
  }
  // 清单跟随安装渠道，附件固定在本次发行的标签下。两者只共用代理前缀。
  const manifest = `https://raw.githubusercontent.com/Virace/lol-audio-unpack/refs/heads/lau-updates/${channel}.json`;
  const github = 'https://github.com/Virace/lol-audio-unpack' + path;
  if (route.options.find((option) => option.id === 'github')?.preview !== manifest) return false;
  if (route.selected === 'github') return url.href === github;
  if (url.origin !== preview.origin || !selected?.endsWith(manifest)) return false;
  const prefix = selected.slice(0, -manifest.length);
  if (route.selected === 'custom' ? prefix !== route.prefix : !/^preset-.+$/.test(route.selected)) return false;
  const proxy = https(prefix);
  return proxy?.href === prefix && proxy.origin === preview.origin && url.href === prefix + github;
}

// 签名与选包由 LAU 负责。页面复核同一快照，不推测浏览器系统。
export function matchesAsset(status: Available) {
  const { platform, asset, release } = status;
  if (
    !asset ||
    status.stale ||
    status.error ||
    status.phase !== 'idle' ||
    !['win-amd64', 'linux-x86_64', 'macos-arm64'].includes(platform) ||
    status.package !== 'full' ||
    !isUpgrade(release?.version, status.channel) ||
    !Number.isSafeInteger(asset.bytes) ||
    asset.bytes <= 0 ||
    typeof asset.sha256 !== 'string' ||
    !/^[\da-f]{64}$/i.test(asset.sha256)
  )
    return false;
  const suffix = platform === 'win-amd64' ? '.zip' : '.tar.gz';
  const filename = `lol-audio-unpack-${release.version}-${platform}${suffix}`;
  return asset.filename === filename && matchesRoute(status);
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
