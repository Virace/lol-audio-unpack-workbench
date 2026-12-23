import { lazy, Suspense, useEffect, useRef, useState, type DragEvent } from 'react';
import type { Source } from '../shared/game-source';
import { has, lifetime } from '../shared/runtime';
import { t, useLanguage } from '../shared/i18n';
import { showDialog, toast } from '../shared/dialog';
import { Icon } from '../shared/Icon';
import { phone, savedDirectory, droppedDirectory, type Remembered } from '../source/directory';
import { FolderAccess, saveWarning, type InitialDirectory } from '../source/FolderAccess';
import { ManifestForm, ManifestSources } from '../source/ManifestSources';
import '../source/source.css';

const SourcePage = lazy(() => import('../source/SourcePage'));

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
export function listenForDrops(current: () => Source | null, attach: Props['attach']) {
  if (has('setup')) return;
  window.addEventListener(
    'dragover',
    (event) => {
      if (event.dataTransfer?.types.includes('Files')) event.preventDefault();
    },
    { signal: lifetime },
  );
  window.addEventListener(
    'drop',
    (event) => {
      if (!event.dataTransfer?.types.includes('Files')) return;
      event.preventDefault();
      if (phone || document.querySelector('dialog[open]') || !current()) return;
      chooseWebSource(current(), attach, fromDrop(event.dataTransfer));
    },
    { signal: lifetime },
  );
}

export function SourceAccess({ source, attach, managed = false, initial }: Props & { managed?: boolean }) {
  useLanguage();
  const [view, setView] = useState<View>(initial ? 'folder' : phone && !managed ? 'cdn' : 'home');
  const [input, setInput] = useState(initial);
  const [over, drag] = useState(false);
  const [editingManifest, setEditingManifest] = useState(false);
  const acceptsDirectory = !phone && view !== 'cdn' && !editingManifest;
  const [saved, setSaved] = useState<Remembered>();
  const restore = useRef(!managed && !phone);
  useEffect(() => {
    if (phone) return;
    let live = true;
    void savedDirectory()
      .then((value) => {
        if (!live || !value || lifetime.aborted) return;
        setSaved(value);
        if (restore.current) {
          setInput({ saved: value });
          setView('folder');
        }
      })
      .catch(() => {
        /* 禁用站点存储不影响手动选择。 */
      });
    return () => {
      live = false;
    };
  }, []);
  function change(to: View) {
    restore.current = false;
    setInput(undefined);
    setView(to);
    drag(false);
  }
  function drop(e: DragEvent) {
    if (!acceptsDirectory) return;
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
        <FolderAccess initial={input} managed={managed} attach={attach} />
        {forget}
      </>
    ) : view === 'cdn' ? (
      <ManifestForm source={source} attach={attach} />
    ) : null;
  return (
    <div
      className="source-view"
      onDragOver={(e) => {
        if (acceptsDirectory && e.dataTransfer.types.includes('Files')) {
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
        <Suspense fallback={<p role="status">{t('正在加载游戏来源…', 'Loading game sources…')}</p>}>
          <SourcePage view={view} mobile={phone} change={change} over={over}>
            {form}
          </SourcePage>
        </Suspense>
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
