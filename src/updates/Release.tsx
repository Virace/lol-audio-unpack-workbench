import { useEffect, useState } from 'react';
import type { LauUpdateReminder } from '../../contract/v1';
import { copyText, DialogFooter, dialogSignal } from '../shared/dialog';
import { Icon } from '../shared/Icon';
import { errorText } from '../shared/http';
import { formatNumber, t, useLanguage } from '../shared/i18n';
import { operations } from '../shared/operations';
import { description } from '../shared/runtime';
import { changed, matchesAsset, refreshUpdates, remind, useUpdates, type Available } from './state';
import { formatTime } from './UpdatePanel';

function Notes({ status }: { status: Available }) {
  const {
    revision,
    release: { version },
  } = status;
  const [attempt, retry] = useState(0);
  const [text, setText] = useState<string>();
  const [error, setError] = useState<unknown>();
  useEffect(() => {
    const request = new AbortController();
    const signal = AbortSignal.any([request.signal, dialogSignal()]);
    void operations
      .lauUpdateNotes({ revision, version }, signal)
      .then((result) => {
        if (!signal.aborted) setText(result.text);
      })
      .catch((issue) => {
        if (signal.aborted) return;
        setError(issue);
        if (changed(issue)) void refreshUpdates(issue);
      });
    return () => request.abort();
  }, [revision, version, attempt]);
  const title = t('完整更新日志', 'Release notes');
  return (
    <div className="update-notes">
      <b>{title}</b>
      {error ? (
        <div role="alert">
          {errorText(error)}{' '}
          <button
            className="btn btn-sec btn-sm"
            onClick={() => {
              setError(undefined);
              retry(attempt + 1);
            }}
          >
            {t('重试日志', 'Retry notes')}
          </button>
        </div>
      ) : (
        <div tabIndex={0} role="region" aria-label={title}>
          {text === undefined ? t('正在读取…', 'Loading…') : text || t('暂无日志', 'No release notes')}
        </div>
      )}
    </div>
  );
}

export function muted(status: Available) {
  const { skipped_version, remind_after } = status.reminder;
  return skipped_version === status.release.version || (!!remind_after && Date.parse(remind_after) > Date.now());
}

export function Release({ status }: { status: Available }) {
  useLanguage();
  const { pending } = useUpdates();
  const { revision, release, asset, reminder } = status;
  const version = release.version;
  const disabled = !!pending;
  const save = (action: LauUpdateReminder['action']) => void remind({ revision, version, action });

  async function download() {
    // 跨窗口切换线路后，旧页面即使没收到焦点事件也不能再取原附件。
    const signal = dialogSignal();
    const fresh = await refreshUpdates();
    if (
      signal.aborted ||
      fresh?.result !== 'available' ||
      fresh.revision !== revision ||
      fresh.route.selected !== status.route.selected ||
      fresh.asset.download_url !== asset.download_url ||
      fresh.asset.sha256 !== asset.sha256 ||
      fresh.asset.bytes !== asset.bytes ||
      !matchesAsset(fresh)
    )
      return;
    const link = document.createElement('a');
    link.href = fresh.asset.download_url;
    link.target = '_blank';
    link.rel = 'noopener noreferrer';
    link.click();
  }

  return (
    <div className="catalog update-release">
      <div className="update-row">
        <strong>
          LAU {description.backend.version} <Icon name="forward" size={17} /> {version}
        </strong>
        <small>
          {version.includes('-pre.') ? t('预览版', 'Preview') : t('稳定版', 'Stable')} · {status.platform} ·{' '}
          {t('便携包', 'Portable archive')}
        </small>
      </div>
      <p>{release.summary}</p>
      {release.notes_available && <Notes key={revision} status={status} />}
      <div className="update-row">
        <code>{asset.filename}</code>
        <small>
          {formatNumber(asset.bytes)} {t('字节', 'bytes')}
        </small>
      </div>
      <div className="update-hash">
        <code>SHA-256 · {asset.sha256}</code>
        <button
          className="btn btn-sec btn-xs"
          aria-label={t('复制 SHA-256', 'Copy SHA-256')}
          onClick={() => void copyText(asset.sha256)}
        >
          <Icon name="copy" size={14} />
          {t('复制', 'Copy')}
        </button>
      </div>
      {muted(status) && (
        <div className="update-row" role="status">
          {reminder.skipped_version === version
            ? t('已跳过此版本', 'Version skipped')
            : t('稍后提醒', 'Reminder') + ' · ' + formatTime(reminder.remind_after!)}
          <button className="btn btn-ghost btn-sm" disabled={disabled} onClick={() => save('reset')}>
            {t('恢复提醒', 'Reset reminder')}
          </button>
        </div>
      )}
      <DialogFooter>
        <button
          className="btn btn-ghost"
          disabled={disabled || reminder.skipped_version === version}
          onClick={() => save('skip')}
        >
          {t('跳过此版本', 'Skip version')}
        </button>
        <button className="btn btn-sec" disabled={disabled} onClick={() => save('later')}>
          {t('稍后提醒', 'Remind later')}
        </button>
        <button className="btn btn-primary" disabled={disabled} onClick={download}>
          <Icon name="download" size={16} />
          {t('下载新版', 'Download update')}
        </button>
      </DialogFooter>
    </div>
  );
}
