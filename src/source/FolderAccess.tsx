import { useLayoutEffect, useRef, useState } from 'react';
import type { ChooseInput, SourceChoice } from '../../contract/v1';
import type { Source } from '../shared/game-source';
import { backend, context, directoryHandles } from '../shared/runtime';
import { permissionMessage, permissionError, type Pending } from '../shared/permission';
import { t, useLanguage } from '../shared/i18n';
import { dialogSignal, toast } from '../shared/dialog';
import { Icon } from '../shared/Icon';
import { ActionButton } from '../shared/ActionButton';
import { Locked } from '../shared/Locked';
import {
  canRemember,
  pickDirectory,
  rememberDirectory,
  savedDirectory,
  type Directory,
  type Remembered,
} from './directory';
import { AudioLocales } from './AudioLocales';
import { usePreparation } from './Preparation';
import { saveFolderStartup } from './recent-source';
import { FolderArt } from './FolderArt';

type Status = { error?: string; pending?: Pending; choice?: SourceChoice; busy?: boolean; ask?: boolean };
export type InitialDirectory = { drop?: Promise<Directory | null>; saved?: Remembered; invalid?: boolean };
type Props = { initial?: InitialDirectory; managed: boolean; attach: (source: Source) => void };
export const saveWarning = () =>
  t('此浏览器未能保存目录设置。', 'This browser could not save your folder settings.');

