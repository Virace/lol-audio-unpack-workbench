import {
  manifestKey,
  parseVersionTable,
  previewVersionsMeta,
  versionTablePath,
  type VersionRow,
} from '../shared/manifests';
import { beginRead } from '../shared/read-trace';

export type { VersionRow };

// 仅本地装配的宿主页声明预览表。部署包即使在回环地址验收也只用后端候选。
export function hasPreviewTable() {
  return (
    ['127.0.0.1', 'localhost', '[::1]'].includes(location.hostname) &&
    !!window.frameElement?.ownerDocument.querySelector(`meta[name="${previewVersionsMeta}"]`)
  );
}

export function mergeVersions(rows: VersionRow[], preview: VersionRow[]) {
  const entries = new Map(rows.map((row) => [manifestKey(row), row]));
  for (const row of preview) {
    const key = manifestKey(row);
    if (!entries.has(key)) entries.set(key, row);
  }
  return [...entries.values()];
}

export async function loadVersions(signal: AbortSignal) {
  const request = crypto.randomUUID();
  const record = beginRead('versions', request);
  const timeout = AbortSignal.timeout(15000);
  let status: number | undefined;
  let bytes = 0;
  try {
    const response = await fetch(versionTablePath, {
      signal: AbortSignal.any([signal, timeout]),
      mode: 'same-origin',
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
