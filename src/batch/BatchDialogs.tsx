import { Segments } from '../shared/Segments';
import { Icon } from '../shared/Icon';
import { PathField } from '../shared/dialog';
import { cleanPath } from '../shared/paths';
import { errorText } from '../shared/http';
import { has } from '../shared/runtime';
import type { ClassicWarning } from '../shared/classic-champions';
import type { ClassicSelection } from './use-classic-selection';
import { LanguagePicker } from '../shared/LanguagePicker';
import { formatNumber, t } from '../shared/i18n';
import { rosterName } from '../shared/roster';
import { useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { CopyWarning } from '../tasks/TaskWarnings';
import { formats, batchSamples as samples } from '../delivery/formats';
import { HardlinkHint, linkExplanation } from '../delivery/Hardlinks';
import { useExportPreview } from '../delivery/preview';
import { ExportNames, useExportNames } from '../delivery/ExportNames';
import { ExportPaths } from '../delivery/ExportPaths';
import { versionLabel } from '../settings/preferences';
import {
  targetMode,
  type BatchPayload,
  type BatchState,
  type Entry,
  type ObjectRange,
  type Patch,
} from './batch-model';
import type { StartTask } from '../tasks/submission';
import { batchActionLabel, modeText, targetCount } from '../tasks/task-view';
import { filterLabels, lobbyLabel, scopeHint } from './batch-labels';
import type { BatchRange } from './batch-range';
import type { AudioRange } from './audio-range';
import { exportChoice, lobbyChoice, type RememberBatch } from '../settings/operation-choices';

type DialogProps = {
  title: string;
  children: ReactNode;
  footer: ReactNode;
  apply: (value: string, signal: AbortSignal) => Promise<boolean> | void;
  dismiss: () => void;
};

function Dialog({ title, children, footer, apply, dismiss }: DialogProps) {
  const ref = useRef<HTMLDialogElement>(null);
  const [controller] = useState(() => new AbortController());
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<unknown>();
  useLayoutEffect(() => {
    const dialog = ref.current!;
    dialog.showModal();
    dialog.querySelector('textarea')?.focus();
    return () => controller.abort();
  }, [controller]);
  function close() {
    const dialog = ref.current!;
    controller.abort();
    Promise.allSettled(dialog.getAnimations().map((animation) => animation.finished)).then(dismiss);
  }
  return (
    <dialog
      className="batch-skins"
      ref={ref}
      onClose={close}
      onCancel={() => controller.abort()}
      aria-label={title}
    >
      <form
        method="dialog"
        inert={pending}
        onSubmit={async (event) => {
          const value = event.nativeEvent.submitter?.getAttribute('value');
          if (!value || !['apply', 'unique', 'include'].includes(value)) return;
          event.preventDefault();
          if (pending || controller.signal.aborted) return;
          setError(undefined);
          setPending(true);
          try {
            const done = await apply(value, controller.signal);
            if (done !== false) ref.current?.close();
          } catch (cause) {
            if (!controller.signal.aborted) setError(cause);
          } finally {
            setPending(false);
          }
        }}
      >
        <div className="modal-hd">
          <b>{title}</b>
          <LanguagePicker id="batch-language" />
          <button value="cancel" formNoValidate className="btn btn-ghost btn-sm" aria-label={t('关闭', 'Close')}>
            <Icon name="close" />
          </button>
        </div>
        <div className="modal-body">{children}</div>
        {error != null && (
          <div className="batch-error" role="alert">
            {errorText(error)}
          </div>
        )}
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
  submit: (
    payload: BatchPayload,
    remember: RememberBatch,
    signal: AbortSignal,
    onCopy: () => void,
  ) => ReturnType<StartTask>;
  patch: Patch;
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
  patch,
  dismiss,
}: ConfirmProps) {
  const [path, setPath] = useState<string>();
  const [copy, setCopy] = useState(false);
  const title = t(
    '确认' + batchActionLabel(payload.action),
    {
      export: 'Confirm export',
      archive: 'Confirm save to library',
    }[payload.action],
  );
  // 只预览第一个目标，首项为空时仍可提交其余目标。确认与预览共用当次选择。
  const source = useMemo(() => ({ library: false, audio: payload.scope.locale }), [payload.scope.locale]);
  const names = useExportNames(source);
  const isExport = payload.action === 'export';
  const output = isExport ? (path === undefined ? payload.output : cleanPath(path)) : '';
  const filter = payload.filter;
  const lobby = filter === 'category';
  const [saved] = useState(() => (audio ? exportChoice.get() : 'ask'));
  const [savedLobby] = useState(() => (payload.lobby && !lobby ? lobbyChoice.get() : 'ask'));
  const [remember, setRemember] = useState(false);
  const [manual, setManual] = useState(false);
  const [tryShared, setTryShared] = useState(false);
  const [include, setInclude] = useState(savedLobby !== 'exclude');
  const withLobby = payload.lobby && (lobby || include);
  const askLobby = payload.lobby && !lobby && savedLobby === 'ask';
  const uncertain = audio?.kind === 'unknown';
  const allShared = audio?.kind === 'shared';
  const comparable = audio?.kind === 'different' || (allShared && withLobby);
  const ask = comparable && saved === 'ask';
  const uniqueOnly = uncertain ? manual : comparable && saved === 'unique' && !tryShared;
  const request = useMemo(
    () => ({ ...payload, ...('format' in payload && names.options), lobby: withLobby, unique_only: uniqueOnly }),
    [payload, names.options, withLobby, uniqueOnly],
  );
  const { files, error } = useExportPreview(request.action === 'export' ? request : undefined);
  const checking = has('exportPreview') && isExport && !files;
  // 首个目标的路径不能代表其余目标。仅在单目标且预览成功时用空结果保护提交。
  const noFiles = payload.targets.length === 1 && !error && files?.length === 0;
  const exception = (allShared && !withLobby && saved !== 'include') || tryShared;
  const empty = (audio?.kind === 'empty' && !withLobby) || noFiles;
  const disabled = busy || checking || empty || (isExport && !output);
  const lobbyAlone = withLobby && (audio?.kind === 'empty' || (allShared && (ask || uniqueOnly)));
  const uniqueLabel = lobbyAlone
    ? isExport
      ? t('仅导出大厅音频', 'Export lobby only')
      : t('仅保存大厅音频', 'Save lobby only')
    : isExport
      ? t('仅导出独有音频', 'Export unique audio only')
      : t('仅保存独有音频', 'Save unique audio only');
  const includeLabel = t('包含共用音频', 'Include shared audio');
  const count = (n?: number) =>
    n == null ? '' : t('（' + formatNumber(n) + ' 条）', ' (' + formatNumber(n) + ' sounds)');
  return (
    <Dialog
      title={title}
      dismiss={() => {
        if (copy) patch({ hardlink: false });
        dismiss();
      }}
      apply={async (value, signal) => {
        if (disabled) return false;
        if (ask ? value !== 'include' && value !== 'unique' : value !== 'apply') return false;
        const choice: RememberBatch = {};
        if (remember && ask && (value === 'unique' || value === 'include')) choice.audio = value;
        if (remember && askLobby) choice.lobby = include ? 'include' : 'exclude';
        const result = await submit(
          {
            ...request,
            ...(path !== undefined && { output, save_as: true }),
            ...(copy && { hardlink: false }),
            unique_only: ask ? value === 'unique' : uniqueOnly && !exception,
          },
          choice,
          signal,
          () => setCopy(true),
        );
        if (result === 'change' && isExport) {
          setPath(output);
          requestAnimationFrame(() => document.getElementById('batch-change-output')?.focus());
        }
        return result === 'started';
      }}
      footer={
        <>
          {ask && !empty ? (
            <>
              <button value="unique" data-submit-task="" className="btn btn-primary" disabled={disabled}>
                {uniqueLabel + (withLobby ? '' : count(audio.unique))}
              </button>
              <button value="include" data-submit-task="" className="btn btn-sec" disabled={disabled}>
                {includeLabel + (withLobby ? '' : count(audio.total))}
              </button>
            </>
          ) : (
            <>
              {exception || empty ? (
                <button value="cancel" className="btn btn-sec">
                  {t('取消', 'Cancel')}
                </button>
              ) : (
                <b>{t('共 ', '') + targetCount(range.selected.length)}</b>
              )}
              <button value="apply" data-submit-task="" className="btn btn-primary" disabled={disabled}>
                {exception
                  ? isExport
                    ? t('本次导出共用音频', 'Export shared audio this time')
                    : t('本次保存共用音频', 'Save shared audio this time')
                  : lobbyAlone
                    ? uniqueLabel
                    : isExport
                      ? title
                      : batchActionLabel('archive')}
              </button>
            </>
          )}
        </>
      }
    >
      <div>
        <b>{versionLabel(label)}</b>
      </div>
      <div>
        {t('音频内容', 'Audio')} ·{' '}
        {lobby ? t('仅大厅 · ', 'Lobby only · ') + lobbyLabel('all') : filterLabels()[filter]}
      </div>
      {payload.lobby && !lobby && (
        <div>
          <div className="line wrap">
            <b>{t('大厅音频', 'Lobby audio')}</b>
            {askLobby ? (
              <div id="batch-lobby" className="seg" role="group" aria-label={t('大厅音频', 'Lobby audio')}>
                <Segments
                  options={
                    [
                      ['include', t('包含', 'Include')],
                      ['exclude', t('排除', 'Exclude')],
                    ] as const
                  }
                  value={include ? 'include' : 'exclude'}
                  onChange={(next) => {
                    setInclude(next === 'include');
                    setTryShared(false);
                  }}
                />
              </div>
            ) : withLobby ? (
              t('包含', 'Included')
            ) : (
              t('排除', 'Excluded')
            )}
          </div>
          {withLobby && <div className="batch-hint">{lobbyLabel(filter)}</div>}
        </div>
      )}
      {uncertain && (
        <>
          <div className="batch-hint">
            {t(
              '共用范围尚未核实，本次请手动选择。',
              'Sharing is unverified. Choose the scope manually for this batch.',
            )}
          </div>
          <label className="batch-option">
            <input type="checkbox" checked={manual} onChange={(e) => setManual(e.currentTarget.checked)} />
            {t('仅本次筛除共用音频（可能无结果）', 'Exclude shared audio this time (may be empty)')}
          </label>
        </>
      )}
      {empty ? (
        <div role="status">
          {t('当前范围没有匹配的音频。', 'No audio matches this selection.')}
          {noFiles && uniqueOnly && !uncertain && (
            <button
              id="try-shared"
              type="button"
              className="btn btn-sec btn-xs"
              onClick={() => setTryShared(true)}
            >
              {t('本次改为包含共用音频', 'Try including shared audio this time')}
            </button>
          )}
        </div>
      ) : exception ? (
        <div role="status">
          {t(
            '仅独有将没有结果。可返回或仅本次包含共用音频，不改变共用偏好。',
            'Unique only would give no results. Go back or include shared audio this time without changing your preference.',
          )}
        </div>
      ) : (
        <>
          {lobbyAlone && (
            <div role="status">
              {ask
                ? t(
                    '局内音频全部共用。仅独有时只处理匹配的大厅音频。',
                    'All in-game audio is shared. Unique only keeps matching lobby sounds.',
                  )
                : t('仅处理匹配的大厅音频。', 'Only matching lobby sounds will be processed.')}
            </div>
          )}
          {audio && !ask && !uncertain && audio.kind !== 'same' && !lobbyAlone && (
            <strong>
              {uniqueOnly ? uniqueLabel : includeLabel}
              {!withLobby && count(uniqueOnly ? audio.unique : audio.total)}
            </strong>
          )}
          {audio && (comparable || uncertain) && (
            <div className="batch-hint">{scopeHint(ask || uniqueOnly, range.includesMap, withLobby)}</div>
          )}
        </>
      )}
      {!empty && (ask || askLobby) && (
        <label className="batch-option">
          <input
            id="remember-batch"
            type="checkbox"
            checked={remember}
            onChange={(e) => setRemember(e.currentTarget.checked)}
          />
          {ask && askLobby
            ? t('记住大厅和共用音频的选择', 'Remember my lobby and shared audio choices')
            : askLobby
              ? t('记住大厅音频的选择', 'Remember my lobby choice')
              : t('记住共用音频的选择', 'Remember my shared audio choice')}
        </label>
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
          {path !== undefined && (
            <>
              <PathField
                id="batch-change-output"
                label={t('本次另存到', 'Save this batch to')}
                value={path}
                onChange={setPath}
                required
              />
              <HardlinkHint output={output} />
            </>
          )}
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
          <ExportPaths root={output} files={files} error={error} batch />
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
            {payload.sample_format && ' · ' + samples[payload.sample_format]}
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
      {has('library') && (
        <>
          <div>
            {isExport
              ? t('原件同时保留在媒体库', 'Originals also saved to the library')
              : batchActionLabel('archive')}
            <div className="mono">{library}</div>
          </div>
          <div className="batch-hint">
            {isExport && payload.hardlink && !copy ? (
              <>
                <strong>{t('原件使用硬链接。', 'Hard-linked originals. ')}</strong>
                {linkExplanation()}
              </>
            ) : isExport ? (
              payload.format === 'wav' ? (
                t('WAV 独立保存。', 'WAV files are saved separately.')
              ) : (
                t(
                  '原始文件按独立副本导出，额外占用磁盘空间。',
                  'Originals are exported as independent copies and use extra space.',
                )
              )
            ) : (
              t(
                '相同内容只保存一份。已有原件直接复用，完成后查看新增数量。',
                'Existing originals are reused. See how many were added when saving finishes.',
              )
            )}
          </div>
        </>
      )}
    </Dialog>
  );
}
