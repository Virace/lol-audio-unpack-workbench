import { useLayoutEffect, useState, type ReactNode } from 'react';
import { LanguagePicker } from '../shared/LanguagePicker';
import { PathField } from '../shared/dialog';
import { errorText } from '../shared/http';
import { has, lifetime } from '../shared/runtime';
import {
  checkHardlinks,
  HardlinkHint,
  linkExplanation,
  linkReason,
  type LinkConflict,
} from '../delivery/Hardlinks';
import { commitPreferences, settings } from '../settings/preferences';
import { cleanPath } from '../shared/paths';
import { createRoot } from 'react-dom/client';
import { formatNumber, t, useLanguage } from '../shared/i18n';
import { namingLabel, sourceSummary } from './task-history';
import { taskLabel } from './task-view';
import type { Task, TaskRecord } from './task-types';
import { CopyWarning } from './TaskWarnings';

type Confirmation = () => {
  title: string;
  body: ReactNode;
  accept: string;
  back?: string;
  beforeAccept?: () => Promise<void>;
};

function ActionForm({
  dialog,
  describe,
  signal,
}: {
  dialog: HTMLDialogElement;
  describe: Confirmation;
  signal: AbortSignal;
}) {
  useLanguage();
  const { title, body, accept, back, beforeAccept } = describe();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<unknown>();
  useLayoutEffect(() => {
    dialog.setAttribute('aria-label', title);
  }, [dialog, title]);
  useLayoutEffect(() => {
    dialog.showModal();
    const cancel = () => dialog.close();
    if (signal.aborted) cancel();
    else signal.addEventListener('abort', cancel);
    return () => signal.removeEventListener('abort', cancel);
  }, [dialog, signal]);
  return (
    <form
      method="dialog"
      inert={pending}
      onSubmit={async (event) => {
        if (!beforeAccept || event.nativeEvent.submitter?.getAttribute('value') !== 'yes') return;
        event.preventDefault();
        if (pending || signal.aborted) return;
        setPending(true);
        setError(undefined);
        dialog.closedBy = 'none';
        try {
          await beforeAccept();
          if (dialog.open) dialog.close('yes');
        } catch (cause) {
          dialog.closedBy = 'closerequest';
          setPending(false);
          setError(cause);
        }
      }}
    >
      <header className="modal-hd">
        <b>{title}</b>
        <LanguagePicker id="confirmation-language" />
      </header>
      <div className="modal-body">
        {body}
        {error != null && (
          <div className="batch-error" role="alert">
            {errorText(error) || t('本机服务未连接', 'Disconnected from the local service')}
          </div>
        )}
      </div>
      <footer className="modal-ft">
        <button className="btn btn-sec" value="back" autoFocus formNoValidate>
          {back || t('返回', 'Back')}
        </button>
        <button className="btn btn-primary" value="yes">
          {accept}
        </button>
      </footer>
    </form>
  );
}

// 独立模态框保留原窗口和任务详情。语言变化只重绘文案，不重建表单或重置另存目录。
function chooseAction(describe: Confirmation, signal = lifetime) {
  const dialog = document.createElement('dialog');
  dialog.className = 'batch-results confirm-action';
  document.body.append(dialog);
  const root = createRoot(dialog);
  return new Promise<string>((resolve) => {
    dialog.addEventListener(
      'close',
      () => {
        root.unmount();
        dialog.remove();
        resolve(dialog.returnValue);
      },
      { once: true },
    );
    root.render(<ActionForm dialog={dialog} describe={describe} signal={signal} />);
  });
}

export async function confirmAction(describe: Confirmation) {
  return (await chooseAction(describe)) === 'yes';
}

export function confirmCopy(status: LinkConflict, output: string, signal: AbortSignal) {
  const permanent = settings.hardlink;
  return chooseAction(
    () => ({
      title: t('无法使用硬链接', 'Hard links unavailable'),
      body: (
        <>
          <p>
            {linkReason(status)}
            {t(
              '继续导出会复制原始文件，额外占用磁盘空间。',
              ' Continuing will copy the originals and use extra disk space.',
            )}
          </p>
          <div className="mono">{output}</div>
          <p>
            {permanent
              ? t(
                  '关闭后，以后也会默认复制，可在设置中重新开启。',
                  'Future exports will also use copies. You can turn hard links back on in Settings.',
                )
              : t(
                  '仅取消本次勾选，默认设置仍为复制。',
                  'This export will use copies. Your default stays unchanged.',
                )}
          </p>
        </>
      ),
      back: t('更改目录', 'Change folder'),
      accept: t('关闭硬链接并继续', 'Turn off hard links and continue'),
      beforeAccept: permanent ? () => commitPreferences({ hardlink: false }) : undefined,
    }),
    signal,
  );
}

