import { manifestKey, parseVersionTable, versionTablePath as path, type VersionRow } from '../shared/manifests';

export type { VersionRow };

// 渠道只区分选版行。检测、来源和历史仍按原有的有序清单 ID 识别。
export function versionKey(row: VersionRow) {
  return (row.channel ?? 'bundled') + ':' + manifestKey(row);
}

export function versionsUrl(browserHost: boolean) {
  if (browserHost) return path;
  const origin = import.meta.env.VITE_LAU_VERSIONS_ORIGIN;
  if (!origin) return;
  let url: URL;
  try {
    url = new URL(origin);
  } catch {
    return;
  }
  if (url.protocol === 'https:' && !url.username && !url.password && url.href === url.origin + '/')
    return url.origin + path;
}

export async function loadVersions(url: string, signal: AbortSignal) {
  const response = await fetch(url, {
    signal: AbortSignal.any([signal, AbortSignal.timeout(15000)]),
    mode: url === path ? 'same-origin' : 'cors',
    credentials: 'omit',
    referrerPolicy: 'no-referrer',
    redirect: 'error',
    cache: 'no-cache',
  });
  if (response.status !== 200) throw new Error('Version table unavailable');
  const { live, pbe } = parseVersionTable(new Uint8Array(await response.arrayBuffer()));
  // 正式服按数值升序发布，菜单从最近的版本开始显示。
  if (pbe) live.push(pbe);
  return live.reverse();
}
