import { useSyncExternalStore } from 'react';
import type {
  DeliveryFailure,
  DeliveryProgress,
  DeliveryReport,
  DeliveryStage,
  Position,
} from '../../contract/v1';
import { DialogFooter, closeDialog } from '../shared/dialog';
import { localizedMessage } from '../shared/http';
import { formatNumber, language, t } from '../shared/i18n';
import { OrbitProgress } from '../shared/OrbitProgress';
import { ProgressText, ReadFeedback } from '../shared/ReadFeedback';
import { FilePages } from './FilePages';
import { stageLabel, type DownloadProgress } from './download-feedback';
import './delivery-feedback.css';

type MeterProps = {
  progress?: DownloadProgress;
  signal?: AbortSignal;
  fallback: string;
  zip?: { start: number; detail: string; hint: string };
};
const withoutProgress = { subscribe: () => () => {}, snapshot: () => undefined };

function progressAmount({ processed, total, unit }: DeliveryProgress) {
  const amount = formatNumber(processed) + (total ? ' / ' + formatNumber(total) : '');
  const number = total ?? processed;
  return unit === 'positions'
    ? t(`${amount} 个位置`, `${amount} ${number === 1 ? 'position' : 'positions'}`)
    : t(`${amount} 个文件`, `${amount} ${number === 1 ? 'file' : 'files'}`);
}

// 预览和提交各用自己的进度快照。只有交付阶段的计数决定轨道，正文读取只作补充。
export function DeliveryMeter({ progress, signal, fallback, zip }: MeterProps) {
  const stream = progress ?? withoutProgress;
  const event = useSyncExternalStore(stream.subscribe, stream.snapshot);
  const { stage, processed, total, failed, skipped, retry, current } = event ?? {};
  const label = stage ? t(...stageLabel(stage)) : fallback;
  const quantity = event && (processed || total) ? progressAmount(event) : '';
  const counts = [
    failed ? t(`失败 ${formatNumber(failed)}`, `${formatNumber(failed)} failed`) : '',
    skipped ? t(`跳过 ${formatNumber(skipped)} 个位置`, `Skipped positions: ${formatNumber(skipped)}`) : '',
  ].filter(Boolean);
  const final = !!total && processed === total;
  const transfer = !stage || stage === 'reading' || stage === 'preparing' || stage === 'planning';
  const content = (
    <div className="delivery-meter">
      {zip ? (
        <div className="progress-quantity">{quantity && <span>{quantity}</span>}</div>
      ) : (
        <div className="delivery-heading">
          <strong className="progress-stage" role="status">
            <ProgressText phase={label}>{label}</ProgressText>
          </strong>
          <span>{quantity}</span>
        </div>
      )}
      <progress
        className="loading-meter"
        aria-label={label}
        aria-valuetext={quantity || undefined}
        value={total ? processed : undefined}
        max={total || undefined}
      />
      <div className="delivery-status">
        {retry && (
          <span className="delivery-warning" role="status">
            {[
              t(
                `正在重试 · ${retry.attempt} / ${retry.maxAttempts}`,
                `Retrying · ${retry.attempt} / ${retry.maxAttempts}`,
              ),
              retry.resource,
              retry.error_code,
            ]
              .filter(Boolean)
              .join(' · ')}
          </span>
        )}
        {counts.length > 0 && <span className="delivery-warning">{counts.join(' · ')}</span>}
        {final && !retry && <span>{t('等待最终结果', 'Awaiting final result')}</span>}
        {current && (
          <span className="delivery-current" title={current}>
            {current}
          </span>
        )}
        {signal && transfer && !final && (
          <ReadFeedback
            signal={signal}
            delivery={retry ? 'retrying' : stage === 'reading' ? 'reading' : undefined}
          />
        )}
      </div>
    </div>
  );
  if (!zip) return content;
  return (
    <OrbitProgress
      start={zip.start}
      title={label}
      detail={<span title={zip.detail}>{zip.detail}</span>}
      hint={zip.hint}
    >
      {content}
    </OrbitProgress>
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
