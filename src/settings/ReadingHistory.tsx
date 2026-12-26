import { useState } from 'react';
import { t } from '../shared/i18n';
import { byteLabel } from '../shared/ReadFeedback';
import { readHistory, type CancelCause } from '../shared/read-trace';
import type { ReadTrace } from '../../contract/v1';
import { copyText } from '../shared/dialog';
import { Icon } from '../shared/Icon';

const actionName = (action: string) =>
  ({
    inspectManifest: t('清单检测', 'Check manifests'),
    open: t('打开来源', 'Open source'),
    prepareSource: t('准备名单', 'Prepare roster'),
    portrait: t('头像', 'Portrait'),
    preparedPortrait: t('准备头像', 'Prepare portrait'),
    'item-icon': t('装备图标', 'Item icon'),
    media: t('声音目录', 'Audio catalog'),
    details: t('对象详情', 'Details'),
    relations: t('事件', 'Events'),
    lobby: t('大厅', 'Lobby'),
    'skin-sharing': t('皮肤声音', 'Skin audio'),
    'skin-family': t('模式核对', 'Compare modes'),
    'classic-champions': t('核对经典英雄', 'Check Classic champions'),
    'family-media': t('双模式声音', 'Both modes'),
    cover: t('原画', 'Artwork'),
    items: t('装备', 'Items'),
    locate: t('媒体定位', 'Locate media'),
    ownership: t('音频归属', 'Audio ownership'),
    'export-preview': t('导出预览', 'Export preview'),
    parameters: t('音频参数', 'Audio info'),
    preview: t('试听', 'Preview'),
    previewDelivery: t('下载预览', 'Plan download'),
    deliver: t('交付', 'Delivery'),
  })[action] ?? action;

function reason(code?: CancelCause | ReadTrace['reason']) {
  if (!code) return '';
  return {
    user: t('主动取消', 'Cancelled by user'),
    'out-of-view': t('移出可见区域', 'Left viewport'),
    dialog: t('弹窗切换', 'Dialog changed'),
    selection: t('选择已改变', 'Selection changed'),
    source: t('来源切换', 'Source changed'),
    playback: t('停止试听', 'Playback stopped'),
    closed: t('已关闭', 'Closed'),
    caller: t('调用方取消', 'Cancelled by caller'),
    timeout: t('超时', 'Timed out'),
    network: t('网络中断', 'Network error'),
    http: t('响应异常', 'HTTP error'),
    invalid: t('校验失败', 'Invalid response'),
    storage: t('站点缓存不可用', 'Site cache unavailable'),
  }[code];
}

// 兼容页面显示的区间和网络面板复制的 Range，保留请求号本身的连字符。
function lookupText(value: string) {
  return value
    .trim()
    .toLowerCase()
    .replace(/\b([a-f0-9]{16})\.bundle\b/g, '$1')
    .replace(/\b(?:range:\s*)?bytes\s*=\s*/g, '')
    .replace(/\b(\d+)\s*[-–—]\s*(\d+)\b/g, '$1 $2')
    .replace(/\s+/g, ' ');
}

export function ReadingHistory() {
  const [log, setLog] = useState<ReturnType<typeof readHistory>>();
  const [query, setQuery] = useState('');
  const states = {
    success: t('完成', 'Done'),
    needs_action: t('等待授权', 'Awaiting permission'),
    empty: t('无数据', 'No data'),
    partial: t('部分失败', 'Partial failure'),
    cancelled: t('已取消', 'Cancelled'),
    failed: t('失败', 'Failed'),
    cached: t('缓存命中', 'Cached'),
    started: t('读取中', 'Reading'),
    retry: t('重试', 'Retrying'),
  };
  const term = lookupText(query);
  const match = (...values: (string | number | undefined)[]) => lookupText(values.join(' ')).includes(term);
  const attempts =
    log?.attempts.filter(
      (row) =>
        !term ||
        match(
          row.role,
          row.bundle,
          row.start,
          row.end,
          row.status && 'HTTP ' + row.status,
          states[row.outcome],
          reason(row.reason),
        ) ||
        row.consumers.some((call) =>
          match(call.request, call.action, actionName(call.action), reason(call.cancelledBy)),
        ),
    ) ?? [];
  const linked = new Set(attempts.flatMap((row) => row.consumers.map((call) => call.request)));
  const requests =
    log?.requests.filter(
      (row) =>
        !term ||
        linked.has(row.request) ||
        match(
          row.request,
          row.action,
          actionName(row.action),
          states[row.result ?? 'started'],
          reason(row.cancelledBy),
        ),
    ) ?? [];
  const filterLabel = t('按操作、编号、Bundle 或区间查找', 'Find an action, request ID, bundle or range');
  return (
    <details className="read-history" onToggle={(e) => setLog(e.currentTarget.open ? readHistory() : undefined)}>
      <summary>{t('查看最近的读取记录', 'Recent reads')}</summary>
      {log && (
        <>
          <div className="line wrap">
            <small>{t('仅在当前页面保留。', 'Kept in this page only.')}</small>
            <button type="button" className="btn btn-sec btn-xs" onClick={() => setLog(readHistory())}>
              <Icon name="refresh" size={14} /> {t('刷新', 'Refresh')}
            </button>
            <button
              type="button"
              className="btn btn-sec btn-xs"
              onClick={() => copyText(JSON.stringify(log, null, 2))}
            >
              {t('复制全部记录', 'Copy full log')}
            </button>
          </div>
          <input
            className="input"
            type="search"
            aria-label={filterLabel}
            placeholder={filterLabel}
            value={query}
            onChange={(event) => setQuery(event.currentTarget.value)}
          />
          <h4>
            {t('业务请求', 'Requests')} · {requests.length}
          </h4>
          <div className="read-events" tabIndex={0}>
            {!requests.length && <p>{term ? t('没有匹配的记录', 'No matches') : t('暂无记录', 'No reads yet')}</p>}
            {requests.map((row) => (
              <div key={row.request} title={row.request}>
                <time>{new Date(row.start).toLocaleTimeString()}</time> {actionName(row.action)} ·{' '}
                {states[row.result ?? 'started']} {reason(row.cancelledBy)} <code>{row.request.slice(0, 8)}</code>
                {row.duration != null && <small> · {row.duration} ms</small>}
              </div>
            ))}
          </div>
          {!!attempts.length && (
            <h4>
              {t('分片读取与缓存', 'Reads and cache hits')} · {attempts.length}
            </h4>
          )}
          {!!attempts.length && (
            <div className="read-events" tabIndex={0}>
              {attempts.map((row) => (
                <div key={row.execution}>
                  <div>
                    {row.role}{' '}
                    {row.bundle && (
                      <code>
                        {row.bundle} {row.start}–{row.end}
                      </code>
                    )}{' '}
                    {states[row.outcome]} · {byteLabel(row.received_bytes)} · {t('尝试', 'Attempt')} {row.attempt}
                    {row.status
                      ? ' · HTTP ' + row.status
                      : row.outcome !== 'cached' &&
                        row.reason !== 'storage' &&
                        ' · ' +
                          (row.outcome === 'started'
                            ? t('等待响应头', 'Waiting for response headers')
                            : t('未收到响应头', 'No response headers'))}
                    {row.reason && ' · ' + reason(row.reason)}
                  </div>
                  <small>
                    {row.consumers
                      .map(({ action, request, cancelledBy }) =>
                        [actionName(action), request.slice(0, 8), reason(cancelledBy)].filter(Boolean).join(' '),
                      )
                      .join(' · ')}
                  </small>
                </div>
              ))}
            </div>
          )}
        </>
      )}
    </details>
  );
}
