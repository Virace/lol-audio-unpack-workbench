import type {
  Backend,
  Capabilities,
  Description,
  Feature,
  Position,
  Opened,
  CallContext,
} from '../../contract/v1';
import compatible from '../../contract/v1/compatibility.json';
import { extensions, features, methodName } from '../adapters/bindings';
import { t, language } from './i18n';
import { RequestFailure } from './http';
import { acceptResources } from './resources';
import type { Source } from './game-source';
import { validCatalog } from './manifests';
import { cancelRead, finishRead, observeCall } from './read-progress';

const controller = new AbortController();
export const lifetime = controller.signal;
let listing = new AbortController();
export let backend: Backend<Blob | Uint8Array>;
export let capabilities: Capabilities;
export let description: Description;
export let directoryHandles = false;
export const webVersion = import.meta.env.VITE_WEB_VERSION;
export const has = (name: Feature) => capabilities.features?.includes(name) === true;
export const hasDownload = (name: 'progress' | 'partialZip') =>
  capabilities.delivery.zip === true && capabilities.delivery[name] === true;
// 仅有 GAME 清单时缺少大厅资产，不能直接沿用本机目录的大厅能力。
export const hasLobby = (source: Source) => has('lobby') && (!source.manifest || !!source.metadata_locale);
export const listingSignal = () => listing.signal;

export function invalidateListing() {
  cancelRead(listing, 'selection');
  listing = new AbortController();
}
export function shutdown() {
  cancelRead(listing, 'closed');
  cancelRead(controller, 'closed');
}
export function context(signal?: AbortSignal, action?: string, group = signal): CallContext {
  const ctx = {
    language: language(),
    request_id: crypto.randomUUID(),
    signal: signal ? AbortSignal.any([lifetime, signal]) : lifetime,
  };
  if (action && capabilities && has('readProgress')) observeCall(ctx, action, group ?? ctx.signal);
  return ctx;
}

function incompatible(value?: Description, detail = '') {
  const server = value?.backend?.version ?? '?';
  const version = value?.api;
  const message = t(
    '工作台与服务不兼容。请使用服务随附的工作台。',
    'Incompatible workbench and server. Use the workbench bundled with the server.',
  );
  return new Error(
    [
      message,
      'Server ' + server,
      'Web ' + webVersion,
      'API ' + (version ? version.major + '.' + version.minor : '?'),
      detail,
    ]
      .filter(Boolean)
      .join(' · '),
  );
}

function check(provider: Backend<Blob | Uint8Array>, value: Description) {
  const api = value?.api;
  const caps = value?.capabilities;
  const delivery = caps?.delivery;
  if (
    !api ||
    api.major !== compatible.api.major ||
    !Number.isInteger(api.minor) ||
    api.minor < compatible.api.min_minor ||
    typeof value.backend?.name !== 'string' ||
    !value.backend.name ||
    typeof value.backend.version !== 'string' ||
    !value.backend.version ||
    value.resources?.format !== compatible.resource_format ||
    typeof value.resources.revision !== 'string' ||
    !value.resources.revision ||
    !Array.isArray(caps?.sources) ||
    !caps.sources.includes('game') ||
    !Array.isArray(caps.targets) ||
    !caps.targets.includes('champion') ||
    !['listing', 'session'].includes(caps.selection) ||
    !caps.preview ||
    typeof caps.preview !== 'object' ||
    Array.isArray(caps.preview) ||
    (['rate', 'seek', 'device', 'waveform', 'region'] as const).some(
      (name) => caps.preview[name] !== undefined && typeof caps.preview[name] !== 'boolean',
    ) ||
    (caps.preview.region && !caps.preview.seek) ||
    !Array.isArray(delivery?.targets) ||
    !delivery.targets.some((k) => k === 'task' || k === 'download' || k === 'directory') ||
    !Array.isArray(delivery.formats) ||
    !delivery.formats.includes('wem') ||
    (delivery.multiple !== undefined && typeof delivery.multiple !== 'boolean') ||
    (delivery.keepOgg !== undefined && typeof delivery.keepOgg !== 'boolean') ||
    (delivery.zip !== undefined && typeof delivery.zip !== 'boolean') ||
    [delivery.progress, delivery.partialZip].some(
      (value) => value !== undefined && (typeof value !== 'boolean' || (value && !delivery.zip)),
    ) ||
    (caps.features !== undefined && !Array.isArray(caps.features))
  )
    throw incompatible(value);

  const enabled = (name: Feature) => caps.features?.includes(name) === true;
  for (const key of ['resources', 'open', 'details', 'media', 'openPreview', 'deliver', 'close'] as const) {
    if (typeof provider[key] !== 'function') throw incompatible(value, key);
  }
  if (!enabled('setup') && typeof provider.chooseSource !== 'function') throw incompatible(value, 'chooseSource');
  if (enabled('prepareSource')) {
    for (const key of ['prepareSource', 'preparedPortrait', 'discardPreparation'] as const)
      if (typeof provider[key] !== 'function') throw incompatible(value, key);
  }
  if (
    caps.riotCdn !== undefined &&
    (typeof provider.inspectManifest !== 'function' ||
      !validCatalog(caps.riotCdn) ||
      (caps.riotCdn.versions && typeof provider.manifestVersions !== 'function'))
  )
    throw incompatible(value, 'riotCdn');
  for (const key of extensions) {
    if (enabled(features[key]) && typeof provider.extensions?.[methodName(key)] !== 'function')
      throw incompatible(value, methodName(key));
  }
  const need = (active: boolean, ...required: Feature[]) => {
    if (active) for (const key of required) if (!enabled(key)) throw incompatible(value, key);
  };
  need(enabled('favorites'), 'profile', 'library');
  need(enabled('preselection'), 'setup');
  if (enabled('preselection') && caps.riotCdn && typeof provider.inspectPreselection !== 'function')
    throw incompatible(value, 'inspectPreselection');
  if (enabled('browserPreferences') && (enabled('profile') || enabled('setup')))
    throw incompatible(value, 'browserPreferences');
  if (delivery.zip) {
    need(true, 'exportPreview');
    if (!delivery.targets.includes('download') || typeof provider.previewDelivery !== 'function')
      throw incompatible(value, 'previewDelivery');
  }
  need(enabled('skinArt'), 'cover');
  need(enabled('prepareSource'), 'portraits');
  need(enabled('autoSave'), 'library');
  need(enabled('retainWem'), 'setup', 'library', 'parameters');
  need(enabled('hardlinkPreview'), 'setup', 'profile', 'library', 'tasks');
  if (
    (enabled('batch') || enabled('saveSingle') || enabled('hardlinkPreview')) &&
    !delivery.targets.includes('task')
  )
    throw incompatible(value, 'delivery.targets');
  need(enabled('migration'), 'setup');
  need(
    enabled('batch') ||
      enabled('saveSingle') ||
      delivery.targets.includes('task') ||
      enabled('history') ||
      enabled('cancel') ||
      enabled('reports') ||
      enabled('retry'),
    'tasks',
  );
  if (enabled('library') !== caps.sources.includes('library')) throw incompatible(value, 'library');
  if (
    delivery.formats.some((k) => k === 'wav' || k === 'both') &&
    (!Array.isArray(delivery.samples) ||
      !delivery.samples.some((k) => ['pcm16', 'pcm24', 'pcm32', 'float', 'auto'].includes(k)))
  )
    throw incompatible(value, 'delivery.samples');
}

