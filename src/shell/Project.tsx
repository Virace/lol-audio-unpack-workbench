import { useEffect, useState, type ReactNode } from 'react';
import { Icon, type IconName } from '../shared/Icon';
import { copyText, DialogFooter, showDialog } from '../shared/dialog';
import { t, useLanguage } from '../shared/i18n';
import { description, has, webVersion } from '../shared/runtime';
import { phone } from '../shared/phone';
import { UpdatePanel } from '../updates/UpdatePanel';
import { matchesAsset, useUpdates } from '../updates/state';
import { muted, Release } from '../updates/Release';
import './project.css';

const host = 'https://github.com/Virace/';
const repo = 'lol-audio-unpack';
const root = host + repo;
export const downloads = root + '/releases';
const about = () => t('关于 LoL Audio Unpack', 'About LoL Audio Unpack');

// 取已挂载页面的构建目录，避免换站后旧页读到新版根清单。
const siteBuild = /^\/builds\/([a-f0-9]{24})\/workbench\/dist\/(?:index\.html)?$/.exec(location.pathname)?.[1];

// 同源宿主页在启动时已携带本次装配的来源。只认本帧所属的构建，不查询线上最新版本。
const mount = window.frameElement?.parentElement?.dataset;
const sources = siteBuild && mount?.build === siteBuild ? { ...mount } : undefined;

function channel() {
  if (!siteBuild || has('setup')) return;
  if (location.origin === 'https://lauw-preview.oogoo.top') return t('测试版', 'Preview');
  if (location.origin === 'https://lauw.oogoo.top') return t('网页版', 'Web');
}

function components() {
  const { backend } = description;
  const name = has('setup') ? 'LAU' : backend.name === 'LAU WASM' ? 'WASM' : backend.name;
  return name + ' ' + backend.version + ' · Web ' + webVersion;
}

function component(label: string, version: string, repository: string, source?: string) {
  const match = /^([a-f0-9]{40})(?: (main|v[0-9][\w.+-]*))?$/.exec(source ?? '');
  const commit = match?.[1];
  const ref = match?.[2] === 'main' || match?.[2] === 'v' + version ? match[2] : undefined;
  const url = commit && root + repository + '/commit/' + commit;
  return { label, version, ref, url, short: commit?.slice(0, 8) };
}

function SiteVersions({ name, build }: { name: string; build: string }) {
  const { backend, api } = description;
  const protocol = 'API ' + api.major + '.' + api.minor;
  const revision = sources?.site && /^[a-f0-9]{24}$/.test(sources.site) ? sources.site : undefined;
  const rows = [
    component(t('工作台', 'Workbench'), webVersion, '-workbench', sources?.workbench),
    component('WASM', backend.version, '-web', sources?.wasm),
  ];
  const caption = t('站点修订', 'Site revision');
  const text = [
    'LoL Audio Unpack · ' + name + ' · ' + build,
    revision && caption + ' ' + revision,
    protocol,
    ...rows.map(({ label, version, ref, url }) => [label, version, ref, url].filter(Boolean).join(' ')),
  ]
    .filter(Boolean)
    .join('\n');
  return (
    <div className="site-versions">
      {rows.map(({ label, version, ref, url, short }) => (
        <div key={label}>
          <strong>{label}</strong>
          <span className="component-version">{version}</span>
          {ref && <span>{ref}</span>}
          {url && (
            <External url={url} tip={label + ' · ' + short}>
              {short} <Icon name="external" size={12} />
            </External>
          )}
        </div>
      ))}
      <div>
        <span>{protocol}</span>
        {revision && (
          <span>
            {caption} {revision}
          </span>
        )}
      </div>
      <button type="button" className="btn btn-sec btn-sm" onClick={() => void copyText(text)}>
        <Icon name="copy" size={14} /> {t('复制版本信息', 'Copy version info')}
      </button>
    </div>
  );
}

function External({
  url,
  children,
  style = '',
  tip,
}: {
  url: string;
  children: ReactNode;
  style?: string;
  tip?: string;
}) {
  return (
    <a href={url} target="_blank" rel="noopener noreferrer" className={style} aria-label={tip} data-tip={tip}>
      {children}
    </a>
  );
}

export function openAbout() {
  showDialog(() => (has('lauUpdate') ? t('关于与版本更新', 'About & updates') : t('关于', 'About')), <About />);
}

