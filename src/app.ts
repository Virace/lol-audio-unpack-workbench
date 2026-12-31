import { capabilities, has, invalidateListing, lifetime } from './shared/runtime';
import { chooseWebSource, listenForDrops } from './shell/source-access';
import { closeMobilePlayer, stop } from './player/player';
import { deliverDirect } from './delivery/DirectExport';
import { operations } from './shared/operations';
import { ServiceDisconnected, errorText, errorWithId, type ErrorRecord } from './shared/http';
import { t } from './shared/i18n';
import { restoreLanguage } from './shared/LanguagePicker';
import { setNameSource } from './shared/game-names';
import { explainNames } from './shared/GameNameToggle';
import { directories } from './shared/paths';
import type { Task } from './tasks/task-types';
import type { Source } from './shared/game-source';
import type { SelectionItem } from './shared/track-types';
import type { ExportFormat } from './delivery/formats';
import type { Boot } from './settings/setup';
import { closeDialog, dialogSignal } from './shared/dialog';
import { applyPreferences, restoreBrowser } from './shell/startup';
import { $, problem, setPortraitSource, toast } from './shared/common';
import { chooseClient, migrationView } from './settings/setup';
import { openLibrary, openSettings } from './settings/SettingsDialog';
import { quickExport, deliver } from './delivery/ExportDialog';
import { renderShell } from './shell/Shell';
import { changePage, mode, offlinePage, searchMode, type Mode } from './shared/navigation';
import { taskController } from './tasks/task-controller';
import { mountBatch, leaveBatch, showHistory } from './batch/batch';
import { mountFind, showFavorites, suspendFind } from './find/find';
import { clearSourceTransition, playSourceTransition } from './shell/source-transition';
import { settings, loadSettings, loadStorage, persist, sessionOutput } from './settings/preferences';
import { checkHardlinks, linkHint } from './delivery/Hardlinks';
import {
  acceptStartup,
  applyClientSelection,
  initialSource,
  initOptions,
  rememberWindowSource,
} from './settings/native-startup';
import { setFavorites, archiveFavorites, refreshLibrary, prepareLibrary } from './library/favorites';
import { revealChange } from './shared/interaction';

let connecting = false;
let message: ErrorRecord | undefined;
let boot: Boot,
  profileDirectory = '';
const host = {
  source: null as Source | null,
  task: null as Task | null,
  settings,
  toast,
  choose,
  pick,
  openFolder,
  openGameSource: connectGame,
  openLibrarySource,
  quickExport: (tracks: SelectionItem[]): Promise<void> => quickExport(ctx, tracks),
  deliver: (tracks: SelectionItem[], format: ExportFormat, picked?: boolean, favorites?: boolean): void =>
    capabilities.delivery.targets.includes('task')
      ? deliver(ctx, tracks, format, picked, favorites)
      : deliverDirect(tracks, format, ctx.source?.manifest ? ctx.source.scope.source_ref : undefined),
  save,
  history: () => {
    if (mode !== 'batch') switchMode('batch');
    showHistory();
  },
  showLibrary: () => enterLibrary(),
  refresh: preferences,
};
const tasks = taskController(host, () => mode === 'batch');
const ctx = Object.assign(host, tasks.commands);

function render() {
  renderShell({
    mode,
    boot,
    attach,
    source: ctx.source,
    connecting,
    message,
    choose,
    preferences,
    openLibrary: () => openLibrary(ctx, boot),
    openGameSource: connectGame,
    openLibrarySource,
    openFind,
    openBatch,
    retry: () => (mode === 'welcome' ? init() : tasks.poll()),
  });
}

function save(changes: Partial<typeof settings> = {}) {
  Object.assign(settings, changes);
  document.body.classList.toggle('dense', settings.dense);
  render();
  return persist();
}
async function pick(kind: 'client' | 'directory'): Promise<string> {
  try {
    return await operations.pick({ kind });
  } catch (error) {
    problem(error);
    return '';
  }
}

async function openFolder(path: string, file?: string) {
  try {
    await operations.folder({ path, file });
  } catch (error) {
    problem(error);
  }
}

function switchMode(next: Exclude<Mode, 'welcome'>, manual = false, remember = true) {
  const previous = mode;
  const sourceChanged = next !== searchMode;
  if (boot?.preselection && previous === 'batch' && !sourceChanged) remember = false;
  if (previous !== next) {
    clearSourceTransition();
    closeMobilePlayer();
  }
  changePage(next);
  if (previous === 'batch' && next !== 'batch' && has('batch')) leaveBatch();
  const preview = offlinePage(next);
  const batch = next === 'batch';
  const local = next === 'favorites';
  render();
  $('welcome').hidden = true;
  $('find').hidden = batch || !!preview;
  $('batch').hidden = !batch || !!preview;
  if (preview) {
    tasks.render();
    return;
  }
  if (batch) {
    refreshLibrary();
    mountBatch($('batch'), ctx);
  } else {
    const loaded = showFavorites(local, sourceChanged);
    if (local) {
      Promise.resolve(loaded).then((ok) => {
        if (!ok || mode !== next) return;
        if (manual) void playSourceTransition('library');
        if (remember) {
          rememberWindowSource('library');
          persist({ last_source: 'library' }).catch(() => {});
        }
      });
    } else {
      window.dispatchEvent(new Event('resume-find'));
      if (remember) {
        rememberWindowSource(ctx.source?.manifest ? 'cdn' : 'game');
        persist({ last_source: 'game' }).catch(() => {});
      }
    }
  }
  if (previous !== next && (previous === 'batch' || batch || offlinePage(previous)))
    revealChange(batch ? $('batch') : $('find'));
  tasks.render();
}

