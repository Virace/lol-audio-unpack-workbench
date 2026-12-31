import { useEffect, useState } from 'react';
import type { LauRoute, LauUpdateStatus } from '../../contract/v1';
import { ActionButton } from '../shared/ActionButton';
import { errorText, localizedError, useOnline } from '../shared/http';
import { t, uiLocale, useLanguage } from '../shared/i18n';
import { description } from '../shared/runtime';
import { checkUpdate, https, matchesAsset, refreshUpdates, updateSettings, useUpdates } from './state';
import './updates.css';

export function formatTime(utc: string) {
  return new Date(utc).toLocaleString(uiLocale(), { dateStyle: 'medium', timeStyle: 'short' });
}

function message(status: LauUpdateStatus) {
  if (status.phase === 'checking') return t('正在检查更新', 'Checking for updates');
  if (status.error) return localizedError(status.error);
  if (status.stale) return t('结果已过期，请重新检查。', 'Result expired. Check again.');
  switch (status.result) {
    case 'available':
      return matchesAsset(status)
        ? t('有新版本', 'Update available') + ' · ' + status.release.version
        : t(
            '无法确认便携包或下载地址与本次更新匹配，请重新检查。',
            'Could not verify the portable archive or download URL for this update. Check again.',
          );
    case 'up_to_date':
      return t('已是最新版本', 'Up to date');
    case 'no_match':
      return t('当前渠道没有匹配版本', 'No matching release on this channel');
    default:
      return t('尚未检查', 'Not checked yet');
  }
}

function routeName(id: LauRoute) {
  if (id === 'github') return t('GitHub 直连', 'GitHub direct');
  if (id === 'cnb') return t('CNB 镜像', 'CNB mirror');
  if (id === 'custom') return t('自定义代理', 'Custom proxy');
  return id.slice('preset-'.length);
}

function Routes({
  status,
  disabled,
  settings,
}: {
  status: LauUpdateStatus;
  disabled: boolean;
  settings: boolean;
}) {
  const { route, revision } = status;
  const [id, setId] = useState(route.selected);
  const [prefix, setPrefix] = useState(route.prefix ?? '');
  const custom = id === 'custom';
  const proxy = custom || id.startsWith('preset-');
  const edited = custom && prefix !== route.prefix;
  const dirty = id !== route.selected || edited;
  const github = route.options.find((o) => o.id === 'github')?.preview;
  const base = https(prefix);
  const preview = edited
    ? base && github
      ? base.href + github
      : null
    : route.options.find((o) => o.id === id)?.preview;
  const host = https(preview)?.host;
  const valid = !!host && (!custom || !!base);

  const fields = (
    <>
      <div className="update-row">
        <label>
          {t('更新线路', 'Update route')}
          <select className="input" value={id} onChange={(e) => setId(e.target.value as LauRoute)}>
            {route.options.map((option) => (
              <option key={option.id} value={option.id}>
                {routeName(option.id)}
                {option.id.startsWith('preset-') ? ' · ' + https(option.preview)?.host : ''}
              </option>
            ))}
          </select>
        </label>
        <button
          className="btn btn-sec btn-sm"
          disabled={disabled || !valid || !dirty}
          onClick={() =>
            void updateSettings({ revision, route: id === 'custom' ? { id, prefix: base!.href } : { id } })
          }
        >
          {t('保存线路', 'Save route')}
        </button>
      </div>
      {custom && (
        <input
          className="input"
          type="url"
          spellCheck={false}
          aria-label={t('HTTPS 代理前缀', 'HTTPS proxy prefix')}
          placeholder="https://proxy.example/"
          value={prefix}
          onChange={(e) => setPrefix(e.target.value)}
        />
      )}
      {proxy && (
        <>
          {host ? (
            <div className="update-preview">
              <strong>{host}</strong>
              <code>{preview}</code>
            </div>
          ) : (
            <small>
              {t(
                '请输入公开 HTTPS 前缀，不含凭据、查询或片段。',
                'Enter a public HTTPS prefix without credentials, query or fragment.',
              )}
            </small>
          )}
          <div className="update-risk">
            {t(
              '第三方代理能看到下载请求，也可能替换文件。下载后请核对 SHA-256。',
              'A third-party proxy can see download requests and may replace files. Check the SHA-256 after downloading.',
            )}
          </div>
        </>
      )}
    </>
  );
  if (settings) return <div className="update-routes">{fields}</div>;
  return (
    <details className="update-routes" open={route.selected === 'custom' || route.selected.startsWith('preset-')}>
      <summary>
        {t('当前线路', 'Current route')} · {routeName(route.selected)}
        {route.selected !== 'github' &&
          ' · ' + https(route.options.find((o) => o.id === route.selected)?.preview)?.host}
      </summary>
      {fields}
    </details>
  );
}

export function UpdatePanel({ settings = false }: { settings?: boolean }) {
  useLanguage();
  const { status, pending, issue } = useUpdates();
  const connected = useOnline();
  useEffect(() => {
    void refreshUpdates();
  }, []);
  const checking = status?.phase === 'checking' || pending === 'check';
  const failed = status?.error || status?.stale || (status?.result === 'available' && !matchesAsset(status));
  const disabled = !!pending || !connected;
  return (
    <div className="update-panel">
      <div className="update-row">
        <div role="status">
          {settings && <b>LAU {description.backend.version}</b>}
          {status && <div className={failed ? 'update-failure' : ''}>{message(status)}</div>}
          {status?.last_success_at && (
            <small>
              {t('上次成功', 'Last success')} · {formatTime(status.last_success_at)}
            </small>
          )}
          {!connected && t('本机服务未连接', 'Local service disconnected')}
        </div>
        <ActionButton
          className="btn btn-sec btn-sm"
          icon="refresh"
          busy={checking || (!status && pending === 'read')}
          disabled={disabled}
          onClick={() => void (status ? checkUpdate() : refreshUpdates())}
        >
          {checking
            ? t('检查中', 'Checking')
            : failed || !status
              ? t('重试', 'Retry')
              : t('检查更新', 'Check for updates')}
        </ActionButton>
      </div>
      {!!issue && (
        <div role="alert" className="update-failure">
          {errorText(issue)}
        </div>
      )}
      {status && (
        <>
          {settings && (
            <label className="pref-option">
              {t('每 24 小时自动检查更新', 'Automatically check every 24 hours')}
              <input
                type="checkbox"
                role="switch"
                checked={status.auto_check}
                disabled={disabled}
                onChange={(e) => void updateSettings({ revision: status.revision, auto_check: e.target.checked })}
              />
            </label>
          )}
          <Routes
            key={status.route.selected + '|' + status.route.prefix}
            status={status}
            disabled={disabled}
            settings={settings}
          />
        </>
      )}
    </div>
  );
}