export function confirmCancel(task: Task) {
  return confirmAction(() => ({
    title: t('确认取消任务？', 'Cancel this task?'),
    body: (
      <>
        <b>{taskLabel(task)}</b>
        <p>
          {task.action === 'audit'
            ? t('将停止后续检查。', 'No further checks will run.')
            : t(
                '将停止后续处理。已保存的原件和导出文件会保留。',
                'Processing will stop. Originals and exported files already saved will be kept.',
              )}
        </p>
      </>
    ),
    accept: t('确认取消', 'Cancel task'),
    back: t('继续处理', 'Keep running'),
  }));
}

export function retryDestination(task: Task) {
  if (task.action === 'archive') return t('原媒体库', 'Original library');
  return task.result?.output || t('原任务的导出目录', 'Original export folder');
}

function ReportWarning({ archive = false }: { archive?: boolean }) {
  return (
    <p>
      {!archive &&
        t(
          '不会直接覆盖同名文件，冲突时可能改名或失败。',
          'Conflicts can rename or block output without overwriting existing files. ',
        )}
      {t(
        '新任务会替换当前任务的详细报告和日志，历史只保留摘要。',
        'The new task replaces the current detailed report and log. History keeps a summary.',
      )}
    </p>
  );
}

export function confirmRetry(record: TaskRecord, task: Task) {
  return confirmAction(() => ({
    title: t('按原范围重试？', 'Retry the original selection?'),
    accept: t('重试全部', 'Retry all'),
    body: (
      <>
        <b>{taskLabel(record)}</b>
        <p>
          {t(
            '按原任务的选择和选项重新处理，包含已成功的部分。',
            'Run the original selection and options again, including successful items.',
          )}
        </p>
        <div className="mono">{retryDestination(task)}</div>
        <ReportWarning archive={task.action === 'archive'} />
      </>
    ),
  }));
}

function RepeatPath({ change, linked }: { change: (path: string) => void; linked: boolean }) {
  const [path, setPath] = useState('');
  return (
    <>
      <PathField
        id="repeat-output"
        label={t('本次另存到', 'Save this export to')}
        value={path}
        required
        hint={t('输入或粘贴完整的本机目录', 'Enter or paste the full local path')}
        onChange={(value) => {
          setPath(value);
          change(cleanPath(value));
        }}
      />
      {linked && <HardlinkHint output={cleanPath(path)} />}
    </>
  );
}

export async function confirmRepeat(record: TaskRecord, output: string) {
  let destination = record.save_as ? '' : output;
  const hardlink = record.hardlink ?? record.options.hardlink;
  const linked = !!hardlink && has('hardlinkPreview');
  const confirmed = await confirmAction(() => {
    const count = formatNumber(record.count);
    const omitted = formatNumber(record.omitted || 0);
    return {
      title: t('重新执行导出？', 'Repeat this export?'),
      accept: t('开始导出', 'Start export'),
      beforeAccept: linked
        ? async () => {
            const status = await checkHardlinks({ output: destination }, lifetime);
            if (status === 'different_volume' || status === 'unsupported')
              throw new Error(
                linkReason(status) +
                  (record.save_as
                    ? t(
                        '请更改另存目录，或按副本新建导出。',
                        ' Choose another folder or start a new export using copies.',
                      )
                    : t(
                        '请调整默认导出目录，或按副本新建导出。',
                        ' Change the default export folder or start a new export using copies.',
                      )),
              );
          }
        : undefined,
      body: (
        <>
          <b>{taskLabel(record)}</b>
          <p>{sourceSummary(record)}</p>
          <p>
            {t(
              `按记录的 ${count} 个声音位置重新导出。缺少的原件将单独报告。`,
              `Export ${count} recorded ${record.count === 1 ? 'track' : 'tracks'} again. Missing originals will be reported separately.`,
            )}
          </p>
          <p>{namingLabel(record)}</p>
          <CopyWarning options={record} />
          <ReportWarning />
          {hardlink && (
            <p>
              {t('原件使用硬链接。', 'Hard-linked originals. ')}
              {linkExplanation()}
            </p>
          )}
          {!!record.omitted && (
            <p>
              {t(
                `原任务另有 ${omitted} 个来源未能取得，本次只处理已记录的部分。`,
                `The original task could not read ${omitted} ${record.omitted === 1 ? 'source' : 'sources'}. Only the recorded tracks will be exported.`,
              )}
            </p>
          )}
          {record.save_as ? (
            <RepeatPath linked={linked} change={(value) => (destination = value)} />
          ) : (
            <div>
              {t('导出到', 'Export to')}
              <div className="mono">{output}</div>
              {linked && <HardlinkHint output={output} />}
            </div>
          )}
        </>
      ),
    };
  });
  return confirmed ? destination : '';
}
