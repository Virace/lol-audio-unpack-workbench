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
type Sample = { alias: string; skin: number; counts: Map<string, Counts> };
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
  if (classic && tracks.some((t) => t.ordinary == null)) return;
  if (!classic && (!skin || !sharing?.independent[skin] || tracks.some((t) => t.base == null))) return;
  const counts = new Map<string, Counts>();
  for (const track of tracks) {
    const shared = classic ? track.ordinary : skin && (track.inherited || track.base);
    for (const key of ['all', track.type]) {
      const pair = counts.get(key) ?? { total: 0, unique: 0 };
      pair.total++;
      if (!shared) pair.unique++;
      counts.set(key, pair);
    }
  }
  samples.set(source, { alias, skin, counts });
}

function compare({ total, unique }: Counts): AudioRange {
  return { kind: !total ? 'empty' : !unique ? 'shared' : unique === total ? 'same' : 'different', total, unique };
}

function targetRange(item: ObjectRange, payload: BatchPayload, family?: Family, sample?: Sample): AudioRange {
  const [hero, classic] = item.group;
  if (hero.group === 'map') return same;
  const standard = item.targets.find((t) => t.id === hero.id && !hero.special);
  const merged = 'separate' in payload && !payload.separate;
  const onlyLobby = payload.filter === 'category';
  // 普通侧全选已覆盖所有继承项。按来源另存时仍须考虑经典侧的副本。
  if (standard && (standard.skins === null || onlyLobby) && (merged || (onlyLobby && item.targets.length === 1)))
    return same;
  if (item.targets.length !== 1) return unknown;
  const [{ id, skins }] = item.targets;
  const special = classic?.id === id || !!hero.special;
  if (!special && skins?.length === 1 && skins[0] === 0) return same;
  if (!skins || onlyLobby) return unknown;
  const skin = skins[0];
  let result: AudioRange = unknown;
  if (special && family?.classic?.alias === id && skins.length === 1) {
    const link = family.links?.find((link) => link.skin === skin);
    if (
      link &&
      link.positions != null &&
      link.unique_positions != null &&
      link.unique_positions <= link.positions &&
      link.unique_positions >= 0
    ) {
      if (payload.filter === 'all') result = compare({ total: link.positions, unique: link.unique_positions });
      else if (link.positions === link.unique_positions) result = same;
    }
  }
  if (result.kind === 'unknown' && skins.length === 1 && sample?.alias === id && sample.skin === skin) {
    result = compare(sample.counts.get(payload.filter) ?? { total: 0, unique: 0 });
  } else if (!special && family?.ordinary.alias === id) {
    const { sharing, skins: known } = family.ordinary;
    if (merged && known.length && known.every((s) => skins.includes(s.skin))) return same;
    if (payload.filter === 'all' && sharing && !skins.includes(0)) {
      if (
        skins.every(
          (n) =>
            sharing.independent[n]?.length === 0 &&
            sharing.shared[n] != null &&
            !skins.includes(sharing.shared[n]!),
        )
      )
        result = { kind: 'shared' };
      else if (skins.length === 1 && sharing.overlap?.[skin]?.paths.length && sharing.independent[skin]?.length)
        result = { kind: 'different' };
    }
  }
  if (!payload.lobby || payload.filter === 'MUS') return result;
  // 选人内容另按英雄和模式筛选。不能把局内的零新增当作整批零新增。
  if (result.kind === 'shared' || result.kind === 'different') return { kind: 'different' };
  return special || result.kind === 'unknown' ? unknown : same;
}

export function audioRange(
  source: Source,
  payload: BatchPayload,
  selected: ObjectRange[],
  reviews: Map<string, Family>,
): AudioRange {
  if (payload.action !== 'export') return same;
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
