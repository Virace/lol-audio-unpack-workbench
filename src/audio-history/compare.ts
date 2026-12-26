import { archives, catalog, Group, groupByOwner } from './groups';
import type { Container, Snapshot } from './types';
import { HistoryError, signature } from './validation';

// 数量相抵后再看剩余行。保留重复项，避免同号的不同原件互相覆盖。
function tally<T extends object>(rows: T[]) {
  const counts = new Map<string, T & { count: number }>();
  for (const row of rows) {
    // 这里只计数由本模块按固定字段顺序生成的原件、内容或编号。
    const key = JSON.stringify(row);
    const found = counts.get(key);
    if (found) found.count++;
    else counts.set(key, { ...row, count: 1 });
  }
  return counts;
}

function overlap<T extends { count: number }>(a: Map<string, T>, b: Map<string, T>) {
  const common = [];
  for (const [k, row] of a) {
    const match = b.get(k);
    if (match) common.push({ ...row, count: Math.min(row.count, match.count) });
  }
  return common;
}

function delta<T extends object>(a: T[], b: T[], key: (row: T) => string = signature) {
  const remaining = new Map<string, T[]>();
  for (const row of a) {
    const k = key(row);
    const bucket = remaining.get(k) ?? [];
    bucket.push(row);
    remaining.set(k, bucket);
  }
  const after = b.filter((row) => !remaining.get(key(row))?.pop());
  return { before: [...remaining.values()].flat(), after };
}

const sum = (rows: { count: number }[]) => rows.reduce((n, row) => n + row.count, 0);

function originals(containers: Iterable<Container>) {
  const rows = [];
  for (const source of containers) {
    for (const { id, sha256, length, state } of source.media) {
      if (state === 'complete' && sha256) rows.push({ id, sha256, length });
    }
  }
  return rows;
}
const content = ({ sha256, length }: { sha256: string; length: number }) => ({ sha256, length });
const identifier = ({ id }: { id: string }) => ({ id });

function inventory(left: Snapshot, right: Snapshot, uncertain: boolean) {
  const inspect = (snapshot: Snapshot) => {
    const records = originals(snapshot.containers);
    const contents = tally(records.map(content)),
      ids = tally(records.map(identifier));
    return {
      contents,
      ids,
      stats: { records: records.length, unique: contents.size, uniqueIds: ids.size },
    };
  };
  const a = inspect(left),
    b = inspect(right);
  const common = overlap(a.contents, b.contents);
  const shared = { records: sum(common), unique: common.length, uniqueIds: overlap(a.ids, b.ids).length };
  const status = !a.stats.records || !b.stats.records ? 'unknown' : uncertain ? 'partial' : 'complete';
  const diff = (s: typeof a.stats) =>
    status === 'complete' ? { records: s.records - shared.records, unique: s.unique - shared.unique } : null;
  return { status, left: a.stats, right: b.stats, shared, added: diff(b.stats), removed: diff(a.stats) };
}

function compareMedia(left: Group, right: Group) {
  const a = originals(left.sources),
    b = originals(right.sources);
  const { before, after } = delta(a, b, (row) => JSON.stringify(row));
  const details = { before: [...tally(before).values()], after: [...tally(after).values()] };
  if (
    left.incomplete ||
    right.incomplete ||
    (!a.length && left.fragments.length) ||
    (!b.length && right.fragments.length)
  )
    return { status: 'unknown' as const, ...details };
  if (!before.length && !after.length) return { status: 'unchanged' as const };
  // 对调两个编号既是按内容换号，也是按编号换内容。两项可以同时成立。
  const renumbered = overlap(tally(before.map(content)), tally(after.map(content)));
  const sameIdChanged = overlap(tally(before.map(identifier)), tally(after.map(identifier)));
  const reused = sum(renumbered);
  return {
    status: 'changed' as const,
    ...details,
    added: after.length - reused,
    removed: before.length - reused,
    renumbered,
    sameIdChanged,
  };
}

function changes(a: object[], b: object[]) {
  const difference = delta(a, b);
  return difference.before.length || difference.after.length ? difference : null;
}

function references(left: Group, right: Group) {
  const extra: Record<string, NonNullable<ReturnType<typeof changes>>> = {};
  for (const field of ['paths', 'events', 'fragments', 'bindings'] as const) {
    if (field === 'bindings' && (extra.paths || extra.events)) continue;
    const diff = changes(left[field], right[field]);
    if (diff) extra[field] = diff;
  }
  return extra;
}

export function compareSnapshots(left: Snapshot, right: Snapshot) {
  if (
    left.schemaVersion !== 1 ||
    right.schemaVersion !== 1 ||
    ![1, 2].includes(left.rulesRevision) ||
    left.rulesRevision !== right.rulesRevision ||
    left.pair.platform !== right.pair.platform ||
    signature(left.scope) !== signature(right.scope)
  )
    throw new HistoryError('rules');
  const a = groupByOwner(left),
    b = groupByOwner(right);
  const catalogDiff = changes(catalog(left), catalog(right));
  const archiveDiff = changes(archives(left), archives(right));
  const byOwner = { added: 0, removed: 0, sameIdChanged: 0, renumbered: 0, unknown: 0 };
  let changed = !a.partial && !b.partial && !!(catalogDiff || archiveDiff);
  const groups = [];
  for (const key of new Set([...a.groups.keys(), ...b.groups.keys()])) {
    const first = a.groups.get(key),
      last = b.groups.get(key);
    const missing = (!first && a.partial) || (!last && b.partial);
    const before = first?.group ?? new Group(),
      after = last?.group ?? new Group();
    const media = missing ? { status: 'unknown' as const } : compareMedia(before, after);
    const extra = missing ? {} : references(before, after);
    if (media.status === 'unchanged' && !Object.keys(extra).length) continue;
    if (media.status === 'unknown') byOwner.unknown++;
    else changed = true;
    if (media.status === 'changed') {
      byOwner.added += media.added;
      byOwner.removed += media.removed;
      byOwner.renumbered += sum(media.renumbered);
      byOwner.sameIdChanged += sum(media.sameIdChanged);
    }
    groups.push({
      ...(first ?? last!).owner,
      status: media.status === 'unknown' ? 'unknown' : 'changed',
      media,
      ...extra,
    });
  }
  const uncertain = a.partial || b.partial || byOwner.unknown > 0;
  return {
    left: left.pair,
    right: right.pair,
    rulesRevision: left.rulesRevision,
    scope: left.scope,
    status: changed ? 'changed' : uncertain ? 'unknown' : 'unchanged',
    summary: { originals: inventory(left, right, uncertain), byOwner },
    coverage: { left: left.coverage, right: right.coverage },
    issues: { left: left.issues, right: right.issues },
    unresolved: { left: a.unresolved, right: b.unresolved },
    groups,
    catalog: catalogDiff ?? {},
    archives: archiveDiff ?? {},
  };
}
