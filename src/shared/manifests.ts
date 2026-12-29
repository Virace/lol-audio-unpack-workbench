import type {
  Capabilities,
  ManifestChoice,
  ManifestEntry,
  ManifestPair,
  StartupPart,
  ManifestVersions,
} from '../../contract/v1';

export type ManifestRow = ManifestEntry & { lcu?: ManifestEntry; channel?: 'live' | 'pbe' };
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

/** 本机新清单只认本次指定或相同清单的配音。浏览器继续按原来的顺序推荐。 */
export function manifestLocale(
  entry: Pick<ManifestChoice, 'locales' | 'locale'>,
  native: boolean,
  preferred?: string,
  previous?: string,
  current?: string,
) {
  const choices = native ? [preferred, previous] : [preferred, previous, current, 'zh_CN', entry.locale];
  return (
    choices.find((code) => code && entry.locales.includes(code)) ??
    (native && entry.locales.length > 1 ? '' : entry.locales[0])
  );
}

export function validPairKey(key: unknown): key is string {
  if (typeof key !== 'string') return false;
  const parts = key.split(':');
  return parts.length === 2 && parts.every(validId) && parts[0] !== parts[1];
}

export function identity(key: string): ManifestIdentity {
  const [manifest_id, lcu] = key.split(':');
  return lcu ? { manifest_id, lcu: { manifest_id: lcu } } : { manifest_id };
}

export function manifestLabel(entry: ManifestIdentity) {
  return 'GAME ' + entry.manifest_id + (entry.lcu ? ' · LCU ' + entry.lcu.manifest_id : '');
}

function validEntry(row: ManifestEntry) {
  return validId(row?.manifest_id) && typeof row.version === 'string' && !!row.version.trim();
}

function validPair(game: ManifestEntry, lcu: ManifestEntry) {
  if (!validEntry(game) || !validEntry(lcu) || game.manifest_id === lcu.manifest_id) return false;
  const version = gameVersion(game.version);
  return !!version && version === gameVersion(lcu.version);
}

export function validCatalog(cdn: Catalog) {
  if (
    !Array.isArray(cdn?.manifests) ||
    !cdn.manifests.every(validEntry) ||
    new Set(cdn.manifests.map((row) => row.manifest_id)).size !== cdn.manifests.length
  )
    return false;
  if (cdn.versions !== undefined && (cdn.versions !== true || !cdn.pairs)) return false;
  return cdn.pairs === undefined || validPairs(cdn.pairs);
}

function validPairs(pairs: ManifestPair[]) {
  if (!Array.isArray(pairs)) return false;
  const keys = new Set<string>();
  for (const pair of pairs) {
    if (!pair || !validPair(pair.game, pair.lcu)) return false;
    const key = manifestKey({ ...pair.game, lcu: pair.lcu });
    if (keys.has(key)) return false;
    keys.add(key);
  }
  return true;
}

export function versionRows({ pairs, stale }: ManifestVersions): ManifestRow[] {
  if (
    (stale !== undefined && typeof stale !== 'boolean') ||
    !validPairs(pairs) ||
    pairs.some(({ channel }, i) => channel !== 'live' && !(channel === 'pbe' && i === 0 && !stale))
  )
    throw new Error('Invalid manifest versions');
  return pairs.map(({ game, lcu, channel }) => ({ ...game, lcu, channel }));
}

export function selectedVersion(rows: ManifestRow[], patch: string) {
  return rows.find((row) => (row.channel === 'pbe' ? 'pbe' : gameVersion(row.version)) === patch);
}

export function manifestRows(cdn: Catalog): ManifestRow[] {
  return (
    cdn.pairs?.map(({ game, lcu }) => ({ ...game, lcu })) ??
    cdn.manifests.map(({ manifest_id, version }) => ({ manifest_id, version }))
  );
}

function matches(part: StartupPart, entry: ManifestEntry) {
  return !('manifest_id' in part) || part.manifest_id === entry.manifest_id;
}

// 即使单份请求和配对请求的 GAME ID 相同，也不能复用缺少另一侧身份的回执。
export function validChoice(input: StartupPart | { game: StartupPart; lcu?: StartupPart }, value: ManifestChoice) {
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
  if (!('game' in input)) return value.lcu === undefined && matches(input, value);
  if (!matches(input.game, value)) return false;
  if (!input.lcu) return value.lcu === undefined;
  return !!value.lcu && validPair(value, value.lcu) && matches(input.lcu, value.lcu);
}
