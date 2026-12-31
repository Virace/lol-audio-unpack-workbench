import { useState } from 'react';
import { NativeManifest, setupVersionWarning, type Boot } from '../settings/setup';
import { errorWithId, type ErrorRecord } from '../shared/http';
import { t, useLanguage } from '../shared/i18n';
import { has } from '../shared/runtime';
import { phone } from '../shared/phone';
import type { Source } from '../shared/game-source';
import SourcePage from '../source/SourcePage';
import './native-source.css';

export type NativeProps = {
  boot?: Boot;
  message?: ErrorRecord;
  attach: (source: Source, manual?: boolean, remember?: boolean) => void;
  choose: (target?: 'folder') => Promise<void>;
  preferences: (page?: 'delivery') => void;
  openLibrary: () => void;
  retry: () => void;
};

export function NativeSources({
  boot,
  message,
  attach,
  choose,
  preferences,
  openLibrary,
  retry,
  blocked,
  connected,
}: NativeProps & { blocked: boolean; connected: boolean }) {
  useLanguage();
  const [startup, setStartup] = useState(() =>
    boot?.preselection?.kind === 'cdn' ? boot.preselection : undefined,
  );
  const [view, setView] = useState<'home' | 'cdn'>(phone || startup ? 'cdn' : 'home');
  const [discovering, setDiscovering] = useState(false);
  if (!boot) {
    return connected ? (
      <button type="button" className="btn btn-sec" onClick={retry}>
        {t('重新加载本机配置', 'Reload local settings')}
      </button>
    ) : null;
  }
  const incompatible = typeof boot.onboarding !== 'boolean';
  const repair = !boot.onboarding && !!boot.outputError;
  const disabled = !connected || blocked || discovering || incompatible;
  const notice = incompatible
    ? setupVersionWarning()
    : blocked
      ? t('请等待当前任务结束', 'Wait for the current task to finish')
      : message && errorWithId(message);

  async function change(next: 'home' | 'folder' | 'cdn') {
    if (next === 'home') {
      setStartup(undefined);
      return setView(next);
    }
    if (disabled) return;
    if (next === 'cdn') return setView(next);
    setDiscovering(true);
    try {
      await choose('folder');
    } finally {
      setDiscovering(false);
    }
  }

  return (
    <div className="source-view">
      <SourcePage
        view={view}
        change={change}
        over={false}
        mobile={phone}
        native={{
          disabled,
          discovering,
          openLibrary: has('library') ? openLibrary : undefined,
          notice,
        }}
      >
        {repair ? (
          <button
            type="button"
            className="btn btn-primary"
            disabled={disabled}
            onClick={() => preferences('delivery')}
          >
            {t('更改存储位置', 'Change storage location')}
          </button>
        ) : (
          !incompatible && (
            <div inert={!connected}>
              <NativeManifest
                key={boot.paths.root}
                boot={boot}
                attach={(source) => attach(source, true, !startup)}
                startup={startup}
              />
            </div>
          )
        )}
      </SourcePage>
    </div>
  );
}
