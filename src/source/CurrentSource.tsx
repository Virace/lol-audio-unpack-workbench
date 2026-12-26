import { useLayoutEffect, useRef, useState } from 'react';
import { dialogSignal, toast } from '../shared/dialog';
import { expireManifest, type Source } from '../shared/game-source';
import { Icon } from '../shared/Icon';
import { ActionButton } from '../shared/ActionButton';
import { Expand } from '../shared/Expand';
import { t } from '../shared/i18n';
import { permissionError } from '../shared/permission';
import { has } from '../shared/runtime';
import { CacheNotice } from '../shared/ReadFeedback';
import { displayVersion, manifestKey } from '../shared/manifests';
import { useTaskBlocked } from '../tasks/ExportButton';
import { AudioLocales } from './AudioLocales';
import { rememberLocale } from './directory';
import { saveWarning } from './FolderAccess';
import { expired, ManifestIds, opened, type SourceProps } from './manifest-session';
import { usePreparation, PortraitStatus } from './Preparation';
import { rememberManifest } from './ManifestHistory';
import { saveManifestStartup, startupSource } from './recent-source';

type Props = SourceProps & {
  source: Source;
  forget?: (id: string) => void;
  remember: (id: string) => void;
  check: (id: string) => void;
};

export function CurrentSource({ source, attach, storage, forget, remember, check }: Props) {
  const [locale, pick] = useState(source.locale);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const active = useRef<AbortController | null>(null);
  const blocked = useTaskBlocked();
  useLayoutEffect(() => () => active.current?.abort(), []);
  const { manifest } = source;
  const { prepare, view } = usePreparation();
  const [automatic, toggle] = useState(() => {
    const saved = startupSource();
    return !!manifest && saved?.kind === 'cdn' && saved.key === manifestKey(manifest) && saved.mode === 'auto';
  });
  const source_ref = source.scope.source_ref;
  const stale = manifest && opened.get(manifestKey(manifest))?.source_ref !== manifest.source_ref;
  const disabled = busy || blocked || !!storage?.invalid || locale === source.locale;

  async function apply() {
    if (!source_ref || stale || disabled) return;
    active.current?.abort();
    const controller = (active.current = new AbortController());
    const signal = AbortSignal.any([controller.signal, dialogSignal()]);
    setBusy(true);
    setError('');
    try {
      const next = await prepare({
        input: manifest ? { kind: 'cdn', source_ref, locale } : { source_ref, locale },
        active: true,
        manifest,
        storage,
        signal,
        attach,
      });
      if (!next) return;
      if (next.manifest) {
        rememberManifest(next.manifest, automatic);
      } else {
        void rememberLocale(source, next)?.catch(() => toast(saveWarning()));
      }
    } catch (reason) {
      if (signal.aborted) return;
      if (manifest && expired(reason)) expireManifest(manifest);
      setError(permissionError(reason));
    } finally {
      if (!signal.aborted) setBusy(false);
    }
  }

  if (view) return view;
  return (
    <section className="current-source">
      <div className="line wrap">
        <Icon name={manifest ? 'cdn' : 'folder'} />
        <strong>{manifest ? 'Riot CDN · ' + displayVersion(manifest) : source.label}</strong>
        <small>{t('使用中', 'Current')}</small>
      </div>
      {manifest && (
        <div className="line wrap">
          <ManifestIds entry={manifest} />
          {forget && (
            <button
              type="button"
              className="text-button"
              onClick={() => {
                toggle(false);
                forget(manifestKey(manifest));
              }}
            >
              {t('移除记录', 'Forget entry')}
            </button>
          )}
        </div>
      )}
      {manifest?.fromDefaultIds && has('browserPreferences') && (
        <label className="remember">
          <input
            type="checkbox"
            checked={automatic}
            disabled={busy}
            onChange={(event) => {
              const enabled = event.currentTarget.checked;
              toggle(enabled);
              if (enabled && !forget) remember(manifestKey(manifest));
              saveManifestStartup(manifest, enabled);
            }}
          />
          {t('下次自动打开这组清单', 'Open these manifests automatically next time')}
        </label>
      )}
      <CacheNotice />
      <PortraitStatus source={source} />
      <AudioLocales
        value={locale}
        locales={source.locales}
        disabled={busy || stale}
        onChange={(code) => {
          pick(code);
          setError('');
        }}
      />
      {error && (
        <p role="alert" className="error">
          {error}
        </p>
      )}
      {storage?.field(busy)}
      {stale ? (
        <button type="button" className="text-button" onClick={() => check(manifestKey(manifest))}>
          {t('会话已失效，重新检测清单', 'Session expired. Check manifest again')}
        </button>
      ) : (
        <Expand open={locale !== source.locale}>
          <div className="apply-locale">
            <small>
              {t(
                '切换配音会停止试听并清空当前勾选。',
                'Changing the audio language stops playback and clears your selection.',
              )}
            </small>
            <ActionButton
              busy={busy}
              className="btn btn-primary"
              disabled={disabled}
              onClick={apply}
              title={blocked ? t('请等待当前任务结束', 'Wait for the current task to finish') : undefined}
            >
              {busy ? t('正在切换配音', 'Switching audio language') : t('应用配音', 'Apply audio language')}
            </ActionButton>
          </div>
        </Expand>
      )}
    </section>
  );
}