export function Brand({ theme }: { theme?: string }) {
  useLanguage();
  const name = channel();
  const { status } = useUpdates();
  const update = status?.result === 'available' && matchesAsset(status) && !muted(status);
  const label = update ? about() + ' · ' + t('有新版本', 'Update available') : about();
  return (
    <button
      type="button"
      className={'identity' + (theme ? ' intro-brand' : '')}
      aria-label={label}
      data-tip={label}
      data-update={update || undefined}
      aria-haspopup="dialog"
      onClick={openAbout}
    >
      {theme ? <img alt="" src={'./orbit-' + theme + '.svg'} /> : <span className="brand-logo" />}
      <b className="short-name">LAU</b>
      <b className={theme ? undefined : 'brand'}>
        LoL Audio Unpack
        {name && siteBuild ? (
          <small className="versions site-build">
            <span>{name}</span>
            <span> · </span>
            {siteBuild.slice(0, 8)}
          </small>
        ) : (
          !theme && <small className="versions">{components()}</small>
        )}
      </b>
      <span className="brand-about">
        <Icon name={update ? 'forward' : 'info'} size={14} />
        <span>{update ? t('有新版本', 'Update available') : t('关于', 'About')}</span>
      </span>
    </button>
  );
}

export function ProjectLinks({ full = false }: { full?: boolean }) {
  useLanguage();
  const caption = t('下载离线版', 'Download offline app');
  return (
    <div className={full ? 'link-pair' : 'project-buttons'}>
      <External style="gh" url={root} tip={full ? undefined : t('GitHub · LAU 主仓库', 'GitHub · LAU repository')}>
        <Icon name="github" size={full ? 17 : 19} />
        {full && (
          <>
            GitHub <Icon name="external" size={14} />
          </>
        )}
      </External>
      {!phone && !has('setup') && (
        <External
          style="get-app"
          url={downloads}
          tip={
            full
              ? undefined
              : caption +
                t(' · 处理更快，可收藏原件和批量导出', ' · Faster processing, saved originals and batch exports')
          }
        >
          <Icon name="download" size={16} />
          <span>{caption}</span>
          {full && <Icon name="external" size={15} />}
        </External>
      )}
    </div>
  );
}

function Components() {
  const items: [string, string, string, IconName][] = [
    [repo, 'LoL Audio Unpack', t('离线版、媒体库与批量导出', 'Offline app, library and batch export'), 'library'],
    [
      repo + '-workbench',
      'LAU Workbench',
      t('检索、试听与导出界面', 'Search, playback and export interface'),
      'columns',
    ],
    [repo + '-web', 'LAU Web', t('在浏览器中运行的 WASM 后端', 'WebAssembly backend for browsers'), 'language'],
    ['league-tools', 'League Tools', t('读取游戏文件和资源包', 'Game files and asset archives'), 'folder'],
    [
      'lol-event-semantics',
      'LoL Event Semantics',
      t('识别音频事件与动作标签', 'Audio events and action labels'),
      'branch',
    ],
    [
      'pyvgmstream',
      'pyvgmstream',
      t('音频解码，网页版使用 vgmstream-lite', 'Audio decoding via vgmstream-lite on web'),
      'waveform',
    ],
  ];
  return (
    <section className="component-area">
      <h3>
        {t('项目组件', 'Project components')}
        <small>{items.length}</small>
      </h3>
      <div className="repos">
        {items.map(([slug, title, desc, icon]) => (
          <External key={slug} url={host + slug} style="repo-row">
            <i>
              <Icon name={icon} size={18} />
            </i>
            <div>
              <b>{title}</b>
              <small>{desc}</small>
            </div>
            <Icon name="external" size={15} />
          </External>
        ))}
      </div>
    </section>
  );
}

type Package = [name: string, version: string, license?: string];
declare const __LAU_PACKAGES__: Package[];

