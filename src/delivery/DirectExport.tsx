import { useLayoutEffect, useMemo, useRef, useState } from 'react';
import type {
  DeliveryReport,
  DirectDelivery,
  DirectPreview,
  ExportFormat,
  Position,
  SelectionItem,
} from '../../contract/v1';
import { backend, capabilities, context, has, hasDownload, listingSignal } from '../shared/runtime';
import { formatNumber, t, useLanguage } from '../shared/i18n';
import { finishRead } from '../shared/read-progress';
import { webSelectionLimit } from '../find/sound-selection';
import { clearSources } from '../find/find-source';
import { releaseIdlePortraits } from '../shared/portraits';
import { phone } from '../shared/phone';
import { showSelectionLimit } from '../find/SelectionLimit';
import { closeDialog, dialogSignal, DialogFooter, showDialog, toast } from '../shared/dialog';
import { errorWithId } from '../shared/http';
import { permissionError, permissionMessage, type Pending } from '../shared/permission';
import { formats, samples } from './formats';
import { DeliveryFields, deliveryPreferences } from './DeliveryFields';
import { Locked } from '../shared/Locked';
import { DownloadOptions, downloadOptions } from './DownloadOptions';
import { ExportNames, exportSource, useExportNames } from './ExportNames';
import { DownloadPaths, ExportPaths } from './ExportPaths';
import { useDownloadPreview, useExportPreview } from './preview';
import { DeliveryMeter, DownloadResult } from './DeliveryFeedback';
import { trackDownload, validReport, type DownloadProgress } from './download-feedback';

type Submission = {
  start: number;
  signal: AbortSignal;
  target: DirectDelivery['target'];
  download: DirectPreview;
  progress?: DownloadProgress;
};

function ZipProgress({
  start,
  signal,
  selected,
  files,
  cdn,
  progress,
}: {
  start: number;
  signal: AbortSignal;
  selected: number;
  files: number;
  cdn: boolean;
  progress?: DownloadProgress;
}) {
  const count = formatNumber(selected);
  const planned = formatNumber(files);
  return (
    <DeliveryMeter
      progress={progress}
      signal={signal}
      fallback={t('正在准备 ZIP', 'Preparing ZIP')}
      zip={{
        start,
        detail: t(
          `已选 ${count} 条声音 · 计划输出 ${planned} 个文件`,
          `${count} ${selected === 1 ? 'sound' : 'sounds'} selected · ${planned} ${files === 1 ? 'file' : 'files'} planned`,
        ),
        hint: cdn
          ? t(
              '将按需从 Riot CDN 获取未缓存的音频，准备好后自动下载。',
              'Uncached audio is fetched from Riot CDN as needed. The download starts automatically.',
            )
          : t('准备好后将自动开始下载。', 'The download starts automatically when ready.'),
      }}
    />
  );
}

