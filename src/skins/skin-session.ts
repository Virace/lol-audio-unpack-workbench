import { useSyncExternalStore } from 'react';
import type { SourceScope } from '../../contract/v1';
import { t } from '../shared/i18n';
import { operations } from '../shared/operations';
import { cancellationOf, cancelRead, type Cancellation } from '../shared/read-progress';
import { has, lifetime } from '../shared/runtime';
import type { Family, Side, Skin } from './skin-model';
import { clearPictures } from './pictures';

type Subject = {
  scope: SourceScope & { champion?: string };
  entry: { id: string; special?: string };
  classic?: { id: string };
  signal: AbortSignal;
  skins: Skin[];
};
type Query = SourceScope & { champion: string; classic?: string };
type Snapshot = {
  phase: 'idle' | 'loading' | 'ready' | 'partial' | 'failed';
  family?: Family;
  unverified?: number;
  signal?: AbortSignal;
  error?: unknown;
};
const idle: Snapshot = { phase: 'idle' };
const pending = new Map<string, SkinReview>();
const recent = new Map<string, SkinReview>();
let active: { owner: AbortController; review: SkinReview; immutable: boolean } | undefined;

// 皮肤归属只与来源、配音、英雄和模式有关。媒体目录仍保留自己的 skin_ids 与 stamp。
function query({ client, source_ref, source_stamp, locale }: SourceScope, champion: string, classic?: string) {
  const source = client ? { client, locale } : { source_ref, source_stamp, locale };
  return classic ? { ...source, champion, classic } : { ...source, champion };
}

function unverified(family: Family) {
  let count = 0;
  const links = new Map(family.links?.map((link) => [link.skin, link]));
  for (const side of [family.ordinary, family.classic]) {
    if (!side) continue;
    for (const { skin } of side.skins) {
      const link = side === family.classic ? links.get(skin) : undefined;
      if (
        !Array.isArray(side.sharing?.independent?.[skin]) ||
        (side === family.classic && (!link || (!link.independent && link.unique_positions == null))) ||
        (link && link.prime != null && (link.same == null || link.events_same == null))
      )
        count++;
    }
  }
  return count;
}

export class SkinReview {
  private state = idle;
  private listeners = new Set<() => void>();
  private owners = new Map<AbortSignal, () => void>();
  private request?: { controller: AbortController; result: Promise<Family> };

  constructor(
    readonly key: string,
    private input: Query,
    private batch?: { immutable: boolean; special?: string },
  ) {}

