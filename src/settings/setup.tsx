import { capabilities, has } from '../shared/runtime';
import { operations } from '../shared/operations';
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { errorText, errorWithId } from '../shared/http';
import { t, useLanguage } from '../shared/i18n';
import { sourceLabel } from '../shared/track-labels';
import { AudioLocales } from '../source/AudioLocales';
import { ActionButton } from '../shared/ActionButton';
import { Icon } from '../shared/Icon';
import { cleanPath, directories } from '../shared/paths';
import {
  clearProblem,
  closeDialog,
  DialogFooter,
  PathField,
  problem,
  showDialog,
  useDialogCommit,
} from '../shared/dialog';
import { useTaskBlocked } from '../tasks/ExportButton';
import { sessionOutput, settings, versionLabel } from './preferences';
import { HardlinkHint } from '../delivery/Hardlinks';
import { clientLocale, setupRevision } from './native-startup';
import type { Boot, Preselection, RememberedClient as Client } from '../../contract/v1';
import type { Source } from '../shared/game-source';
import { ManifestForm, ManifestSources } from '../source/ManifestSources';
import type { SourceProps } from '../source/manifest-session';
export { migrationView } from './Migration';

export type { Boot };
type Apply = (path: string, locale: string, root: string | undefined, onCommit: () => void) => Promise<void>;

type Preview = { value: string; paths?: Boot['paths']; moving?: boolean; error?: unknown };