function DirectExport({
  items,
  initial,
  source,
  cdn,
}: {
  items: Position[];
  initial: ExportFormat;
  source: ReturnType<typeof exportSource>;
  cdn: boolean;
}) {
  const names = useExportNames(source);
  const lang = useLanguage();
  const limits = capabilities.delivery;
  const single = items.length === 1;
  const [preferences, setPreferences] = useState(() => {
    const choices = limits.formats.filter((k) => Object.hasOwn(formats, k));
    const depths = (limits.samples ?? []).filter((k) => Object.hasOwn(samples, k));
    const values = deliveryPreferences(choices.includes(initial) ? initial : choices[0]);
    if (depths.length && (!has('browserPreferences') || !depths.includes(values.sample_format)))
      values.sample_format = depths[0];
    return values;
  });
  const { format, sample_format, group_type, group_event } = preferences;
  const [options, setOptions] = useState(() => downloadOptions(!single));
  const [pending, setPending] = useState<Pending>();
  const [busy, setBusy] = useState<Submission>();
  const [report, setReport] = useState<DeliveryReport>();
  const [message, setMessage] = useState('');
  const running = useRef(false);
  const [listing] = useState(listingSignal);
  const [request] = useState(dialogSignal);
  const preview = useMemo(
    () =>
      !limits.zip && has('gameNames') && has('exportPreview') && !pending
        ? { item: items[0], format, ...names.options }
        : undefined,
    [items, format, names.options, pending, limits.zip],
  );
  const { files, error } = useExportPreview(preview);
  // 同一份清单用于预览和下载。提交时只增加幂等标识，避免名称、筛选或顺序与预览不同。
  const download = useMemo<DirectPreview>(
    () => ({
      target: 'download',
      format,
      items,
      sample_format: format === 'wem' ? undefined : sample_format,
      naming_language: lang,
      ...names.options,
      ...(limits.zip && {
        ...(hasDownload('partialZip') && { allowPartial: true }),
        organized: options.organized,
        group_type: options.organized && group_type,
        group_event: options.organized && group_event,
        zip: options.zip,
        unique_only: options.unique_only,
        filename: single && options.filename ? options.filename : undefined,
        naming_language: options.labels === 'ui' ? lang : options.labels,
        name_language: !has('gameNames') ? undefined : options.names === 'ui' ? lang : options.names,
      }),
    }),
    [items, format, sample_format, group_type, group_event, lang, limits.zip, names.options, options, single],
  );
  const plan = useDownloadPreview(
    limits.zip && !pending && !report ? (busy?.download ?? download) : undefined,
    listing,
    request,
  );
  // 提交时的清单只用于显示计划数，进度与成品统计各自以提供方的实际回报为准。
  const archive = busy?.target === 'download' && plan?.result?.archive ? plan.result : undefined;
  useLayoutEffect(() => {
    listing.addEventListener('abort', closeDialog, { once: true });
    return () => {
      listing.removeEventListener('abort', closeDialog);
    };
  }, [listing]);
  if (report) return <DownloadResult result={report} items={items} />;
  const disabled = !!busy || listing.aborted || request.aborted;
  const checking = limits.zip ? !plan?.result?.files.length : !!preview && !files;
  async function send(target: DirectDelivery['target'], resume?: Pending) {
    if (disabled || (!resume && checking) || running.current || (resume && pending !== resume)) return;
    running.current = true;
    const signal = AbortSignal.any([listing, request]);
    const ctx = context(signal, 'deliver');
    const progress = target === 'download' && hasDownload('progress') ? trackDownload(ctx) : undefined;
    setBusy({ start: performance.now(), target, download, progress, signal });
    setPending(undefined);
    setMessage('');
    try {
      // 手机批量下载前只丢弃可重建的缓存。当前目录、勾选快照和试听会话继续由工作台持有。
      if (phone && !single && target === 'download' && !resume) {
        clearSources();
        releaseIdlePortraits();
      }
      // 用户点击直接进入适配器。继续授权只提交短期引用，不重新发送交付内容。
      const input = { ...download, target };
      if (target !== 'download') delete input.allowPartial;
      const result = await (resume
        ? backend.continueAction?.({ action: 'write', request_ref: resume.request_ref }, ctx)
        : backend.deliver(
            {
              ...input,
              submission: crypto.randomUUID(),
            },
            ctx,
          ));
      if (ctx.signal.aborted) return;
      const unknown = t(
        '交付结果不明确，请核对文件后再操作。',
        'Unknown delivery result. Check your files before trying again.',
      );
      if (
        !result ||
        result.status === 'chosen' ||
        result.status === 'accepted' ||
        (result.status === 'download_started' &&
          (target !== 'download' || !Number.isSafeInteger(result.count) || result.count < 1)) ||
        (result.status === 'written' && (target !== 'directory' || !Array.isArray(result.results)))
      )
        return setMessage(unknown);
      if (result.status === 'needs_action') {
        if (
          !resume &&
          target === 'directory' &&
          result.action === 'write' &&
          result.request_ref &&
          backend.continueAction
        ) {
          finishRead(ctx, 'needs_action');
          return setPending(result);
        }
        return setMessage(permissionMessage({ status: 'unavailable' }));
      }
      if (result.status === 'failed' || (result.status === 'download_started' && result.outcome !== undefined)) {
        if (!validReport(result, input)) return setMessage(unknown);
        finishRead(
          ctx,
          result.status === 'failed'
            ? 'failed'
            : result.outcome === 'partial' || result.skipped
              ? 'partial'
              : 'success',
        );
        if (result.outcome !== 'complete' || result.skipped) return setReport(result);
        closeDialog();
        const count = formatNumber(result.succeeded);
        toast(
          t(
            `成功导出 ${count} 个文件，已发起下载。`,
            `Download started for ${count} ${result.succeeded === 1 ? 'file' : 'files'}.`,
          ),
        );
      } else if (result.status === 'download_started') {
        if (input.allowPartial) return setMessage(unknown);
        finishRead(ctx, 'success');
        closeDialog();
        toast(
          t(
            `已发起 ${result.count} 项下载，请在浏览器中查看。`,
            result.count === 1
              ? 'Download started. Check your browser.'
              : `Started ${result.count} downloads. Check your browser.`,
          ),
        );
      } else if (result.status === 'written') {
        const count = result.results.filter((entry) => entry.status === 'ok').length;
        const text = t(
          `已写入 ${count} / ${result.results.length} 个文件。`,
          `Wrote ${count} of ${result.results.length} files.`,
        );
        if (!result.results.length || count !== result.count || count !== result.results.length) {
          if (count > 0 && count < result.results.length) finishRead(ctx, 'partial');
          const failed = result.results.find((entry) => entry.status !== 'ok');
          return setMessage(
            text +
              ' ' +
              ((failed && errorWithId(failed)) || t('请核对目标目录。', 'Check the destination folder.')),
          );
        }
        finishRead(ctx, 'success');
        closeDialog();
        toast(text);
      } else {
        if (result.status === 'cancelled') finishRead(ctx, 'cancelled');
        setMessage(permissionMessage(result));
      }
    } catch (error) {
      if (!ctx.signal.aborted) setMessage(permissionError(error));
    } finally {
      // 未通过结构和计数校验的回执不能算成功。已确认的结果在关闭弹窗前就结束了记录。
      finishRead(ctx, 'failed');
      progress?.finish();
      running.current = false;
      setBusy(undefined);
    }
  }
  return (
    <>
      <div className="direct-export" inert={!!busy} aria-busy={!!busy}>
        <div className="export-form" inert={!!pending}>
          {!limits.zip && (
            <ExportNames
              names={names}
              source={source}
              disabled={disabled}
              fallback={files?.some((file) => file.name_fallback)}
            />
          )}
          {!has('setup') && !has('gameNames') && <Locked label={t('游戏名称语言', 'Game names')} />}
          {!has('setup') && !limits.zip && (
            <Locked
              label={t('打包 ZIP', 'Download as ZIP')}
              hint={t('当前版本不支持打包下载。', 'ZIP downloads are unavailable in this version.')}
            />
          )}
          {limits.zip && (
            <DownloadOptions
              options={options}
              onChange={setOptions}
              single={single}
              champion={items.some(({ scope }) => !!scope.champion)}
              disabled={disabled}
              forceZip={options.organized || format === 'both' || (plan?.result?.files.length ?? 0) > 1}
            />
          )}
          {(!has('setup') || limits.zip || limits.formats.length > 1 || format !== 'wem') && (
            <DeliveryFields
              values={preferences}
              onChange={setPreferences}
              exporting
              organized={!!limits.zip && options.organized}
              disabled={disabled || !!pending}
            />
          )}
          {limits.zip && options.organized && group_event && (
            <small>
              {t(
                '同一声音关联多个事件时，每个事件目录各保留一份。',
                'A sound linked to several events is included in each event folder.',
              )}
            </small>
          )}
          <p>
            {formats[format]} ·{' '}
            {items.length === 1 ? String(items[0].id) : t(`${items.length} 条`, `${items.length} sounds`)}
          </p>
          {limits.targets.includes('directory') && (
            <p>
              {t(
                '请选择单独的输出目录。若浏览器询问，请允许写入该目录。',
                'Choose a separate output folder. If prompted, allow writes to that folder.',
              )}
            </p>
          )}
        </div>
        {pending ? (
          <div id="export-path" className="export-paths" role="status">
            {permissionMessage(pending)}
          </div>
        ) : limits.zip ? (
          <DownloadPaths
            items={items}
            result={plan?.result}
            error={plan?.error}
            progress={plan?.progress}
            signal={plan?.signal}
          />
        ) : (
          preview && <ExportPaths root="" files={files} error={error} />
        )}
      </div>
      {archive && busy && (
        <ZipProgress
          signal={busy.signal}
          start={busy.start}
          selected={items.length}
          files={archive.files.length}
          cdn={cdn}
          progress={busy.progress}
        />
      )}
      {!archive && busy && (
        <div className="delivery-submission">
          <DeliveryMeter
            progress={busy.progress}
            signal={busy.signal}
            fallback={
              busy.target === 'directory'
                ? t('正在保存到目录', 'Saving to folder')
                : t('正在准备下载', 'Preparing download')
            }
          />
        </div>
      )}
      {message && (
        <div className="error" role="alert">
          {message}
        </div>
      )}
      <DialogFooter>
        <button
          className="btn btn-sec"
          onClick={closeDialog}
          aria-label={archive ? t('取消导出', 'Cancel export') : undefined}
        >
          {t('取消', 'Cancel')}
        </button>
        {pending ? (
          <button
            className="btn btn-primary"
            disabled={disabled}
            id="continue-write"
            onClick={() => void send('directory', pending)}
          >
            {t('允许写入目录', 'Allow write access')}
          </button>
        ) : (
          <>
            {!has('setup') && !limits.targets.includes('directory') && (
              <Locked className="btn btn-sec" label={t('保存到目录', 'Save to folder')} />
            )}
            {limits.targets.includes('directory') && (
              <button
                className="btn btn-primary"
                disabled={disabled || checking}
                id="write"
                onClick={() => void send('directory')}
              >
                {t('保存到目录', 'Save to folder')}
              </button>
            )}
            {limits.targets.includes('download') && (
              <button
                className="btn btn-primary"
                disabled={disabled || checking}
                id="download"
                onClick={() => void send('download')}
              >
                {plan?.result?.archive ? t('下载 ZIP', 'Download ZIP') : t('下载', 'Download')}
              </button>
            )}
          </>
        )}
      </DialogFooter>
    </>
  );
}

export function deliverDirect(tracks: SelectionItem[], format: ExportFormat, cdnRef?: string) {
  if (!tracks.length || (!capabilities.delivery.multiple && tracks.length !== 1)) return;
  const limit = webSelectionLimit();
  if (limit && tracks.length > limit) return showSelectionLimit(limit, tracks.length);
  const items: Position[] = [];
  for (const { scope, stamp, id, source, preferred } of tracks) {
    if (!stamp || !source || (!scope.source_ref && !scope.client && !scope.library))
      return toast(t('请重新选择声音。', 'Select the sound again.'));
    items.push({ scope, stamp, id, source, preferred });
  }
  showDialog(
    () => t('导出音频', 'Export audio'),
    <DirectExport
      items={items}
      initial={format}
      source={exportSource(tracks)}
      cdn={!!cdnRef && items.some(({ scope }) => scope.source_ref === cdnRef)}
    />,
  );
}
