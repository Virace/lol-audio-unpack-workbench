import { capabilities, has, invalidateListing } from './shared/runtime';
import { chooseAccess, cancelChoice } from './shell/source-access';
import type { ChooseInput } from '../contract/v1';
import { stop } from './player/player';
import { deliverDirect } from './delivery/DirectExport';
import { operations } from './shared/operations';
import { ServiceDisconnected, errorText, type ErrorRecord } from './shared/http';
import { languagePreference, setLanguage, t } from './shared/i18n';
import { namingNote, restoreLanguage } from './shared/LanguagePicker';
import { setNameSource, nameFallback } from './shared/game-names';
import { explainNames } from './shared/GameNameToggle';
import { directories } from './shared/paths';
import type { Task } from './tasks/task-types';
import type { Source } from './shared/game-source';
import type { SelectionItem } from './shared/track-types';
import type { ExportFormat } from './delivery/formats';
import type { Boot } from './settings/setup';
import { closeDialog } from './shared/dialog';
import { appearance } from './shell/Studio';
import { $, problem, setPortraitSource, toast } from './shared/common';
import { chooseClient, migrationView } from './settings/setup';
import { openLibrary, openSettings } from './settings/SettingsDialog';
import { quickWav, deliver } from './delivery/ExportDialog';
import { renderShell } from './shell/Shell';
import { changePage, mode, searchMode, type Mode } from './shared/navigation';
import { taskController } from './tasks/task-controller';
import { mountBatch, leaveBatch, showHistory } from './batch/batch';
import { mountFind, showFavorites, gameEntry, resumeGame, suspendFind, locateBookmark } from './find/find';
import { clearSourceTransition, playSourceTransition } from './shell/source-transition';
import { settings, loadSettings, persist } from './settings/preferences';
import { browserPreferences } from './settings/browser-preferences';
import { setFavorites, archiveFavorites, refreshLibrary, prepareLibrary, libraryEntry } from './library/favorites';
import { revealChange } from './shared/interaction';
import './shared/controls';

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
  quickWav: (tracks: SelectionItem[]): Promise<void> => quickWav(ctx, tracks),
  deliver: (tracks: SelectionItem[], format: ExportFormat, picked?: boolean, favorites?: boolean): void =>
    capabilities.delivery.targets.includes('task')
      ? deliver(ctx, tracks, format, picked, favorites)
      : deliverDirect(tracks, format),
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
    access,
    attach,
    source: ctx.source,
    connecting,
    message,
    save,
    locateBookmark,
    choose,
    preferences,
    openLibrary: () => openLibrary(ctx),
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

function switchMode(next: Exclude<Mode, 'welcome'>, manual = false) {
  const previous = mode;
  const sourceChanged = next !== searchMode;
  if (previous !== next) clearSourceTransition();
  changePage(next);
  if (previous === 'batch' && next !== 'batch') leaveBatch();
  const batch = next === 'batch';
  const local = next === 'favorites';
  render();
  $('welcome').hidden = true;
  $('find').hidden = batch;
  $('batch').hidden = !batch;
  if (batch) {
    refreshLibrary();
    mountBatch($('batch'), ctx);
  } else {
    const loaded = showFavorites(local, sourceChanged);
    if (local) {
      Promise.resolve(loaded).then((ok) => {
        if (!ok || mode !== next) return;
        if (manual) void playSourceTransition('library');
        persist({ last_source: 'library' }).catch(() => {});
      });
    } else {
      window.dispatchEvent(new Event('resume-find'));
      persist({ last_source: 'game' }).catch(() => {});
    }
  }
  if (previous !== next && (previous === 'batch' || batch)) revealChange(batch ? $('batch') : $('find'));
  tasks.render();
}

function enterLibrary(manual = false) {
  if (!has('library') || mode === 'favorites') return;
  const changed = searchMode !== 'favorites';
  if (changed) prepareLibrary(manual && mode === 'find' ? gameEntry() : null);
  switchMode('favorites', manual && changed);
}

function attach(source: Source, manual = true) {
  closeDialog();
  stop();
  invalidateListing();
  ctx.source = source;
  setNameSource(source);
  setPortraitSource(source);
  if (has('favorites')) archiveFavorites();
  if (mode === 'batch') {
    suspendFind();
    switchMode('batch');
  } else {
    enterGame();
  }
  if (manual) explainNames();
}

let mountedGame: Source | null;
function enterGame() {
  const changed = searchMode === 'favorites';
  const target = changed ? libraryEntry() : null;
  if (mountedGame !== ctx.source) {
    mountedGame = ctx.source;
    mountFind(ctx, target);
  } else if (changed) resumeGame(target);
  switchMode('find');
  if (changed) void playSourceTransition('game');
}