function enterLibrary(manual = false, remember = true) {
  if (mode === 'favorites') return;
  if (!has('library')) {
    if (offlinePage('favorites')) switchMode('favorites');
    return;
  }
  const changed = searchMode !== 'favorites';
  prepareLibrary();
  switchMode('favorites', manual && changed, remember);
}

function attach(source: Source, manual = true, remember = true) {
  ++pendingSource;
  closeDialog();
  stop(false, 'source');
  invalidateListing();
  ctx.source = source;
  if (!remember && source.manifest) rememberWindowSource('cdn');
  setNameSource(source);
  setPortraitSource(source);
  if (has('favorites') && !source.manifest) archiveFavorites();
  if (mode === 'batch' && has('batch')) {
    if (remember) rememberWindowSource(source.manifest ? 'cdn' : 'game');
    suspendFind();
    switchMode('batch');
  } else {
    enterGame(remember);
  }
  // 单 GAME 的资料限制已在确认前和目录中说明。配对或目录来源仍报告实际缺失。
  const gameOnly = source.manifest && !source.manifest.lcu && !source.name_locales?.source;
  if (manual && !gameOnly) explainNames();
}

let mountedGame: Source | null;
function enterGame(remember = true) {
  const changed = searchMode === 'favorites';
  if (mountedGame !== ctx.source) {
    mountedGame = ctx.source;
    mountFind(ctx);
  }
  switchMode('find', false, remember);
  if (changed) void playSourceTransition('game');
}

async function applySetup(
  snapshot: Boot,
  path: string,
  locale: string,
  root: string | undefined,
  onCommit: () => void,
) {
  const signal = dialogSignal();
  const result = await applyClientSelection(operations, snapshot, path, locale, root, signal, onCommit);
  if (!result || signal.aborted) return;
  if (result.moving) {
    migrationView(() => preferences('delivery'));
    return;
  }
  if (!('source' in result)) throw new Error(t('未能打开客户端。', 'Could not open the game client.'));
  const same =
    ctx.source?.scope.client === path &&
    ctx.source?.scope.locale === locale &&
    result.source?.source_stamp === ctx.source?.source_stamp &&
    result.source?.name_stamp === ctx.source?.name_stamp &&
    result.source?.label === ctx.source?.label;
  const output = sessionOutput || result.paths.output;
  Object.assign(settings, result.paths, { output });
  closeDialog();
  if (!same) attach(result.source, true, !('temporary' in result));
  else if (mode === 'favorites') enterGame();
}

let pendingSource = 0;
async function choose(target?: 'folder'): Promise<void> {
  if (!has('setup')) return chooseWebSource(ctx.source, attach);
  const token = ++pendingSource;
  try {
    const info = await operations.init(initOptions(has('preselection'), true));
    if (token !== pendingSource) return;
    if (info.moving) return migrationView(() => preferences('delivery'));
    boot = info;
    if (!boot.onboarding && boot.outputError) return preferences('delivery');
    chooseClient(boot, applySetup.bind(null, info), ctx.source, attach, target);
  } catch (error) {
    if (token === pendingSource) problem(error);
  }
}

async function connectGame() {
  if (mode === 'find' || connecting) return;
  if (ctx.source) return enterGame();
  if (!boot?.gamePath || !boot.locale) return choose();
  const token = ++pendingSource;
  connecting = true;
  render();
  try {
    const source = await operations.open({ path: boot.gamePath, locale: boot.locale });
    if (token === pendingSource) attach(source);
  } catch (error) {
    if (token !== pendingSource || error instanceof ServiceDisconnected) return;
    toast(
      errorText(
        error,
        t('原客户端不可用，请重新选择。', 'The previous client is unavailable. Choose another client. '),
      ),
    );
    await choose();
  } finally {
    connecting = false;
    render();
  }
}

