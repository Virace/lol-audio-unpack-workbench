import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import {
  displayVersion,
  gameVersion,
  identity,
  manifestKey,
  manifestLocale,
  manifestRows,
  selectedVersion,
  versionRows,
  type ManifestRow,
} from '../shared/manifests';
import { manifestDraft, inspectDraft, inspectStartup, startupDraft, type ManifestDraft } from './manifest-input';
import { backend, capabilities, context, has } from '../shared/runtime';
import { expired, opened, sameVersion, ManifestIds, type EntryProps } from './manifest-session';
import { cancelRead, readCall } from '../shared/read-progress';
import { CacheNotice, ReadFeedback } from '../shared/ReadFeedback';
import { expireManifest } from '../shared/game-source';
import { dialogSignal } from '../shared/dialog';
import { Icon } from '../shared/Icon';
import { ActionButton } from '../shared/ActionButton';
import { Expand } from '../shared/Expand';
import { Locked } from '../shared/Locked';
import { t, useLanguage } from '../shared/i18n';
import { permissionError } from '../shared/permission';
import { errorWithId } from '../shared/http';
import { useTaskBlocked } from '../tasks/ExportButton';
import { ManifestPicker, MissingLcu } from './ManifestPicker';
import { AudioLocales } from './AudioLocales';
import { ManifestHistory, rememberManifest, useManifestHistory } from './ManifestHistory';
import { Preparing, usePreparation } from './Preparation';
import { startupSource } from './recent-source';

type VersionList = { rows?: ManifestRow[]; stale?: boolean };

function useManifestRows(enabled: boolean, deferred: boolean, managed?: boolean) {
  const cdn = capabilities.riotCdn;
  const [list, setList] = useState<VersionList>(() => (enabled ? {} : { rows: cdn ? manifestRows(cdn) : [] }));
  const [request, setRequest] = useState(enabled && !deferred ? 1 : 0);
  function refresh() {
    setList({});
    setRequest((previous) => previous + 1);
  }
  useEffect(() => {
    if (!request) return;
    const controller = new AbortController();
    const ctx = context(managed ? AbortSignal.any([controller.signal, dialogSignal()]) : controller.signal);
    async function read() {
      try {
        const versions = await backend.manifestVersions!(ctx);
        if (!ctx.signal.aborted) setList({ rows: versionRows(versions), stale: versions.stale });
      } catch (error) {
        if (ctx.signal.aborted) return;
        console.warn('Riot CDN version list unavailable', error instanceof Error ? error.name : 'Unknown error');
        setList({ rows: [], stale: has('preselection') });
      }
    }
    void read();
    return () => controller.abort();
  }, [request, managed]);
  return { ...list, refresh, setList, deferred: enabled && !request && !list.rows };
}

