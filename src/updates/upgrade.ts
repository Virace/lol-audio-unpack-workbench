import type { LauUpdateStatus } from '../../contract/v1';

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

export function isUpgrade(installed: string, version: string, channel: LauUpdateStatus['channel']) {
  const current = versionParts(installed);
  const target = versionParts(version);
  // 用户可以另选检查渠道。安装版本只决定版本先后，工作台仍只提供升级链接。
  if (!current || !target || channel !== (target[3] === Infinity ? 'stable' : 'preview')) return false;
  const difference = target.findIndex((part, i) => part !== current[i]);
  return difference >= 0 && target[difference]! > current[difference]!;
}
