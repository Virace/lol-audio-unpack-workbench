import { useEffect, useRef, useState, type DragEvent } from 'react';
import type { Source } from '../shared/game-source';
import { capabilities, has, lifetime } from '../shared/runtime';
import { t, useLanguage } from '../shared/i18n';
import { showDialog, toast } from '../shared/dialog';
import { Icon } from '../shared/Icon';
import { phone } from '../shared/phone';
import { savedDirectory, droppedDirectory, type Remembered } from '../source/directory';
import { FolderAccess, saveWarning, type InitialDirectory } from '../source/FolderAccess';
import { ManifestForm, ManifestSources } from '../source/ManifestSources';
import SourcePage from '../source/SourcePage';
import { forgetFolderStartup, startupSource } from '../source/recent-source';
import '../source/source.css';

type Props = { source: Source | null; attach: (source: Source) => void; initial?: InitialDirectory };
type View = 'folder' | 'cdn' | 'home';
function fromDrop(data: DataTransfer | null): InitialDirectory {
  try {
    const drop = droppedDirectory(data);
    if (drop) return { drop };
  } catch {}
  return { invalid: true };
}

export function chooseWebSource(source: Source | null, attach: Props['attach'], initial?: InitialDirectory) {
  showDialog(
    () => t('切换游戏来源', 'Switch game source'),
    <SourceAccess source={source} attach={attach} initial={initial} managed />,
  );
}

// 已在工作台时拖入目录也走相同的来源管理，不能拦截其他对话框的文件操作。
export function listenForDrops(current: () => Source | null, attach: Props['attach'], signal = lifetime) {
  if (has('setup')) return;
  window.addEventListener(
    'dragover',
    (event) => {
      if (event.dataTransfer?.types.includes('Files')) event.preventDefault();
    },
    { signal },
  );
  window.addEventListener(
    'drop',
    (event) => {
      if (!event.dataTransfer?.types.includes('Files')) return;
      event.preventDefault();
      if (phone || document.querySelector('dialog[open]') || !current()) return;
      chooseWebSource(current(), attach, fromDrop(event.dataTransfer));
    },
    { signal },
  );
}

export function SourceAccess({ source, attach, managed = false, initial }: Props & { managed?: boolean }) {
  useLanguage();
  const [intent] = useState(() => (!managed && !initial ? startupSource() : undefined));
  const [resume, setResume] = useState(() =>
    intent?.kind === 'cdn' && intent.mode !== 'manual' ? intent : undefined,
  );
  const [view, setView] = useState<View>(initial ? 'folder' : resume || (phone && !managed) ? 'cdn' : 'home');
  const [input, setInput] = useState(initial);
  const [over, drag] = useState(false);
  const [editingManifest, setEditingManifest] = useState(false);
  const acceptsDirectory = !phone && view !== 'cdn' && !editingManifest;
  const [saved, setSaved] = useState<Remembered>();
  const [restoreError, setRestoreError] = useState(false);
  const [attempt, retry] = useState(0);
  const restore = useRef(!managed && !phone && !initial && (!intent || intent.kind === 'folder'));
  useEffect(() => {
    if (phone) return;
    let live = true;
    void savedDirectory()
      .then((value) => {
        if (!live || lifetime.aborted) return;
        setSaved(value);
        if (!restore.current) return;
        if (intent?.kind === 'folder' && value?.revision !== intent.revision) {
          setRestoreError(true);
          setView('folder');
        } else if (value) {
          setRestoreError(false);
          setInput({ saved: value });
          setView('folder');
        }
      })
      .catch(() => {
        if (live && !lifetime.aborted && restore.current && intent?.kind === 'folder') {
          setRestoreError(true);
          setView('folder');
        }
      });
    return () => {
      live = false;
    };
  }, [attempt, intent]);
  function change(to: View) {
    setRestoreError(false);
    restore.current = false;
    setResume(undefined);
    setInput(undefined);
    setView(to);
    drag(false);
  }
  function drop(e: DragEvent) {
    if (!acceptsDirectory || e.currentTarget.querySelector('.source-preparation[data-committing]')) return;
    e.preventDefault();
    e.stopPropagation();
    change('folder');
    setInput(fromDrop(e.dataTransfer));
  }
  const forget = saved && (
    <button
      type="button"
      className="text-button"
      onClick={async () => {
        try {
          if (input?.saved) change('home');
          await savedDirectory(null);
          forgetFolderStartup(saved.revision);
          setSaved(undefined);
        } catch {
          toast(saveWarning());
        }
      }}
    >
      {t('忘记目录', 'Forget folder')}
      {saved.handle.name && ' · ' + saved.handle.name}
    </button>
  );
  const form =
    view === 'folder' ? (
      <>
        {restoreError ? (
          <div className="editor">
            <p role="alert">{t('未能读取上次保存的目录。', 'Could not read the saved folder.')}</p>
            <button type="button" className="btn btn-primary" onClick={() => retry(attempt + 1)}>
              {t('重新读取', 'Try again')}
            </button>
            <button type="button" className="text-button" onClick={() => change('folder')}>
              {t('重新选择目录', 'Choose the folder again')}
            </button>
          </div>
        ) : (
          <FolderAccess initial={input} managed={managed} attach={attach} />
        )}
        {forget}
      </>
    ) : view === 'cdn' ? (
      resume && (!capabilities.riotCdn || (resume.key.includes(':') && !capabilities.riotCdn.pairs)) ? (
        <div className="editor">
          <p role="alert">
            {t('当前服务无法恢复上次的清单组合。', 'The last manifest selection is unsupported by this backend.')}
          </p>
          <button type="button" className="text-button" onClick={() => change(phone ? 'cdn' : 'home')}>
            {t('选择其他来源', 'Choose a different source')}
          </button>
        </div>
      ) : (
        <ManifestForm
          key={resume?.key ?? 'new'}
          source={source}
          attach={attach}
          resume={resume}
          initialKey={resume?.key}
          cancelRestore={() => change(phone ? 'cdn' : 'home')}
        />
      )
    ) : null;
  return (
    <div
      className="source-view"
      onDragOver={(e) => {
        if (
          acceptsDirectory &&
          e.dataTransfer.types.includes('Files') &&
          !e.currentTarget.querySelector('.source-preparation[data-committing]')
        ) {
          e.preventDefault();
          drag(true);
        }
      }}
      onDragLeave={(e) => {
        if (!(e.relatedTarget instanceof Node) || !e.currentTarget.contains(e.relatedTarget)) drag(false);
      }}
      onDrop={drop}
    >
      {!managed ? (
        <SourcePage view={view} mobile={phone} change={change} over={over}>
          {form}
        </SourcePage>
      ) : view === 'folder' ? (
        <>
          <button type="button" className="back" onClick={() => change('home')}>
            <Icon name="back" />
            {t('返回来源列表', 'Back to sources')}
          </button>
          <h2 className="source-title">{t('游戏目录', 'Game folder')}</h2>
          {form}
        </>
      ) : (
        <>
          <ManifestSources
            source={source}
            attach={attach}
            back={phone ? undefined : () => change('folder')}
            editing={setEditingManifest}
          />
          {!editingManifest && forget}
        </>
      )}
    </div>
  );
}
