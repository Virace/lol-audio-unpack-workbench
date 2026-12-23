import { Icon } from '../shared/Icon';
import { createRoot } from 'react-dom/client';
import { createPortal, flushSync } from 'react-dom';
import { useOnline, errorWithId, type ErrorRecord } from '../shared/http';
import { t, useLanguage } from '../shared/i18n';
import { LanguagePicker } from '../shared/LanguagePicker';
import { Brand, ProjectLinks } from './Project';
import { OfflinePage } from './OfflinePage';
import { Tour } from './Tour';
import { sourceLabel } from '../shared/track-labels';
import { localeName } from '../shared/game-locales';
import { useTaskBlocked } from '../tasks/ExportButton';
import { versionLabel } from '../settings/preferences';
import { Segments } from '../shared/Segments';
import { offlinePage, type Mode } from '../shared/navigation';
import { SourceAccess } from './source-access';
import { sameBuild } from '../source/manifest-session';
import type { Source } from '../shared/game-source';
import { has, capabilities } from '../shared/runtime';

function gameLabel(source: Source) {
  if (source.manifest) {
    const { version, manifest_id } = source.manifest;
    const suffix = sameBuild(source.manifest) ? ' · …' + manifest_id.slice(-6) : '';
    return 'Riot CDN · ' + version + suffix + ' · ' + localeName(source.locale);
  }
  const caption = versionLabel(sourceLabel(source.label));
  const suffix = ' · ' + source.locale;
  const client = caption.endsWith(suffix) ? caption.slice(0, -suffix.length) : caption;
  return client + ' · ' + t('配音 ', 'Audio ') + localeName(source.locale);
}

type ShellProps = {
  attach: (source: Source) => void;
  mode: Mode;
  onboarding: boolean;
  connecting: boolean;
  message?: ErrorRecord;
  source: Source | null;
  choose: () => void;
  preferences: () => void;
  openLibrary: () => void;
  retry: () => void;
  openFind: () => void;
  openBatch: () => void;
  openGameSource: () => void;
  openLibrarySource: () => void;
};

function Header({
  mode,
  onboarding,
  attach,
  source,
  connecting,
  message,
  choose,
  preferences,
  openLibrary,
  retry,
  openFind,
  openBatch,
  openGameSource,
  openLibrarySource,
}: ShellProps) {
  useLanguage();
  const blocked = useTaskBlocked();
  const connected = useOnline();
  const web = !has('setup');
  const preview = offlinePage(mode);
  const showBatch = has('batch') || web;
  const showLibrary = has('library') || web;
  const local = mode === 'favorites',
    batch = mode === 'batch',
    welcome = mode === 'welcome';
  return (
    <>
      <div className="tb-group">
        <Brand />
        <select
          className="input"
          id="mobile-mode"
          aria-label={t('工作模式', 'Workspace')}
          hidden={welcome || (!showBatch && !showLibrary)}
          value={mode}
          onChange={({ currentTarget }) => {
            if (currentTarget.value === 'batch') openBatch();
            else if (currentTarget.value === 'favorites') openLibrarySource();
            else openGameSource();
          }}
        >
          <option value="find" disabled={connecting}>
            {t('音频检索', 'Find sounds')}
          </option>
          {showLibrary && <option value="favorites">{t('媒体库', 'Library')}</option>}
          {showBatch && <option value="batch">{t('批量处理', 'Batch')}</option>}
        </select>
        <nav className="seg" hidden={welcome || !showBatch} aria-label={t('工作模式', 'Workspace')}>
          <Segments
            options={[
              ['find', t('音频检索', 'Find sounds')],
              ['batch', t('批量处理', 'Batch')],
            ]}
            getId={(key) => key + '-tab'}
            value={batch ? 'batch' : 'find'}
            onChange={(key) => (key === 'batch' ? openBatch() : openFind())}
          />
        </nav>
      </div>
      <div className="tb-group">
        <div
          id="sources"
          className="seg"
          role="group"
          aria-label={t('音频来源', 'Audio source')}
          hidden={batch || welcome || !showLibrary}
        >
          <Segments
            options={[
              ['game', source?.manifest ? 'Riot CDN' : t('游戏目录', 'Game')],
              ['library', t('媒体库', 'Library')],
            ]}
            getId={(key) => key + '-source'}
            value={local ? 'library' : 'game'}
            isDisabled={(key) => key === 'game' && connecting}
            onChange={(key) => (key === 'game' ? openGameSource() : openLibrarySource())}
          />
        </div>
        <div id="library-filters" hidden={!local || !!preview}></div>
        <button
          className="src-btn"
          id="source"
          aria-label={t('切换游戏来源', 'Switch game source') + (source ? ' · ' + gameLabel(source) : '')}
          hidden={local || welcome || !!preview}
          disabled={blocked}
          onClick={choose}
          title={
            blocked
              ? t('请等待当前任务结束', 'Wait for the current task to finish')
              : source
                ? [sourceLabel(source.label), source.manifest?.manifest_id ?? source.scope.client]
                    .filter(Boolean)
                    .join(' · ')
                : ''
          }
        >
          <span className="dot"></span>
          <span className="short-source">{t('来源', 'Source')}</span>
          <span id="source-label">{source ? gameLabel(source) : t('选择客户端', 'Choose client')}</span>
          <Icon name="chevronDown" />
        </button>
        <LanguagePicker id="language" />
        <button
          className="btn btn-ghost btn-sm"
          id="settings"
          data-tip={t('设置', 'Settings')}
          aria-haspopup="dialog"
          aria-label={t('设置', 'Settings')}
          onClick={() => preferences()}
        >
          <Icon name="settings" size={18} />
        </button>
        <ProjectLinks />
      </div>
      <Tour mode={mode} onboarding={onboarding} />
      {preview &&
        createPortal(
          <OfflinePage key={preview} page={preview} onReturn={openGameSource} />,
          document.getElementById('offline-page')!,
        )}
      {createPortal(
        !has('setup') ? (
          welcome && <SourceAccess source={source} attach={attach} />
        ) : (
          <div className="onboard-card">
            <h2>{t('选择音频来源', 'Choose an audio source')}</h2>
            <p>
              {message
                ? errorWithId(message)
                : t(
                    '从游戏客户端读取声音，或直接打开已保存的本地媒体库。',
                    'Read sounds from your game client or open a saved library on this computer.',
                  )}
            </p>
            <button className="btn btn-primary" id="choose" onClick={choose}>
              {capabilities.riotCdn ? t('选择游戏来源', 'Choose game source') : t('设置客户端', 'Set up client')}
            </button>{' '}
            <button className="btn btn-sec" id="open-library" hidden={!has('library')} onClick={openLibrary}>
              {t('打开已有媒体库', 'Open existing library')}
            </button>
          </div>
        ),
        document.getElementById('welcome')!,
      )}
      {createPortal(
        <div id="offline" role="status" className="disconnect-bar" hidden={connected}>
          {t('本机服务未连接，请检查启动窗口。', 'Disconnected. Check that lau-web is running.')}
          <button id="reconnect" onClick={retry}>
            {t('重新连接', 'Reconnect')}
          </button>
        </div>,
        document.getElementById('connection')!,
      )}
    </>
  );
}
const header = createRoot(document.querySelector('.topbar')!);
export function renderShell(props: ShellProps) {
  if (!document.getElementById('library-filters')) flushSync(() => header.render(<Header {...props} />));
  else header.render(<Header {...props} />);
}
