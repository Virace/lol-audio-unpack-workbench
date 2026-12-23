import { Icon } from '../shared/Icon';
import { createRoot } from 'react-dom/client';
import { createPortal, flushSync } from 'react-dom';
import { useOnline, errorWithId, type ErrorRecord } from '../shared/http';
import { t, useLanguage } from '../shared/i18n';
import { LanguagePicker } from '../shared/LanguagePicker';
import { Brand, ProjectLinks } from './Project';
import { Locked, offlineHint } from '../shared/Locked';
import { Tour } from './Tour';
import { sourceLabel } from '../shared/track-labels';
import { localeName } from '../shared/game-locales';
import { useTaskBlocked } from '../tasks/ExportButton';
import { Tools } from './Studio';
import { BookmarkListButton } from '../find/Bookmarks';
import type { Bookmark } from '../find/bookmark-store';
import { settings, versionLabel } from '../settings/preferences';
import { Segments } from '../shared/Segments';
import type { Mode } from '../shared/navigation';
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
  locateBookmark: (item: Bookmark) => void;
  openLibrary: () => void;
  retry: () => void;
  openFind: () => void;
  openBatch: () => void;
  openGameSource: () => void;
  openLibrarySource: () => void;
  save: (changes: Partial<typeof settings>) => void;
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
  locateBookmark,
  openLibrary,
  retry,
  openFind,
  openBatch,
  openGameSource,
  openLibrarySource,
  save,
}: ShellProps) {
  useLanguage();
  const blocked = useTaskBlocked();
  const connected = useOnline();
  const web = !has('setup');
  const local = mode === 'favorites',
    batch = mode === 'batch',
    welcome = mode === 'welcome';
  return (
    <>
      <div className="tb-group">
        <Brand />
        <nav className="seg" hidden={!has('batch') && !web} aria-label={t('工作模式', 'Workspace')}>
          <Segments
            options={[
              ['find', t('音频检索', 'Find sounds')],
              ['batch', t('批量处理', 'Batch')],
            ]}
            getId={(key) => key + '-tab'}
            lockedHint={(key) =>
              key === 'batch' && !has('batch')
                ? capabilities.delivery.multiple
                  ? t(
                      '网页版不支持按英雄或地图批量处理。可勾选多条声音导出，或用离线版运行批量任务。',
                      'Batch jobs by champion or map require the offline app. On the web, export selected sounds instead.',
                    )
                  : offlineHint(t('批量处理', 'Batch processing'))
                : undefined
            }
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
          hidden={batch || welcome || (!has('library') && !web)}
        >
          <Segments
            options={[
              ['game', source?.manifest ? 'Riot CDN' : t('游戏目录', 'Game')],
              ['library', t('媒体库', 'Library')],
            ]}
            getId={(key) => key + '-source'}
            lockedHint={(key) =>
              key === 'library' && !has('library') ? offlineHint(t('媒体库', 'Library')) : undefined
            }
            value={local ? 'library' : 'game'}
            isDisabled={(key) => key === 'game' && connecting}
            onChange={(key) => (key === 'game' ? openGameSource() : openLibrarySource())}
          />
        </div>
        <div id="library-filters" hidden={!local}></div>
        <button
          className="src-btn"
          id="source"
          aria-label={t('切换游戏来源', 'Switch game source') + (source ? ' · ' + gameLabel(source) : '')}
          hidden={local || welcome}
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
          <span id="source-label">{source ? gameLabel(source) : t('选择客户端', 'Choose client')}</span>
          <Icon name="chevronDown" />
        </button>
        <LanguagePicker id="language" />
        {has('bookmarks') && !batch && <BookmarkListButton source={source} locate={locateBookmark} />}
        {web && !batch && !has('bookmarks') && !has('library') && (
          <Locked
            compact
            icon="bookmark"
            className="toolbar-icon"
            label={t('位置收藏', 'Bookmarks')}
            hint={t('当前版本不支持保存音频位置。', 'This version cannot save bookmarks.')}
          />
        )}
        <div id="appearance">
          <Tools dense={settings.dense} save={save} />
        </div>
        <Tour mode={mode} onboarding={onboarding} />
        {web && !has('browserPreferences') && (
          <Locked
            className="btn btn-sec btn-sm"
            icon="settings"
            compact
            label={t('设置', 'Settings')}
            hint={t('当前版本不支持保存工作台设置。', 'This version cannot save workbench settings.')}
          />
        )}
        <button
          className="btn btn-sec btn-sm"
          id="settings"
          hidden={!has('browserPreferences') && (!has('setup') || !has('profile'))}
          aria-label={t('设置', 'Settings')}
          onClick={() => preferences()}
        >
          <Icon name="settings" />
          <span>{t('设置', 'Settings')}</span>
        </button>
        <ProjectLinks />
      </div>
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
