import { useLayoutEffect, useRef, useState, type FormEvent } from 'react';
import type { ManifestInput } from '../../contract/v1';
import { backend, capabilities, context, fromSource } from '../shared/runtime';
import { opened, sameBuild, ManifestId, type EntryProps } from './manifest-session';
import { expireManifest } from '../shared/game-source';
import { dialogSignal } from '../shared/dialog';
import { Icon } from '../shared/Icon';
import { Locked } from '../shared/Locked';
import { t, useLanguage } from '../shared/i18n';
import { permissionError } from '../shared/permission';
import { localeLabel } from '../shared/game-locales';
import { RequestFailure } from '../shared/http';
import { useTaskBlocked } from '../tasks/ExportButton';
import { ManifestMenu } from './ManifestMenu';

// 旧后端仅展示随包的 Windows GAME 索引。来源与更新方法见 contract/v1/riot-cdn.md。
const bundled = [
  { version: '16.24.8469498', manifest_id: '71598DE0893FA296' },
  { version: '16.24.8451217', manifest_id: '07080F7B5263FD9B' },
];
const validId = (id: string) => typeof id === 'string' && /^[0-9A-F]{16}$/.test(id);
const invalid = () => t('清单信息无效，请重新检测。', 'Invalid manifest information. Check it again.');
type Mode = 'list' | 'id' | 'file';
export default function ManifestForm({ attach, managed, source, existing, storage }: EntryProps) {
  useLanguage();
  const supported = capabilities.riotCdn;
  const blocked = useTaskBlocked();
  const rows = supported?.manifests ?? bundled;
  const [mode, setMode] = useState<Mode>(rows.length ? 'list' : 'id');
  const [index, setIndex] = useState(0);
  const [bundle, setBundle] = useState('');
  const [id, setId] = useState('');
  const [file, setFile] = useState<File>();
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState(existing);
  const [locale, pick] = useState(existing?.locale ?? '');
  const input = useRef<HTMLInputElement>(null);
  const upload = useRef<HTMLInputElement>(null);
  const active = useRef<AbortController | null>(null);
  useLayoutEffect(() => () => active.current?.abort(), []);
  const choices = {
    list: t('版本列表', 'Version list'),
    id: t('输入 ID', 'Enter ID'),
    file: t('选择文件', 'Choose file'),
  };
  const selected = rows[index];
  const same = result && opened.get(result.manifest_id);
  const other = result && !same && sameBuild(result);
  const current = result && source?.manifest?.source_ref === result.source_ref && source.locale === locale;
  const disabled =
    !!current || busy || blocked || !supported || (result ? storage?.invalid : mode === 'list' && !selected);
  function reset() {
    active.current?.abort();
    setResult(undefined);
    setError('');
    setBusy(false);
    pick('');
  }
  function change(mode: Mode) {
    reset();
    setMode(mode);
    if (mode === 'id') requestAnimationFrame(() => input.current?.focus());
    if (mode === 'file') upload.current?.click();
  }
  function selectFile(item?: File) {
    if (!item) return;
    reset();
    setMode('file');
    if (!/\.manifest$/i.test(item.name) || !item.size || item.size > 64 * 1024 * 1024) {
      setFile(undefined);
      setError(
        t('请选择非空且不超过 64 MiB 的 .manifest 文件。', 'Select a nonempty .manifest file up to 64 MiB.'),
      );
      return;
    }
    setFile(item);
  }
  async function inspect(ctx: ReturnType<typeof context>) {
    const bundle_url = bundle.trim() || undefined;
    if (bundle_url) {
      let url: URL | undefined;
      try {
        url = new URL(bundle_url);
      } catch {}
      if (url?.protocol !== 'https:' || url.username || url.password || url.search || url.hash)
        throw new Error(
          t(
            '请填写 HTTPS Bundle 目录地址，或留空使用默认地址。',
            'Enter an HTTPS bundle directory URL or leave it blank.',
          ),
        );
    }
    let data: ManifestInput;
    if (mode === 'file') {
      if (!file) throw new Error(t('请选择 .manifest 文件。', 'Choose a .manifest file.'));
      data = { file: new Uint8Array(await file.arrayBuffer()), bundle_url };
    } else {
      const manifest_id = mode === 'list' ? selected?.manifest_id : id.trim().toUpperCase();
      if (!manifest_id || !validId(manifest_id))
        throw new Error(t('清单 ID 应为 16 位十六进制字符。', 'Enter a 16-digit hexadecimal manifest ID.'));
      data = { manifest_id, bundle_url };
    }
    ctx.signal.throwIfAborted();
    const checked =
      ('manifest_id' in data && opened.get(data.manifest_id)) || (await backend.inspectManifest!(data, ctx));
    if (ctx.signal.aborted) return;
    if (
      !checked ||
      !validId(checked.manifest_id) ||
      ('manifest_id' in data && checked.manifest_id !== data.manifest_id) ||
      typeof checked.source_ref !== 'string' ||
      !checked.source_ref ||
      typeof checked.version !== 'string' ||
      !checked.version.trim() ||
      !Array.isArray(checked.locales) ||
      !checked.locales.length ||
      !checked.locales.every((l) => typeof l === 'string' && l.length) ||
      (checked.locale && !checked.locales.includes(checked.locale))
    )
      throw new Error(invalid());
    const entry = opened.get(checked.manifest_id) ?? checked;
    setResult(entry);
    pick(entry.locale ?? (source && entry.locales.includes(source.locale) ? source.locale : entry.locales[0]));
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
      const value = await backend.open({ kind: 'cdn', source_ref: result.source_ref, locale }, ctx);
      if (ctx.signal.aborted) return;
      if (value.source_ref !== result.source_ref || value.locale !== locale) throw new Error(invalid());
      const next = fromSource(value);
      // 首次使用本机清单时，只有来源和存储位置均已确认，才挂载并记入本次会话。
      if (storage) await storage.save(signal);
      if (ctx.signal.aborted) return;
      const manifest = { ...result, locale };
      opened.set(manifest.manifest_id, manifest);
      attach({ ...next, manifest });
    } catch (reason) {
      if (!ctx.signal.aborted) {
        const issue = reason instanceof RequestFailure ? reason.record : reason;
        if (
          result &&
          issue &&
          typeof issue === 'object' &&
          'error_code' in issue &&
          issue.error_code === 'expired'
        ) {
          setMode('id');
          setId(result.manifest_id);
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
      {existing && result ? (
        <div className="entry-option">
          <Icon name="cdn" />
          <ManifestId id={result.manifest_id} />
        </div>
      ) : (
        <>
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
          <div
            onDragOver={(e) => e.preventDefault()}
            onDrop={(e) => {
              e.preventDefault();
              e.stopPropagation();
              if (e.dataTransfer.files.length === 1) selectFile(e.dataTransfer.files[0]);
              else {
                reset();
                setFile(undefined);
                setError(t('一次选择一份清单。', 'Select one manifest at a time.'));
              }
            }}
          >
            <div className="label modes">
              <b>{t('游戏清单', 'Manifest')}</b>
              <div>
                {(['list', 'id', 'file'] as const)
                  .filter((key) => key !== mode)
                  .map((key) => (
                    <button className="text-button" key={key} type="button" onClick={() => change(key)}>
                      <Icon size={14} name={key === 'list' ? 'watch' : key} />
                      {choices[key]}
                    </button>
                  ))}
              </div>
            </div>
            <input
              hidden
              ref={upload}
              type="file"
              accept=".manifest"
              onChange={(e) => {
                selectFile(e.target.files?.[0]);
                e.target.value = '';
              }}
            />
            {mode === 'list' ? (
              selected ? (
                <ManifestMenu
                  name={t('选择游戏清单', 'Select manifest') + ' ' + selected.version + ' ' + selected.manifest_id}
                  label={
                    <>
                      <Icon name="file" />
                      <strong>{selected.version}</strong>
                      <ManifestId id={selected.manifest_id} />
                    </>
                  }
                >
                  {rows.map((row, i) => (
                    <button
                      type="button"
                      key={row.manifest_id}
                      className={index === i ? 'selected' : ''}
                      aria-pressed={index === i}
                      onClick={() => {
                        if (i !== index) reset();
                        setIndex(i);
                      }}
                    >
                      <b>{row.version}</b>
                      <ManifestId id={row.manifest_id} />
                      {index === i && <Icon name="check" size={14} />}
                    </button>
                  ))}
                </ManifestMenu>
              ) : (
                <button type="button" disabled className="field file">
                  <Icon name="file" />
                  <span>{t('暂无可选版本', 'No versions available')}</span>
                  <Icon name="chevronDown" />
                </button>
              )
            ) : mode === 'id' ? (
              <input
                ref={input}
                className="field code"
                spellCheck={false}
                aria-label={t('清单 ID', 'Manifest ID')}
                placeholder={t('输入 16 位清单 ID', 'Enter the 16-digit manifest ID')}
                value={id}
                onChange={(e) => {
                  reset();
                  setId(e.target.value);
                }}
              />
            ) : (
              <button type="button" className="field file" onClick={() => upload.current?.click()}>
                <Icon name="file" />
                <span>{file?.name || t('选择 .manifest 文件', 'Choose a .manifest file')}</span>
                <Icon name="folder" />
              </button>
            )}
          </div>
        </>
      )}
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
        {result && (
          <>
            <div className="found">
              <Icon name="check" />
              {t('游戏版本', 'Game version')} <strong>{result.version}</strong>
            </div>
            {same && !existing && (
              <p>{t('这份清单已添加，无需重复添加。', 'This manifest is already available.')}</p>
            )}
            {other && (
              <p className="warning">
                {t('此版本已有另一份清单，可分别保留。', 'Another manifest has this version. Both can be kept.')}
              </p>
            )}
          </>
        )}
      </div>
      {result && result.locales.length > 1 && (
        <label>
          {t('游戏配音', 'Game audio')}
          <select className="field" disabled={busy} value={locale} onChange={(e) => pick(e.target.value)}>
            {result.locales.map((l) => (
              <option key={l} value={l}>
                {localeLabel(l)}
              </option>
            ))}
          </select>
        </label>
      )}
      {result && storage?.field(busy)}
      {other && (
        <button
          className="text-button"
          type="button"
          disabled={busy}
          onClick={() => {
            reset();
            setMode('id');
            setId(other.manifest_id);
            setBundle('');
            setResult(other);
            pick(other.locale!);
          }}
        >
          {t('使用已有清单', 'Use existing manifest')} <ManifestId id={other.manifest_id} />
        </button>
      )}
      {!supported ? (
        <Locked
          className="cta"
          label={t('检测版本', 'Check version')}
          hint={t(
            '当前版本不支持检测或打开 Riot CDN 清单。',
            'This version cannot check or open Riot CDN manifests.',
          )}
        />
      ) : (
        <button
          title={blocked ? t('请等待当前任务结束', 'Wait for the current task to finish') : undefined}
          className="cta"
          disabled={disabled}
        >
          {busy
            ? result
              ? t('正在打开…', 'Opening…')
              : t('检测中…', 'Checking…')
            : !result
              ? t('检测版本', 'Check version')
              : current
                ? t('当前正在使用', 'Currently in use')
                : same
                  ? t('切换至已有来源', 'Switch to existing source')
                  : other
                    ? t('仍然添加并切换', 'Add separately and switch')
                    : managed
                      ? t('添加并切换', 'Add and switch')
                      : t('进入工作台', 'Open workbench')}
          <Icon name="forward" />
        </button>
      )}
    </form>
  );
}
