import { capabilities, has } from '../shared/runtime';
import { operations } from '../shared/operations';
import { useLayoutEffect, useState } from 'react';
import { clearLibraryPortraits } from '../shared/common';
import { refreshText, t, useLanguage } from '../shared/i18n';
import { localizedMessage } from '../shared/http';
import { cleanPath, directories } from '../shared/paths';
import {
  closeDialog,
  DialogFooter,
  dialogSignal,
  PathField,
  problem,
  showDialog,
  toast,
  useDialogCommit,
} from '../shared/dialog';
import { Icon } from '../shared/Icon';
import { DeliveryFields, deliveryPreferences } from '../delivery/DeliveryFields';
import { HardlinkHint } from '../delivery/Hardlinks';
import { OutputDevices } from '../player/OutputDevices';
import { commitPreferences, sessionOutput, settings } from './preferences';
import { exportChoice, lobbyChoice, mapNotice } from './operation-choices';
import { applyLibrarySelection, setupRevision } from './native-startup';
import { nameFallback } from '../shared/game-names';
import { explainNames } from '../shared/GameNameToggle';
import { appearance, restoreLayout } from '../shell/Studio';
import { Segments } from '../shared/Segments';
import { SettingsHelp } from './SettingsHelp';
import { UpdatePanel } from '../updates/UpdatePanel';
import { migrationView, OutputField, useOutput, type Boot } from './setup';
import type { TaskContext } from '../tasks/task-types';
import type { Diagnostics } from '../../contract/v1';
import './settings.css';

type LibraryContext = Pick<TaskContext, 'blocked'>;
type SettingsContext = LibraryContext &
  Pick<TaskContext, 'openFolder'> & {
    refresh: (page: Page) => void;
  };

function LibraryDialog({ ctx, boot }: { ctx: LibraryContext; boot?: Boot }) {
  useLanguage();
  const [root, setRoot] = useState('');
  const [pending, setPending] = useState(false);
  // 存储预览可能因迁移限制而拒绝一个可打开的库。切库始终以实际打开结果为准。
  const { paths } = useOutput(has('hardlinkPreview') && cleanPath(root) && !pending ? boot : undefined, root);
  useDialogCommit(pending);

  async function connect() {
    if (ctx.blocked())
      return problem(
        new Error(
          t(
            '请等当前任务结束后再打开其他媒体库',
            'Wait for the current task to finish before opening another library.',
          ),
        ),
      );
    const signal = dialogSignal();
    setPending(true);
    try {
      await applyLibrarySelection(operations, boot, cleanPath(root), signal);
    } catch (error) {
      if (signal.aborted) return;
      setPending(false);
      problem(error);
    }
  }

  return (
    <>
      <PathField
        label={t('媒体库或存储目录', 'Library or storage folder')}
        id="existing-library"
        disabled={pending}
        value={root}
        onChange={setRoot}
        hint={t(
          '含 library.json 的目录，或它的存储目录',
          'Folder containing library.json, or its parent storage folder',
        )}
      />
      {paths && <HardlinkHint library={paths.library} output={paths.output} />}
      <p>
        {t(
          '以后将使用这里的媒体库和对应的默认导出目录。原目录中的文件会留在原处。收藏和设置仍由本机保存。',
          'This sets the library and its default export folder. Files in the previous location stay there. Favorites and settings remain on this computer.',
        )}
      </p>
      <DialogFooter>
        <button className="btn btn-sec" id="cancel-library" disabled={pending} onClick={closeDialog}>
          {t('取消', 'Cancel')}
        </button>
        <button className="btn btn-primary" id="use-library" disabled={pending} onClick={connect}>
          {t('打开媒体库', 'Open library')}
        </button>
      </DialogFooter>
    </>
  );
}

export function openLibrary(ctx: LibraryContext, boot?: Boot) {
  showDialog(() => t('打开已有媒体库', 'Open existing library'), <LibraryDialog ctx={ctx} boot={boot} />);
}

type Page = 'general' | 'player' | 'delivery';
type Section = Page | 'appearance' | 'help';
type ChoiceProps<K extends string> = {
  id: string;
  label: string;
  labels: Record<K, string>;
  value: K;
  onChange: (value: K) => void;
};

function Choice<K extends string>({ id, label, labels, value, onChange }: ChoiceProps<K>) {
  return (
    <div className="pref-choice">
      <span>{label}</span>
      <div className="seg" id={id} role="group" aria-label={label} data-value={value}>
        <Segments options={Object.entries(labels) as [K, string][]} value={value} onChange={onChange} />
      </div>
    </div>
  );
}