async function applySetup(path: string, locale: string, root?: string) {
  const result = await operations.setup(
    root === undefined ? { action: 'client', path, locale } : { action: 'onboard', path, locale, root },
  );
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
  Object.assign(settings, result.paths);
  closeDialog();
  if (!same) attach(result.source);
  else if (mode === 'favorites') enterGame();
}

let pendingSource = 0;
function access(input: ChooseInput) {
  if (!has('setup')) void chooseAccess(input, attach);
}

async function choose(): Promise<void> {
  if (!has('setup')) return access({ kind: 'pick' });
  const token = ++pendingSource;
  try {
    const info = await operations.init();
    if (token !== pendingSource) return;
    if (info.moving) return migrationView(() => preferences('delivery'));
    boot = info;
    if (!boot.onboarding && boot.outputError) return preferences('delivery');
    chooseClient(boot, applySetup);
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
  if (has('browserPreferences')) return openSettings(ctx, undefined, undefined, '', page, settingsChanged);
  if (!has('setup') || !has('profile') || (!ctx.source && !profileDirectory)) return;
  let logs;
  try {
    const [info, diagnostics] = await Promise.all([
      operations.init({ discover: false }),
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
  if (mode === 'batch') switchMode(mode);
  if (mode === 'favorites') refreshLibrary();
}
function openLibrarySource() {
  ++pendingSource;
  enterLibrary(true);
}
function openFind() {
  if (mode !== 'batch') return;
  ++pendingSource;
  if (searchMode === 'favorites' || !ctx.source) enterLibrary();
  else enterGame();
}
function openBatch() {
  if (!has('batch') || mode === 'batch' || mode === 'welcome') return;
  ++pendingSource;
  switchMode('batch');
}
async function init(): Promise<void> {
  message = undefined;
  render();
  try {
    const info = has('setup') ? await operations.init({ discover: false }) : undefined;
    if (info?.moving) return migrationView(() => preferences('delivery'));
    const profile = has('profile') ? await operations.profile() : undefined;
    if (profile) {
      profileDirectory = profile.directory;
      const { ui_language, ...savedSettings } = profile.settings;
      restoreLanguage(ui_language);
      loadSettings(savedSettings);
      if (has('favorites')) setFavorites(profile.favorites);
    } else if (has('browserPreferences')) {
      const { ui_language, ...savedSettings } = browserPreferences();
      restoreLanguage(ui_language);
      loadSettings(savedSettings);
    }
    appearance(settings);
    document.body.classList.toggle('dense', settings.dense);
    render();
    window.dispatchEvent(new Event('profile-loaded'));
    if (!info) {
      if (has('tasks')) void tasks.poll();
      $('welcome').hidden = false;
      return;
    }
    boot = info;
    Object.assign(directories, boot.directories);
    Object.assign(settings, boot.paths);
    if (has('tasks')) tasks.showTask(boot.task, false);
    const opened = history.state?.openLibrary;
    if (opened) history.replaceState(null, '');
    const preferred = settings.startup_source === 'last' ? settings.last_source : settings.startup_source;
    if (boot.outputError) {
      $('welcome').hidden = false;
      message = boot.output_error ?? { error: boot.outputError };
      render();
      if (!boot.onboarding) return preferences('delivery');
      return;
    }
    if (!opened && boot.explicitGame && (!boot.locale || boot.onboarding)) {
      $('welcome').hidden = false;
      return choose();
    }
    if (!opened && (boot.explicitGame || preferred === 'game') && boot.gamePath && boot.locale) {
      try {
        const source = await operations.open({ path: boot.gamePath, locale: boot.locale });
        return attach(source, false);
      } catch (error) {
        if (error instanceof ServiceDisconnected) throw error;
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
      (opened || preferred === 'library' || boot.stored || (has('favorites') && profile?.favorites.length))
    )
      return enterLibrary();
    $('welcome').hidden = false;
  } catch (error) {
    if (error instanceof ServiceDisconnected) return;
    $('welcome').hidden = false;
    problem(error);
  } finally {
    delete document.documentElement.dataset.startup;
  }
}

window.addEventListener('languagechange', () => {
  if (languagePreference() === 'auto' && setLanguage('auto')) toast(nameFallback() || namingNote());
});
window.addEventListener('language-save-error', (event) => toast((event as CustomEvent<string>).detail));

export function start() {
  return init();
}
export function dispose() {
  clearSourceTransition();
  ++pendingSource;
  cancelChoice();
  stop();
  closeDialog();
}
