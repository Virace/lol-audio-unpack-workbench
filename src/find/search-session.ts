import { errorText } from '../shared/http';
import { t } from '../shared/i18n';
import { toast } from '../shared/common';
import { capabilities, has } from '../shared/runtime';
import { chooseSkin, chooseFamily } from '../skins/skins';
import { scopeFor, type SearchCatalog, type SourceModel } from './find-source';
import { probeCatalog, type FreshCatalog } from './source-cache';
import { watchParameters } from './parameters';
import { warningFor, type Warning } from './warnings';
import type { CatalogEntry } from './FindRoster';
import type { Row } from '../shared/track-types';

export type Review = { selected?: Row; offset: number; changed?: boolean };
type Parameters = ReturnType<typeof watchParameters>;
export type Search = SourceModel & {
  discovery?: Promise<void>;
  parameters: Parameters;
  requested?: Choice;
  checking?: boolean;
  reloadWarning?: Warning;
  filters?: string;
  review?: Review;
  available: Row[];
  summary: () => string;
  empty?: { message: () => string; reveal: boolean };
  offset: number;
};
export type Choice = number | number[] | Map<string, number[]>;
export type LoadReason = 'source' | 'entry' | 'skin' | 'reload';

type Enter = (
  entry: CatalogEntry,
  number?: Choice,
  reason?: LoadReason,
  mediaId?: string,
  provided?: FreshCatalog,
) => Promise<void>;

export function openSkins(model: Search, catalog: SearchCatalog, enter: Enter) {
  const { entry, classic, selection, numbers, signal } = model;
  if (signal.aborted) return;
  if (!classic)
    return chooseSkin(model, (ids) => {
      if (!signal.aborted) void enter(entry, ids, 'skin');
    });
  const scope = { ...catalog.source.scope, champion: entry.id };
  chooseFamily(
    {
      scope,
      entry,
      classic: classic.id,
      signal,
      selected: selection || new Map([[entry.id, numbers]]),
      known: model.skins.length ? { alias: model.scope.champion || entry.id, skins: model.skins } : undefined,
    },
    (ids) => {
      // 单次查找始终列出实际选择，批量模式才用 null 指代全部皮肤。
      const picks = new Map<string, number[]>();
      for (const [alias, skins] of ids) if (skins) picks.set(alias, skins);
      if (!signal.aborted && picks.size) void enter(entry, picks, 'skin');
    },
  ).catch((err) => {
    if (!signal.aborted && err.name !== 'AbortError') toast(errorText(err));
  });
}

export async function checkSource(m: Search, enter: Enter, renderSelection: () => void) {
  if (m.signal.aborted || m.busy || m.checking) return;
  m.checking = true;
  m.reloadWarning = undefined;
  renderSelection();
  try {
    let provided: FreshCatalog | undefined;
    if (
      capabilities.selection === 'session' &&
      !m.mixed &&
      m.stamp &&
      !m.warning &&
      !m.interrupted &&
      !m.lobbyWarning
    ) {
      provided = await probeCatalog(m, { scope: m.scope, stamp: m.stamp });
      if (m.signal.aborted) return;
      if (!provided) {
        toast(t('当前来源未变化', 'The current source is unchanged.'));
        return;
      }
    }
    await enter(m.entry, m.selection || (m.numbers.length ? m.numbers : m.requested), 'reload', '', provided);
  } catch (err) {
    if (!m.signal.aborted) m.reloadWarning = warningFor(err);
  } finally {
    if (!m.signal.aborted) {
      m.checking = false;
      renderSelection();
    }
  }
}

// 按一次检索创建独立的取消、探测和筛选状态。共享判定由英雄会话持有，目录只保留本次使用的证据。
export function prepareSearch(
  catalog: SearchCatalog,
  signal: AbortSignal,
  entry: CatalogEntry,
  number: Choice | undefined,
  previous: Search | undefined,
  mediaId: string,
  reloading: boolean,
) {
  const scope = scopeFor(entry, catalog.source);
  const classic =
    has('family') && has('multiSkin') && entry.group === 'champion'
      ? catalog.entries.find((e) => e.prime_alias === entry.id)
      : undefined;
  const selection = number instanceof Map ? number : undefined;
  const current: Search = {
    entry,
    scope,
    classic,
    selection,
    requested: number,
    skins: [],
    numbers: [],
    tracks: [],
    events: [],
    abilities: {},
    group: '',
    tag: '',
    type: 'ALL',
    lobbyTracks: [],
    raw: '',
    subject: '',
    hideShared: false,
    division: '',
    signal,
    parameters: watchParameters(signal),
    view: 'events',
    q: '',
    busy: true,
    showEmpty: false,
    available: [],
    summary: () => '',
    offset: 0,
  };
  if (previous) {
    const { group, tag, type, view, q, showEmpty } = previous;
    Object.assign(current, { group, tag, type, view, q, showEmpty });
  }
  if (previous && reloading) {
    const { raw, subject, division, showFragments } = previous;
    Object.assign(current, { raw, subject, division, showFragments });
  }
  if (mediaId) Object.assign(current, { view: 'media', q: mediaId });
  if (number instanceof Map) {
    if (classic && !number.has(entry.id)) scope.champion = classic.id;
    number = number.get(scope.champion || entry.id);
  }
  const requested = Array.isArray(number) ? number : number === undefined ? [] : [number];
  const known =
    previous &&
    previous.scope.champion === scope.champion &&
    previous.skins.length &&
    requested.every((id) => previous.skins.some((skin) => skin.skin === id))
      ? { skins: previous.skins, abilities: previous.abilities, ability_names: previous.ability_names }
      : undefined;
  return { current, number, known };
}
