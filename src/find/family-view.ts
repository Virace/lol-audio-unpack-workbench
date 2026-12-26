import { operations } from '../shared/operations';
import { gameLocales, ownerNames } from '../shared/game-names';
import { label } from '../shared/labels';
import { SearchError, warningsFor } from './warnings';
import { attachEvents } from './catalog';
import { subjectReview } from '../skins/skin-session';
import { familyClaims, mergeSkinUse, skinUse } from './skin-use';
import type { EventInfo, SkinClaim, SkinUse, Track, TrackScope } from '../shared/track-types';
import type { SourceModel } from './find-source';
import type { Directory, Relations, SourceScope } from '../../contract/v1/operations';

type FamilyTrack = Track & { skinUse: SkinUse };
type Scope = TrackScope & SourceScope & { champion: string; skin_ids: number[] };

function joinTracks(
  part: Directory & Relations,
  source: Scope,
  groups: Map<number, FamilyTrack[]>,
  claims: Map<number, SkinClaim>,
  owner: string,
  object: string,
  label: string,
  mode: string,
) {
  const { stamp, origin } = part;
  const context = [label, owner, source.champion].join(' · ');
  return part.tracks.map((t) => {
    const key = JSON.stringify([source, stamp, t.id, t.source]);
    const track: FamilyTrack = {
      ...t,
      key,
      scope: source,
      stamp,
      origin: t.origin ?? origin,
      owner,
      object,
      context,
      mode,
      skins: t.skins?.filter((id) => claims.has(id)),
      skinUse: skinUse(claims, t.skins),
      events: [],
    };
    if (t.audio_group != null) {
      const peers = groups.get(t.audio_group);
      if (peers) peers.push(track);
      else groups.set(t.audio_group, [track]);
    }
    return track;
  });
}

// 保留目标、诊断、声明或动作有差异的事件。两份完全相同的声明只显示一遍。
function joinEvents(
  events: Map<string, EventInfo>,
  linked: EventInfo[],
  mode: string,
  claims: Map<number, SkinClaim>,
) {
  for (const event of linked) {
    const { tracks, words, label, abilityName, abilityNames, fromParent, ...declaration } = event;
    const key = JSON.stringify(declaration);
    const prior = events.get(key);
    event.skinUse = skinUse(claims, event.skins);
    if (prior) {
      prior.mode = 'both_modes';
      prior.skinUse = mergeSkinUse([prior.skinUse!, event.skinUse]);
      prior.words += ' ' + event.words;
    } else {
      events.set(key, event);
      event.mode = mode;
    }
  }
}

// 两个声明范围各自关联事件。相同的媒体只在列表和勾选计数中合并，
// 从某个事件试听或单条导出时仍使用该事件对应的真实位置。
export async function readFamily(model: SourceModel, classic: SourceModel['classic'], sourceLabel: string) {
  const { scope, entry, selection, signal } = model;
  const ordinary = selection?.get(entry.id);
  const other = classic && selection?.get(classic.id);
  if (!selection || !classic || !ordinary?.length || !other || !other.length)
    throw new SearchError('请选择两种模式各自的皮肤', 'Choose skins for both modes.');
  const scopes: Scope[] = [
    { ...scope, champion: entry.id, skin_ids: ordinary },
    { ...scope, champion: classic.id, skin_ids: other },
  ];
  const [parts, details] = await Promise.all([
    operations.familyMedia(
      { ...scope, champion: entry.id, classic: classic.id, champion_skins: ordinary, classic_skins: other },
      signal,
    ),
    Promise.all(scopes.map((s) => operations.details(s, signal))),
  ]);
  if (signal.aborted) return;
  model.numbers = [...new Set([...ordinary, ...other])];
  const claims = familyClaims(
    {
      ordinary: { alias: entry.id, skins: details[0].skins },
      classic: { alias: classic.id, skins: details[1].skins },
      links: subjectReview(model)?.snapshot().family?.links,
    },
    selection,
  );
  model.skinCount = new Set(claims.flatMap((scope) => [...scope.values()].map((claim) => claim.group))).size;
  // 重新读取时两侧可能刚核实为同款，此时不沿用已不可见的多款筛选。
  if (model.skinCount === 1) model.division = '';
  model.skins = details[0].skins;
  model.abilities = details[0].abilities;
  model.ability_names = details[0].ability_names;
  model.scope = scopes[0];
  model.stamp = parts[0].stamp;
  const warnings = parts.flatMap(warningsFor);
  if (warnings.length) model.warning = () => warnings.map((warn) => warn()).join(' · ');
  model.mixed = true;
  const groups = new Map<number, FamilyTrack[]>();
  const events = new Map<string, EventInfo>();
  for (const [i, part] of parts.entries()) {
    const source = scopes[i];
    const ids = source.skin_ids;
    const mode = i ? 'classic' : 'ordinary';
    const skin = details[i].skins.find((s) => s.skin === ids[0]);
    if (ids.length === 1 && ids[0] !== 0 && !skin)
      throw new SearchError(
        '当前版本皮肤名单已变化，请重新选择',
        'The skin list changed. Choose the skins again.',
      );
    const variant = ids.length > 1 ? ids.length + ' 款皮肤' : ids[0] === 0 ? '原皮肤' : skin?.name;
    const object = i ? classic.name : entry.name;
    const owner = [object, variant].join(' · ');
    const tracks = joinTracks(part, source, groups, claims[i], owner, object, sourceLabel, mode);
    const localized = ownerNames(i ? classic : entry, skin, ids.length > 1 ? variant : undefined);
    for (const track of tracks) {
      track.localized = localized;
      track.name_locales = gameLocales();
    }
    const linked = attachEvents(
      { tracks, abilities: details[i].abilities, ability_names: details[i].ability_names },
      part.events,
    );
    model.tracks.push(...tracks);
    joinEvents(events, linked, mode, claims[i]);
  }
  for (const peers of groups.values()) {
    if (peers.length < 2) continue;
    const use = mergeSkinUse(peers.map((track) => track.skinUse));
    const both = peers.some((track) => track.mode !== peers[0].mode);
    for (const track of peers) {
      if (track !== peers[0]) track.choice = peers[0].key;
      if (both) track.mode = 'both_modes';
      track.skinUse = use;
    }
  }
  model.events = [...events.values()];
  for (const event of model.events) {
    if (event.mode) event.words += ' ' + label(event.mode, 'zh') + ' ' + label(event.mode, 'en').toLowerCase();
  }
  if (!model.events.some((e) => e.tracks.length)) model.view = 'media';
  if (!model.tracks.some((t) => t.type === model.type)) model.type = 'ALL';
}
