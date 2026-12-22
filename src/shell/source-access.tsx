import { useLayoutEffect, useState } from 'react';
import type { ChooseInput, SourceChoice } from '../../contract/v1';
import type { Source } from '../shared/game-source';
import { backend, context, fromSource, lifetime, invalidateListing } from '../shared/runtime';
import { permissionMessage, permissionError, type Pending } from '../shared/permission';
import { t, useLanguage } from '../shared/i18n';
import { localeLabel } from '../shared/game-locales';

let active: AbortController | undefined;
export function cancelChoice() {
  active?.abort();
  active = undefined;
}
type Notice = { error?: string; pending?: Pending; choice?: SourceChoice; busy?: boolean };
type AccessProps = { attach: (source: Source) => void; choose: (input: ChooseInput) => void };
let update: (state: Notice) => void = () => {};

function nextRequest() {
  cancelChoice();
  invalidateListing();
  active = new AbortController();
  update({ busy: true });
  return context(active.signal);
}

// 对话框中明确选择语言后再打开；后端不能用另一个语言包替代用户指定的值。
async function open(choice: SourceChoice, attach: AccessProps['attach'], ctx: ReturnType<typeof context>) {
  if (ctx.signal.aborted) return;
  update({ busy: true });
  try {
    const result = await backend.open({ source_ref: choice.source_ref, locale: choice.locale }, ctx);
    if (ctx.signal.aborted) return;
    if (result.source_ref !== choice.source_ref || (choice.locale && result.locale !== choice.locale))
      throw new Error(
        t('来源或音频语言发生变化，请重新选择。', 'The source or audio language changed. Choose again.'),
      );
    const source = fromSource(result);
    update({});
    attach(source);
  } catch (error) {
    if (!ctx.signal.aborted) update({ error: permissionError(error) });
  }
}

export async function chooseAccess(input: ChooseInput | Pending, attach: AccessProps['attach']) {
  const proceed = 'request_ref' in input;
  const ctx = proceed && active ? context(active.signal) : nextRequest();
  if (proceed) update({ busy: true });
  try {
    // 选择、继续授权都直接在用户事件里发起，不先 await 初始化或服务调用。
    const result = await (proceed
      ? backend.continueAction?.({ action: 'read', request_ref: input.request_ref }, ctx)
      : backend.chooseSource?.(input, ctx));
    if (ctx.signal.aborted) return;
    if (!result || ('status' in result && ['written', 'accepted', 'download_started'].includes(result.status)))
      return update({ error: permissionMessage({ status: 'unsupported' }) });
    if (result.status === 'chosen') {
      if (!result.source_ref || (result.locale && result.locales && !result.locales.includes(result.locale)))
        return update({ error: permissionMessage({ status: 'invalid' }) });
      if (result.locales?.length && result.locales.length > 1) return update({ choice: result });
      return open({ ...result, locale: result.locale ?? result.locales?.[0] }, attach, ctx);
    }
    if (
      result.status === 'needs_action' &&
      result.action === 'read' &&
      result.request_ref &&
      backend.continueAction &&
      !proceed
    )
      return update({ pending: result });
    if (result.status === 'cancelled') return update({});
    update({
      error: permissionMessage(
        result.status === 'needs_action' || 'count' in result || 'task' in result
          ? { status: 'unavailable' }
          : result,
      ),
    });
  } catch (error) {
    if (!ctx.signal.aborted) update({ error: permissionError(error) });
  }
}

export function SourceAccess({ attach, choose }: AccessProps) {
  useLanguage();
  const [state, show] = useState<Notice>({});
  useLayoutEffect(() => {
    update = show;
    const over = (event: DragEvent) => {
      if (event.dataTransfer?.types.includes('Files')) event.preventDefault();
    };
    const drop = (event: DragEvent) => {
      event.preventDefault();
      if (document.querySelector('dialog[open]')) return;
      const items = Array.from(event.dataTransfer?.items ?? []).filter((item) => item.kind === 'file');
      const item = items[0] as (DataTransferItem & { getAsFileSystemHandle?: () => Promise<unknown> }) | undefined;
      if (items.length !== 1 || !item?.getAsFileSystemHandle) {
        cancelChoice();
        return show({ error: t('请拖入一个游戏目录，或点击选择。', 'Drop one game folder or use the chooser.') });
      }
      // 取句柄只能在 drop 的这一轮事件中启动。
      try {
        const handle = item.getAsFileSystemHandle();
        handle.catch(() => {});
        choose({ kind: 'drop', handle });
      } catch (error) {
        cancelChoice();
        show({ error: permissionError(error) });
      }
    };
    window.addEventListener('dragover', over, { signal: lifetime });
    window.addEventListener('drop', drop, { signal: lifetime });
    return () => {
      update = () => {};
      window.removeEventListener('dragover', over);
      window.removeEventListener('drop', drop);
    };
  }, [choose]);
  const { pending, choice, busy, error } = state;
  const welcome = document.getElementById('welcome')!;
  useLayoutEffect(() => {
    welcome.hidden = !busy && !pending && !choice && !error && !document.getElementById('find')!.hidden;
  }, [busy, pending, choice, error, welcome]);
  const cancel = () => {
    cancelChoice();
    show({});
  };
  return (
    <div className="onboard-card">
      <h2>{t('选择游戏目录', 'Choose game folder')}</h2>
      <p role="status">
        {pending
          ? permissionMessage(pending)
          : busy
            ? t('正在读取目录…', 'Reading folder…')
            : choice
              ? t('选择游戏音频语言', 'Choose an audio language')
              : t(
                  '选择或拖入包含 Game 的客户端根目录。若浏览器询问，请核对目录并允许读取。游戏文件只在本机读取。',
                  'Choose or drop the folder containing Game. If prompted, check the folder and allow read access. Game files stay on this device.',
                )}
      </p>
      {error && (
        <p role="alert" className="error">
          {error}
        </p>
      )}
      {pending ? (
        <button className="btn btn-primary" id="continue-read" onClick={() => void chooseAccess(pending, attach)}>
          {t('允许读取目录', 'Allow read access')}
        </button>
      ) : choice ? (
        choice.locales?.map((locale) => (
          <button
            key={locale}
            className="btn btn-primary"
            onClick={() => active && void open({ ...choice, locale }, attach, context(active.signal))}
          >
            {localeLabel(locale)}
          </button>
        ))
      ) : (
        <button className="btn btn-primary" id="choose" disabled={busy} onClick={() => choose({ kind: 'pick' })}>
          {t('选择游戏目录', 'Choose game folder')}
        </button>
      )}
      {(busy || pending || choice || error) && (
        <button className="btn btn-sec" onClick={cancel}>
          {t('取消', 'Cancel')}
        </button>
      )}
    </div>
  );
}