export function FolderAccess({ initial, managed, attach }: Props) {
  useLanguage();
  const [remember, setRemember] = useState(true);
  const [folder, setFolder] = useState<Directory>();
  const [state, show] = useState<Status>({});
  const { prepare, view } = usePreparation();
  const active = useRef<AbortController | null>(null);
  const canSave = canRemember();
  const canPick = !directoryHandles || typeof Reflect.get(window, 'showDirectoryPicker') === 'function';
  const pickHint = t(
    '此浏览器不支持选择目录。可尝试拖入游戏目录，或换用支持目录访问的浏览器。',
    'This browser cannot open a folder picker. Try dropping the folder or use a browser with directory access.',
  );
  const unavailable = () => permissionMessage({ status: 'invalid' });
  function begin(proceed = false) {
    if (!proceed) active.current?.abort();
    const request = (active.current = proceed && active.current ? active.current : new AbortController());
    const signal = managed ? AbortSignal.any([request.signal, dialogSignal()]) : request.signal;
    show({ busy: true });
    return context(signal);
  }
  type Request = ReturnType<typeof context>;
  function failed(ctx: Request, error: unknown) {
    if (ctx.signal.aborted) return;
    show(error instanceof DOMException && error.name === 'AbortError' ? {} : { error: permissionError(error) });
  }
  async function open(choice: SourceChoice, dir: Directory | undefined, ctx: Request) {
    if (ctx.signal.aborted) return;
    show({ busy: true });
    try {
      const source = await prepare({
        input: { source_ref: choice.source_ref, locale: choice.locale },
        attach,
        active: managed,
        signal: ctx.signal as AbortSignal,
      });
      if (!source) return show({ choice: choice.locales?.length ? choice : undefined });
      if (!dir || !canSave || !remember) saveFolderStartup();
      if (dir && canSave)
        void (remember ? rememberDirectory(source, dir, initial?.saved) : savedDirectory(null)).catch(() =>
          toast(saveWarning()),
        );
    } catch (error) {
      failed(ctx, error);
    }
  }
  async function choose(input: ChooseInput | Pending, dir?: Directory, preferred?: string, request?: Request) {
    const proceed = 'request_ref' in input;
    const ctx = request ?? begin(proceed);
    try {
      const result = await (proceed
        ? backend.continueAction?.({ action: 'read', request_ref: input.request_ref }, ctx)
        : backend.chooseSource?.(input, ctx));
      if (ctx.signal.aborted) return;
      if (!result || 'count' in result || 'task' in result)
        return show({ error: permissionMessage({ status: 'unsupported' }) });
      if (result.status === 'chosen') {
        if (!result.source_ref || (result.locale && result.locales && !result.locales.includes(result.locale)))
          return show({ error: unavailable() });
        const locale = preferred && result.locales?.includes(preferred) ? preferred : undefined;
        if (preferred && !locale && preferred !== result.locale)
          return show({
            choice: result.locales?.length ? result : undefined,
            error: t(
              `上次的配音 ${preferred} 已不可用，请重新选择。`,
              `Audio ${preferred} is no longer available. Choose again.`,
            ),
          });
        if (!locale && result.locales && result.locales.length > 1) return show({ choice: result });
        return open({ ...result, locale: locale ?? result.locale ?? result.locales?.[0] }, dir, ctx);
      }
      if (
        result.status === 'needs_action' &&
        result.action === 'read' &&
        result.request_ref &&
        backend.continueAction &&
        !proceed
      )
        return show({ pending: result });
      if (result.status === 'cancelled') return show({});
      show({ error: permissionMessage(result.status === 'needs_action' ? { status: 'unavailable' } : result) });
    } catch (error) {
      failed(ctx, error);
    }
  }
  async function stage(input: Promise<Directory | null>, restore?: Remembered, allow = false) {
    const ctx = begin();
    try {
      // 权限请求须保留在点击的同步调用栈中，自动恢复只能查询。
      const authorized =
        restore &&
        (allow
          ? restore.handle.requestPermission({ mode: 'read' })
          : restore.handle.queryPermission({ mode: 'read' }));
      const [dir, permission] = await Promise.all([input, authorized]);
      if (ctx.signal.aborted) return;
      if (dir?.kind !== 'directory') return show({ error: unavailable() });
      setFolder(dir);
      if (!restore || !authorized) return show({});

      if (permission === 'prompt') return show({ ask: true });
      if (permission !== 'granted') {
        return show({ ask: true, error: permissionMessage({ status: 'denied' }) });
      }
      await choose({ kind: 'drop', handle: Promise.resolve(dir) }, dir, restore.locale, ctx);
    } catch (error) {
      failed(ctx, error);
    }
  }
  useLayoutEffect(() => {
    setFolder(undefined);
    if (initial?.saved) void stage(Promise.resolve(initial.saved.handle), initial.saved);
    else if (initial?.drop) {
      if (directoryHandles) void stage(initial.drop);
      else void choose({ kind: 'drop', handle: initial.drop });
    } else if (initial?.invalid) show({ error: unavailable() });
    return () => {
      active.current?.abort();
    };
  }, [initial]);
  function pick() {
    if (!directoryHandles) return void choose({ kind: 'pick' });
    try {
      const input = pickDirectory();
      if (input) void stage(input);
      else show({ error: permissionMessage({ status: 'unsupported' }) });
    } catch (error) {
      show({ error: permissionError(error) });
    }
  }
  const { busy, pending, choice, error, ask } = state;
  const cancel = () => {
    active.current?.abort();
    show({});
    setFolder(undefined);
  };
  if (view) return view;
  return (
    <div className="editor">
      <button
        type="button"
        className="drop-area"
        disabled={busy || !!pending || !!choice || !canPick}
        onClick={pick}
      >
        <FolderArt selected={!!folder} />
        <strong>
          {folder?.name ||
            (canPick
              ? t('选择或拖入游戏目录', 'Choose or drop your game folder')
              : t('拖入游戏目录', 'Drop your game folder'))}
        </strong>
        <span>
          {folder
            ? canPick
              ? t('点击更换目录', 'Click to change folder')
              : t('拖入其他目录可更换', 'Drop another folder to switch')
            : t('请选择包含 Game 文件夹的客户端根目录', 'Choose the installation folder containing Game')}
        </span>
      </button>
      <div className="minor">
        <span>
          <Icon name="shield" size={15} />
          {t('只读，文件留在本机', 'Read only · Files stay on your device')}
        </span>
      </div>
      {!canSave && (
        <Locked
          className="remember"
          label={t('下次自动打开此目录', 'Open this folder automatically next time')}
          hint={t(
            '当前浏览器或工作台未启用目录记忆。',
            'This browser or workbench does not support remembering folders.',
          )}
        />
      )}
      {canSave && (
        <>
          <label className="remember">
            <input
              type="checkbox"
              disabled={busy}
              checked={remember}
              onChange={(e) => setRemember(e.target.checked)}
            />
            {t('下次自动打开此目录', 'Open this folder automatically next time')}
          </label>
          <small>
            {t(
              '本站仅保存目录访问凭据与配音。权限失效时需要重新确认。',
              'This site remembers the folder handle and audio language. You may need to grant access again.',
            )}
          </small>
        </>
      )}
      {error && (
        <p role="alert" className="error">
          {error}
        </p>
      )}
      {pending || ask ? (
        <>
          <p role="status">
            {pending
              ? permissionMessage(pending)
              : t('浏览器需要你重新允许读取此目录。', 'Allow read access again to continue.')}
          </p>
          <ActionButton
            className="cta"
            id="continue-read"
            onClick={() =>
              pending
                ? void choose(
                    pending,
                    folder,
                    folder === initial?.saved?.handle ? initial?.saved?.locale : undefined,
                  )
                : void stage(Promise.resolve(folder!), initial?.saved, true)
            }
          >
            {t('允许读取目录', 'Allow read access')}
          </ActionButton>
        </>
      ) : choice ? (
        <AudioLocales
          locales={choice.locales!}
          onChange={(locale) => void open({ ...choice, locale }, folder, begin(true))}
        />
      ) : !folder && !canPick ? (
        <Locked className="cta" label={t('选择游戏目录', 'Choose game folder')} hint={pickHint} />
      ) : (
        <ActionButton
          className="cta"
          id="choose"
          busy={busy}
          icon="forward"
          onClick={() =>
            folder
              ? void choose(
                  { kind: 'drop', handle: Promise.resolve(folder) },
                  folder,
                  folder === initial?.saved?.handle ? initial?.saved?.locale : undefined,
                )
              : pick()
          }
        >
          {busy
            ? t('正在读取目录…', 'Reading folder…')
            : folder
              ? managed
                ? t('切换来源', 'Switch source')
                : t('进入工作台', 'Open workbench')
              : t('选择游戏目录', 'Choose game folder')}
        </ActionButton>
      )}
      {(busy || pending || choice || ask) && (
        <button className="link" onClick={cancel}>
          {t('取消', 'Cancel')}
        </button>
      )}
    </div>
  );
}
