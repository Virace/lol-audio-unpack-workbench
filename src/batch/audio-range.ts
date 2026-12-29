import type { Family } from '../skins/skin-model';
import type { BatchPayload, ObjectRange, Source } from './batch-model';
import type { SourceModel } from '../find/find-source';

export type AudioRange = {
  kind: 'same' | 'different' | 'shared' | 'empty' | 'unknown';
  total?: number;
  unique?: number;
};
type Counts = { total: number; unique: number };
const same: AudioRange = { kind: 'same' };
const unknown: AudioRange = { kind: 'unknown' };

// 只留本次来源最近检索的单款计数。路径、事件和音频均不进入偏好。
type Sample = { alias: string; skin: number; counts: Map<string, Counts>; needsTotals: boolean };
const samples = new WeakMap<Source, Sample>();

export function noteListing(source: Source, model: SourceModel) {
  const { scope, tracks, numbers, entry, sharing } = model;
  const alias = scope.champion;
  if (!alias || numbers.length !== 1 || model.mixed) return;
  samples.delete(source);
  if (
    model.failed ||
    model.warning ||
    model.interrupted ||
    !model.stamp ||
    tracks.some((t) => t.issue || t.issue_detail)
  )
    return;
  const skin = numbers[0];
  const classic = entry.special || model.classic?.id === alias;
  // 部分提供方只把共用行标成 true。先保留候选计数，缺少标记时须再用同款总数核实。
  const needsTotals = !!classic && tracks.some((t) => t.ordinary == null);
  const positions = needsTotals ? new Set<string>() : undefined;
  if (!classic && (!skin || !sharing?.independent[skin] || tracks.some((t) => t.base == null))) return;
  const counts = new Map<string, Counts>();
  for (const track of tracks) {
    if (positions) {
      if (!track.position || positions.has(track.position)) return;
      positions.add(track.position);
    }
    const shared = classic ? track.ordinary : skin && (track.inherited || track.base);
    for (const key of ['all', track.type]) {
      const pair = counts.get(key) ?? { total: 0, unique: 0 };
      pair.total++;
      if (!shared) pair.unique++;
      counts.set(key, pair);
    }
  }
  samples.set(source, { alias, skin, counts, needsTotals });
}

function compare({ total, unique }: Counts): AudioRange {
  return { kind: !total ? 'empty' : !unique ? 'shared' : unique === total ? 'same' : 'different', total, unique };
}

function targetRange(item: ObjectRange, payload: BatchPayload, family?: Family, sample?: Sample): AudioRange {
  const [hero, classic] = item.group;
  if (hero.group === 'map') return same;
  const standard = item.targets.find((t) => t.id === hero.id && !hero.special);
  const merged = payload.action === 'archive' || !payload.separate;
  // 已选全部普通皮肤时，合并交付已覆盖所有共用位置。
  if (standard?.skins === null && merged) return same;
  if (item.targets.length !== 1) return unknown;
  const [{ id, skins }] = item.targets;
  const special = classic?.id === id || !!hero.special;
  if (!special && skins?.length === 1 && skins[0] === 0) return same;
  if (!skins) return unknown;
  const skin = skins[0];
  const link =
    special && family?.classic?.alias === id && skins.length === 1
      ? family.links?.find((link) => link.skin === skin)
      : undefined;
  const verified =
    link?.positions != null &&
    link.unique_positions != null &&
    link.unique_positions <= link.positions &&
    link.unique_positions >= 0
      ? { total: link.positions, unique: link.unique_positions }
      : undefined;
  if (skins.length === 1 && sample?.alias === id && sample.skin === skin) {
    const all = sample.counts.get('all');
    if (
      (!sample.needsTotals && !verified) ||
      (verified && all && verified.total === all.total && verified.unique === all.unique)
    )
      return compare(sample.counts.get(payload.filter) ?? { total: 0, unique: 0 });
  }
  if (verified) {
    if (payload.filter === 'all') return compare(verified);
    if (!verified.unique) return verified.total ? { kind: 'shared' } : { kind: 'empty' };
    if (verified.total === verified.unique) return same;
  }
  if (!special && family?.ordinary.alias === id) {
    const { sharing, skins: known } = family.ordinary;
    if (merged && known.length && known.every((s) => skins.includes(s.skin))) return same;
    if (sharing && !skins.includes(0)) {
      if (
        skins.every(
          (n) =>
            sharing.independent[n]?.length === 0 &&
            sharing.shared[n] != null &&
            !skins.includes(sharing.shared[n]!),
        )
      )
        return { kind: 'shared' };
      if (
        payload.filter === 'all' &&
        skins.length === 1 &&
        sharing.overlap?.[skin]?.paths.length &&
        sharing.independent[skin]?.length
      )
        return { kind: 'different' };
    }
  }
  return unknown;
}

export function audioRange(
  source: Source,
  payload: BatchPayload,
  selected: ObjectRange[],
  reviews: Map<string, Family>,
): AudioRange {
  // 只比较局内音频。大厅范围独立选择，不能用局内条数代替总数。
  const ranges = selected.map((item) =>
    targetRange(item, payload, reviews.get(item.group[0].id), samples.get(source)),
  );
  if (ranges.length === 1) return ranges[0];
  if (ranges.every((r) => r.kind === 'empty')) return { kind: 'empty' };
  if (ranges.every((r) => r.kind === 'shared' || r.kind === 'empty')) return { kind: 'shared' };
  if (ranges.some((r) => r.kind === 'unknown')) return unknown;
  if (ranges.some((r) => r.kind === 'different' || r.kind === 'shared')) return { kind: 'different' };
  return same;
}