// 仅网站装配器提供同版本的后端许可。通用挂载和离线版不探测宿主路径。
function Dependencies() {
  const [backend, setBackend] = useState<Package[]>([]);
  useEffect(() => {
    if (!siteBuild) return;
    const controller = new AbortController();
    void fetch('../../dependencies.json', { signal: controller.signal })
      .then(async (response) => {
        if (!response.ok) return;
        const deps = await response.json();
        if (!controller.signal.aborted && deps && typeof deps === 'object')
          setBackend(
            Object.entries(deps).flatMap(([key, value]): Package[] =>
              typeof value === 'string' ? [[key, value]] : [],
            ),
          );
      })
      .catch(() => {
        /* 元数据不可用时仍可打开随包声明。 */
      });
    return () => controller.abort();
  }, []);
  function packages(title: string, entries: Package[]) {
    return (
      <section>
        <h4>{title}</h4>
        {entries.map(([name, version, license]) => (
          <div className="dep" key={name + '@' + version}>
            <code>{name}</code>
            <span>{version}</span>
            <small>{license ?? t('见随包声明', 'See notices')}</small>
          </div>
        ))}
      </section>
    );
  }
  return (
    <details className="credits">
      <summary>
        <strong>{t('Web 依赖与许可', 'Web dependencies & licenses')}</strong>
        <small>{backend.length + __LAU_PACKAGES__.length}</small>
      </summary>
      <div className="notice-list">
        {siteBuild && (
          <External url="../../backend/dist/NOTICE.txt">
            {t('查看浏览器后端许可声明', 'Browser backend notices')} <Icon name="external" size={13} />
          </External>
        )}
        {backend.length > 0 && packages(t('浏览器后端', 'Browser backend'), backend)}
        {packages(t('工作台', 'Workbench'), __LAU_PACKAGES__)}
        {siteBuild && (
          <External url="../licenses/THIRD-PARTY.txt">
            {t('查看工作台第三方许可清单', 'Workbench third-party notices')} <Icon name="external" size={13} />
          </External>
        )}
      </div>
    </details>
  );
}

function About() {
  useLanguage();
  const name = channel();
  const { api } = description;
  const { status, pending } = useUpdates();
  const [intro, setIntro] = useState(false);
  const available =
    status?.result === 'available' && matchesAsset(status) && pending !== 'check' && pending !== 'settings'
      ? status
      : undefined;
  const details = !!available && !intro;
  return (
    <div className="project-body">
      <section className="overview">
        <div className="mast">
          <span className="brand-logo" />
          <div>
            <h2>LoL Audio Unpack</h2>
            <div className="versions-line">
              {name && siteBuild
                ? name + ' · ' + siteBuild
                : components() + ' · API ' + api.major + '.' + api.minor}
            </div>
          </div>
          {available && (
            <button className="btn btn-sec btn-sm" onClick={() => setIntro(!intro)}>
              {details ? t('关于', 'About') : t('版本更新', 'Updates')}
            </button>
          )}
        </div>
        {name && siteBuild && <SiteVersions name={name} build={siteBuild} />}
        {has('lauUpdate') && <UpdatePanel />}
        {!details && <Introduction />}
      </section>
      {available && details ? (
        <Release status={available} />
      ) : (
        <>
          <div className="catalog">
            <Components />
            <Dependencies />
          </div>
          <DialogFooter>
            <div className="about-foot">
              <External url={root + '-workbench/blob/main/LICENSE'}>
                {t('工作台许可', 'Workbench license')} · AGPL-3.0-only <Icon name="external" size={13} />
              </External>
            </div>
          </DialogFooter>
        </>
      )}
    </div>
  );
}

function Introduction() {
  return (
    <>
      <p>
        {t(
          '按英雄、皮肤或地图查找、试听和导出《英雄联盟》的语音、音效和音乐。',
          'Find, play and export League of Legends voice lines, effects and music by champion, skin or map.',
        )}
      </p>
      {!phone && !has('setup') && (
        <p className="why-offline">
          {t(
            '离线版处理音频更快，支持收藏原件、离线试听和按英雄或地图批量导出。',
            'The offline app processes audio faster, saves originals to your library for offline listening and exports batches by champion or map.',
          )}
        </p>
      )}
      <div className="author-line">
        <span>{t('作者', 'Created by')}</span>
        <strong>Virace</strong>
        <External url="https://github.com/Virace" tip="GitHub · Virace">
          <Icon name="github" size={18} />
        </External>
        <External url="https://x-item.com/" tip={t('博客 · 孤独的未知数', 'Blog · x-item.com')}>
          <Icon name="blog" size={18} />
        </External>
        <External
          url="https://space.bilibili.com/12353537"
          tip={t('哔哩哔哩 · UID 12353537', 'Bilibili · UID 12353537')}
        >
          <Icon name="bilibili" size={19} />
        </External>
      </div>
      <ProjectLinks full />
      {!phone && !has('setup') && (
        <small className="package-note">
          {t(
            '在发行页选择适合你系统的 V4 便携包，完整解压后运行 lau-web。使用 pre.1 时请选择 full 包。',
            'Extract the V4 portable archive for your system and run lau-web. For pre.1, choose the full archive.',
          )}
        </small>
      )}
    </>
  );
}
