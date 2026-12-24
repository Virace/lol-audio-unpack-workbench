import { has } from '../shared/runtime';
import { t } from '../shared/i18n';
import { toast } from '../shared/dialog';
import { manifestKey, validId } from '../shared/manifests';
import type { CheckedManifest } from '../shared/game-source';

const name = 'lau.startup.v1';
export type RecentManifest = {
  kind: 'cdn';
  key: string;
  locale: string;
  mode: 'auto' | 'confirm' | 'manual';
};
type Startup = RecentManifest | { kind: 'folder'; revision: string } | { kind: 'manual' };
const manual = { kind: 'manual' } as const;
let memory: Startup | undefined;
let unavailable = false;

// 只有从未写入过新记录时才允许按旧目录恢复。显式忘记、关闭自动进入或记录损坏都不能改开另一来源。
export function startupSource(): Startup | undefined {
  if (!has('browserPreferences')) return manual;
  if (unavailable) return memory ?? manual;
  try {
    const raw = localStorage.getItem(name);
    if (raw === null) return;
    const data = JSON.parse(raw);
    if (data?.kind === 'folder' && typeof data.revision === 'string' && data.revision)
      return { kind: 'folder', revision: data.revision };
    if (
      data?.kind === 'cdn' &&
      typeof data.key === 'string' &&
      typeof data.locale === 'string' &&
      /^[a-zA-Z0-9_-]{1,32}$/.test(data.locale) &&
      ['auto', 'confirm', 'manual'].includes(data.mode)
    ) {
      const ids = data.key.split(':');
      if (ids.length <= 2 && ids.every(validId) && ids[0] !== ids[1])
        return { kind: 'cdn', key: data.key, locale: data.locale, mode: data.mode };
    }
  } catch {
    return manual;
  }
  return manual;
}

function save(value: Startup) {
  if (!has('browserPreferences')) return;
  memory = value;
  try {
    localStorage.setItem(name, JSON.stringify(value));
    unavailable = false;
  } catch {
    unavailable = true;
    toast(t('启动来源仅在本次会话中有效。', 'The startup source will only be remembered for this session.'));
  }
}

export function saveFolderStartup(revision?: string) {
  save(revision ? { kind: 'folder', revision } : manual);
}

export function forgetFolderStartup(revision?: string) {
  const current = startupSource();
  if (!current || (current.kind === 'folder' && current.revision === revision)) save(manual);
}

export function saveManifestStartup(manifest: CheckedManifest, auto: boolean) {
  if (!manifest.locale) return;
  save({
    kind: 'cdn',
    key: manifestKey(manifest),
    locale: manifest.locale,
    mode: manifest.fromDefaultIds ? (auto ? 'auto' : 'manual') : 'confirm',
  });
}

export function forgetManifestStartup(key: string) {
  const current = startupSource();
  if (current?.kind === 'cdn' && current.key === key) save(manual);
}
