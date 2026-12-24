import type {
  CallContext,
  Directory,
  ExtensionName,
  MethodName,
  Operations,
  MediaQuery,
  TrackScope,
  StartQuery,
  SkinSharing,
  Unchanged,
} from '../../contract/v1';
import { extensions, features, methodName } from '../adapters/bindings';
import { backend, context, fromSource, has, lifetime } from './runtime';
import { t } from './i18n';

type Wire = Operations<Blob>;
type Input<K extends keyof Wire> = Wire[K]['input'];
type Output<K extends keyof Wire> = Wire[K]['output'];
type Arguments<K extends ExtensionName> =
  {} extends Input<K> ? [data?: Input<K>, signal?: AbortSignal] : [data: Input<K>, signal?: AbortSignal];
type ExtensionMethods = {
  [K in ExtensionName as MethodName<K>]: (...args: Arguments<K>) => Promise<Output<K>>;
};

function unsupported(name: string) {
  return new Error(t('当前服务不支持此操作', 'This operation is unavailable') + ' · ' + name);
}
function extension<K extends ExtensionName>(key: K) {
  const method = methodName(key);
  return async (data: Input<K>, signal?: AbortSignal) => {
    const ctx = context(signal);
    ctx.signal.throwIfAborted();
    const fn = backend.extensions?.[method] as
      ((input: Input<K>, context: CallContext) => Promise<Output<K> | Uint8Array>) | undefined;
    if (!has(features[key]) || !fn) throw unsupported(method);
    const value = await fn.call(backend.extensions, data ?? {}, ctx);
    ctx.signal.throwIfAborted();
    if (key === 'portrait' || key === 'item-icon' || key === 'cover') {
      if (ArrayBuffer.isView(value)) {
        // 浏览器后端和工作台在不同窗口，不能靠 instanceof 识别普通缓冲区。Blob 自行复制视图范围。
        if (Object.prototype.toString.call(value.buffer) === '[object ArrayBuffer]')
          return new Blob([value as Uint8Array<ArrayBuffer>]);
        return new Blob([new Uint8Array(value)]);
      }
    }
    return value;
  };
}
const optional = Object.fromEntries(
  extensions.map((key) => [methodName(key), extension(key)]),
) as ExtensionMethods;

async function media(
  input: MediaQuery & { known_stamp: string },
  signal?: AbortSignal,
): Promise<Directory | Unchanged>;
async function media(input: MediaQuery, signal?: AbortSignal): Promise<Directory>;
async function media(input: MediaQuery, signal?: AbortSignal): Promise<Directory | Unchanged> {
  const ctx = context(signal);
  ctx.signal.throwIfAborted();
  const result = await backend.media(input, ctx);
  ctx.signal.throwIfAborted();
  if ('unchanged' in result) {
    if (input.known_stamp && result.stamp === input.known_stamp) return { stamp: result.stamp };
    throw new Error(t('目录凭据已失效，请刷新。', 'The listing has expired. Refresh the source.'));
  }
  if (!result.stamp || !Array.isArray(result.tracks))
    throw new Error(t('目录不完整，请重新选择来源。', 'Incomplete listing. Choose the source again.'));
  return result;
}

export const operations = {
  ...optional,
  media,
  async skinSharing(input: TrackScope, signal?: AbortSignal): Promise<SkinSharing> {
    // 旧地图请求可返回空对象。页面只有在取得完整英雄关系时才据此隐藏重复声音。
    if (!input.champion) throw unsupported('skinSharing');
    const { shared, independent, overlap } = await optional.skinSharing(input, signal);
    if (!shared || !independent) throw unsupported('skinSharing');
    return { shared, independent, overlap };
  },
  async details(input: TrackScope, signal?: AbortSignal) {
    const ctx = context(signal);
    ctx.signal.throwIfAborted();
    return backend.details(input, ctx);
  },
  async open({ path, locale }: Input<'open'>, signal?: AbortSignal) {
    const source = await backend.open({ source_ref: path, locale: locale ?? undefined }, context(signal));
    return fromSource(source, source.source_ref);
  },
  async start(task: StartQuery) {
    lifetime.throwIfAborted();
    if (!has('tasks')) throw unsupported('tasks');
    const result = await backend.deliver({ target: 'task', task }, context());
    if (result.status !== 'accepted' || !result.task?.id) throw unsupported('task receipt');
    return result.task;
  },
};
