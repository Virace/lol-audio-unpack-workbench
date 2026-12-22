import { chooseFamily, chooseMusic, chooseSkin } from '../skins/skins';
import type { SkinSelection } from '../skins/skin-model';
import type { BatchDraft, Entry, Patch, Source } from './batch-model';
import { operations } from '../shared/operations';
import { has } from '../shared/runtime';
import type { Music } from './batch-range';
import { onlyMusic } from './batch-model';

export async function chooseBatchSkins(
  source: Source,
  group: Entry[],
  draft: BatchDraft,
  music: Music,
  patch: Patch,
  signal: AbortSignal,
) {
  if (!has('multiSkin') || signal.aborted) return;
  const entry = group[0];
  const id = entry.id;
  const scope = { ...source.scope, champion: id };
  const selected = new Map<string, number[] | null>();
  for (const entry of group) {
    const previous = draft.state.selected.get(entry.id);
    if (previous !== undefined) selected.set(entry.id, previous);
  }
  // 异步窗口只更新当时的来源，读取期间从清单移除的英雄不得被重新勾选。
  function apply(choice: SkinSelection) {
    if (signal.aborted || !group.some((e) => draft.state.selected.has(e.id))) return;
    const next = new Map(draft.state.selected);
    for (const { id } of group) {
      const skins = choice.get(id);
      if (skins === undefined) next.delete(id);
      else next.set(id, skins);
    }
    patch({ selected: next, preset: '' });
  }
  if (onlyMusic(draft.state)) {
    const [ordinary, classic] = group.map((e) => ({ alias: e.id, skins: music.get(e.id)?.skins ?? [] }));
    return chooseMusic({ scope, entry, ordinary, classic, selected, signal }, apply);
  }
  if (group.length === 2)
    return chooseFamily({ scope, entry, classic: group[1].id, selected, signal }, apply, true);
  const { skins } = await operations.details(scope, signal);
  if (signal.aborted || !draft.state.selected.has(id)) return;
  const numbers = draft.state.selected.get(id) ?? skins.map((s) => s.skin);
  return chooseSkin(
    { entry, skins, numbers, scope, signal },
    (ids: number[]) => {
      apply(new Map([[id, ids.length === skins.length ? null : ids]]));
    },
    true,
  );
}
