import { has } from './runtime';
import { cancelRead } from './read-progress';
import { operations } from './operations';
import { Icon } from './Icon';
import { createContext, useContext, useState, useLayoutEffect, useRef, type ReactNode } from 'react';
import { createPortal, flushSync } from 'react-dom';
import { createRoot } from 'react-dom/client';
import { errorText, ServiceDisconnected } from './http';
import { directories } from './paths';
import { t, useLanguage } from './i18n';
import { LanguagePicker } from './LanguagePicker';

const dialog = document.getElementById('dialog') as HTMLDialogElement;
const dialogRoot = createRoot(dialog);
const notice = document.getElementById('notice')!;
const notices = createRoot(notice);
const Footer = createContext<HTMLElement | null>(null);
const Commit = createContext<((active: boolean) => void) | null>(null);
let timer: number;
let sequence = 0;
let session = new AbortController();
let nextOpen = new AbortController();

// close 事件在下一帧派发。关闭或替换时先同步通知等待授权的操作，避免迟到结果作用于新弹窗。
export const dialogSignal = () => session.signal;
// 无弹窗的快导不能在新窗口打开后再弹出旧目录的确认框。
export const untilDialogOpens = () => nextOpen.signal;

/** 本机提交开始后，关闭弹窗不能撤销写入。只在提交期间同时禁用关闭和 Esc。 */
export function useDialogCommit(active: boolean) {
  const setCommitting = useContext(Commit);
  useLayoutEffect(() => {
    if (!active || !setCommitting) return;
    setCommitting(true);
    return () => setCommitting(false);
  }, [active, setCommitting]);
}

export async function copyText(value: string) {
  try {
    await navigator.clipboard.writeText(value);
    toast(t('已复制到剪贴板', 'Copied to clipboard'));
  } catch {
    toast(t('无法复制，请检查浏览器的剪贴板权限', 'Could not copy. Check clipboard permissions in your browser.'));
  }
}

export function CopyNumber({ number }: { number: string }) {
  useLanguage();
  const [status, setStatus] = useState<'ready' | 'copied' | 'failed'>('ready');
  return (
    <button
      type="button"
      className="btn btn-ghost btn-xs"
      onClick={async (event) => {
        const owner = event.currentTarget.parentElement;
        try {
          await navigator.clipboard.writeText(number);
          setStatus('copied');
        } catch {
          if (owner) owner.style.userSelect = 'text';
          setStatus('failed');
        }
      }}
    >
      {status === 'copied'
        ? t('已复制', 'Copied')
        : status === 'failed'
          ? t('请手动复制', 'Copy manually')
          : t('复制编号', 'Copy ID')}
    </button>
  );
}

export function toast(text: string, folder?: () => void) {
  if (!text) return;
  const number = String(text).match(/ · (?:编号|ID) ([0-9a-f]{12})$/)?.[1];
  notices.render(
    <>
      {text}
      {folder ? (
        <button onClick={folder}>{t('打开所在文件夹', 'Open folder')}</button>
      ) : (
        number && <CopyNumber key={number} number={number} />
      )}
    </>,
  );
  notice.hidden = false;
  // 浏览器自动切换语言时，导出确认框也可能正开着。提示须能出现在模态框上方。
  if (!notice.matches(':popover-open')) notice.showPopover();
  clearTimeout(timer);
  timer = window.setTimeout(
    () => {
      notice.hidePopover();
      notice.hidden = true;
      notices.render(null);
    },
    number ? 10000 : 4200,
  );
}

type Issue = { message: string; requestId?: string };
let report: ((error: Issue | null) => void) | undefined;
export function problem(error: unknown) {
  if (error instanceof ServiceDisconnected) return;
  const issue = error instanceof Error ? error : { message: errorText(error) };
  if (dialog.open && report) report(issue);
  else toast(issue.message);
}
export function clearProblem() {
  report?.(null);
}
export function closeDialog() {
  cancelRead(session, 'dialog');
  dialog.close();
}

function DialogProblem() {
  useLanguage();
  const [error, setError] = useState<Issue | null>(null);
  useLayoutEffect(() => {
    report = setError;
    return () => {
      report = undefined;
    };
  }, []);
  return (
    <div className="error" role="alert" id="problem" hidden={!error}>
      {error?.message}
      {error?.requestId && <CopyNumber key={error.requestId} number={error.requestId} />}
    </div>
  );
}

