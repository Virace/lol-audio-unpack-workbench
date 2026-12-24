import { manifestKey, parseVersionTable, versionTablePath as path, type VersionRow } from '../shared/manifests';
import { beginRead } from '../shared/read-trace';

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
  const request = crypto.randomUUID();
  const record = beginRead('versions', request);
  const timeout = AbortSignal.timeout(15000);
  let status: number | undefined;
  let bytes = 0;
  try {
    const response = await fetch(url, {
      signal: AbortSignal.any([signal, timeout]),
      mode: url === path ? 'same-origin' : 'cors',
      credentials: 'omit',
      referrerPolicy: 'no-referrer',
      redirect: 'error',
      cache: 'no-cache',
    });
    status = response.status || undefined;
    if (response.status !== 200) throw new Error('Version table unavailable');
    const body = new Uint8Array(await response.arrayBuffer());
    bytes = body.byteLength;
    const { live, pbe } = parseVersionTable(body);
    // 正式服按数值升序发布，菜单从最近的版本开始显示。
    if (pbe) live.push(pbe);
    record.end(live.length ? 'success' : 'empty');
    record.trace({
      request_id: request,
      execution_id: request,
      attempt: 1,
      received_bytes: bytes,
      status,
      outcome: 'success',
    });
    return live.reverse();
  } catch (error) {
    const outcome = signal.aborted ? 'cancelled' : 'failed';
    record.end(outcome);
    record.trace({
      request_id: request,
      execution_id: request,
      attempt: 1,
      received_bytes: bytes,
      status,
      outcome,
      reason: signal.aborted
        ? 'caller'
        : timeout.aborted
          ? 'timeout'
          : !status
            ? 'network'
            : status === 200
              ? 'invalid'
              : 'http',
    });
    throw error;
  }
}
