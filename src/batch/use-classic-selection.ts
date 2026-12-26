import { useRef, useState } from 'react';
import {
  championEntries,
  checkClassics,
  classicLimit,
  needsCheck,
  type ClassicWarning,
} from '../shared/classic-champions';
import { groupEntries, selectObjects, selectPreset } from './batch-range';
import { onlyLobby, type BatchDraft, type Entry, type ObjectRange, type Patch, type Source } from './batch-model';

export type ClassicSelection = ReturnType<typeof useClassicSelection>;

export function useClassicSelection(
  source: Source,
  draft: BatchDraft,
  state: BatchDraft['state'],
  patch: Patch,
  signal: AbortSignal,
) {
  const [entries, setEntries] = useState(() => championEntries(source));
  const [pending, setPending] = useState(false);
  const request = useRef<AbortController | undefined>(undefined);
  const [retry, setRetry] = useState<{ selected: typeof state.selected; run: () => void }>();
  const limit = classicLimit(source);

  function cancel() {
    request.current?.abort();
    request.current = undefined;
    setPending(false);
  }

  // 只补齐操作时要新增的英雄。已选对象（包括按 ID 指定的单个模式）不参与扩选。
  async function resolve(ids: string[] | 'all', apply: (rows: Entry[], warning?: ClassicWarning) => void) {
    cancel();
    const wanted = ids === 'all' ? [undefined] : ids;
    const unchecked = wanted.filter((id) => needsCheck(source, id));
    let warning: ClassicWarning | undefined;
    if (unchecked.length) {
      const controller = new AbortController();
      request.current = controller;
      const current = AbortSignal.any([signal, controller.signal]);
      setPending(true);
      for (const id of unchecked) {
        const issue = await checkClassics(source, current, id);
        if (current.aborted) return;
        warning ??= issue;
      }
      request.current = undefined;
      setPending(false);
    }
    if (signal.aborted) return;
    const rows = championEntries(source);
    setEntries(rows);
    apply(rows, warning);
  }

  function preset(value: string) {
    const all = ['all', 'champion', 'classic'].includes(value);
    void resolve(all ? 'all' : [], (rows, warning) => {
      const next = selectPreset(rows, value, onlyLobby(draft.state));
      const selected =
        value === 'classic' && warning && !next.selected.size ? draft.state.selected : next.selected;
      setRetry(warning ? { selected, run: () => preset(value) } : undefined);
      patch({ ...(selected === next.selected ? next : {}), classicWarning: warning });
    });
  }

  function toggle(items: ObjectRange[], add: boolean) {
    const previous = draft.state.selected;
    const groups = items.map((item) => item.group);
    const fresh = groups.filter((group) => !group.some((e) => previous.has(e.id)));
    const heroes = fresh.filter(([e]) => e.group === 'champion' && !e.special).map(([e]) => e.id);
    const shown = new Set(groups.map(([entry]) => entry.id));
    const all =
      heroes.length > 1 && source.entries.every((e) => e.group !== 'champion' || e.special || shown.has(e.id));
    function run() {
      void resolve(!add ? [] : all ? 'all' : heroes, (rows, warning) => {
        const catalog = groupEntries(rows);
        const next = selectObjects(
          previous,
          groups.map(([e]) => catalog.get(e.id)!),
          add,
        );
        setRetry(warning ? { selected: next.selected, run } : undefined);
        patch({
          ...next,
          classicWarning: warning ?? (next.selected.size && !all ? draft.state.classicWarning : undefined),
        });
      });
    }
    run();
  }

  function fine(group: Entry[], choose: (group: Entry[]) => void) {
    const [entry] = group;
    void resolve(entry.special ? [] : [entry.id], (rows, warning) => {
      if (warning) patch({ classicWarning: warning });
      choose(groupEntries(rows).get(entry.id)!);
    });
  }

  function lookup() {
    void resolve('all', (_, warning) => patch({ classicWarning: warning }));
  }

  return {
    entries,
    pending,
    warning: state.classicWarning ?? limit,
    more: needsCheck(source),
    preset,
    toggle,
    fine,
    lookup,
    cancel,
    retry: !pending && retry?.selected === state.selected ? retry.run : undefined,
  };
}
