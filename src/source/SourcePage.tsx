import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { t, useLanguage } from '../shared/i18n';
import { Icon } from '../shared/Icon';
import { Segments } from '../shared/Segments';
import { capabilities } from '../shared/runtime';
import { LanguagePicker } from '../shared/LanguagePicker';
import { settings, persist } from '../settings/preferences';
import { appearance } from '../shell/Studio';
import { Brand, ProjectLinks } from '../shell/Project';
import './record.css';
import { RecordArt } from './RecordArt';
import { PhoneFolder } from './ManifestSources';

type Theme = 'hextech' | 'light' | 'dark';
type View = 'home' | 'folder' | 'cdn';
type Props = {
  view: View;
  mobile: boolean;
  change: (to: View) => void;
  over: boolean;
  children: ReactNode;
  native?: {
    disabled: boolean;
    discovering: boolean;
    openLibrary?: () => void;
    notice?: string;
  };
};
function currentTheme(): Theme {
  return settings.theme === 'hextech'
    ? 'hextech'
    : settings.color_mode === 'auto'
      ? matchMedia('(prefers-color-scheme: dark)').matches
        ? 'dark'
        : 'light'
      : settings.color_mode;
}
function SourceDoor({
  folder,
  choose,
  native,
}: {
  folder?: boolean;
  choose: () => void;
  native?: Props['native'];
}) {
  const busy = folder && native?.discovering;
  return (
    <button
      className={'door ' + (folder ? 'left' : 'right')}
      type="button"
      disabled={native?.disabled}
      aria-busy={busy || undefined}
      aria-haspopup={folder && native ? 'dialog' : undefined}
      onClick={choose}
    >
      <span className="node">
        <Icon name={folder ? 'folder' : 'cdn'} size={38} />
      </span>
      <span className="door-title">
        {folder ? t('游戏目录', 'Game folder') : 'Riot CDN'}
        {!folder && !capabilities.riotCdn && <Icon name="lock" size={14} />}
      </span>
      <span className="door-hint">
        {busy
          ? t('正在查找客户端…', 'Finding clients…')
          : folder
            ? t('从本机客户端读取', 'Use your installed game')
            : capabilities.riotCdn
              ? t('按游戏版本在线加载', 'Load a version online')
              : t('当前版本不支持加载', 'Unavailable in this version')}
      </span>
    </button>
  );
}

export default function SourcePage({ view, mobile, change, over, children, native }: Props) {
  useLanguage();
  const [theme, setTheme] = useState(currentTheme);
  const [tip, show] = useState(false);
  const timer = useRef(0);
  const title = useRef<HTMLHeadingElement>(null);
  const home = view === 'home';
  const libraryHome = home && !!native?.openLibrary;
  const themes = { hextech: t('海克斯', 'Hextech'), light: t('清爽浅色', 'Light'), dark: t('清爽深色', 'Dark') };
  useLayoutEffect(() => {
    // 本机唱片在两扇门之前，先聚焦整个区域，按 Tab 就能直接到达媒体库。
    const start = libraryHome ? title.current?.closest('main') : title.current;
    start?.focus({ preventScroll: true });
    document.getElementById('welcome')?.scrollTo(0, 0);
  }, [view, libraryHome]);
  useEffect(() => {
    const system = matchMedia('(prefers-color-scheme: dark)');
    const update = () => setTheme(currentTheme());
    system.addEventListener('change', update);
    return () => {
      clearTimeout(timer.current);
      system.removeEventListener('change', update);
    };
  }, []);
  function choose(value: Theme) {
    settings.theme = value === 'hextech' ? 'hextech' : 'clean';
    if (value !== 'hextech') settings.color_mode = value;
    appearance(settings);
    void persist().catch(() => {});
    setTheme(value);
    show(true);
    clearTimeout(timer.current);
    timer.current = window.setTimeout(() => show(false), 3500);
  }
  return (
    <div
      className={'intro ' + (mobile ? 'handheld ' : '') + (home ? 'landing ' : 'inside ') + (over ? 'over' : '')}
    >
      <header className="top">
        <Brand theme={theme} />
        <div className="spacer" />
        <div className="themes" role="group" aria-label={t('外观', 'Appearance')}>
          <Segments
            options={(Object.keys(themes) as Theme[]).map((v) => [v, themes[v]])}
            value={theme}
            onChange={choose}
            compactIcon={(v) => (v === 'hextech' ? 'gem' : v === 'dark' ? 'moon' : 'sun')}
          />
          {tip && (
            <div className="tip" role="status">
              {themes[theme]} ·{' '}
              {t('工作台右上角的设置里也能切换主题', 'Change themes in Settings in the workbench, too.')}
            </div>
          )}
        </div>
        <LanguagePicker id="entry-language" />
        <ProjectLinks />
      </header>
      {native?.notice && (
        <p className="native-notice" role="status">
          {native.notice}
        </p>
      )}
      <main
        className="sky-scene"
        tabIndex={libraryHome ? -1 : undefined}
        aria-labelledby={home ? 'source-heading' : undefined}
      >
        <div className="cosmos" inert={!home && !mobile}>
          <RecordArt
            theme={theme}
            source={view === 'cdn' ? 'cdn' : 'game'}
            done={!home}
            openLibrary={home ? native?.openLibrary : undefined}
            disabled={native?.disabled}
          />
        </div>
        {home ? (
          <div className="universe">
            <h1 id="source-heading" ref={title} tabIndex={-1}>
              {t('选择游戏来源', 'Choose a game source')}
            </h1>
            <SourceDoor folder choose={() => change('folder')} native={native} />
            <SourceDoor choose={() => change('cdn')} native={native} />
            {!native && (
              <div className="under">
                <span>
                  <Icon name="folder" />
                  {over
                    ? t('松开以选择此目录', 'Release to select folder')
                    : t('也可以把游戏目录直接拖到唱片上', 'Or drop your game folder on the record')}
                </span>
              </div>
            )}
          </div>
        ) : (
          <div className="portal">
            {!mobile && (
              <button type="button" className="back" onClick={() => change('home')}>
                <Icon name="back" />
                {t('选择其他来源', 'Other sources')}
              </button>
            )}
            <h1 ref={title} tabIndex={-1}>
              <Icon name={view === 'cdn' ? 'cdn' : 'folder'} size={30} />
              {view === 'cdn' ? 'Riot CDN' : t('游戏目录', 'Game folder')}
            </h1>
            {children}
            {mobile && <PhoneFolder />}
          </div>
        )}
      </main>
      <footer className="footnote">
        {t(
          '进入工作台后，仍可在右上角切换来源和主题。',
          'You can change sources and themes in the top right of the workbench.',
        )}
      </footer>
    </div>
  );
}