export function DialogFooter({ children }: { children: ReactNode }) {
  const host = useContext(Footer);
  return host && createPortal(children, host);
}

function DialogContent({
  title,
  children,
  footer,
  locked,
}: {
  title: string | (() => string);
  children: ReactNode;
  footer?: ReactNode;
  locked: boolean;
}) {
  useLanguage();
  const [host, setHost] = useState<HTMLElement | null>(null);
  const [committing, setCommitting] = useState(false);
  useLayoutEffect(() => {
    // Esc 与关闭按钮同步撤销本次调用，不能等下一帧 close 事件后才中断清单读取。
    const cancel = (event: Event) => {
      if (event.defaultPrevented) return;
      event.preventDefault();
      if (!locked && !committing) closeDialog();
    };
    dialog.addEventListener('cancel', cancel);
    return () => dialog.removeEventListener('cancel', cancel);
  }, [locked, committing]);
  return (
    <>
      <header className="modal-hd">
        <b id="dialog-title">{typeof title === 'function' ? title() : title}</b>
        <LanguagePicker id="dialog-language" />
        <button
          className="btn btn-ghost btn-sm"
          aria-label={t('关闭', 'Close')}
          id="close"
          hidden={locked}
          disabled={committing}
          onClick={closeDialog}
        >
          <Icon name="close" />
        </button>
      </header>
      <section className="modal-body">
        <Commit.Provider value={setCommitting}>
          <Footer.Provider value={host}>{children}</Footer.Provider>
        </Commit.Provider>
      </section>
      <DialogProblem />
      <footer ref={setHost} className="modal-ft">
        {footer}
      </footer>
    </>
  );
}

// 先挂载输入控件再交给浏览器定位焦点。连续切换对话框时，迟到的 close 不能卸载新内容。
export function showDialog(
  title: string | (() => string),
  body: ReactNode,
  footer?: ReactNode,
  lockClose = false,
) {
  nextOpen.abort();
  nextOpen = new AbortController();
  cancelRead(session, 'dialog');
  session = new AbortController();
  flushSync(() =>
    dialogRoot.render(
      <DialogContent key={++sequence} title={title} footer={footer} locked={lockClose}>
        {body}
      </DialogContent>,
    ),
  );
  if (!dialog.open) dialog.showModal();
  return dialog;
}
dialog.addEventListener('close', () => {
  if (!dialog.open) {
    cancelRead(session, 'dialog');
    dialogRoot.render(null);
  }
});

type PathProps = {
  id: string;
  label: string;
  value: string;
  kind?: 'directory' | 'client';
  hint?: string;
  required?: boolean;
  onChange?: (value: string) => void;
  disabled?: boolean;
};
export function PathField({
  id,
  label,
  value,
  kind = 'directory',
  hint = '',
  onChange,
  disabled,
  required,
}: PathProps) {
  const input = useRef<HTMLInputElement>(null);
  const [picking, setPicking] = useState(false);
  const title = disabled ? t('请等待当前任务结束', 'Wait for the current task to finish') : undefined;
  async function browse() {
    const current = input.current;
    const previous = current?.value;
    setPicking(true);
    try {
      const path = await operations.pick({ kind });
      if (!current || current !== input.current || current.disabled || current.value !== previous || !path) return;
      if (onChange) onChange(path);
      else current.value = path;
    } catch (error) {
      if (input.current) problem(error);
    } finally {
      setPicking(false);
    }
  }
  return (
    <label className="field" htmlFor={id}>
      {label}
      <span className="line">
        <input
          ref={input}
          id={id}
          className="input"
          placeholder={hint}
          required={required}
          pattern={required ? '.*\\S.*' : undefined}
          title={title}
          disabled={disabled}
          {...(onChange
            ? { value, onChange: (event: React.ChangeEvent<HTMLInputElement>) => onChange(event.target.value) }
            : { defaultValue: value })}
        />
        {has('picker') && directories.desktop && (
          <button
            type="button"
            className="btn btn-sec"
            data-pick={id}
            disabled={disabled || picking}
            title={title}
            onClick={browse}
          >
            {t('浏览…', 'Browse…')}
          </button>
        )}
      </span>
    </label>
  );
}