async function preferences(page: 'general' | 'player' | 'delivery' = 'general'): Promise<void> {
  if (!has('setup') || !has('profile')) return openSettings(ctx, undefined, undefined, '', page, settingsChanged);
  if (!ctx.source && !profileDirectory) return;
  let logs;
  try {
    const [info, diagnostics] = await Promise.all([
      operations.init(initOptions(has('preselection'))),
      has('diagnostics') ? operations.diagnostics() : undefined,
    ]);
    if (info.moving) return migrationView(() => preferences('delivery'));
    boot = info;
    logs = diagnostics;
  } catch (error) {
    return problem(error);
  }
  openSettings(ctx, boot, logs, profileDirectory, page, settingsChanged);
}
function settingsChanged() {
  render();
  window.dispatchEvent(new Event('preferences'));
  if (mode === 'welcome' && has('setup')) return init();
  if (offlinePage(mode)) return;
  if (mode === 'batch') switchMode(mode);
  if (mode === 'favorites') refreshLibrary();
}
function openLibrarySource() {
  ++pendingSource;
  enterLibrary(true);
}
function openFind() {
  if (mode !== 'batch' && !offlinePage(mode)) return;
  ++pendingSource;
  if (searchMode === 'favorites' || !ctx.source) enterLibrary();
  else enterGame();
}
function openBatch() {
  if ((!has('batch') && !offlinePage('batch')) || mode === 'batch' || mode === 'welcome') return;
  ++pendingSource;
  switchMode('batch');
}
async function init(): Promise<void> {
  const token = ++pendingSource;
  message = undefined;
  render();
  try {
    const info = has('setup') ? await operations.init(initOptions(has('preselection'))) : undefined;
    if (token !== pendingSource) return;
    if (info?.moving) return migrationView(() => preferences('delivery'));
    const profile = has('profile') ? await operations.profile() : undefined;
    if (token !== pendingSource) return;
    if (profile) {
      profileDirectory = profile.directory;
      const { ui_language, ...savedSettings } = profile.settings;
      restoreLanguage(ui_language);
      loadSettings(savedSettings, profile.settings_revision);
      if (has('favorites')) setFavorites(profile.favorites);
    } else restoreBrowser();
    applyPreferences();
    window.dispatchEvent(new Event('profile-loaded'));
    if (!info) {
      render();
      if (has('tasks')) void tasks.poll();
      $('welcome').hidden = false;
      return;
    }
    boot = info;
    const switchedLibrary = history.state?.openLibrary;
    const resumed = acceptStartup(boot);
    Object.assign(directories, boot.directories);
    loadStorage(boot);
    // 切库按重新打开后的实际布局检查。迁移预览会拒绝已存在的另一份库。
    if (switchedLibrary && has('hardlinkPreview') && !boot.outputError) {
      const { library, output } = settings;
      const current = () => token === pendingSource && settings.library === library && settings.output === output;
      void checkHardlinks({ library, output }, lifetime).then(
        (status) => {
          if (current()) toast(linkHint(status));
        },
        (error) => {
          if (current()) toast(errorText(error));
        },
      );
    }
    render();
    if (info.preselection?.output_error) toast(errorWithId(info.preselection.output_error));
    if (has('tasks')) tasks.showTask(boot.task, false);
    const preferred = settings.startup_source === 'last' ? settings.last_source : settings.startup_source;
    const action = initialSource(boot, preferred, resumed);
    if (boot.outputError) {
      $('welcome').hidden = false;
      message = boot.output_error ?? { error: boot.outputError };
      render();
      if (!boot.onboarding) return preferences('delivery');
      return;
    }
    if (action === 'choose' || action === 'cdn') {
      $('welcome').hidden = false;
      return;
    }
    const correctGame = (error?: unknown) => {
      $('welcome').hidden = false;
      chooseClient(info, applySetup.bind(null, info), ctx.source, attach, 'folder');
      if (error) problem(error);
    };
    if (action === 'folder') {
      if (boot.preselection) return correctGame(boot.preselection.error);
      $('welcome').hidden = false;
      return choose();
    }
    if (action === 'game' && boot.gamePath && boot.locale) {
      try {
        const source = await operations.open({ path: boot.gamePath, locale: boot.locale });
        if (token === pendingSource) attach(source, false, !info.preselection);
        return;
      } catch (error) {
        if (token !== pendingSource) return;
        if (error instanceof ServiceDisconnected) throw error;
        if (info.preselection?.kind === 'game') return correctGame(error);
        toast(
          errorText(
            error,
            t('客户端打开失败，仍可使用媒体库。', 'Could not open the client. You can still use the library. '),
          ),
        );
      }
    }
    mountFind(ctx);
    if (
      has('library') &&
      (action === 'library' ||
        (!boot.onboarding && preferred === 'library') ||
        boot.stored ||
        (has('favorites') && profile?.favorites.length))
    )
      return enterLibrary(false, !info.preselection);
    $('welcome').hidden = false;
  } catch (error) {
    if (token !== pendingSource || error instanceof ServiceDisconnected) return;
    $('welcome').hidden = false;
    problem(error);
  } finally {
    delete document.documentElement.dataset.startup;
  }
}

export function start(source?: Source) {
  listenForDrops(() => ctx.source, attach);
  if (source) {
    window.dispatchEvent(new Event('profile-loaded'));
    return attach(source);
  }
  return init();
}
export function dispose() {
  closeMobilePlayer();
  clearSourceTransition();
  ++pendingSource;
  stop(false, 'closed');
  closeDialog();
}
