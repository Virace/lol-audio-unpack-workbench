import { useSyncExternalStore } from 'react';
import type { DeliveryFailure, DeliveryReport, DeliveryStage, Position } from '../../contract/v1';
import { DialogFooter, closeDialog } from '../shared/dialog';
import { localizedMessage } from '../shared/http';
import { formatNumber, language, t } from '../shared/i18n';
import { ProgressText } from '../shared/ReadFeedback';
import { FilePages } from './FilePages';
import { stageLabel, type DownloadProgress } from './download-feedback';
import './delivery-feedback.css';

export function DeliveryMeter({ progress, fallback }: { progress: DownloadProgress; fallback?: string }) {
  const event = useSyncExternalStore(progress.subscribe, progress.snapshot);
  if (!event)
    return (
      <div className="delivery-meter" role="status">
        <span className="progress-light" aria-hidden="true" />
        {fallback && <small>{fallback}</small>}
      </div>
    );
  const { stage, processed, total, unit, failed, skipped, retry, current } = event;
  const label = t(...stageLabel(stage));
  const amount = formatNumber(processed) + (total !== undefined ? ' / ' + formatNumber(total) : '');
  const number = total ?? processed;
  const quantity =
    unit === 'positions'
      ? t(`${amount} 个位置`, `${amount} ${number === 1 ? 'position' : 'positions'}`)
      : t(`${amount} 个文件`, `${amount} ${number === 1 ? 'file' : 'files'}`);
  const counts = [
    failed ? t(`失败 ${formatNumber(failed)}`, `${formatNumber(failed)} failed`) : '',
    skipped ? t(`跳过 ${formatNumber(skipped)} 个位置`, `Skipped positions: ${formatNumber(skipped)}`) : '',
  ].filter(Boolean);
  return (
    <div className="delivery-meter" role="status">
      {total !== undefined && total > 0 ? (
        <progress aria-label={label} aria-valuetext={quantity} value={processed} max={total} />
      ) : (
        <span className="progress-light" aria-hidden="true" />
      )}
      <strong>
        <ProgressText phase={stage}>
          {label} · {quantity}
        </ProgressText>
      </strong>
      <div className="delivery-status">
        {retry && (
          <span className="delivery-warning">
            {[
              t(
                `正在重试（第 ${retry.attempt} / ${retry.maxAttempts} 次尝试）`,
                `Retrying (attempt ${retry.attempt} of ${retry.maxAttempts})`,
              ),
              retry.resource,
              retry.error_code,
            ]
              .filter(Boolean)
              .join(' · ')}
          </span>
        )}
        {counts.length > 0 && <span>{counts.join(' · ')}</span>}
        {current && (
          <span className="delivery-current" title={current}>
            {current}
          </span>
        )}
      </div>
    </div>
  );
}

const failedStage: Record<DeliveryStage, [string, string]> = {
  planning: ['输出规划失败', 'Output planning failed'],
  preparing: ['音频准备失败', 'Audio preparation failed'],
  reading: ['音频读取失败', 'Audio read failed'],
  converting: ['音频转换失败', 'Audio conversion failed'],
  packing: ['写入 ZIP 失败', 'Could not add the file to the ZIP'],
  finalizing: ['封包失败', 'ZIP finalization failed'],
};

function Reason({ failure }: { failure: DeliveryFailure }) {
  const { error_code, error, error_params } = failure;
  // 有对应资源时随界面切换。缺译文时保留提供方原文，避免把其他错误的文案套在这里。
  const message = localizedMessage(error_code, '', error_params);
  const code = <span className="mono">({error_code})</span>;
  if (!message && language() === 'en' && /\p{Script=Han}/u.test(error))
    return (
      <details>
        <summary>
          {t('提供方原文', 'Provider message')} {code}
        </summary>
        <span>{error}</span>
      </details>
    );
  return (
    <span>
      {message || error} {code}
    </span>
  );
}

function Failure({ failure, item }: { failure: DeliveryFailure; item: Position }) {
  const { index, version, object, id, format, path, stage, attempts } = failure;
  const unknown = t('未知', 'Unknown');
  const position = t(`第 ${formatNumber(index + 1)} 条`, `Item ${formatNumber(index + 1)}`);
  const target =
    object ??
    item.scope.champion ??
    (item.scope.map !== undefined ? t(`地图 ${item.scope.map}`, `Map ${item.scope.map}`) : unknown);
  return (
    <div className="delivery-failure">
      <strong>
        {[position, version ?? t('版本未知', 'Unknown version'), target, 'ID ' + (id ?? item.id)].join(' · ')}
      </strong>
      <span className="mono">{path ?? format?.toUpperCase() ?? t('目标未知', 'Unknown output')}</span>
      <span>
        {t(...failedStage[stage])} ·{' '}
        {attempts === undefined
          ? t('尝试次数未知', 'Attempts unknown')
          : t(`尝试 ${attempts} 次`, `Attempts: ${attempts}`)}
      </span>
      <Reason failure={failure} />
    </div>
  );
}

export function Failures({
  failures,
  items,
  expanded,
}: {
  failures: DeliveryFailure[];
  items: Position[];
  expanded?: boolean;
}) {
  const count = formatNumber(failures.length);
  return (
    <details className="delivery-failures" open={expanded}>
      <summary>{t(`失败明细（${count}）`, `Failure details (${count})`)}</summary>
      <FilePages
        files={failures}
        render={(failure, index) => <Failure key={index} failure={failure} item={items[failure.index]} />}
      />
    </details>
  );
}

export function DownloadResult({ result, items }: { result: DeliveryReport; items: Position[] }) {
  const { outcome, succeeded, failed, skipped, failures } = result;
  const title = {
    partial: t('部分成功，已发起 ZIP 下载', 'Partial success. ZIP download started.'),
    complete: t('已发起下载', 'Download started'),
    failed: t('全部失败，未发起下载', 'All files failed. No download started.'),
    empty: t('没有符合条件的音频，未发起下载', 'No matching sounds. No download started.'),
  }[outcome];
  return (
    <>
      <div className="export-form delivery-result">
        <div role="status">
          <strong>{title}</strong>
          <p>
            {t(
              `成功 ${formatNumber(succeeded)} 个文件 · 失败 ${formatNumber(failed)} 个文件 · 跳过 ${formatNumber(skipped)} 个位置`,
              `Files succeeded: ${formatNumber(succeeded)} · Failed: ${formatNumber(failed)} · Positions skipped: ${formatNumber(skipped)}`,
            )}
          </p>
          {skipped > 0 && (
            <small>
              {t('已按独有筛选跳过共用音频。', 'Shared sounds were excluded by the unique-only filter.')}
            </small>
          )}
          {outcome === 'partial' && (
            <p>
              {t(
                'ZIP 内含成功音频和一份失败清单。',
                'The ZIP includes the successful audio files and a failure report.',
              )}
              {result.report && (
                <>
                  {' '}
                  <span className="mono">{result.report}</span>
                </>
              )}
            </p>
          )}
        </div>
        {!!failures?.length && <Failures failures={failures} items={items} expanded />}
      </div>
      <DialogFooter>
        <button className="btn btn-primary" onClick={closeDialog}>
          {t('关闭', 'Close')}
        </button>
      </DialogFooter>
    </>
  );
}
