import { useLayoutEffect, useRef, useState, type FormEvent } from 'react';
import { displayVersion, gameVersion, manifestKey, manifestRows } from '../shared/manifests';
import { draftFromKey, inspectDraft, type ManifestDraft } from './manifest-input';
import { capabilities, context } from '../shared/runtime';
import { expired, opened, sameVersion, ManifestIds, withManifest, type EntryProps } from './manifest-session';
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
import { versionKey, type VersionRow } from './version-table';
import { AudioLocales } from './AudioLocales';
import { ManifestHistory, rememberManifest, useManifestHistory } from './ManifestHistory';
import { openSource } from './open-source';

// 未声明 CDN 时仅供预览，不用随包样本补配后端的单 GAME 记录。
const bundled = [
  {
    version: '16.24.8469498',
    manifest_id: '71598DE0893FA296',
    lcu: { version: '16.24.848.5056', manifest_id: '02E01938AE89B069' },
  },
];
export default function ManifestForm({ attach, managed, source, existing, initialKey, storage }: EntryProps) {
  useLanguage();
  const supported = capabilities.riotCdn;
  const blocked = useTaskBlocked();
  const rows = supported ? manifestRows(supported) : bundled;
  const history = useManifestHistory();
  const [manual, setManual] = useState<ManifestDraft | undefined>(() =>
    initialKey ? draftFromKey(initialKey) : rows.length ? undefined : { game: '', lcu: '' },
  );
  const [selected, setSelected] = useState<VersionRow | undefined>(() => rows[0]);
  const [bundle, setBundle] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState(existing);
  const [locale, pick] = useState(existing?.locale ?? '');
  const actions = useRef<HTMLDivElement>(null);
  const active = useRef<AbortController | null>(null);
  useLayoutEffect(() => () => active.current?.abort(), []);
  const checkLabel = t('检测可用性', 'Check availability');
  const same = result && opened.get(manifestKey(result))?.source_ref === result.source_ref;
  const other = result && !same && sameVersion(result);
  const current = result && source?.manifest?.source_ref === result.source_ref && source.locale === locale;
  const disabled =
    !!current || busy || blocked || !supported || (result ? storage?.invalid : !manual && !selected);
  function reset() {
    active.current?.abort();
    setResult(undefined);
    setError('');
    setBusy(false);
    pick('');
  }
  function edit(draft: ManifestDraft, error = '') {
    reset();
    setManual(draft);
    setError(error);
  }
  function restore(key: string) {
    edit(draftFromKey(key));
    setBundle('');
  }
  async function inspect(ctx: ReturnType<typeof context>) {
    const input = manual ?? (selected && draftFromKey(manifestKey(selected)));
    if (!input) return;
    const entry = await inspectDraft(input, bundle, ctx);
    if (ctx.signal.aborted) return;
    if (!manual && selected?.lcu && gameVersion(selected.version) !== gameVersion(entry.version))
      throw new Error(
        t(
          '检测到的游戏版本与所选版本不符，请重新选择。',
          'The detected game version differs from the selection. Choose again.',
        ),
      );
    const previous = opened.get(manifestKey(entry));
    setResult(entry);
    const preferred = [previous?.locale, source?.locale, 'zh_CN', entry.locale];
    pick(preferred.find((code) => code && entry.locales.includes(code)) ?? entry.locales[0]);
  }
  async function submit(e: FormEvent) {
    e.preventDefault();
    if (disabled) return;
    active.current?.abort();
    const controller = (active.current = new AbortController());
    const signal = managed ? AbortSignal.any([controller.signal, dialogSignal()]) : controller.signal;
    const ctx = context(signal);
    setError('');
    setBusy(true);
    try {
      if (!result) return await inspect(ctx);
      const next = await openSource({ kind: 'cdn', source_ref: result.source_ref, locale }, ctx);
      if (ctx.signal.aborted) return;
      // 首次使用本机清单时，只有来源和存储位置均已确认，才挂载并记入本次会话。
      if (storage) await storage.save(signal);
      if (ctx.signal.aborted) return;
      rememberManifest(manifestKey(result));
      attach(withManifest(next, result));
    } catch (reason) {
      if (!ctx.signal.aborted) {
        if (result && expired(reason)) {
          if (result === existing) setManual(draftFromKey(manifestKey(result)));
          expireManifest(result);
          setResult(undefined);
        }
        setError(permissionError(reason));
      }
    } finally {
      if (!ctx.signal.aborted) setBusy(false);
    }
  }
  return (
    <form className="editor manifest" noValidate autoComplete="off" onSubmit={submit}>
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
          <ManifestPicker
            rows={rows}
            selected={selected}
            managed={managed}
            manual={manual}
            paired={!supported || !!supported.pairs}
            supported={!!supported}
            edit={edit}
            select={(row) => {
              if (!manual && row && selected && versionKey(row) === versionKey(selected)) return;
              reset();
              setSelected(row);
              setManual(undefined);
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
              <AudioLocales locales={result.locales} value={locale} disabled={busy} onChange={pick} />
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
        {!supported ? (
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
              ? result
                ? t('正在打开…', 'Opening…')
                : t('检测中…', 'Checking…')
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
          <ManifestHistory {...history} choose={restore} />
        </Expand>
      </div>
    </form>
  );
}
