import { useState } from 'react';
import { capabilities, has } from '../shared/runtime';
import { Icon } from '../shared/Icon';
import { toast } from '../shared/dialog';
import { t } from '../shared/i18n';
import { displayVersion, identity, manifestKey, manifestLabel, manifestRows, validId } from '../shared/manifests';
import { opened, ManifestIds } from './manifest-session';
import { forgetManifestStartup, saveManifestStartup } from './recent-source';
import type { CheckedManifest } from '../shared/game-source';

const key = 'lau.manifests.v1';
const pairedKey = 'lau.manifests.v2';
let session: string[] = [];
let unavailable = false;

function persistent() {
  return !!capabilities.riotCdn && (has('setup') || has('browserPreferences'));
}

function read(key: string): unknown[] {
  const value = localStorage.getItem(key);
  if (!value) return [];
  try {
    const rows: unknown = JSON.parse(value);
    return Array.isArray(rows) ? rows : [];
  } catch {
    return [];
  }
}

function historyIds(): string[] {
  if (!capabilities.riotCdn) return [];
  if (!persistent() || unavailable) return session;
  try {
    const singles = new Set(read(key).filter(validId));
    if (!capabilities.riotCdn.pairs) return [...singles];
    // v1 仍是单 GAME 记录的依据。v2 另存配对和排序，旧工作台写 v1 时不会丢失配对。
    const entries = read(pairedKey).filter((value): value is string => {
      if (typeof value !== 'string') return false;
      if (singles.has(value)) return true;
      const parts = value.split(':');
      return parts.length === 2 && parts.every(validId) && parts[0] !== parts[1];
    });
    return [...new Set([...entries, ...singles])];
  } catch {
    // 不能读取站点存储时，仍可在本次会话中打开、记住或忘记清单。
    return session;
  }
}

// 只保存确认打开的 ID。版本和来源引用在当前会话中由提供方给出。
function update(id: string, forget: boolean) {
  if (forget) forgetManifestStartup(id);
  const ids = historyIds().filter((item) => item !== id);
  if (!forget) ids.unshift(id);
  session = ids;
  if (persistent()) {
    try {
      if (validId(id)) {
        const singles = ids.filter(validId);
        if (singles.length) localStorage.setItem(key, JSON.stringify(singles));
        else localStorage.removeItem(key);
      }
      if (capabilities.riotCdn?.pairs) {
        if (ids.some((item) => !validId(item))) localStorage.setItem(pairedKey, JSON.stringify(ids));
        else localStorage.removeItem(pairedKey);
      }
      unavailable = false;
    } catch {
      unavailable = true;
      toast(t('清单历史的更改仅在本次会话中有效。', 'Manifest history changes will last only for this session.'));
    }
  }
  return ids;
}

export function rememberManifest(manifest: CheckedManifest, auto: boolean) {
  const id = manifestKey(manifest);
  opened.set(id, manifest);
  update(id, false);
  saveManifestStartup(manifest, auto);
}

export function useManifestHistory() {
  const [ids, setIds] = useState(historyIds);
  return {
    ids,
    forget: (id: string) => setIds(update(id, true)),
    remember: (id: string) => setIds(update(id, false)),
  };
}

function ForgetManifest({ id, forget }: { id: string; forget: (id: string) => void }) {
  const label = t('移除记录 ', 'Forget entry ') + manifestLabel(identity(id));
  return (
    <button type="button" className="btn btn-ghost" aria-label={label} title={label} onClick={() => forget(id)}>
      <Icon name="close" size={15} />
    </button>
  );
}

export function ManifestHistory({
  ids,
  forget,
  choose,
}: Pick<ReturnType<typeof useManifestHistory>, 'ids' | 'forget'> & { choose: (id: string) => void }) {
  if (!ids.length || !capabilities.riotCdn) return null;
  const candidates = new Map(manifestRows(capabilities.riotCdn).map((row) => [manifestKey(row), row]));
  return (
    <section className="recent-manifests">
      <b>{t('最近使用的清单', 'Recent manifests')}</b>
      <div>
        {ids.map((id) => {
          const row = opened.get(id) ?? candidates.get(id);
          return (
            <div key={id} className="line">
              <button type="button" className="entry-option" onClick={() => choose(id)}>
                <Icon name="cdn" />
                {row && <strong>{displayVersion(row)}</strong>}
                <ManifestIds entry={identity(id)} />
              </button>
              <ForgetManifest id={id} forget={forget} />
            </div>
          );
        })}
      </div>
    </section>
  );
}
