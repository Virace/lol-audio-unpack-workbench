import { useState } from 'react';
import { capabilities, has } from '../shared/runtime';
import { Icon } from '../shared/Icon';
import { toast } from '../shared/dialog';
import { t } from '../shared/i18n';
import { opened, ManifestId } from './manifest-session';

const key = 'lau.manifests.v1';
let session: string[] = [];
let unavailable = false;

export const validId = (id: unknown): id is string => typeof id === 'string' && /^[0-9A-F]{16}$/.test(id);

function persistent() {
  return !!capabilities.riotCdn && (has('setup') || has('browserPreferences'));
}

function historyIds(): string[] {
  if (!capabilities.riotCdn) return [];
  if (!persistent() || unavailable) return session;
  try {
    const value: unknown = JSON.parse(localStorage.getItem(key) ?? '[]');
    return Array.isArray(value) ? [...new Set(value.filter(validId))] : [];
  } catch {
    // 不能读取站点存储时，仍可在本次会话中打开、记住或忘记清单。
    return session;
  }
}

// 只保存确认打开的 ID。版本和来源引用在当前会话中由提供方给出。
function update(id: string, forget: boolean) {
  const ids = historyIds().filter((item) => item !== id);
  if (!forget && validId(id)) ids.unshift(id);
  session = ids;
  if (persistent()) {
    try {
      if (ids.length) localStorage.setItem(key, JSON.stringify(ids));
      else localStorage.removeItem(key);
      unavailable = false;
    } catch {
      unavailable = true;
      toast(t('清单历史的更改仅在本次会话中有效。', 'Manifest history changes will last only for this session.'));
    }
  }
  return ids;
}

export function rememberManifest(id: string) {
  update(id, false);
}

export function useManifestHistory() {
  const [ids, setIds] = useState(historyIds);
  return { ids, forget: (id: string) => setIds(update(id, true)) };
}

function ForgetManifest({ id, forget }: { id: string; forget: (id: string) => void }) {
  const label = t('忘记清单 ', 'Forget manifest ') + id;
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
}: ReturnType<typeof useManifestHistory> & { choose: (id: string) => void }) {
  if (!ids.length) return null;
  return (
    <section className="recent-manifests">
      <b>{t('最近使用的清单', 'Recent manifests')}</b>
      <div>
        {ids.map((id) => {
          const row = opened.get(id) ?? capabilities.riotCdn?.manifests.find((item) => item.manifest_id === id);
          return (
            <div key={id} className="line">
              <button type="button" className="entry-option" onClick={() => choose(id)}>
                <Icon name="cdn" />
                {row && <strong>{row.version}</strong>}
                <ManifestId id={id} />
              </button>
              <ForgetManifest id={id} forget={forget} />
            </div>
          );
        })}
      </div>
    </section>
  );
}
