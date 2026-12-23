import { useLayoutEffect, useRef, useState } from 'react';
import { dialogSignal, toast } from '../shared/dialog';
import { expireManifest, type Source } from '../shared/game-source';
import { Icon } from '../shared/Icon';
import { t } from '../shared/i18n';
import { permissionError } from '../shared/permission';
import { context } from '../shared/runtime';
import { useTaskBlocked } from '../tasks/ExportButton';
import { AudioLocales } from './AudioLocales';
import { rememberLocale } from './directory';
import { saveWarning } from './FolderAccess';
import { expired, ManifestId, opened, withManifest, type SourceProps } from './manifest-session';
import { openSource } from './open-source';

type Props = SourceProps & {
  source: Source;
  forget?: (id: string) => void;
  check: (id: string) => void;
};

export function CurrentSource({ source, attach, storage, forget, check }: Props) {
  const [locale, pick] = useState(source.locale);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const active = useRef<AbortController | null>(null);
  const blocked = useTaskBlocked();
  useLayoutEffect(() => () => active.current?.abort(), []);
  const { manifest } = source;
  const source_ref = source.scope.source_ref;
  const stale = manifest && opened.get(manifest.manifest_id)?.source_ref !== manifest.source_ref;
  const disabled = busy || blocked || !!storage?.invalid || locale === source.locale;

  async function apply() {
    if (!source_ref || stale || disabled) return;
    active.current?.abort();
    const controller = (active.current = new AbortController());
    const signal = AbortSignal.any([controller.signal, dialogSignal()]);
    const ctx = context(signal);
    setBusy(true);
    setError('');
    try {
      const next = await openSource(manifest ? { kind: 'cdn', source_ref, locale } : { source_ref, locale }, ctx);
      if (ctx.signal.aborted) return;
      if (manifest) {
        if (storage) await storage.save(signal);
        if (!ctx.signal.aborted) attach(withManifest(next, manifest));
      } else {
        void rememberLocale(source, next)?.catch(() => toast(saveWarning()));
        attach(next);
      }
    } catch (reason) {
      if (ctx.signal.aborted) return;
      if (manifest && expired(reason)) expireManifest(manifest);
      setError(permissionError(reason));
    } finally {
      if (!ctx.signal.aborted) setBusy(false);
    }
  }

  return (
    <section className="current-source">
      <div className="line wrap">
        <Icon name={manifest ? 'cdn' : 'folder'} />
        <strong>{manifest ? 'Riot CDN · ' + manifest.version : source.label}</strong>
        <small>{t('使用中', 'Current')}</small>
      </div>
      {manifest && (
        <div className="line wrap">
          <ManifestId id={manifest.manifest_id} />
          {forget && (
            <button type="button" className="text-button" onClick={() => forget(manifest.manifest_id)}>
              {t('忘记此 ID', 'Forget this ID')}
            </button>
          )}
        </div>
      )}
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
        <button type="button" className="text-button" onClick={() => check(manifest.manifest_id)}>
          {t('会话已失效，重新检测清单', 'Session expired. Check manifest again')}
        </button>
      ) : (
        locale !== source.locale && (
          <>
            <small>
              {t(
                '切换配音会停止试听并清空当前勾选。',
                'Changing the audio language stops playback and clears your selection.',
              )}
            </small>
            <button
              type="button"
              className="btn btn-primary"
              disabled={disabled}
              onClick={apply}
              title={blocked ? t('请等待当前任务结束', 'Wait for the current task to finish') : undefined}
            >
              {busy ? t('正在切换…', 'Switching…') : t('应用配音', 'Apply audio language')}
            </button>
          </>
        )
      )}
    </section>
  );
}
