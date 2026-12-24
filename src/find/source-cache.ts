import type { Directory } from '../../contract/v1';
import { operations } from '../shared/operations';
import { capabilities, has } from '../shared/runtime';
import { phone } from '../source/directory';
import type { Source, SourceModel } from './find-source';

// 只保留成功的小型原皮目录，独立于筛选、播放器和请求生命周期。目录授权仍由提供方核实。
type CachedSource = Pick<
  SourceModel,
  'scope' | 'skins' | 'numbers' | 'abilities' | 'ability_names' | 'tracks' | 'events' | 'ordinary' | 'hasBase'
> & { stamp: string };
export const recentSources = new Map<string, CachedSource>();

export function cacheKey(current: SourceModel, source: Source, number?: number | number[], mediaId?: string) {
  const { scope, selection } = current;
  const base =
    number === undefined || number === 0 || (Array.isArray(number) && number.length === 1 && number[0] === 0);
  if (capabilities.selection !== 'session' || !scope.champion || selection || !base || mediaId) return;
  return JSON.stringify([
    scope.client,
    scope.source_ref,
    scope.source_stamp,
    source.source_stamp,
    source.name_stamp,
    scope.locale,
    scope.champion,
  ]);
}

export function rememberSource(key: string | undefined, model: SourceModel) {
  const { scope, stamp, skins, numbers, abilities, ability_names, tracks, events, ordinary, hasBase } = model;
  if (
    !key ||
    !stamp ||
    model.warning ||
    model.interrupted ||
    numbers.length !== 1 ||
    numbers[0] !== 0 ||
    events.length > 1200 ||
    tracks.length > 1800 ||
    tracks.some((t) => t.issue) ||
    events.reduce((n, e) => n + e.tracks.length, 0) > 6000
  )
    return;
  recentSources.delete(key);
  recentSources.set(key, {
    scope,
    stamp,
    skins,
    numbers,
    abilities,
    ability_names,
    tracks,
    events,
    ordinary,
    hasBase,
  });
  if (recentSources.size > (phone ? 2 : 6)) recentSources.delete(recentSources.keys().next().value!);
}

export type FreshCatalog = { scope: SourceModel['scope']; directory: Directory };

export function wantsEvents({ entry, view }: SourceModel) {
  return !has('relations') || (view === 'events' && entry.group !== 'item');
}

// 只有没有 tracks 的命中回执才能沿用原列表。提供方可能在相同 stamp 下重新签发完整位置。
export async function probeCatalog(
  current: SourceModel,
  { scope, stamp }: Pick<CachedSource, 'scope' | 'stamp'>,
): Promise<FreshCatalog | undefined> {
  const directory = await operations.media(
    { ...scope, known_stamp: stamp, with_events: wantsEvents(current) },
    current.signal,
  );
  if (directory.tracks) return { scope, directory };
}

export function sameScope(expected: SourceModel['scope'], actual: SourceModel['scope']) {
  return (
    expected.client === actual.client &&
    expected.library === actual.library &&
    expected.source_ref === actual.source_ref &&
    expected.source_stamp === actual.source_stamp &&
    expected.locale === actual.locale &&
    expected.champion === actual.champion &&
    expected.map === actual.map &&
    expected.category === actual.category &&
    expected.lobby === actual.lobby
  );
}