export async function connect(provider: Backend<Blob | Uint8Array>, host?: { directoryHandles?: boolean }) {
  if (typeof provider?.describe !== 'function') throw incompatible();
  const info = await provider.describe(context()).catch((error) => {
    if (error instanceof RequestFailure && (error.status === 404 || error.record.error_code === 'unknown_route'))
      throw incompatible(undefined, error.message);
    throw error;
  });
  lifetime.throwIfAborted();
  check(provider, info);
  const data = await provider.resources({ revision: info.resources.revision }, context());
  lifetime.throwIfAborted();
  acceptResources(info, data);
  backend = provider;
  description = info;
  capabilities = info.capabilities;
  directoryHandles =
    !!host?.directoryHandles && has('browserPreferences') && !has('setup') && window.isSecureContext;
}

// 来源引用不转换为文件路径，显示名、客户端版本和实际输入凭据保持分离。
export function fromSource(opened: Opened, client?: string): Source {
  const { source_ref, source_stamp, locale, entries } = opened;
  if (!source_ref || !source_stamp || !locale || !opened.locales?.includes(locale) || !Array.isArray(entries))
    throw incompatible(description, 'source_ref / source_stamp / locale');
  const supported = entries.filter((entry) => capabilities.targets.includes(entry.group));
  if (!supported.length) throw new Error(t('来源中没有可用的对象。', 'No supported entries in this source.'));
  return {
    ...opened,
    entries: supported,
    scope: client ? { client, locale } : { source_ref, source_stamp, locale },
  };
}

const previewRequests = new WeakMap<AbortSignal, CallContext>();

export function finishPreview(signal: AbortSignal, outcome: 'success' | 'failed' | 'cancelled') {
  const request = previewRequests.get(signal);
  if (request) finishRead(request, outcome);
  previewRequests.delete(signal);
}

// 新服务只保留这次已经取得的完整 WEM。旧服务的显式保存可能额外读取，按旧偏好单独处理。
export function originalRequest(
  track: { scope: Position['scope']; lobby?: string },
  enabled: boolean,
): { save: boolean; retain_wem?: true } {
  if (!enabled || track.scope.library) return { save: false };
  if (!has('retainWem')) return { save: has('autoSave') };
  return track.lobby || track.scope.lobby || track.scope.category === 'Lobby'
    ? { save: false }
    : { save: false, retain_wem: true };
}

export function openPreview(item: Position, request: ReturnType<typeof originalRequest>, signal?: AbortSignal) {
  lifetime.throwIfAborted();
  const ctx = context(signal, signal ? 'preview' : undefined);
  try {
    const stream = backend.openPreview({ item, ...request }, ctx);
    if (signal && ctx.onReadProgress) previewRequests.set(signal, ctx);
    return stream;
  } catch (error) {
    finishRead(ctx, 'failed');
    throw error;
  }
}