// 仅提交设置窗口负责的选项。输出设备即时生效，播放和布局也可在窗口打开期间独立改变。
function editablePreferences() {
  const {
    display_names,
    export_names,
    theme,
    color_mode,
    dense,
    startup_source,
    adaptive_color,
    recent,
    hide_base,
    skin_preview,
    skin_preview_art,
    ignore_revision,
    open_browser,
    region,
    open_after_export,
    save_visible,
    save_preview,
    separate,
  } = settings;
  return {
    display_names,
    export_names,
    theme,
    color_mode,
    dense,
    startup_source,
    adaptive_color,
    recent,
    hide_base,
    skin_preview,
    skin_preview_art,
    ignore_revision,
    open_browser,
    region,
    open_after_export,
    save_visible,
    save_preview,
    separate,
  };
}

type Draft = ReturnType<typeof editablePreferences>;
type Toggle = { [K in keyof Draft]: Draft[K] extends boolean ? K : never }[keyof Draft];

type Props = {
  ctx: SettingsContext;
  boot?: Boot;
  logs: Diagnostics | undefined;
  profileDirectory: string;
  initialPage: Page;
  onSaved: () => void;
};

function SettingsDialog({ ctx, boot, logs, profileDirectory, initialPage, onSaved }: Props) {
  useLanguage();
  const canChoose = has('setup') && has('sharing') && has('batch') && capabilities.delivery.multiple === true;
  const canLobby = has('setup') && has('batch') && has('lobby') && capabilities.delivery.multiple === true;
  const persistent = has('profile') || has('browserPreferences') || canChoose || canLobby;
  const region = capabilities.preview.region && capabilities.preview.seek;
  const pages: [Section, string][] = [
    ['general', t('常规', 'General')],
    ['appearance', t('外观与布局', 'Appearance & layout')],
  ];
  if (capabilities.preview.device || region) pages.push(['player', t('播放器', 'Player')]);
  if (persistent) pages.push(['delivery', t('存储与导出', 'Storage & export')]);
  pages.push(['help', t('使用帮助', 'Help')]);
  const themes = { clean: t('清爽', 'Clean'), hextech: t('海克斯', 'Hextech') };
  const nameModes = { ui: t('跟随界面', 'Interface'), audio: t('跟随配音', 'Game audio') };
  const colorModes = { light: t('浅色', 'Light'), dark: t('深色', 'Dark'), auto: t('跟随系统', 'System') };
  const sources = {
    game: t('游戏目录', 'Game'),
    library: t('媒体库', 'Library'),
    last: t('上次使用', 'Last used'),
  };
  const levels = {
    error: t('错误', 'Error'),
    warning: t('警告', 'Warning'),
    info: t('信息', 'Info'),
    debug: t('调试', 'Debug'),
  };
  const logNotes = {
    error: t('仅记录失败和异常', 'Failures and exceptions only'),
    warning: t('包含任务冲突和部分完成', 'Includes task conflicts and partial results'),
    info: t('记录任务起止和重要操作', 'Records task start and finish times and key actions'),
    debug: t('额外记录请求耗时和处理阶段', 'Adds request timings and processing stages'),
  };
  const savingModes = {
    off: t('关闭', 'Off'),
    listen: t('试听', 'Playback'),
    browse: t('浏览', 'Browsing'),
    both: t('试听＋浏览', 'Both'),
  };
  const [root, setRoot] = useState(boot?.custom ?? '');
  const output = useOutput(boot, root);
  const { value, invalid, moving } = output;
  const [page, setPage] = useState<Section>(() => {
    if (invalid || boot?.outputError) return 'delivery';
    return pages.some(([key]) => key === initialPage) ? initialPage : 'general';
  });
  const [draft, setDraft] = useState(editablePreferences);
  const canWarn =
    !!capabilities.riotCdn && capabilities.targets.includes('map') && (has('setup') || has('browserPreferences'));
  const [initialMap] = useState(() => (canWarn ? mapNotice.get() : 'ask'));
  const [initialBatch] = useState(() => (canChoose ? exportChoice.get() : 'ask'));
  const [initialLobby] = useState(() => (canLobby ? lobbyChoice.get() : 'ask'));
  const [lobby, setLobby] = useState(initialLobby);
  const [notice, setNotice] = useState(initialMap);
  const [batch, setBatch] = useState(initialBatch);
  const [delivery, setDelivery] = useState(deliveryPreferences);
  const [savedLogs, setSavedLogs] = useState(logs);
  const [level, setLevel] = useState(logs?.level ?? 'warning');
  const [pending, setPending] = useState(false);
  const committingStorage = !!boot && pending && (value !== boot.custom || !!boot.outputError);
  useDialogCommit(committingStorage);
  const { theme, color_mode, adaptive_color } = draft;
  useLayoutEffect(() => {
    appearance({ theme, color_mode, adaptive_color });
  }, [theme, color_mode, adaptive_color]);
  // 取消、Esc、关闭或被其他弹窗替换时都恢复到最后一次保存的外观。
  useLayoutEffect(() => () => appearance(settings), []);
  const saving = draft.save_visible
    ? draft.save_preview
      ? 'both'
      : 'browse'
    : draft.save_preview
      ? 'listen'
      : 'off';

  function toggle(key: Toggle, id: string, label: string) {
    return (
      <label className="pref-option">
        <span>{label}</span>
        <input
          type="checkbox"
          role="switch"
          id={id}
          checked={draft[key]}
          onChange={(event) => setDraft({ ...draft, [key]: event.target.checked })}
        />
      </label>
    );
  }

  async function openLogs() {
    const signal = dialogSignal();
    try {
      const info = await operations.diagnostics({ prepare: true });
      if (!signal.aborted) await ctx.openFolder(info.folder);
    } catch (error) {
      if (!signal.aborted) problem(error);
    }
  }

  // 单独提交栏宽。成功后退出对话框，未保存的外观预览随组件卸载撤回。
  async function resetColumns() {
    const signal = dialogSignal();
    setPending(true);
    try {
      await restoreLayout();
      if (signal.aborted) return;
      closeDialog();
      toast(t('已恢复默认栏宽', 'Column widths reset'));
    } catch (error) {
      if (signal.aborted) return;
      setPending(false);
      problem(error);
    }
  }

  async function save() {
    if (boot && ctx.blocked() && value !== boot.custom)
      return problem(
        new Error(
          t('请等当前任务结束后再更改存储位置', 'Wait for the current task to finish before changing storage.'),
        ),
      );
    const signal = dialogSignal();
    setPending(true);
    try {
      if (savedLogs && level !== savedLogs.level) {
        const revision = savedLogs.settings_revision;
        setSavedLogs(await operations.diagnostics({ level, ...(revision && { settings_revision: revision }) }));
      }
      const changedNames = draft.display_names !== settings.display_names;
      const changedDensity = draft.dense !== settings.dense;
      await commitPreferences({ ...draft, ...delivery });
      if (changedDensity) {
        document.body.classList.toggle('dense', settings.dense);
        window.dispatchEvent(new Event('density'));
      }
      if (changedNames) refreshText();
      if (signal.aborted) appearance(settings);
      if (boot && (value !== boot.custom || boot.outputError)) {
        if (signal.aborted) return;
        const result = await operations.setup({ action: 'output', root: value, ...setupRevision(boot) });
        if (signal.aborted) return;
        if (result.moving) return migrationView(() => ctx.refresh('delivery'));
        if (settings.library !== result.paths.library) clearLibraryPortraits();
        Object.assign(settings, result.paths, { output: sessionOutput || result.paths.output });
      }
      if (!signal.aborted) {
        closeDialog();
        if (notice !== initialMap) mapNotice.save(notice);
        if (batch !== initialBatch) exportChoice.save(batch);
        if (lobby !== initialLobby) lobbyChoice.save(lobby);
      }
      onSaved();
      if (changedNames) explainNames();
    } catch (error) {
      if (boot && signal.aborted) return;
      setPending(false);
      problem(error);
    }
  }

  return (
    <div className="preferences" inert={pending}>
      <nav aria-label={t('设置分类', 'Settings categories')}>
        <Segments
          options={pages}
          value={page}
          attribute="page"
          onChange={setPage}
          getControls={(key) => 'pref-' + key}
        />
      </nav>
      <section id="pref-general" hidden={page !== 'general'}>
        {canWarn && (
          <label className="pref-option">
            <span>{t('加载大量游戏资源前提醒我', 'Warn me before loading large game resources')}</span>
            <input
              id="warn-large-map"
              type="checkbox"
              role="switch"
              checked={notice === 'ask'}
              onChange={(event) => setNotice(event.currentTarget.checked ? 'ask' : 'skip')}
            />
          </label>
        )}
        {boot && has('library') && (
          <Choice
            id="startup-source"
            label={t('启动时加载', 'Start with')}
            labels={sources}
            value={draft.startup_source}
            onChange={(startup_source) => setDraft({ ...draft, startup_source })}
          />
        )}
        {boot &&
          toggle(
            'open_browser',
            'open-browser',
            t('下次启动时自动打开浏览器', 'Open the browser automatically on startup'),
          )}
        {has('lauUpdate') && <UpdatePanel settings />}
        {has('gameNames') && (
          <>
            <Choice
              id="display-names"
              label={t('游戏资料显示', 'Game names')}
              labels={nameModes}
              value={draft.display_names}
              onChange={(display_names) => setDraft({ ...draft, display_names })}
            />
            {nameFallback(undefined, draft.display_names) && (
              <small className="pref-note">{nameFallback(undefined, draft.display_names)}</small>
            )}
          </>
        )}
        {toggle('recent', 'show-recent', t('显示最近访问的 4 个对象', 'Show the four most recent entries'))}
        {toggle(
          'hide_base',
          'hide-default',
          t('默认隐藏与原皮共用的声音', 'Hide sounds shared with the base skin by default'),
        )}
        {toggle('ignore_revision', 'ignore-revision', t('忽略游戏版本修订号', 'Hide game revision numbers'))}
        {!persistent && (
          <small className="pref-note">
            {t('设置仅在本次打开工作台时生效。', 'Changes apply to this session only.')}
          </small>
        )}
      </section>
      <section id="pref-appearance" hidden={page !== 'appearance'}>
        <Choice
          id="theme"
          label={t('主题', 'Theme')}
          labels={themes}
          value={theme}
          onChange={(theme) => setDraft({ ...draft, theme })}
        />
        {theme === 'clean' && (
          <>
            <Choice
              id="color-mode"
              label={t('颜色模式', 'Color mode')}
              labels={colorModes}
              value={color_mode}
              onChange={(color_mode) => setDraft({ ...draft, color_mode })}
            />
            {toggle('adaptive_color', 'adaptive-color', t('跟随英雄和地图配色', 'Use champion and map colors'))}
          </>
        )}
        {toggle('dense', 'dense-list', t('紧凑行高', 'Compact rows'))}
        {has('skinArt') && (
          <>
            {toggle('skin_preview', 'skin-preview', t('显示皮肤预览栏', 'Show skin preview strip'))}
            {draft.skin_preview ? (
              <Choice
                id="skin-preview-art"
                label={t('预览图', 'Preview image')}
                labels={{ loading: t('竖版加载图', 'Loading portrait'), tile: t('方形头像', 'Square icon') }}
                value={draft.skin_preview_art}
                onChange={(skin_preview_art) => setDraft({ ...draft, skin_preview_art })}
              />
            ) : (
              <small className="pref-note">
                {t('关闭后以大图幻灯片浏览皮肤。', 'With the strip off, skins appear as full-size slides.')}
              </small>
            )}
          </>
        )}
        <div className="reset-columns">
          <button className="btn btn-sec" id="restore-layout" aria-describedby="reset-note" onClick={resetColumns}>
            <Icon name="columns" />
            {t('恢复默认栏宽', 'Reset column widths')}
          </button>
          <small className="pref-note" id="reset-note">
            {t(
              '恢复后关闭设置，其他未保存的修改将丢弃。',
              'Resets the columns and closes Settings without saving other changes.',
            )}
          </small>
        </div>
      </section>
      <section id="pref-player" hidden={page !== 'player'}>
        {page === 'player' && capabilities.preview.device && <OutputDevices />}
        {region && toggle('region', 'enable-region', t('显示 A/B 区间循环', 'Show A/B looping controls'))}
      </section>
      {persistent && (
        <section id="pref-delivery" hidden={page !== 'delivery'}>
          {canChoose && (
            <Choice
              id="batch-audio"
              label={t('批量处理共用音频', 'Shared audio in batches')}
              labels={{
                ask: t('每次询问', 'Ask every time'),
                unique: t('仅独有音频', 'Unique audio only'),
                include: t('包含共用音频', 'Include shared audio'),
              }}
              value={batch}
              onChange={setBatch}
            />
          )}
          {canLobby && (
            <Choice
              id="batch-lobby-choice"
              label={t('批量处理大厅音频', 'Lobby audio in batches')}
              labels={{
                ask: t('每次询问', 'Ask every time'),
                include: t('包含', 'Include'),
                exclude: t('排除', 'Exclude'),
              }}
              value={lobby}
              onChange={setLobby}
            />
          )}
          {boot && page === 'delivery' && (
            <OutputField boot={boot} value={root} onChange={setRoot} output={output} />
          )}
          {boot && has('library') && (
            <button className="btn btn-sec btn-xs" id="switch-library" onClick={() => openLibrary(ctx, boot)}>
              {t('打开已有媒体库…', 'Open existing library…')}
            </button>
          )}
          {boot && (has('autoSave') || has('retainWem')) && (
            <div>
              <Choice
                id="auto-save"
                label={t('自动保存到媒体库', 'Save originals to the library')}
                labels={savingModes}
                value={saving}
                onChange={(mode) =>
                  setDraft({
                    ...draft,
                    save_visible: mode === 'browse' || mode === 'both',
                    save_preview: mode === 'listen' || mode === 'both',
                  })
                }
              />
              <small className="pref-note" id="auto-note">
                {has('retainWem')
                  ? t(
                      '浏览或试听时仅保留已完整读取的 WEM，不额外下载。收藏单独标记。',
                      'Keep complete WEM files read while browsing or playing, without extra downloads. Favorites are separate.',
                    )
                  : draft.save_visible &&
                    t(
                      '滚动列表也会保存原件，可能占用较多空间。',
                      'Scrolling the list will also save originals and may use more disk space.',
                    )}
              </small>
            </div>
          )}
          {has('gameNames') && (
            <Choice
              id="export-names"
              label={t('默认导出名称', 'Default export names')}
              labels={nameModes}
              value={draft.export_names}
              onChange={(export_names) => setDraft({ ...draft, export_names })}
            />
          )}
          <DeliveryFields
            values={delivery}
            onChange={setDelivery}
            organized={!!boot || !!capabilities.delivery.zip}
          />
          {has('batch') &&
            toggle(
              'separate',
              'separate',
              t('批量导出时按来源保留副本', 'Keep separate copies by source in batch exports'),
            )}
          {boot &&
            has('folder') &&
            directories.desktop &&
            toggle(
              'open_after_export',
              'open-after-export',
              t('导出完成后打开所在文件夹', 'Open the containing folder after export'),
            )}
          {boot && (
            <div className="config-location">
              {t('配置与收藏', 'Settings and favorites')}
              <small className="mono">{profileDirectory}</small>
            </div>
          )}
          {has('browserPreferences') && (
            <small className="pref-note">
              {t('偏好保存在当前浏览器的本站数据中。', 'Preferences are saved in this browser for this site.')}
            </small>
          )}
        </section>
      )}
      <section id="pref-help" hidden={page !== 'help'}>
        <SettingsHelp />
        {logs && (
          <div className="log-options">
            <Choice
              id="log-level"
              label={t('日志等级', 'Log level')}
              labels={levels}
              value={level}
              onChange={setLevel}
            />
            <div className="line space">
              <small className="pref-note" id="log-note">
                {logNotes[level]}
              </small>
              {has('folder') && directories.desktop ? (
                <button id="open-logs" className="btn btn-sec btn-xs" onClick={openLogs}>
                  {t('打开日志目录', 'Open log folder')}
                </button>
              ) : (
                <small className="mono">{logs.folder}</small>
              )}
            </div>
            {logs.issue && (
              <div className="error">
                {logs.issue_type
                  ? localizedMessage('diagnostics_unavailable', logs.issue, { kind: logs.issue_type })
                  : logs.issue}
              </div>
            )}
          </div>
        )}
      </section>
      <DialogFooter>
        <button className="btn btn-sec" id="cancel-settings" disabled={committingStorage} onClick={closeDialog}>
          {t('取消', 'Cancel')}
        </button>
        <button className="btn btn-primary" id="save" disabled={invalid || pending} onClick={save}>
          {moving
            ? t('保存并迁移', 'Save and move')
            : persistent
              ? t('保存设置', 'Save settings')
              : t('应用设置', 'Apply settings')}
        </button>
      </DialogFooter>
    </div>
  );
}

export function openSettings(
  ctx: SettingsContext,
  boot: Boot | undefined,
  logs: Diagnostics | undefined,
  profileDirectory: string,
  page: Page,
  onSaved: () => void,
) {
  showDialog(
    () => t('设置', 'Settings'),
    <SettingsDialog
      ctx={ctx}
      boot={boot}
      logs={logs}
      profileDirectory={profileDirectory}
      initialPage={page}
      onSaved={onSaved}
    />,
  );
}