// 仅在输入改变后查询。旧请求返回时不能用旧库路径或迁移提示确认新选择。
export function useOutput(boot: Boot | undefined, input: string) {
  const value = cleanPath(input);
  const [checked, setChecked] = useState<Preview>();
  const original = !boot || (value === boot.custom && !boot.outputError);
  useEffect(() => {
    if (original) return;
    const controller = new AbortController();
    const { signal } = controller;
    const timer = window.setTimeout(async () => {
      try {
        const result = await operations.storagePreview({ root: value }, signal);
        if (!signal.aborted) setChecked({ value, ...result });
      } catch (error) {
        if (!signal.aborted) setChecked({ value, error });
      }
    }, 250);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [original, value]);

  if (!boot) return { value, invalid: false, moving: false, paths: undefined, note: '' };
  const preview: Preview | undefined = original
    ? { value, paths: boot.paths }
    : checked?.value === value
      ? checked
      : undefined;
  const moving = !!preview?.moving;
  const unavailable = moving && !has('migration');
  const note = unavailable
    ? t('当前服务不支持迁移，请保留原位置。', 'Moving saved audio is unavailable. Keep the existing location.')
    : !preview
      ? t('正在检查存储位置', 'Checking storage')
      : (preview.error ? errorText(preview.error) : '') ||
        (value === boot.custom && (boot.output_error ? errorWithId(boot.output_error) : boot.outputError)) ||
        (moving
          ? t(
              '保存时会自动迁移已保存的原件，期间暂停使用。已导出的文件留在原目录。',
              'Saving will move the originals. The workbench will pause during the move. Existing exports stay in place.',
            )
          : boot.onboarding
            ? t(
                '收藏和导出会保留原件，游戏更新后仍可使用。',
                'Favorites and exports keep a copy of the original, even after game updates.',
              )
            : '');
  return {
    value,
    invalid: unavailable || !preview?.paths,
    checking: !preview,
    moving,
    paths: preview?.paths,
    note,
  };
}

type OutputProps = {
  boot: Boot;
  value: string;
  onChange: (root: string) => void;
  output: ReturnType<typeof useOutput>;
};

export function OutputField({ boot, value, onChange, output, busy }: OutputProps & { busy?: boolean }) {
  const blocked = useTaskBlocked();
  const override = sessionOutput || boot.preselection?.output;
  const destination = override || output.paths?.output;
  return (
    <div className="storage-paths">
      <PathField
        label={t('存储位置', 'Storage location')}
        id="output"
        value={value}
        hint={boot.default}
        disabled={blocked || busy}
        onChange={onChange}
      />
      <small id="output-note" role="status">
        {output.checking ? (
          <span className="loading-label">
            <Icon name="spinner" size={14} />
            {output.note}
          </span>
        ) : (
          output.note
        )}
      </small>
      <dl>
        <dt>{t('本地媒体库', 'Local library')}</dt>
        <dd id="library-path">{output.paths?.library || t('待选择', 'Choose a folder')}</dd>
        <dt>
          {override
            ? t('本次导出目录', 'Export folder for this session')
            : t('默认导出目录', 'Default export folder')}
        </dt>
        <dd id="exports-path">{destination || t('待选择', 'Choose a folder')}</dd>
      </dl>
      {output.paths && destination && <HardlinkHint library={output.paths.library} output={destination} />}
    </div>
  );
}

type Selection = { active: Client | null; locale: string };

function select(active: Client | null, code?: string | null): Selection {
  code ??= active?.locale;
  const locale =
    code && active?.locales.includes(code) ? code : active?.locales.length === 1 ? active.locales[0] : '';
  return { active, locale };
}

function initialClient(boot: Boot) {
  if (boot.preselection?.kind === 'game') {
    // 错误的配音不能被唯一可用包替换，目录无效时也不代选另一份安装。
    return { active: boot.client, locale: boot.preselection.error ? '' : (boot.locale ?? '') };
  }
  const usable = boot.clients.filter((c) => c.locales.length);
  const preferred = usable.find((c) => c.path === boot.client?.path);
  return preferred ? select(preferred, boot.locale) : select(usable.length === 1 ? usable[0] : null);
}

type Inspection = 'idle' | 'checking' | 'failed';

function clientNote({ active, locale }: Selection, usable: boolean, status: Inspection) {
  if (status === 'checking')
    return (
      <span className="loading-label">
        <Icon name="spinner" size={14} />
        {t('正在检查客户端', 'Checking the client')}
      </span>
    );
  if (status === 'failed') return '';
  if (!active)
    return usable
      ? t('请选择一个客户端。', 'Choose a client.')
      : t(
          '请输入游戏目录，确认后会记住此客户端。',
          'Enter your game folder. This client will be saved when you confirm.',
        );
  if (!active.locales.length)
    return t('请选择已安装音频语言包的客户端。', 'Choose a client with an audio pack installed.');
  if (!locale) return t('请选择一种已安装的游戏配音。', 'Choose one of the installed game audio languages.');
  return '';
}

type OptionProps = Selection & { client: Client; index: number; choose: (selection: Selection) => void };

function ClientOption({ client, index, active, locale, choose }: OptionProps) {
  const selected = clientLocale(client, active, locale);
  const current = selected !== undefined;
  return (
    <div className={'client-option' + (current ? ' current' : '')}>
      <button className="client-path" data-client={index} onClick={() => choose(select(client, selected))}>
        <b>
          {sourceLabel(client.edition)} · {versionLabel(sourceLabel(client.version))}
        </b>
        <small className="mono">{client.path}</small>
      </button>
      <AudioLocales
        locales={client.locales}
        value={selected ?? ''}
        client={index}
        onChange={(code) => choose(select(client, code))}
      />
    </div>
  );
}

function ClientPicker({
  apply,
  loading,
  setLoading,
  ...storage
}: OutputProps & { apply: Apply; loading: boolean; setLoading: (value: boolean) => void }) {
  const { boot, output } = storage;
  useLanguage();
  const [clients, setClients] = useState(boot.clients);
  const [selection, setSelection] = useState(() => initialClient(boot));
  const [committing, setCommitting] = useState(false);
  useDialogCommit(committing);
  const failedPath = boot.preselection?.kind === 'game' && !boot.client ? boot.gamePath : '';
  const [path, setPath] = useState(failedPath || '');
  const [status, setStatus] = useState<Inspection>(failedPath ? 'failed' : 'idle');
  const usable = clients.some((client) => client.locales.length);
  const [manual, setManual] = useState(!usable || !!failedPath);
  const field = useRef<HTMLDivElement>(null);
  const focusPath = useRef(false);
  const blocked = useTaskBlocked();
  const { active, locale } = selection;
  const disabled = blocked || !active || !locale || loading || (boot.onboarding && output.invalid);

  useLayoutEffect(() => {
    if (manual && focusPath.current) {
      field.current?.querySelector('input')?.focus();
      focusPath.current = false;
    }
  }, [manual]);

  // 每次输入或选择已有客户端都会撤销旧的检查，迟到的结果不能覆盖当前选择。
  useEffect(() => {
    if (status !== 'checking') return;
    const controller = new AbortController();
    const { signal } = controller;
    const timer = window.setTimeout(async () => {
      try {
        const client: Client = await operations.inspectClient({ path: cleanPath(path) }, signal);
        if (signal.aborted) return;
        setClients((previous) => {
          const index = previous.findIndex((c) => c.path === client.path);
          return index < 0 ? [...previous, client] : previous.map((c, i) => (i === index ? client : c));
        });
        setPath(client.path);
        setSelection(select(client));
        setStatus('idle');
      } catch (error) {
        if (signal.aborted) return;
        setStatus('failed');
        problem(error);
      }
    }, 250);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [path, status]);

  function inspect(next: string) {
    clearProblem();
    setPath(next);
    setSelection(select(null));
    setStatus(cleanPath(next) ? 'checking' : 'idle');
  }

  function choose(next: Selection) {
    clearProblem();
    setSelection(next);
    setStatus('idle');
    setManual(false);
  }

  async function submit() {
    if (disabled || !active) return;
    setLoading(true);
    try {
      await apply(active.path, locale, boot.onboarding ? output.value : undefined, () => setCommitting(true));
    } catch (error) {
      if (!field.current?.closest('dialog')?.open) return;
      setCommitting(false);
      setLoading(false);
      problem(error);
    }
  }

  function expand() {
    if (manual) field.current?.querySelector('input')?.focus();
    else {
      focusPath.current = true;
      setManual(true);
    }
  }

  return (
    <>
      <div className="line space">
        <b>{t('游戏客户端', 'Game client')}</b>
        <button
          className="btn btn-ghost btn-sm"
          id="manual"
          disabled={loading}
          hidden={!usable && manual}
          onClick={expand}
        >
          {has('picker') && directories.desktop
            ? t('选择其他目录…', 'Browse for another folder…')
            : t('输入其他目录…', 'Enter another folder…')}
        </button>
      </div>
      <div id="clients" inert={loading}>
        {clients.map((client, index) => (
          <ClientOption key={client.path} client={client} index={index} {...selection} choose={choose} />
        ))}
      </div>
      <div id="manual-path" hidden={!manual} ref={field}>
        <PathField
          label={t('游戏客户端目录', 'Game client folder')}
          id="path"
          kind="client"
          disabled={loading}
          value={path}
          onChange={inspect}
          hint={t('输入客户端根目录或 Game 目录的完整路径', 'Full path to the client or its Game folder')}
        />
      </div>
      <small id="client-note" role="status">
        {clientNote(selection, usable, status) ||
          (!boot.onboarding &&
            (active?.path !== boot.gamePath || locale !== boot.locale) &&
            t(
              '切换来源会停止当前试听并更新声音列表，界面语言不变。',
              'Switching sources stops playback and reloads the tracks. The interface language stays the same.',
            ))}
      </small>
      {boot.onboarding && <OutputField {...storage} busy={loading} />}
      <DialogFooter>
        <button id="cancel-client" className="btn btn-sec" disabled={committing} onClick={closeDialog}>
          {t('取消', 'Cancel')}
        </button>
        <ActionButton
          id="load"
          className="btn btn-primary"
          onClick={submit}
          busy={loading}
          disabled={disabled}
          title={blocked ? t('请等待当前任务结束', 'Wait for the current task to finish') : ''}
        >
          {loading
            ? t('正在连接', 'Connecting')
            : boot.onboarding
              ? output.moving
                ? t('保存并迁移', 'Save and move')
                : t('进入工作台', 'Open workbench')
              : t('应用切换', 'Switch client')}
        </ActionButton>
      </DialogFooter>
    </>
  );
}

// 首屏与切换来源共用存储预览和确认，选择 CDN 时无需扫描本机客户端。
function useSourceStorage(boot: Boot, source: Source | null) {
  const [root, setRoot] = useState(boot.custom);
  const output = useOutput(boot, root);
  const storage = { boot, value: root, onChange: setRoot, output };
  const changed = t('存储位置已变化，请重新打开来源选择。', 'Storage changed. Reopen the source picker.');
  async function saveStorage(signal: AbortSignal) {
    const result = await operations.setup(
      {
        action: 'output',
        root: output.value,
        onboarding: true,
        previous_root: boot.custom,
        ...setupRevision(boot),
      },
      signal,
    );
    if (signal.aborted) return;
    if (result.moving) throw new Error(changed);
    Object.assign(settings, result.paths, {
      output: sessionOutput || boot.preselection?.output || result.paths.output,
    });
  }
  const manifestStorage: SourceProps['storage'] =
    boot.onboarding && (!source || !!boot.outputError || boot.paths.root !== settings.root)
      ? {
          invalid: output.invalid || output.moving,
          field: (busy) => (
            <OutputField {...storage} output={output.moving ? { ...output, note: changed } : output} busy={busy} />
          ),
          save: saveStorage,
        }
      : undefined;
  return { storage, manifestStorage };
}

export function NativeManifest({
  boot,
  attach,
  startup,
}: {
  boot: Boot;
  attach: SourceProps['attach'];
  startup?: Preselection;
}) {
  useLanguage();
  const { manifestStorage } = useSourceStorage(boot, null);
  return <ManifestForm source={null} attach={attach} storage={manifestStorage} startup={startup} />;
}

function ClientSources({
  boot,
  apply,
  source,
  attach,
  folderOnly,
}: {
  boot: Boot;
  apply: Apply;
  source: Source | null;
  attach: SourceProps['attach'];
  folderOnly: boolean;
}) {
  useLanguage();
  const [editing, setEditing] = useState(false);
  const [clients, setClients] = useState(folderOnly);
  const [loading, setLoading] = useState(false);
  const { storage, manifestStorage } = useSourceStorage(boot, source);
  return (
    <>
      {clients && !folderOnly && (
        <div className="source-view">
          <button
            type="button"
            className="back"
            disabled={loading}
            onClick={() => {
              clearProblem();
              setClients(false);
            }}
          >
            <Icon name="back" />
            {t('返回来源列表', 'Back to sources')}
          </button>
        </div>
      )}
      {!editing && (!source?.manifest || clients) && (
        <ClientPicker {...storage} apply={apply} loading={loading} setLoading={setLoading} />
      )}
      {!clients && (!boot.onboarding || capabilities.riotCdn) && (
        <div className="source-view native-manifests" inert={loading}>
          <ManifestSources
            source={source}
            attach={attach}
            back={source?.manifest ? () => setClients(true) : undefined}
            storage={manifestStorage}
            editing={(value) => {
              clearProblem();
              setEditing(value);
            }}
          />
        </div>
      )}
    </>
  );
}

export function setupVersionWarning() {
  return t(
    '当前页面和服务版本不一致。请重启 lau-web 后刷新页面。',
    'The page and service versions differ. Restart lau-web and refresh the page.',
  );
}

export function chooseClient(
  boot: Boot,
  apply: Apply,
  source: Source | null,
  attach: SourceProps['attach'],
  target?: 'folder',
) {
  if (typeof boot.onboarding !== 'boolean') {
    showDialog(() => t('请重启本机服务', 'Restart the local service'), <p>{setupVersionWarning()}</p>);
    return;
  }
  showDialog(
    () =>
      target === 'folder' || (boot.onboarding && !source && !capabilities.riotCdn)
        ? t('连接游戏目录', 'Connect a game client')
        : boot.onboarding && !source
          ? t('选择游戏来源', 'Choose game source')
          : t('切换游戏来源', 'Switch game source'),
    <ClientSources boot={boot} apply={apply} source={source} attach={attach} folderOnly={target === 'folder'} />,
  );
}
