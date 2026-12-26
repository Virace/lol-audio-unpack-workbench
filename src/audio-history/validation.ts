import { gameVersion, validId } from '../shared/manifests';
import type { Channel, Directory, Entry, Scope, Snapshot } from './types';

export class HistoryError extends Error {
  constructor(
    readonly stage:
      'directory' | 'descriptor' | 'response' | 'length' | 'digest' | 'gzip' | 'identity' | 'records' | 'rules',
    readonly path?: string,
  ) {
    super('Audio history: ' + stage);
  }
}

// 数组保留顺序和重复次数，对象不依赖 JSON 键的排列。
export function signature(value: unknown) {
  return JSON.stringify(value, (_, v) =>
    v && typeof v === 'object' && !Array.isArray(v)
      ? Object.fromEntries(
          Object.keys(v)
            .sort()
            .map((k) => [k, v[k]]),
        )
      : v,
  );
}
const same = (a: unknown, b: unknown) => signature(a) === signature(b);
const text = (s: unknown) => typeof s === 'string' && !!s;
const count = (n: number) => Number.isSafeInteger(n) && n >= 0;
const hash = (digest: unknown) => typeof digest === 'string' && /^[a-f0-9]{64}$/.test(digest);
const patch = (id: string) => text(id) && /^\d+\.\d+$/.test(id) && gameVersion(id) === id;
function scopeValid(scope: Scope) {
  return (
    typeof scope?.language === 'string' &&
    /^[a-z]{2}_[A-Z]{2}$/.test(scope.language) &&
    Array.isArray(scope.aliases) &&
    scope.aliases.every((s, i) => text(s) && s.toLowerCase() === s && (!i || s > scope.aliases[i - 1]))
  );
}

function validateEntry(entry: Entry, channel: Channel, scope: Scope | null) {
  const pair = entry?.pair;
  if (
    !scope ||
    pair?.channel !== channel ||
    !patch(pair.patch) ||
    !text(pair.region) ||
    pair.platform !== 'windows' ||
    ![pair.game, pair.lcu].every(
      (m) =>
        validId(m?.id) &&
        text(m.build) &&
        /^\d+\.\d+\.\d+$/.test(m.build) &&
        gameVersion(m.build) === pair.patch &&
        Array.isArray(m.sources) &&
        m.sources.every(text),
    ) ||
    pair.game.id === pair.lcu.id ||
    !same(entry.scope, scope) ||
    entry.verification !== 'verified' ||
    typeof entry.stale !== 'boolean' ||
    ![entry.verifiedAt, entry.discoveredAt].every((t) => text(t) && Number.isFinite(Date.parse(t))) ||
    !Array.isArray(entry.failures) ||
    ![1, 2].includes(entry.rulesRevision)
  )
    throw new HistoryError('directory');
  const { snapshot, coverage } = entry;
  if (
    !['ready', 'partial', 'pending', 'unavailable', 'failed'].includes(coverage?.status) ||
    ['ready', 'partial'].includes(coverage.status) !== (snapshot != null)
  )
    throw new HistoryError('descriptor');
  if (
    snapshot != null &&
    (snapshot.schemaVersion !== 1 ||
      snapshot.rulesRevision !== entry.rulesRevision ||
      !hash(snapshot.sha256) ||
      !count(snapshot.bytes) ||
      !snapshot.bytes ||
      snapshot.url !== `/audio-data/v1/snapshots/${snapshot.sha256}/${scope.language}.json.gz`)
  )
    throw new HistoryError('descriptor');
}

export function parseDirectory(value: unknown): Directory {
  const index = value as Directory;
  if (
    index?.schemaVersion !== 1 ||
    !count(index.revision) ||
    (index.scope !== null && !scopeValid(index.scope)) ||
    !Array.isArray(index.live) ||
    !Array.isArray(index.gaps) ||
    !index.gaps.every(
      (gap) =>
        ['live', 'pbe'].includes(gap?.channel) &&
        ['game', 'lcu', 'both'].includes(gap.side) &&
        (gap.patch === null || patch(gap.patch)) &&
        gap.platform === 'windows' &&
        text(gap.region) &&
        text(gap.reason) &&
        Array.isArray(gap.failures) &&
        text(gap.checkedAt) &&
        Number.isFinite(Date.parse(gap.checkedAt)),
    )
  )
    throw new HistoryError('directory');
  let previous: bigint[] | undefined;
  for (const entry of index.live) {
    validateEntry(entry, 'live', index.scope);
    const [major, minor] = entry.pair.patch.split('.').map(BigInt);
    if (
      entry.pair.region !== index.live[0].pair.region ||
      (previous && (major < previous[0] || (major === previous[0] && minor <= previous[1])))
    )
      throw new HistoryError('directory');
    previous = [major, minor];
  }
  if (index.pbe !== null) validateEntry(index.pbe, 'pbe', index.scope);
  return index;
}

function checkCatalog(s: Snapshot, fail: () => never) {
  const owners = new Map<number, Set<number>>();
  let skins = 0,
    chromas = 0;
  for (const hero of s.champions) {
    if (!count(hero?.id) || !hero.id || !text(hero.alias) || owners.has(hero.id) || !Array.isArray(hero.skins))
      fail();
    const ids = new Set<number>();
    owners.set(hero.id, ids);
    skins += hero.skins.length;
    for (const skin of hero.skins) {
      if (!skin || (skin.chromas !== undefined && !Array.isArray(skin.chromas))) fail();
      for (const item of [skin, ...(skin.chromas ?? [])]) {
        if (!count(item?.id) || !item.id) fail();
        ids.add(item.id);
      }
      chromas += skin.chromas?.length ?? 0;
    }
  }
  const catalog = s.coverage.catalog;
  if (catalog?.champions !== owners.size || catalog.skins !== skins || catalog.chromas !== chromas) fail();
  return owners;
}

