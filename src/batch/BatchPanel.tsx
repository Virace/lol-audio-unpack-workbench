import { errorText, useOnline } from '../shared/http';
import { has } from '../shared/runtime';
import { t, useLanguage, useTextRevision } from '../shared/i18n';
import { sourceLabel } from '../shared/track-labels';
import { Segments } from '../shared/Segments';
import { Icon } from '../shared/Icon';
import { useCallback, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { BatchTargets } from './BatchTargets';
import { BatchDelivery } from './BatchDelivery';
import { audioRange } from './audio-range';
import { exportChoice, lobbyChoice, type RememberBatch } from '../settings/operation-choices';
import { ConfirmTask, PasteTargets, type Confirmation } from './BatchDialogs';
import { TaskHistory } from '../tasks/TaskHistory';
import { TaskReceipt } from '../tasks/TaskReceipt';
import { TaskProgress } from '../tasks/TaskProgress';
import { active, batchTaskLabel } from '../tasks/task-view';
import { versionLabel } from '../settings/preferences';
import {
  buildPayload,
  defaultOutput,
  deliveryDefaults,
  onlyLobby,
  onlyMusic,
  type BatchContext,
  type BatchDraft,
  type BatchState,
  type Entry,
  type Patch,
  type Source,
} from './batch-model';
import { contentRange, groupEntries, type Music } from './batch-range';
import { chooseBatchSkins } from './batch-skins';
import { useClassicSelection } from './use-classic-selection';
import type { Task } from '../tasks/task-types';

export type BatchPage = {
  ctx: BatchContext;
  task?: Task | null;
  signal: AbortSignal;
  selection?: { source: Source; draft: BatchDraft; music: Music };
  musicRevision: number;
  history: boolean;
  showHistory: () => void;
  closeHistory: () => void;
  refreshKey: number;
};

function useDraft(draft: BatchDraft, closeHistory: () => void) {
  const [state, setState] = useState(draft.state);
  const [resetKey, setResetKey] = useState(0);
  // 由 React 持有当前表单，切出批量页时仅保留最后提交到界面的草稿。
  useLayoutEffect(() => {
    draft.state = state;
  }, [draft, state]);
  const patch: Patch = useCallback(
    (changes: Partial<BatchState>) => {
      const previous = draft.state;
      const next = { ...previous, ...changes };
      if (onlyLobby(next) && next.tab === 'map') next.tab = 'all';
      if (changes.tab != null || changes.search != null || next.filter !== previous.filter) {
        draft.scroll = 0;
        setResetKey((n) => n + 1);
      }
      if (changes.preset) closeHistory();
      setState(next);
    },
    [draft, closeHistory],
  );
  return { state, patch, resetKey };
}

function HistoryLink({ history, showHistory }: Pick<BatchPage, 'history' | 'showHistory'>) {
  useLanguage();
  if (!has('history')) return null;
  const title = t('任务记录', 'Task history');
  return (
    <button
      className="roster-item"
      id="batch-history-link"
      data-b="history"
      aria-label={title}
      aria-current={history ? 'page' : undefined}
      onClick={showHistory}
    >
      {title} <Icon name="chevronRight" />
    </button>
  );
}

function History({ ctx, history, task, closeHistory, refreshKey }: BatchPage) {
  if (!history || !has('history')) return null;
  return <TaskHistory ctx={ctx} back={closeHistory} task={task} refreshKey={refreshKey} blocked={ctx.blocked()} />;
}

function SelectionPanel({ page, selection }: { page: BatchPage; selection: NonNullable<BatchPage['selection']> }) {
  const { ctx, task, signal, history, showHistory, closeHistory, musicRevision } = page;
  const { source, draft, music } = selection;
  const sourceTitle = sourceLabel(source.label);
  const { state, patch, resetKey } = useDraft(draft, closeHistory);
  // 上一个原生窗口可能仍在退场。每次提交只挂载一次全新的确认框，避免复用已关闭的节点和偏好草稿。
  const nextDialog = useRef(0);
  const [dialog, setDialog] = useState<'paste' | (Confirmation & { instance: number }) | null>(null);
  const [retryKey, setRetryKey] = useState(0);
  const [panel, setPanel] = useState('targets');
  const lang = useLanguage();
  const revision = useTextRevision();
  const classics = useClassicSelection(source, draft, state, patch, signal);
  const { entries } = classics;
  const groups = useMemo(() => groupEntries(entries), [entries]);
  const range = useMemo(
    () => contentRange(state, groups, music, lang),
    [state, groups, music, lang, musicRevision, retryKey, revision],
  );
  const busy = ctx.blocked();
  const connected = useOnline();
  const songs = onlyMusic(state);
  const lobby = onlyLobby(state);

  useLayoutEffect(() => {
    if (songs && connected) music.check(range.requests);
    else music.stop();
  }, [songs, connected, music, range.requests]);

  const retry = useCallback(() => {
    music.retry();
    setRetryKey((k) => k + 1);
  }, [music]);
  const paste = useCallback(() => {
    closeHistory();
    setDialog('paste');
  }, [closeHistory]);
  const historyLink = useMemo(
    () => <HistoryLink history={history} showHistory={showHistory} />,
    [history, showHistory],
  );
  const report = useCallback(
    (error: unknown) => {
      if (!signal.aborted) ctx.toast(errorText(error));
    },
    [signal, ctx],
  );
  const chooseSkins = useCallback(
    (group: Entry[]) => {
      void chooseBatchSkins(source, group, draft, music, patch, signal).catch(report);
    },
    [source, draft, music, patch, signal, report],
  );

  function add(ids: Set<string>) {
    const selected = new Map(state.selected);
    for (const id of ids) if (!selected.has(id)) selected.set(id, null);
    patch({ selected, tab: 'selected', search: '', preset: '' });
  }
  function browse() {
    if (!has('picker')) return;
    ctx
      .pick('directory')
      .then((output) => {
        if (output && !signal.aborted && draft.state === state) patch({ output, saveAs: true });
      })
      .catch(report);
  }
  function reset() {
    patch(defaultOutput(ctx.settings.output));
  }
  function start() {
    if (ctx.blocked() || range.waiting || classics.pending) return;
    try {
      const payload = buildPayload(source, state, range);
      const audio =
        has('sharing') && range.hasHero && payload.filter !== 'category'
          ? audioRange(source, payload, range.selected, draft.reviews)
          : undefined;
      setDialog({
        instance: ++nextDialog.current,
        payload,
        range,
        audio,
        state,
        classicWarning: classics.warning,
      });
    } catch (error) {
      report(error);
    }
  }
  async function submit(
    payload: ReturnType<typeof buildPayload>,
    remember: RememberBatch,
    dialogSignal: AbortSignal,
    onCopy: () => void,
  ) {
    if (
      signal.aborted ||
      ctx.blocked() ||
      !dialog ||
      dialog === 'paste' ||
      dialog.state !== draft.state ||
      classics.pending
    )
      return 'cancel' as const;
    const { range } = dialog;
    const label = batchTaskLabel(
      payload.action,
      range.selected.length,
      'format' in payload ? payload.format : undefined,
    );
    const result = await ctx.start({ ...payload, label }, AbortSignal.any([signal, dialogSignal]), onCopy);
    if (result === 'started') {
      if (remember.audio) exportChoice.save(remember.audio);
      if (remember.lobby) lobbyChoice.save(remember.lobby);
      if (!signal.aborted && dialog.state === draft.state) patch(deliveryDefaults(ctx.settings));
    }
    return result;
  }
  function dismiss() {
    setDialog((current) => (current === dialog ? null : current));
  }

  const style = [history && 'show-records', lobby && 'lobby-only', songs && 'music-only']
    .filter(Boolean)
    .join(' ');
  return (
    <div className={'tri-layout batch ' + style} data-panel={history ? 'history' : panel}>
      <nav className="seg batch-navigation" aria-label={t('批量处理步骤', 'Batch sections')}>
        <Segments
          options={[
            ['scope', t('范围', 'Scope')],
            [
              'targets',
              t('对象', 'Targets') +
                (range.waiting ? ' · …' : range.selected.length ? ' · ' + range.selected.length : ''),
            ],
            ['task', t('导出', 'Export')],
            ...(has('history') ? [['history', t('记录', 'History')] as const] : []),
          ]}
          value={history ? 'history' : panel}
          onChange={(key) => {
            if (key === 'history') return showHistory();
            setPanel(key);
            if (history) closeHistory();
          }}
        />
      </nav>
      <BatchTargets
        draft={draft}
        state={state}
        range={range}
        groups={groups}
        entries={entries}
        selection={classics}
        music={music}
        patch={patch}
        resetKey={resetKey}
        historyLink={historyLink}
        retry={retry}
        paste={paste}
        chooseSkins={(group) => classics.fine(group, chooseSkins)}
      />
      <aside className="col col-right">
        <div className="right-hd">
          <b>{t('音频导出', 'Audio export')}</b>
          <span className="batch-hint" data-tip={sourceTitle}>
            {versionLabel(sourceTitle)}
          </span>
        </div>
        <div id="batch-live" className="live-task" hidden={!active(task)} data-job={task?.id}>
          <TaskProgress task={task} inspect={showHistory} cancel={ctx.cancel} />
        </div>
        <TaskReceipt batch />
        <BatchDelivery
          source={source}
          state={state}
          range={range}
          patch={patch}
          library={ctx.settings.library}
          busy={busy || classics.pending}
          browse={browse}
          reset={reset}
          start={start}
        />
      </aside>
      <History
        {...page}
        closeHistory={() => {
          setPanel('targets');
          closeHistory();
        }}
      />
      {dialog === 'paste' ? (
        <PasteTargets selection={classics} add={add} dismiss={dismiss} />
      ) : (
        dialog && (
          <ConfirmTask
            key={dialog.instance}
            {...dialog}
            label={sourceTitle}
            library={ctx.settings.library}
            busy={busy}
            submit={submit}
            patch={patch}
            dismiss={dismiss}
          />
        )
      )}
    </div>
  );
}

export function BatchPanel(page: BatchPage) {
  useLanguage();
  if (page.selection) return <SelectionPanel page={page} selection={page.selection} />;
  return (
    <div className="tri-layout batch show-records no-client">
      <aside className="col col-left">
        <div className="right-hd">
          <b>{t('批量处理', 'Batch')}</b>
        </div>
        <div className="roster-scroll">
          <button
            className="roster-item"
            data-b="client"
            disabled={page.ctx.blocked()}
            onClick={() => page.ctx.choose()}
          >
            {t('选择客户端', 'Choose game client')}
          </button>
          <HistoryLink {...page} />
        </div>
      </aside>
      <div className="resize resize-left" />
      <div className="resize resize-right" />
      <History {...page} />
    </div>
  );
}