  snapshot = () => this.state;
  subscribe = (listener: () => void) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };
  private publish(state: Snapshot) {
    this.state = state;
    for (const listener of this.listeners) listener();
  }

  private async load(known: Side | undefined, signal: AbortSignal): Promise<Family> {
    const { classic, ...scope } = this.input;
    if (classic) {
      const family = await operations.skinFamily({ ...scope, classic }, signal);
      if (family.ordinary.alias !== scope.champion || family.classic.alias !== classic)
        throw new Error(t('返回的英雄与所选模式不符。', 'The returned champions do not match these modes.'));
      return family;
    }
    let ordinary = known ?? this.state.family?.ordinary;
    if (!ordinary) {
      // 批量页可能还没有名单。名单先到时立即开放选择，核对失败也保留它。
      const { skins } = await operations.details(scope, signal);
      signal.throwIfAborted();
      ordinary = { alias: scope.champion, skins, special: this.batch?.special };
      this.publish({ phase: 'loading', signal, family: { ordinary } });
    }
    if (!has('sharing')) return { ordinary };
    const sharing = await operations.skinSharing(scope, signal);
    return { ordinary: { ...ordinary, sharing } };
  }

  cancel(cause: Cancellation) {
    if (pending.get(this.key) === this) pending.delete(this.key);
    if (this.request) cancelRead(this.request.controller, cause);
  }

  async read(owner: AbortSignal, known?: Side, retry = false): Promise<Family> {
    owner.throwIfAborted();
    if (!this.request) {
      if (!retry && this.state.phase === 'failed') throw this.state.error;
      if (!retry && this.state.family) return this.state.family;
      if (recent.get(this.key) === this) recent.delete(this.key);
      const controller = new AbortController();
      const { signal } = controller;
      const result = this.load(known, signal)
        .then((family) => {
          signal.throwIfAborted();
          const missing = this.input.classic || has('sharing') ? unverified(family) : 0;
          this.publish({ phase: missing ? 'partial' : 'ready', family, unverified: missing });
          if (!missing && (this.batch?.immutable || (active?.review === this && active.immutable))) {
            recent.set(this.key, this);
            if (recent.size > 4) recent.delete(recent.keys().next().value!);
          }
          return family;
        })
        .catch((error) => {
          if (!signal.aborted) this.publish({ phase: 'failed', error, family: this.state.family });
          throw error;
        })
        .finally(() => {
          if (pending.get(this.key) === this) pending.delete(this.key);
          this.request = undefined;
          for (const [owner, release] of this.owners) owner.removeEventListener('abort', release);
          this.owners.clear();
        });
      this.request = { controller, result };
      pending.set(this.key, this);
      const family = this.state.family ?? (!this.input.classic && known ? { ordinary: known } : undefined);
      this.publish({ phase: 'loading', signal, family });
    }
    const hold = active?.review === this ? active.owner.signal : owner;
    if (!this.owners.has(hold)) {
      const release = () => {
        this.owners.delete(hold);
        if (!this.owners.size) this.cancel(cancellationOf(hold) ?? 'dialog');
      };
      this.owners.set(hold, release);
      hold.addEventListener('abort', release, { once: true });
    }
    const family = await this.request.result;
    owner.throwIfAborted();
    return family;
  }
}

export function reviewFor(
  scope: SourceScope,
  champion: string,
  classic?: string,
  batch?: { immutable: boolean; special?: string },
) {
  const input = query(scope, champion, classic);
  const key = JSON.stringify(input);
  if (active?.review.key === key) return active.review;
  return pending.get(key) ?? recent.get(key) ?? new SkinReview(key, input, batch);
}

function forHero(model: Subject) {
  const { scope, entry, classic } = model;
  if (!scope.champion) return;
  return reviewFor(scope, classic ? entry.id : scope.champion, classic?.id);
}

export function subjectReview(model: Subject) {
  return model.classic || has('sharing') ? forHero(model) : undefined;
}

const subscribeNone = () => () => {};
const noReview = () => idle;
export function useReview(review?: SkinReview) {
  return useSyncExternalStore(review?.subscribe ?? subscribeNone, review?.snapshot ?? noReview);
}

export function activateSkinSession(model?: Subject, reset = false, immutable = false) {
  const next = model && forHero(model);
  if (!reset && active?.review === next) return;
  if (reset || !immutable) clearPictures('selection');
  if (active) cancelRead(active.owner, 'selection');
  active = undefined;
  if (!model || !next) return;
  if (reset) {
    recent.delete(next.key);
    next.cancel('selection');
  } else if (recent.delete(next.key)) recent.set(next.key, next);
  const review = reset ? forHero(model)! : next;
  active = { review, owner: new AbortController(), immutable };
}

export function clearSkinSessions() {
  const cause = lifetime.aborted ? 'closed' : 'source';
  if (active) cancelRead(active.owner, cause);
  active = undefined;
  for (const review of pending.values()) review.cancel(cause);
  recent.clear();
  clearPictures(cause);
}
lifetime.addEventListener('abort', clearSkinSessions, { once: true });

export async function loadSkinSharing(model: Subject, retry = false) {
  const review = subjectReview(model);
  if (!review) return;
  const alias = model.scope.champion!;
  const family = await review.read(
    model.signal,
    {
      alias,
      skins: model.skins,
      special: model.entry.special,
    },
    retry,
  );
  return (alias === family.ordinary.alias ? family.ordinary : family.classic)?.sharing;
}
