import { Icon } from '../shared/Icon';
import { has } from '../shared/runtime';
import type { ClassicWarning } from '../shared/classic-champions';
import type { ClassicSelection } from './use-classic-selection';
import { LanguagePicker } from '../shared/LanguagePicker';
import { formatNumber, t } from '../shared/i18n';
import { rosterName } from '../shared/roster';
import { useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { CopyWarning } from '../tasks/TaskWarnings';
import { batchFormats as formats, batchSamples as samples } from '../delivery/formats';
import { useExportPreview } from '../delivery/preview';
import { ExportNames, useExportNames } from '../delivery/ExportNames';
import { ExportPaths } from '../delivery/ExportPaths';
import { versionLabel } from '../settings/preferences';
import { targetMode, type BatchPayload, type BatchState, type Entry, type ObjectRange } from './batch-model';
import { batchActionLabel, modeText, targetCount } from '../tasks/task-view';
import { filterLabels, lobbyLabel, scopeHint } from './batch-labels';
import type { BatchRange } from './batch-range';
import type { AudioRange } from './audio-range';
import { exportChoice, type ExportChoice } from '../settings/operation-choices';

type DialogProps = {
  title: string;
  children: ReactNode;
  footer: ReactNode;
  apply: (value: string) => void;
  dismiss: () => void;
};

function Dialog({ title, children, footer, apply, dismiss }: DialogProps) {
  const ref = useRef<HTMLDialogElement>(null);
  useLayoutEffect(() => {
    const dialog = ref.current!;
    dialog.showModal();
    dialog.querySelector('textarea')?.focus();
  }, []);
  function close() {
    const dialog = ref.current!;
    // 用户确认后立即处理，同一页面内等原生 dialog 的离场动画结束再卸载。
    if (['apply', 'unique', 'include'].includes(dialog.returnValue)) apply(dialog.returnValue);
    Promise.allSettled(dialog.getAnimations().map((animation) => animation.finished)).then(dismiss);
  }
  return (
    <dialog className="batch-skins" ref={ref} onClose={close} aria-label={title}>
      <form method="dialog">
        <div className="modal-hd">
          <b>{title}</b>
          <LanguagePicker id="batch-language" />
          <button value="cancel" className="btn btn-ghost btn-sm" aria-label={t('关闭', 'Close')}>
            <Icon name="close" />
          </button>
        </div>
        <div className="modal-body">{children}</div>
        <div className="modal-ft">{footer}</div>
      </form>
    </dialog>
  );
}

function parseTargets(text: string, entries: Entry[]) {
  const found = new Set<string>();
  const problems: string[] = [];
  const tokens = new Set(text.split(/[\s，、,;；]+/).filter(Boolean));
  for (const token of tokens) {
    const [, prefix, raw] = token.match(/^(?:(map|hero|champion):)?(.*)$/i)!;
    const key = raw.toLowerCase();
    const matches = entries.filter((e) => {
      if (prefix && e.group !== (prefix.toLowerCase() === 'map' ? 'map' : 'champion')) return false;
      return (
        key === e.id.toLowerCase() ||
        (key !== '' && key === String(e.number ?? '')) ||
        (e.group === 'map' && key === e.id.slice(4))
      );
    });
    if (matches.length === 1) found.add(matches[0].id);
    else
      problems.push(
        token + (matches.length ? t('（编号有歧义）', ' (ambiguous ID)') : t('（未找到）', ' (not found)')),
      );
  }
  return { found, problems, names: entries.filter((e) => found.has(e.id)).map((e) => rosterName(e)) };
}

export function PasteTargets({
  selection,
  add,
  dismiss,
}: {
  selection: ClassicSelection;
  add: (ids: Set<string>) => void;
  dismiss: () => void;
}) {
  const [text, setText] = useState('');
  const { found, problems, names } = parseTargets(text, selection.entries);
  const disabled = !found.size || !!problems.length || selection.pending;
  const separator = t('、', ', ');
  const count = formatNumber(names.length);
  return (
    <Dialog
      title={t('按 ID 添加对象', 'Add targets by ID')}
      dismiss={() => {
        selection.cancel();
        dismiss();
      }}
      apply={() => {
        if (!disabled) add(found);
      }}
      footer={
        <>
          <span className="batch-hint">{t('保留已选皮肤范围', 'Keeps your skin selection')}</span>
          <button value="apply" className="btn btn-primary" disabled={disabled}>
            {t('添加到已选', 'Add to selection')}
          </button>
        </>
      }
    >
      <span className="batch-hint">
        {t(
          '用空格、逗号或换行分隔。英雄编号和内部名只添加对应模式。编号重复时用 hero:11 或 map:11 区分。',
          'Separate IDs with spaces, commas or line breaks. Champion IDs and internal names add only the matching mode. Use hero:11 or map:11 if an ID matches both.',
        )}
      </span>
      <textarea
        className="input mono"
        rows={4}
        placeholder="Annie, Jade_Annie, map:11"
        aria-label={t('批量对象 ID', 'Batch target IDs')}
        value={text}
        onChange={(event) => setText(event.currentTarget.value)}
      />
      <div data-review="" role="status" className={'batch-hint' + (problems.length ? ' batch-error' : '')}>
        {text && t(`匹配 ${count} 项`, `${count} matched`) + (names.length ? ' · ' + names.join(separator) : '')}
        {!!problems.length && t('\n请修正 ', '\nCheck these IDs · ') + problems.join(separator)}
        {!!problems.length && selection.more && (
          <button
            type="button"
            className="btn btn-ghost btn-xs"
            disabled={selection.pending}
            onClick={selection.lookup}
          >
            {selection.pending ? t('核对中…', 'Checking…') : t('核对经典模式', 'Check Classic modes')}
          </button>
        )}
        {selection.warning && <div>{selection.warning()}</div>}
      </div>
    </Dialog>
  );
}

function TargetSummary({ item: { group, targets }, lobby }: { item: ObjectRange; lobby: boolean }) {
  const modes =
    group.length < 2
      ? ''
      : targets.length > 1
        ? t('含经典', 'Includes Classic')
        : targets[0].id === group[0].id
          ? t('仅普通模式', 'Standard only')
          : t('仅经典模式', 'Classic only');
  const scope =
    group[0].group !== 'champion' || lobby
      ? ''
      : targets.some((target) => target.skins)
        ? t('指定皮肤', 'Selected skins')
        : t('全部皮肤', 'All skins');
  return (
    <details>
      <summary>{[rosterName(group[0]), modes, scope].filter(Boolean).join(' · ')}</summary>
      {targets.map(({ id, skins }) => {
        const mode = targetMode(group, id);
        const label =
          group[0].group !== 'champion' || lobby
            ? ''
            : skins
              ? t(' · 皮肤 ', ' · Skin IDs ') + skins.join(t('、', ', '))
              : t(' · 全部皮肤', ' · All skins');
        return (
          <div key={id} className="batch-hint">
            {(mode ? modeText(mode) + ' · ' : '') + id + label}
          </div>
        );
      })}
    </details>
  );
}

export type Confirmation = {
  payload: BatchPayload;
  range: BatchRange;
  classicWarning?: ClassicWarning;
  audio?: AudioRange;
  state: BatchState;
};
type ConfirmProps = Confirmation & {
  library: string;
  label: string;
  busy: boolean;
  submit: (payload: BatchPayload, remember?: ExportChoice) => void;
  dismiss: () => void;
};
export function ConfirmTask({
  payload,
  audio,
  range,
  classicWarning,
  library,
  label,
  busy,
  submit,
  dismiss,
}: ConfirmProps) {
  const title = t(
    '确认' + batchActionLabel(payload.action),
    {
      export: 'Confirm export',
      archive: 'Confirm archive',
      audit: 'Confirm audit',
    }[payload.action],
  );
  // 只预览第一个目标，首项为空时仍可提交其余目标。确认与预览共用当次选择。
  const source = useMemo(() => ({ library: false, audio: payload.scope.locale }), [payload.scope.locale]);
  const names = useExportNames(source);
  const [saved] = useState(() => (audio ? exportChoice.get() : 'ask'));
  const [remember, setRemember] = useState(false);
  const [manual, setManual] = useState(false);
  const ask = audio?.kind === 'different' && saved === 'ask';
  const shared = audio?.kind === 'shared' && saved !== 'include';
  const uncertain = audio?.kind === 'unknown';
  const uniqueOnly = !audio
    ? payload.unique_only
    : uncertain
      ? manual
      : audio.kind === 'different' && saved === 'unique';
  const exporting = useMemo(
    () => ('format' in payload ? { ...payload, ...names.options, unique_only: uniqueOnly } : undefined),
    [payload, names.options, uniqueOnly],
  );
  const { files, error } = useExportPreview(exporting);
  const checking = has('exportPreview') && !!exporting && !files;
  const isExport = 'format' in payload;
  const filter = payload.filter;
  const lobby = filter === 'category';
  const empty =
    audio?.kind === 'empty' || (!!audio && payload.targets.length === 1 && !error && files?.length === 0);
  const disabled = busy || checking || empty;
  const count = (n?: number) =>
    n == null ? '' : t('（' + formatNumber(n) + ' 条）', ' (' + formatNumber(n) + ' sounds)');
  return (
    <Dialog
      title={title}
      dismiss={dismiss}
      apply={(value) => {
        if (disabled) return;
        if (ask && exporting && (value === 'include' || value === 'unique'))
          submit({ ...exporting, unique_only: value === 'unique' }, remember ? value : undefined);
        else if (!ask && value === 'apply') submit(exporting ?? payload);
      }}
      footer={
        <>
          {ask && !empty ? (
            <>
              <button value="unique" data-submit-task="" className="btn btn-primary" disabled={disabled}>
                {t('仅导出独有音频', 'Export unique audio only') + count(audio.unique)}
              </button>
              <button value="include" data-submit-task="" className="btn btn-sec" disabled={disabled}>
                {t('包含共用音频', 'Include shared audio') + count(audio.total)}
              </button>
            </>
          ) : (
            <>
              {shared || empty ? (
                <button value="cancel" className="btn btn-sec">
                  {t('取消', 'Cancel')}
                </button>
              ) : (
                <b>{t('共 ', '') + targetCount(range.selected.length)}</b>
              )}
              <button value="apply" data-submit-task="" className="btn btn-primary" disabled={disabled}>
                {shared ? t('导出共用音频', 'Export shared audio') : title}
              </button>
            </>
          )}
        </>
      }
    >
      <div>
        <b>{versionLabel(label)}</b>
      </div>
      {payload.action !== 'audit' && (
        <>
          <div>
            {t('音频内容', 'Audio')} ·{' '}
            {lobby
              ? t('仅英雄选人阶段的', 'Lobby only · ') + lobbyLabel('all')
              : filterLabels()[filter] + (payload.lobby ? t(' · 含', ' · Includes ') + lobbyLabel(filter) : '')}
          </div>
          {uncertain && (
            <label className="batch-option">
              <input type="checkbox" checked={manual} onChange={(e) => setManual(e.currentTarget.checked)} />
              {t('仅本次筛除共用音频（可能无结果）', 'Exclude shared audio this time (may be empty)')}
            </label>
          )}
          {uncertain && (
            <div className="batch-hint">
              {t(
                '共用范围尚未核实，本次请手动选择。',
                'Sharing is unverified. Choose the scope manually for this batch.',
              )}
            </div>
          )}
          {empty ? (
            <div role="status">{t('当前范围没有匹配的音频。', 'No audio matches this selection.')}</div>
          ) : shared ? (
            <div role="status">
              {t(
                '所选音频全部共用，仅独有将没有结果。此次导出不会更改偏好。',
                'All audio is shared. Unique only would export nothing. This exception won’t change your preference.',
              )}
            </div>
          ) : (
            has('sharing') &&
            range.hasHero && (
              <>
                {audio && !ask && !uncertain && audio.kind !== 'same' && (
                  <strong>
                    {uniqueOnly
                      ? t('仅导出独有音频', 'Unique audio only')
                      : t('包含共用音频', 'Include shared audio')}
                    {count(uniqueOnly ? audio.unique : audio.total)}
                  </strong>
                )}
                <div className="batch-hint">
                  {scopeHint(ask || (exporting?.unique_only ?? payload.unique_only), lobby, range.includesMap)}
                </div>
                {ask && (
                  <label className="batch-option">
                    <input
                      id="remember-batch"
                      type="checkbox"
                      checked={remember}
                      onChange={(e) => setRemember(e.currentTarget.checked)}
                    />
                    {t('记住我的选择，下次不再询问', 'Remember my choice and don’t ask again')}
                  </label>
                )}
              </>
            )
          )}
        </>
      )}
      {classicWarning && range.hasHero && <div className="batch-error">{classicWarning()}</div>}
      {range.failures
        .filter((f) => f.checked)
        .map((f) => (
          <div key={f.id} className="batch-error">
            {f.id} {t('音乐读取失败，本次不处理', 'was skipped because its music could not be read')} · {f.error()}
          </div>
        ))}
      {isExport && (
        <>
          <ExportNames
            names={names}
            source={source}
            organized={payload.organized}
            fallback={files?.some((file) => file.name_fallback)}
          />
          {ask && (
            <div className="batch-hint">
              {t(
                '路径示例按包含共用音频显示。音频条数不含格式或事件副本。',
                'Example path includes shared audio. Counts exclude format and event copies.',
              )}
            </div>
          )}
          <ExportPaths root={payload.output} files={files} error={error} batch />
        </>
      )}
      <div className="batch-targets">
        {payload.targets.length !== range.selected.length && (
          <div className="batch-hint">
            {t(`共 ${payload.targets.length} 个目标`, `${payload.targets.length} targets`)}
          </div>
        )}
        {range.selected.map((item) => (
          <TargetSummary key={item.group[0].id} item={item} lobby={lobby} />
        ))}
      </div>
      {isExport && (
        <>
          <div>
            {formats[payload.format]}
            {payload.format !== 'wem' && ' · ' + samples[payload.sample_format]}
            {payload.group_type && t(' · 按类型', ' · By type')}
            {payload.group_event && t(' · 按事件', ' · By event')}
            {!payload.separate && (
              <div className="batch-hint">
                {t('本次所选范围内，相同的成品只导出一份。', 'Identical files in this batch are exported once.')}
              </div>
            )}
          </div>
          <CopyWarning options={payload} />
        </>
      )}
      {payload.action === 'audit' ? (
        <div className="batch-hint">
          {t(
            '只检查对应关系，不写入媒体库或导出文件。',
            'Checks event links without writing to the library or exporting files.',
          )}
        </div>
      ) : (
        has('library') && (
          <>
            <div>
              {isExport
                ? t('原件同时保留在媒体库', 'Originals also saved to the library')
                : batchActionLabel('archive')}
              <div className="mono">{library}</div>
            </div>
            <div className="batch-hint">
              {isExport && payload.hardlink
                ? t(
                    '原始文件与库内原件须在同一卷，共用一份数据。原地修改会影响原件。WAV 单独保存。',
                    'Hard links require the same drive as the library. In-place edits affect the original. WAV files are saved separately.',
                  )
                : isExport
                  ? t(
                      '媒体库保留原件，导出文件另占空间。',
                      'The library keeps the originals. Exports use additional space.',
                    )
                  : t(
                      '相同内容只保存一份。可离线试听，之后按需导出。',
                      'Identical files are stored once. Listen offline or export them later.',
                    )}
            </div>
          </>
        )
      )}
    </Dialog>
  );
}
