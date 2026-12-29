import type {
  CallContext,
  Operations,
  Description,
  Resources,
  Operation,
  ManifestChoice,
  ManifestVersions,
  Opened,
} from '../../contract/v1';
import { connection, failure, RequestFailure, ServiceDisconnected } from '../shared/http';
import { t } from '../shared/i18n';
import { expireManifest } from '../shared/game-source';

type Id = { manifest_id: string };
type ManifestJson = (Id | { game: Id; lcu: Id }) & { bundle_url?: string };
interface Wire extends Operations<Blob> {
  'manifest-versions': Operation<Record<string, never>, ManifestVersions>;
  'inspect-manifest': Operation<ManifestJson | { preselection_id: string } | FormData, ManifestChoice>;
  'open-manifest': Operation<{ source_ref: string; locale?: string }, Opened>;
  describe: Operation<Record<string, never>, Description>;
  resources: Operation<{ revision: string }, Resources>;
}

export async function post<K extends keyof Wire>(
  route: K,
  data: Wire[K]['input'],
  context: CallContext,
): Promise<Wire[K]['output']> {
  const signal = context.signal as AbortSignal;
  const upload = route === 'inspect-manifest' && data instanceof FormData;
  const body = upload ? data : JSON.stringify(data);
  let response;
  try {
    response = await fetch('/api/' + route, {
      method: 'POST',
      keepalive: route === 'release',
      signal,
      body,
      headers: {
        ...(!upload && { 'Content-Type': 'application/json' }),
        'X-Workbench': '1',
        'X-LAU-Language': context.language,
      },
    });
  } catch (err) {
    if ((err instanceof Error && err.name === 'AbortError') || signal?.aborted) throw err;
    connection(false);
    throw new ServiceDisconnected();
  }
  const number = response.headers.get('X-Request-ID');
  const binary = route === 'cover' || route === 'portrait' || route === 'item-icon';
  let result;
  try {
    result = response.ok && binary ? await response.blob() : await response.json();
  } catch (err) {
    if ((err instanceof Error && err.name === 'AbortError') || signal?.aborted) throw err;
    if (err instanceof TypeError) {
      connection(false);
      throw new ServiceDisconnected(number);
    }
    connection(true);
    if (response.ok)
      throw failure(
        t(
          '本机服务返回的数据不完整，请重新连接并核对任务状态',
          'Incomplete response. Reconnect and check the task status.',
        ),
        0,
        number,
      );
  }
  connection(true);
  if (!response.ok) {
    if (result?.error_code === 'expired') {
      const input = 'favorite' in data ? data.favorite : 'item' in data ? data.item : data;
      expireManifest(input);
    }
    throw new RequestFailure(
      result?.error
        ? result
        : {
            error: t(
              '本机服务无法完成请求，请检查诊断日志',
              'The local service could not complete the request. Check the diagnostic log.',
            ),
          },
      response.status,
      result?.request_id || number,
    );
  }
  return result;
}
