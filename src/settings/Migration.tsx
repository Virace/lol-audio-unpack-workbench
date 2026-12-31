import { has } from '../shared/runtime';
import { operations } from '../shared/operations';
import { useEffect, useState } from 'react';
import { errorText, localizedError, localizedMessage, useOnline } from '../shared/http';
import { Icon } from '../shared/Icon';
import { t, formatNumber, useLanguage } from '../shared/i18n';
import { clearProblem, closeDialog, CopyNumber, problem, showDialog, toast } from '../shared/dialog';
import { stop } from '../player/player';

import type { Migration as Progress } from '../../contract/v1';
function Migration({ chooseOutput }: { chooseOutput: () => void }) {
  useLanguage();
  const online = useOnline();
  const [state, setState] = useState<Progress>();
  const [resuming, setResuming] = useState(false);
  const stopped = state?.status === 'paused' || state?.status === 'failed';

  // 只在上次请求完成后安排轮询。暂停、失败或退出对话框都停止追踪。
  useEffect(() => {
    if (stopped) return;
    const controller = new AbortController();
    const { signal } = controller;
    let timer: number;
    async function poll() {
      try {
        const progress: Progress = await operations.migration({}, signal);
        if (signal.aborted) return;
        if (!progress.status || progress.status === 'done') return location.reload();
        setState(progress);
        if (progress.status === 'paused' || progress.status === 'failed') return;
      } catch (error) {
        if (signal.aborted) return;
        toast(errorText(error));
      }
      timer = window.setTimeout(poll, 450);
    }
    void poll();
    return () => {
      controller.abort();
      clearTimeout(timer);
    };
  }, [stopped]);

  async function retry() {
    if (state?.status === 'failed') {
      closeDialog();
      chooseOutput();
      return;
    }
    setResuming(true);
    clearProblem();
    try {
      await operations.setup({});
      setState(undefined);
    } catch (error) {
      problem(error);
    } finally {
      setResuming(false);
    }
  }

  const { done, total } = state ?? {};
  const known = done != null && !!total && done <= total;
  const count =
    done == null
      ? ''
      : known
        ? formatNumber(done) + ' / ' + formatNumber(total) + t(' 个文件', total === 1 ? ' file' : ' files')
        : t('已检查 ' + formatNumber(done) + ' 个文件', 'Files checked · ' + formatNumber(done));
  const message = stopped
    ? state.status === 'failed'
      ? t('迁移失败', 'Move failed')
      : t('迁移已暂停', 'Move paused')
    : !online
      ? t('迁移状态待确认', 'Move status unknown')
      : localizedMessage(
          state?.message_code,
          state?.message || (known ? t('正在迁移原件', 'Moving originals') : t('正在检查文件', 'Checking files')),
        );
  return (
    <>
      <div className="move-feedback">
        <div className="move-heading">
          <strong id="move-message" role="status">
            {message}
          </strong>
          {stopped ? (
            <button
              className="btn btn-primary"
              onClick={retry}
              disabled={resuming}
              aria-busy={resuming || undefined}
            >
              {resuming ? (
                <span className="action-label">
                  <Icon name="spinner" size={14} />
                  {t('正在继续', 'Resuming')}
                </span>
              ) : state.status === 'paused' ? (
                t('继续迁移', 'Resume move')
              ) : (
                t('重新选择目录', 'Choose another folder')
              )}
            </button>
          ) : (
            <span id="move-count" className="muted">
              {online && count}
            </span>
          )}
        </div>
        {stopped ? (
          <small>
            {localizedError(state) ||
              (state.status === 'paused'
                ? t(
                    '上次迁移未完成，继续时会核对已移动的文件。',
                    'The last move did not finish. Resuming will verify files already moved.',
                  )
                : t('请检查存储位置。', 'Check your storage location.'))}
          </small>
        ) : (
          <progress
            id="move-progress"
            className="loading-meter"
            aria-labelledby="move-message"
            aria-valuetext={count || undefined}
            hidden={!online}
            max={known ? total : undefined}
            value={known ? done : undefined}
          />
        )}
        {state?.request_id && (
          <small>
            {t('编号 ', 'ID ')}
            {state.request_id}
            <CopyNumber number={state.request_id} />
          </small>
        )}
      </div>
      <p>
        {t(
          '完成后自动返回工作台。已经导出的文件仍在原处。',
          'The workbench will reopen automatically. Existing exports stay where they are.',
        )}
      </p>
    </>
  );
}

export function migrationView(chooseOutput: () => void) {
  stop();
  showDialog(
    () => t('迁移已保存的声音', 'Move saved audio'),
    has('migration') ? (
      <Migration chooseOutput={chooseOutput} />
    ) : (
      <p role="alert">
        {t(
          '正在迁移已保存的声音，请使用服务随附的工作台查看进度。',
          'Saved audio is being moved. Check progress in the workbench bundled with the server.',
        )}
      </p>
    ),
    undefined,
    true,
  );
}
