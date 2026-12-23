import { useSyncExternalStore } from 'react';
import { has, lifetime } from '../shared/runtime';
import { t } from '../shared/i18n';
import { toast } from '../shared/dialog';
import type { Source } from '../shared/game-source';
import type { Track, Row } from '../shared/track-types';

export type Bookmark = {
  version: string;
  locale: string;
  target: string;
  skins: number[];
  lobby: boolean;
  id: number;
  event: string;
  digest: string;
};

const storageKey = 'lau.bookmarks.v1';
const listeners = new Set<() => void>();
let records: Bookmark[] | undefined;
let source: Source | undefined;

function version({ builds }: Source) {
  return builds.content || builds.code || '';
}

function valid(item: Bookmark) {
  const token = (v: unknown) => typeof v === 'string' && /^[\w+.-]+$/.test(v);
  return (
    !!item &&
    token(item.version) &&
    token(item.locale) &&
    (token(item.target) || (typeof item.target === 'string' && /^map:\d+$/.test(item.target))) &&
    Array.isArray(item.skins) &&
    item.skins.every((id) => Number.isSafeInteger(id) && id >= 0) &&
    typeof item.lobby === 'boolean' &&
    Number.isSafeInteger(item.id) &&
    item.id >= 0 &&
    typeof item.event === 'string' &&
    !/[/\\\0]/.test(item.event) &&
    typeof item.digest === 'string' &&
    /^[a-f0-9]{64}$/.test(item.digest)
  );
}

function read(): Bookmark[] {
  const parsed = JSON.parse(localStorage.getItem(storageKey) ?? '[]');
  if (!Array.isArray(parsed) || !parsed.every(valid)) throw new Error();
  return parsed;
}

function snapshot() {
  if (records === undefined) {
    try {
      records = read();
    } catch {
      return null;
    }
  }
  return records;
}

function notify() {
  records = undefined;
  listeners.forEach((listener) => listener());
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  if (listeners.size === 1) window.addEventListener('storage', changed, { signal: lifetime });
  return () => {
    listeners.delete(listener);
    if (!listeners.size) window.removeEventListener('storage', changed);
  };
}

function changed(event: StorageEvent) {
  if (!event.key || event.key === storageKey) notify();
}

export function useBookmarks() {
  return useSyncExternalStore(subscribe, snapshot);
}

export function setBookmarkSource(next: Source) {
  source = next;
}

export function acceptsBookmark(item: Bookmark, current: Source) {
  return item.locale === current.locale && item.version === version(current);
}

// 授权、查询戳和原始来源字符串只在本次挂载中存在。摘要用于复核来源差异，不能用作后端读取凭据。
export async function identify(track: Track, event: string): Promise<Bookmark | undefined> {
  const { scope, id } = track;
  if (
    !source ||
    !has('bookmarks') ||
    track.issue ||
    !track.stamp ||
    !scope.source_ref ||
    scope.source_ref !== source.scope.source_ref ||
    scope.source_stamp !== source.scope.source_stamp ||
    scope.locale !== source.locale
  )
    return;
  const target = scope.champion ?? (scope.category === 'ITEMS_Global' ? 'items' : 'map:' + scope.map);
  const data = {
    version: version(source),
    locale: scope.locale,
    target,
    skins: scope.skin_ids ?? [],
    lobby: !!scope.lobby,
    id,
    event,
  };
  const bytes = new TextEncoder().encode(
    JSON.stringify([
      data,
      source.builds.code,
      source.builds.content,
      track.source,
      track.bytes,
      track.type,
      track.lobby,
      track.asset_id,
      !!track.fragment,
    ]),
  );
  const hash = new Uint8Array(await crypto.subtle.digest('SHA-256', bytes));
  const digest = Array.from(hash, (n) => n.toString(16).padStart(2, '0')).join('');
  const item = { ...data, digest };
  return valid(item) ? item : undefined;
}

// 先核对来源位置，再从本次目录找回原始事件。不使用同 ID 的首条记录兜底。
export async function bookmarkRow(item: Bookmark, tracks: Track[]) {
  const candidates = tracks.filter((track) => track.id === item.id && !track.issue);
  const matches = await Promise.all(candidates.map((track) => identify(track, item.event).catch(() => undefined)));
  const exact = candidates.filter((_, i) => matches[i]?.digest === item.digest);
  return (rows: Row[]) => {
    if (exact.length !== 1) return;
    const found = rows.filter((row) => row.t === exact[0] && (row.e?.name ?? '') === item.event);
    if (found.length === 1) return found[0];
  };
}

export function changeBookmark(item: Bookmark, active: boolean) {
  if (!has('bookmarks') || lifetime.aborted || !valid(item)) return;
  try {
    const next = read().filter((stored) => stored.digest !== item.digest);
    if (active) next.unshift(item);
    localStorage.setItem(storageKey, JSON.stringify(next));
    notify();
    toast(
      active
        ? t(
            '已收藏位置。再次使用时需要打开相同版本和配音。',
            'Location bookmarked. Reopen the same game version and audio language to use it.',
          )
        : t('已移除位置收藏', 'Bookmark removed.'),
    );
  } catch {
    toast(
      t(
        '无法更新位置收藏，请检查本站存储权限和可用空间。',
        'Could not update bookmarks. Check storage permissions and available space.',
      ),
    );
  }
}