export default function ManifestForm({
  attach,
  managed,
  source,
  existing,
  initialKey,
  storage,
  startup: initial,
  resume,
  cancelRestore,
}: EntryProps) {
  useLanguage();
  const supported = capabilities.riotCdn;
  const blocked = useTaskBlocked();
  const [startup, setStartup] = useState(initial);
  // 手动输入不查表。按版本启动使用检测返回的快照，失败后才另外读取候选供纠错。
  const versions = useManifestRows(
    !!supported?.versions && !initialKey && !existing,
    !!initial && !(initial.cdn && initial.error),
    managed,
  );
  const { rows } = versions;
  const history = useManifestHistory();
  const [draft, setDraft] = useState<ManifestDraft | undefined>(() =>
    initialKey ? manifestDraft(identity(initialKey)) : initial && !initial.cdn ? startupDraft(initial) : undefined,
  );
  // 版本表只决定未操作过的表单用哪种输入方式，不能替换已填 ID 或选中的文件。
  const manual = draft ?? (rows?.length === 0 ? { game: '', lcu: '' } : undefined);
  const [selection, setSelected] = useState<ManifestRow | undefined>(rows?.[0]);
  const selected = startup?.cdn ? selectedVersion(rows ?? [], startup.cdn) : selection;
  const [bundle, setBundle] = useState(initial?.bundle_url ?? '');
  const [error, setError] = useState(() => (initial?.error ? errorWithId(initial.error) : ''));
  const [checking, setChecking] = useState<{ signal: AbortSignal; restoreStart?: number }>();
  const busy = !!checking;
  const [preferred, setPreferred] = useState(() => initial?.locale ?? resume?.locale);
  const lastChoice = useRef<{ key: string; locale: string } | undefined>(undefined);
  const [confirm, setConfirm] = useState(resume?.mode === 'confirm');
  const [saved] = useState(startupSource);
  const [automatic, toggle] = useState(saved?.kind !== 'cdn' || saved.mode !== 'manual');
  const { prepare, view } = usePreparation();
  const [result, setResult] = useState(existing);
  const [locale, pick] = useState(existing?.locale ?? '');
  const actions = useRef<HTMLDivElement>(null);
  const active = useRef<AbortController | null>(null);
  const checkLabel = t('检测可用性', 'Check availability');
  const same = result && opened.get(manifestKey(result))?.source_ref === result.source_ref;
  const other = result && !same && sameVersion(result);
  const current = result && source?.manifest?.source_ref === result.source_ref && source.locale === locale;
  // 出错的分片地址不会回显。手动检测按当前可见的字段提交，允许用户留空使用默认地址。
  const offered = startup?.error ? undefined : startup;
  const disabled =
    !!current ||
    busy ||
    blocked ||
    !supported ||
    (result ? !locale || storage?.invalid : !offered && !manual && !selected);
  useLayoutEffect(() => {
    if (!managed && resume?.mode === 'auto') void submit(true);
    else if (offered) void submit();
    return () => {
      if (active.current) cancelRead(active.current, 'closed');
    };
  }, []);
  function reset(keepLocale = false) {
    if (active.current) cancelRead(active.current, 'selection');
    if (has('preselection') && result && locale) {
      lastChoice.current = { key: manifestKey(result), locale };
    }
    if (startup?.cdn) setSelected(selected);
    setStartup(undefined);
    setPreferred(keepLocale ? locale || preferred : undefined);
    setConfirm(false);
    setResult(undefined);
    setError('');
    setChecking(undefined);
    pick('');
  }
  function edit(draft: ManifestDraft, error = '') {
    reset(!!initial && !initial.cdn && !result);
    setDraft(draft);
    setError(error);
  }
  function restore(key: string) {
    edit(manifestDraft(identity(key)));
    setPreferred(undefined);
    setBundle('');
  }
  async function inspect(ctx: ReturnType<typeof context>) {
    const input = manual ?? (selected && manifestDraft(selected));
    if (!offered && !input) return;
    const checked = await readCall(ctx, () =>
      offered ? inspectStartup(offered, ctx) : inspectDraft(input!, bundle, ctx),
    );
    if (ctx.signal.aborted) return;
    const { versions: snapshot, stale, locale_error, ...entry } = checked;
    if (startup?.cdn && snapshot) {
      const candidates = versionRows(snapshot);
      const row = selectedVersion(candidates, startup.cdn);
      if (!row || manifestKey(row) !== manifestKey(entry))
        throw new Error(
          t('检测到的清单与所选版本不符，请重新选择。', 'The manifests differ from the selection. Choose again.'),
        );
      versions.setList({ rows: candidates, stale: snapshot.stale ?? stale });
    } else if (startup?.cdn && versions.deferred) {
      versions.setList({ rows: [{ ...entry, channel: startup.cdn === 'pbe' ? 'pbe' : 'live' }], stale });
    }
    if (!offered && !manual && selected?.lcu && gameVersion(selected.version) !== gameVersion(entry.version))
      throw new Error(
        t(
          '检测到的游戏版本与所选版本不符，请重新选择。',
          'The detected game version differs from the selection. Choose again.',
        ),
      );
    const key = manifestKey(entry);
    const previous = opened.get(key);
    // 重选文件或重新输入地址会清空表单状态。只在检测确认同一组合后恢复配音。
    const remembered = preferred ?? (saved?.kind === 'cdn' && saved.key === key ? saved.locale : undefined);
    setResult(entry);
    if (startup && locale_error) {
      pick('');
      setError(errorWithId(locale_error));
      return;
    }
    if (remembered && !entry.locales.includes(remembered)) {
      pick('');
      setError(t(`配音 ${remembered} 不可用，请重新选择。`, `Audio ${remembered} is unavailable. Choose again.`));
      return;
    }
    const last = lastChoice.current;
    const code = manifestLocale(
      entry,
      has('preselection'),
      remembered,
      last?.key === key ? last.locale : previous?.locale,
      source?.locale,
    );
    pick(code);
    if (!code) return;
    return { entry, code };
  }
  async function submit(restoring = false) {
    if (disabled) return;
    if (active.current) cancelRead(active.current, 'selection');
    const controller = (active.current = new AbortController());
    const signal = managed ? AbortSignal.any([controller.signal, dialogSignal()]) : controller.signal;
    let manifest = result;
    let code = locale;
    setError('');
    const restoreStart = restoring ? performance.now() : undefined;
    setChecking({ signal, restoreStart });
    try {
      if (!manifest) {
        const checked = await inspect(context(signal, 'inspectManifest'));
        if (!restoring || !checked || signal.aborted) return;
        manifest = checked.entry;
        code = checked.code;
      }
      const next = await prepare(
        {
          input: { kind: 'cdn', source_ref: manifest.source_ref, locale: code },
          manifest,
          storage,
          signal,
          attach,
          active: !!source,
        },
        restoreStart,
      );
      if (next?.manifest) rememberManifest(next.manifest, automatic);
      else if (!next && restoring && !signal.aborted) cancelRestore?.();
    } catch (reason) {
      if (!signal.aborted) {
        if (startup?.cdn && versions.deferred) versions.refresh();
        if (manifest && expired(reason)) {
          if (manifest === existing) {
            setDraft(manifestDraft(manifest));
            setConfirm(!manifest.fromDefaultIds);
          }
          expireManifest(manifest);
          setResult(undefined);
          setPreferred(code);
        }
        setError((startup?.cdn ? startup.cdn + ' · ' : '') + permissionError(reason));
      }
    } finally {
      if (active.current === controller) {
        active.current = null;
        setChecking(undefined);
      }
    }
  }
  function cancelCheck() {
    if (active.current) cancelRead(active.current, 'user');
    if (startup?.cdn && versions.deferred) versions.refresh();
    setChecking(undefined);
    if (checking?.restoreStart !== undefined) cancelRestore?.();
  }
  if (view) return view;
  // 自动恢复从核对 ID 开始共用一个等待页，拿到新回执后再显示版本。
  if (checking?.restoreStart !== undefined)
    return (
      <Preparing
        state={{
          stage: 'open',
          start: checking.restoreStart,
          signal: checking.signal,
          locale: preferred,
          restoring: true,
          canCancel: true,
          cancel: cancelCheck,
        }}
      />
    );
  return (
    <form
      className="editor manifest"
      noValidate
      autoComplete="off"
      onSubmit={(event) => {
        event.preventDefault();
        void submit();
      }}
    >
      {existing && result === existing ? (
        <div>
          <div className="entry-option">
            <Icon name="cdn" />
            <ManifestIds entry={result} />
          </div>
          {!result.lcu && <MissingLcu paired={!!supported?.pairs} />}
        </div>
      ) : (
        <>
          {confirm && (
            <p className="warning" role="status">
              {t(
                '上次使用了本地清单或自定义地址。请重新选择文件或填写地址。直接检测将按 ID 使用 Riot 默认地址。',
                'You used a file or a custom URL last time. Choose the file or enter the URL again. Checking the IDs alone uses the default Riot URL.',
              )}
            </p>
          )}
          <ManifestPicker
            rows={rows ?? []}
            loading={rows === undefined}
            loadVersions={versions.deferred && !!manual}
            selected={selected}
            manual={manual}
            paired={!supported || !!supported.pairs}
            supported={!!supported}
            edit={edit}
            select={(row) => {
              if (!manual && row === selected) return;
              if (versions.deferred) versions.refresh();
              reset();
              setSelected(row);
              setDraft(undefined);
            }}
          />
          {versions.stale && (
            <p role="status" className="warning">
              {rows?.length
                ? t(
                    '刷新失败，当前只列出缓存的正式服版本。',
                    'Refresh failed. Only cached live versions are shown.',
                  )
                : t(
                    '版本列表暂不可用，可手动输入清单。',
                    'The version list is unavailable. Enter manifests manually.',
                  )}{' '}
              <button
                className="text-button"
                type="button"
                disabled={busy}
                onClick={() => {
                  if (!manual) {
                    reset();
                    setSelected(undefined);
                  }
                  versions.refresh();
                }}
              >
                {t('刷新', 'Refresh')}
              </button>
            </p>
          )}
          <div>
            <div className="label">
              <label htmlFor="bundle">Bundle URL</label>
              <small>{t('选填', 'Optional')}</small>
            </div>
            <input
              id="bundle"
              className="field code"
              inputMode="url"
              value={bundle}
              spellCheck={false}
              placeholder={t('留空使用 Riot 默认地址', 'Leave blank for the default Riot URL')}
              onChange={(e) => {
                if (startup?.cdn && versions.deferred) versions.refresh();
                reset(!!initial);
                setBundle(e.target.value);
              }}
            />
          </div>
        </>
      )}
      <div className="manifest-actions" ref={actions}>
        <Expand
          open={!!result || !!error || !supported}
          onOpened={() => {
            if (!result || active.current?.signal.aborted) return;
            actions.current?.scrollIntoView({
              block: 'nearest',
              behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth',
            });
          }}
        >
          <div role="status" className="feedback">
            <CacheNotice />
            {!supported && (
              <small>
                {t(
                  '当前后端尚不支持 Riot CDN，无法检测或加载清单。',
                  'This backend cannot check or open Riot CDN manifests yet.',
                )}
              </small>
            )}
            {error && (
              <p role="alert" className="error">
                {error}
              </p>
            )}
            {result && !error && (
              <div className="found">
                <Icon name="check" />
                {!manual && !existing && selected && displayVersion(selected) === displayVersion(result) ? (
                  t('清单可用', 'Manifest available')
                ) : (
                  <>
                    {t('游戏版本', 'Game version')} <strong>{displayVersion(result)}</strong>
                  </>
                )}
              </div>
            )}
            {same && !existing && !error && (
              <p>{t('这份清单已添加，无需重复添加。', 'This manifest is already available.')}</p>
            )}
            {other && (
              <p className="warning">
                {t('此版本已有另一份清单，可分别保留。', 'Another manifest has this version. Both can be kept.')}
              </p>
            )}
          </div>
          {result && (
            <div className="manifest-details">
              <AudioLocales
                locales={result.locales}
                value={locale}
                disabled={busy}
                onChange={(code) => {
                  pick(code);
                  setError('');
                }}
              />
              {has('browserPreferences') && result.fromDefaultIds && (
                <label className="remember">
                  <input
                    type="checkbox"
                    checked={automatic}
                    disabled={busy}
                    onChange={(event) => toggle(event.currentTarget.checked)}
                  />
                  {t('下次自动打开这组清单', 'Open these manifests automatically next time')}
                </label>
              )}
              {storage?.field(busy)}
              {other && (
                <button
                  className="text-button"
                  type="button"
                  disabled={busy}
                  onClick={() => {
                    restore(manifestKey(other));
                    setResult(other);
                    pick(other.locale!);
                  }}
                >
                  {t('使用已有清单', 'Use existing manifest')} <ManifestIds entry={other} />
                </button>
              )}
            </div>
          )}
        </Expand>
        {checking && !result ? (
          <div className="manifest-check">
            <span className="loading-label" role="status">
              <Icon name="spinner" size={15} />
              {preferred ? t('正在重新检测清单', 'Rechecking manifests') : t('正在检测清单', 'Checking manifests')}
            </span>
            <button className="link" type="button" onClick={cancelCheck}>
              {t('取消检测', 'Cancel check')}
            </button>
            <ReadFeedback signal={checking.signal} />
          </div>
        ) : !supported ? (
          <Locked
            className="cta"
            label={checkLabel}
            hint={t(
              '当前版本不支持检测或打开 Riot CDN 清单。',
              'This version cannot check or open Riot CDN manifests.',
            )}
          />
        ) : (
          <ActionButton
            type="submit"
            icon="forward"
            busy={busy}
            title={blocked ? t('请等待当前任务结束', 'Wait for the current task to finish') : undefined}
            className="cta"
            disabled={disabled}
          >
            {busy
              ? t('正在打开来源', 'Opening source')
              : !result
                ? checkLabel
                : current
                  ? t('当前正在使用', 'Currently in use')
                  : same
                    ? t('切换至已有来源', 'Switch to existing source')
                    : other
                      ? t('仍然添加并切换', 'Add separately and switch')
                      : managed
                        ? t('添加并切换', 'Add and switch')
                        : t('进入工作台', 'Open workbench')}
          </ActionButton>
        )}
        <Expand open={!managed && !result && !!history.ids.length}>
          <div inert={busy}>
            <ManifestHistory {...history} choose={restore} />
          </div>
        </Expand>
      </div>
    </form>
  );
}
