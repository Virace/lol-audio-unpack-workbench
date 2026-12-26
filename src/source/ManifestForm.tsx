import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import {
  displayVersion,
  gameVersion,
  identity,
  manifestKey,
  manifestRows,
  versionRows,
  type ManifestRow,
} from '../shared/manifests';
import { manifestDraft, inspectDraft, type ManifestDraft } from './manifest-input';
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
import { useTaskBlocked } from '../tasks/ExportButton';
import { ManifestPicker, MissingLcu } from './ManifestPicker';
import { AudioLocales } from './AudioLocales';
import { ManifestHistory, rememberManifest, useManifestHistory } from './ManifestHistory';
import { Preparing, usePreparation } from './Preparation';
import { startupSource } from './recent-source';

function useManifestRows(load: boolean, managed?: boolean) {
  const cdn = capabilities.riotCdn;
  const [rows, setRows] = useState(() => (load ? undefined : cdn ? manifestRows(cdn) : []));
  useEffect(() => {
    if (!load) return;
    const controller = new AbortController();
    const ctx = context(managed ? AbortSignal.any([controller.signal, dialogSignal()]) : controller.signal);
    async function read() {
      try {
        const versions = await backend.manifestVersions!(ctx);
        if (!ctx.signal.aborted) setRows(versionRows(versions));
      } catch (error) {
        if (ctx.signal.aborted) return;
        console.warn('Riot CDN version list unavailable', error instanceof Error ? error.name : 'Unknown error');
        setRows([]);
      }
    }
    void read();
    return () => controller.abort();
  }, [load, managed]);
  return rows;
}

export default function ManifestForm({
  attach,
  managed,
  source,
  existing,
  initialKey,
  storage,
  resume,
  cancelRestore,
}: EntryProps) {
  useLanguage();
  const supported = capabilities.riotCdn;
  const blocked = useTaskBlocked();
  const rows = useManifestRows(!!supported?.versions && !initialKey && !existing, managed);
  const history = useManifestHistory();
  const [draft, setDraft] = useState<ManifestDraft | undefined>(() =>
    initialKey ? manifestDraft(identity(initialKey)) : undefined,
  );
  // 版本表只决定未操作过的表单用哪种输入方式，不能替换已填 ID 或选中的文件。
  const manual = draft ?? (rows?.length === 0 ? { game: '', lcu: '' } : undefined);
  const [selected, setSelected] = useState<ManifestRow | undefined>(rows?.[0]);
  const [bundle, setBundle] = useState('');
  const [error, setError] = useState('');
  const [checking, setChecking] = useState<{ signal: AbortSignal; restoreStart?: number }>();
  const busy = !!checking;
  const [preferred, setPreferred] = useState(() => resume?.locale);
  const [confirm, setConfirm] = useState(resume?.mode === 'confirm');
  const [saved] = useState(startupSource);
  const [automatic, toggle] = useState(saved?.kind !== 'cdn' || saved.mode !== 'manual');
  const { prepare, view } = usePreparation();
  const [result, setResult] = useState(existing);
  const [locale, pick] = useState(existing?.locale ?? '');
  const actions = useRef<HTMLDivElement>(null);
  const active = useRef<AbortController | null>(null);
  useLayoutEffect(() => {
    if (!managed && resume?.mode === 'auto') void submit(true);
    return () => {
      if (active.current) cancelRead(active.current, 'closed');
    };
  }, []);
  const checkLabel = t('检测可用性', 'Check availability');
  const same = result && opened.get(manifestKey(result))?.source_ref === result.source_ref;
  const other = result && !same && sameVersion(result);
  const current = result && source?.manifest?.source_ref === result.source_ref && source.locale === locale;
  const disabled =
    !!current || busy || blocked || !supported || (result ? !locale || storage?.invalid : !manual && !selected);
  function reset() {
    if (active.current) cancelRead(active.current, 'selection');
    setPreferred(undefined);
    setConfirm(false);
    setResult(undefined);
    setError('');
    setChecking(undefined);
    pick('');
  }
  function edit(draft: ManifestDraft, error = '') {
    reset();
    setDraft(draft);
    setError(error);
  }
  function restore(key: string) {
    edit(manifestDraft(identity(key)));
    setBundle('');
  }
  async function inspect(ctx: ReturnType<typeof context>) {
    const input = manual ?? (selected && manifestDraft(selected));
    if (!input) return;
    const entry = await readCall(ctx, () => inspectDraft(input, bundle, ctx));
    if (ctx.signal.aborted) return;
    if (!manual && selected?.lcu && gameVersion(selected.version) !== gameVersion(entry.version))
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
    if (remembered && !entry.locales.includes(remembered)) {
      pick('');
      setError(
        t(
          `上次的配音 ${remembered} 已不可用，请重新选择。`,
          `Audio ${remembered} is no longer available. Choose again.`,
        ),
      );
      return;
    }
    const choices = [remembered, previous?.locale, source?.locale, 'zh_CN', entry.locale];
    const code = choices.find((code) => code && entry.locales.includes(code)) ?? entry.locales[0];
    pick(code);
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
        if (manifest && expired(reason)) {
          if (manifest === existing) {
            setDraft(manifestDraft(manifest));
            setConfirm(!manifest.fromDefaultIds);
          }
          expireManifest(manifest);
          setResult(undefined);
          setPreferred(code);
        }
        setError(permissionError(reason));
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
            selected={selected}
            manual={manual}
            paired={!supported || !!supported.pairs}
            supported={!!supported}
            edit={edit}
            select={(row) => {
              if (!manual && row === selected) return;
              reset();
              setSelected(row);
              setDraft(undefined);
            }}
          />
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
                reset();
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
            <div>
              <span role="status">
                <Icon name="spinner" size={15} />
                {preferred
                  ? t('正在重新检测清单', 'Rechecking manifests')
                  : t('正在检测清单', 'Checking manifests')}
              </span>
              <ReadFeedback signal={checking.signal} />
            </div>
            <button className="link" type="button" onClick={cancelCheck}>
              {t('取消检测', 'Cancel check')}
            </button>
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
              ? t('正在打开…', 'Opening…')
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
