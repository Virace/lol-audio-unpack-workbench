import type { Capabilities, ManifestChoice, ManifestEntry, ManifestInput, ManifestPart } from '../../contract/v1';

export type ManifestRow = ManifestEntry & { lcu?: ManifestEntry };
export type VersionRow = ManifestRow & { channel?: 'live' | 'pbe' };
export const versionTablePath = '/audio-data/v1/versions.json';
export const previewVersionsMeta = 'lau-preview-versions';
type Id = Pick<ManifestEntry, 'manifest_id'>;
export type ManifestIdentity = Id & { lcu?: Id };
type Catalog = NonNullable<Capabilities['riotCdn']>;

export const validId = (id: unknown): id is string => typeof id === 'string' && /^[0-9A-F]{16}$/.test(id);

// 游戏版本只比较数值主次号。完整版本仅随原始回执保留，不参与身份判断。
export function gameVersion(version: string) {
  const match = /^(\d+)\.(\d+)(?:[.+-]|$)/.exec(version.trim());
  if (!match) return '';
  return [match[1], match[2]].map((part) => part.replace(/^0+(?=\d)/, '')).join('.');
}

export function displayVersion(entry: ManifestEntry) {
  return gameVersion(entry.version) || entry.version;
}

export function manifestKey(entry: ManifestIdentity) {
  return entry.lcu ? entry.manifest_id + ':' + entry.lcu.manifest_id : entry.manifest_id;
}

export function identity(key: string): ManifestIdentity {
  const [manifest_id, lcu] = key.split(':');
  return lcu ? { manifest_id, lcu: { manifest_id: lcu } } : { manifest_id };
}

export function manifestLabel(entry: ManifestIdentity) {
  return 'GAME ' + entry.manifest_id + (entry.lcu ? ' · LCU ' + entry.lcu.manifest_id : '');
}

function record(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === 'object' && !Array.isArray(value);
}

function versionRow(value: unknown, channel: 'live' | 'pbe'): VersionRow {
  if (!record(value) || Object.keys(value).length !== 3) throw new Error('Invalid version row');
  const { patch, gameId, lcuId } = value;
  if (
    typeof patch !== 'string' ||
    !patch ||
    gameVersion(patch) !== patch ||
    !patch.split('.').every((part) => Number.isSafeInteger(Number(part))) ||
    !validId(gameId) ||
    !validId(lcuId) ||
    gameId === lcuId
  )
    throw new Error('Invalid version pair');
  return { channel, version: patch, manifest_id: gameId, lcu: { version: patch, manifest_id: lcuId } };
}

// 本地预览装配和浏览器按同一份规则验表，允许空表。
export function parseVersionTable(bytes: ArrayBufferView) {
  const data: unknown = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes));
  if (!record(data) || !Array.isArray(data.live) || Object.keys(data).length !== 2)
    throw new Error('Invalid version table');
  const live = data.live.map((item) => versionRow(item, 'live'));
  const ids = new Set<string>();
  let previous = [-1, -1];
  for (const entry of live) {
    const [major, minor] = entry.version.split('.').map(Number);
    if (major < previous[0] || (major === previous[0] && minor <= previous[1]) || ids.has(manifestKey(entry)))
      throw new Error('Invalid live versions');
    previous = [major, minor];
    ids.add(manifestKey(entry));
  }
  return { live, pbe: data.pbe === null ? null : versionRow(data.pbe, 'pbe') };
}

function validEntry(row: ManifestEntry) {
  return validId(row?.manifest_id) && typeof row.version === 'string' && !!row.version.trim();
}

function validPair(game: ManifestEntry, lcu: ManifestEntry) {
  return (
    validEntry(game) &&
    validEntry(lcu) &&
    game.manifest_id !== lcu.manifest_id &&
    !!gameVersion(game.version) &&
    gameVersion(game.version) === gameVersion(lcu.version)
  );
}

export function validCatalog(cdn: Catalog, minor: number) {
  if (
    !Array.isArray(cdn?.manifests) ||
    !cdn.manifests.every(validEntry) ||
    new Set(cdn.manifests.map((row) => row.manifest_id)).size !== cdn.manifests.length
  )
    return false;
  if (cdn.pairs === undefined) return true;
  if (minor < 2 || !Array.isArray(cdn.pairs)) return false;
  const keys = new Set<string>();
  for (const pair of cdn.pairs) {
    if (!pair || !validPair(pair.game, pair.lcu)) return false;
    const key = manifestKey({ ...pair.game, lcu: pair.lcu });
    if (keys.has(key)) return false;
    keys.add(key);
  }
  return true;
}

export function manifestRows(cdn: Catalog): ManifestRow[] {
  return (
    cdn.pairs?.map(({ game, lcu }) => ({ ...game, lcu })) ??
    cdn.manifests.map(({ manifest_id, version }) => ({ manifest_id, version }))
  );
}

function matches(part: ManifestPart, entry: ManifestEntry) {
  return 'file' in part || part.manifest_id === entry.manifest_id;
}

// 即使单份请求和配对请求的 GAME ID 相同，也不能复用缺少另一侧身份的回执。
export function validChoice(input: ManifestInput, value: ManifestChoice) {
  if (
    !validEntry(value) ||
    typeof value.source_ref !== 'string' ||
    !value.source_ref.trim() ||
    !Array.isArray(value.locales) ||
    !value.locales.length ||
    !value.locales.every((code) => typeof code === 'string' && !!code.trim()) ||
    (value.locale !== undefined && !value.locales.includes(value.locale))
  )
    return false;
  if ('game' in input) {
    return (
      !!value.lcu && validPair(value, value.lcu) && matches(input.game, value) && matches(input.lcu, value.lcu)
    );
  }
  return value.lcu === undefined && matches(input, value);
}