function checkArchives(s: Snapshot, fail: () => never) {
  const paths = new Set<string>();
  const remaining = new Map<string, number>();
  let entries = 0,
    read = 0;
  for (const archive of s.archives) {
    if (
      !text(archive?.path) ||
      paths.has(archive.path) ||
      !text(archive.alias) ||
      archive.path.toLowerCase() !==
        `data/final/champions/${archive.alias}.${s.scope.language}.wad.client`.toLowerCase() ||
      !Array.isArray(archive.entries)
    )
      fail();
    paths.add(archive.path);
    if (archive.entries.length) read++;
    for (const e of archive.entries) {
      if (
        !validId(e?.pathHash) ||
        !(e.checksum === null || validId(e.checksum)) ||
        ![e.length, e.storedLength, e.subchunks, e.type].every(count) ||
        typeof e.duplicate !== 'boolean'
      )
        fail();
      const key = signature([archive.path, e.pathHash, e.length]);
      remaining.set(key, (remaining.get(key) ?? 0) + 1);
      entries++;
    }
  }
  for (const c of s.containers) {
    const key = signature([c?.archive, c?.pathHash, c?.length]);
    const available = remaining.get(key) ?? 0;
    if (!available) fail();
    remaining.set(key, available - 1);
  }
  if (s.coverage.media?.readArchives !== read || s.coverage.media.entries !== entries) fail();
  return paths;
}

export function validateSnapshot(entry: Entry, data: unknown): Snapshot {
  const s = data as Snapshot;
  if (
    s?.schemaVersion !== 1 ||
    s.rulesRevision !== entry.rulesRevision ||
    !same(entry.pair, s.pair) ||
    !same(entry.scope, s.scope) ||
    !same(entry.coverage, s.coverage)
  )
    throw new HistoryError('identity', entry.snapshot?.url);
  const fail = () => {
    throw new HistoryError('records', entry.snapshot?.url);
  };
  if (!entry.snapshot || ![s.champions, s.archives, s.references, s.containers, s.issues].every(Array.isArray))
    fail();
  const owners = checkCatalog(s, fail);
  const paths = checkArchives(s, fail);
  const totals = { complete: 0, preload: 0, unknown: 0 };
  for (const container of s.containers) {
    if (
      !text(container?.archive) ||
      !validId(container.pathHash) ||
      !Array.isArray(container.media) ||
      !['bnk', 'wpk', 'unknown'].includes(container.kind) ||
      !count(container.length) ||
      !hash(container.sha256) ||
      (container.issues !== undefined && (!Array.isArray(container.issues) || !container.issues.every(text)))
    )
      fail();
    for (const row of container.media) {
      if (
        typeof row?.id !== 'string' ||
        !/^\d+$/.test(row.id) ||
        !count(row.length) ||
        row.length > container.length ||
        typeof row.state !== 'string' ||
        !Object.hasOwn(totals, row.state) ||
        !(hash(row.sha256) || (row.sha256 === null && row.state === 'unknown'))
      )
        fail();
      totals[row.state]++;
    }
  }
  for (const ref of s.references) {
    if (
      !ref ||
      ![ref.championId, ref.skinId].every((id) => id === null || count(id)) ||
      !(ref.pathHash === null || validId(ref.pathHash)) ||
      !text(ref.bin) ||
      !text(ref.match) ||
      ref.language !== s.scope.language ||
      (ref.skinId !== null && (ref.championId === null || !owners.get(ref.championId)?.has(ref.skinId))) ||
      (ref.pathHash === null ? ref.path !== null : !text(ref.path)) ||
      ![null, 'audio', 'events', 'other'].includes(ref.role) ||
      !ref.archive ||
      !paths.has(ref.archive) ||
      ![ref.eventsSha256, ref.unitSha256].every((v) => v == null || hash(v))
    )
      fail();
  }
  const { media, issues } = s.coverage;
  if (
    issues !== s.issues.length ||
    !s.issues.every((i) => text(i?.code)) ||
    media?.containers !== s.containers.length ||
    media.references !== s.references.length ||
    media.complete !== totals.complete ||
    media.preload !== totals.preload ||
    media.unknown !== totals.unknown
  )
    fail();
  return s;
}

export async function decodeSnapshot(entry: Entry, bytes: ArrayBuffer) {
  const descriptor = entry.snapshot;
  if (!descriptor) throw new HistoryError('descriptor');
  const { url, sha256 } = descriptor;
  if (bytes.byteLength !== descriptor.bytes) throw new HistoryError('length', url);
  const raw = new Blob([bytes]);
  const digest = await crypto.subtle.digest('SHA-256', bytes);
  const hex = Array.from(new Uint8Array(digest), (n) => n.toString(16).padStart(2, '0')).join('');
  if (hex !== sha256) throw new HistoryError('digest', url);
  let data: unknown;
  try {
    const stream = raw.stream().pipeThrough(new DecompressionStream('gzip'));
    const json = await new Response(stream).arrayBuffer();
    data = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(json));
  } catch {
    throw new HistoryError('gzip', url);
  }
  return validateSnapshot(entry, data);
}
