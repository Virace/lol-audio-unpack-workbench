import { ServiceDisconnected } from '../shared/http';
import { operations } from '../shared/operations';
import { ownerNames } from '../shared/game-names';
import { capabilities, hasLobby } from '../shared/runtime';
import { t } from '../shared/i18n';
import { rosterName } from '../shared/roster';
import { warningFor, warningsFor, type Warning } from './warnings';
import { choice } from './sound-selection';
import { indexPositions } from './catalog';
import type { Track } from '../shared/track-types';
import type { Source, SourceModel } from './find-source';
import type { Directory } from '../../contract/v1';

type Lobby = NonNullable<Track['lobby']>;
type LobbyTrack = Track & { lobby: Lobby };
const order: Lobby[] = ['choose', 'ban', 'sfx'];

// 换肤沿用同一不可变来源中最近英雄的大厅目录。刷新、失败和切源不复用。
const listings = new WeakMap<Source, { hero: string; parts: Map<string, Directory> }>();
export function resetLobby(source: Source) {
  listings.delete(source);
}

// 大厅属于英雄。两种模式分别保留原始凭据，只按已核实的位置合并。
export async function loadLobby(model: SourceModel, source: Source) {
  const { entry, classic, signal } = model;
  if (!hasLobby(source) || entry.group !== 'champion') return;
  const heroes = classic ? [entry, classic] : [entry];
  let cached = listings.get(source);
  if (!cached || cached.hero !== entry.id) {
    cached = { hero: entry.id, parts: new Map() };
    if (source.manifest && capabilities.selection === 'session') listings.set(source, cached);
  }
  const saved = cached.parts;
  async function read(hero: typeof entry) {
    const scope = { ...source.scope, champion: hero.id, lobby: true, category: 'Lobby' };
    try {
      const media = saved.get(hero.id) ?? (await operations.media(scope, signal));
      signal.throwIfAborted();
      const warnings = warningsFor(media);
      if (!warnings.length && media.tracks.length && !media.tracks.some((t) => t.issue || t.issue_detail))
        saved.set(hero.id, media);
      const { stamp, tracks } = media;
      const owner = hero.name + ' · 大厅';
      const context = source.label + ' · ' + owner;
      const mode = classic ? (hero.special ? 'classic' : 'ordinary') : '';
      const sounds: LobbyTrack[] = [];
      for (const track of tracks) {
        if (!track.lobby) continue;
        sounds.push({
          ...track,
          lobby: track.lobby,
          owner,
          context,
          scope,
          stamp,
          mode,
          events: [],
          object: hero.name,
          localized: ownerNames(hero, undefined, '大厅'),
          name_locales: source.name_locales,
          key: JSON.stringify([scope, stamp, track.id, track.source]),
        });
      }
      indexPositions(sounds);
      return { warnings, tracks: sounds };
    } catch (error) {
      if (error instanceof ServiceDisconnected) {
        model.interrupted = true;
        return { tracks: [], warnings: [] };
      }
      return { tracks: [], warnings: [warningFor(error)] };
    }
  }
  // 部分浏览器后端同时读取两个大厅目录时会中止其中一个。
  const parts = [];
  for (const hero of heroes) {
    if (signal.aborted) return;
    parts.push(await read(hero));
  }
  if (signal.aborted) return;
  const unique = new Map<string, LobbyTrack>();
  const issues: Warning[] = [];
  for (const [index, part] of parts.entries()) {
    const warnings = part.warnings;
    if (warnings.length)
      issues.push(() => rosterName(heroes[index]) + ' · ' + warnings.map((warn) => warn()).join(t('、', ', ')));
    for (const t of part.tracks) {
      const peer = unique.get(choice(t));
      if (peer) peer.mode = 'both_modes';
      else unique.set(choice(t), t);
    }
  }
  model.lobbyTracks = [...unique.values()].sort((a, b) => order.indexOf(a.lobby) - order.indexOf(b.lobby));
  model.lobbyClassic = classic?.id;
  model.lobbyWarning = undefined;
  if (issues.length)
    model.lobbyWarning = () =>
      t('大厅声音 · ', 'Lobby audio · ') + issues.map((warn) => warn()).join(t('、', ', '));
}
