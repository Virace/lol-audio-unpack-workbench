import type { Boot, Preferences, ProfileRevision, RememberedClient } from '../../contract/v1';
import type { operations } from '../shared/operations';

type WindowSource = 'game' | 'library' | 'cdn';
type Navigation = Pick<History, 'state' | 'replaceState'>;
type Startup = { id: string; source?: WindowSource };

/** 当前历史条目随刷新保留，但新打开的窗口不共享它。不保存路径、文件或清单。 */
export function initOptions(supported: boolean, discover = false, navigation: Navigation = history) {
  const id = supported && navigation.state?.lauStartup?.id;
  return {
    ...(!discover && { discover: false }),
    ...(typeof id === 'string' && id && { accepted_preselection: id }),
  };
}

export function acceptStartup(boot: Boot, navigation: Navigation = history) {
  const { openLibrary, lauStartup, ...other } = navigation.state ?? {};
  const startup: Startup | undefined = boot.preselection
    ? { id: boot.preselection.id }
    : boot.accepted_preselection && boot.accepted_preselection === lauStartup?.id
      ? lauStartup
      : undefined;
  if (openLibrary || startup !== lauStartup) {
    if (startup) other.lauStartup = startup;
    navigation.replaceState(other, '');
  }
  return openLibrary ? 'library' : startup?.source;
}

export function rememberWindowSource(source: WindowSource, navigation: Navigation = history) {
  const previous: Startup | undefined = navigation.state?.lauStartup;
  if (previous && previous.source !== source)
    navigation.replaceState({ ...navigation.state, lauStartup: { id: previous.id, source } }, '');
}

export function initialSource(
  boot: Boot,
  preferred: Preferences['last_source'],
  resumed: WindowSource | undefined,
) {
  if (resumed === 'library') return 'library';
  if (resumed === 'cdn' || boot.preselection?.kind === 'locale') return 'choose';
  if (boot.preselection?.kind === 'cdn') return 'cdn';
  if (boot.explicitGame && (boot.preselection?.error || !boot.locale || boot.onboarding)) return 'folder';
  if ((boot.explicitGame || (resumed ?? preferred) === 'game') && boot.gamePath && boot.locale) return 'game';
  return 'default';
}

/** 每次只带界面实际修改的键。保存成功只能更新这批键的基线。 */
export function changedRevisions(revisions: ProfileRevision | undefined, changes: Partial<Preferences>) {
  if (!revisions) return {};
  const settings_revision: ProfileRevision = {};
  for (const key of Object.keys(changes) as (keyof Preferences)[])
    if (revisions[key] !== undefined) settings_revision[key] = revisions[key];
  return { settings_revision };
}

export function setupRevision(boot?: Boot) {
  return boot?.settings_revision ? { settings_revision: boot.settings_revision } : {};
}

/** HTTP 返回的首选和候选是两个对象。按服务端校正后的目录匹配，空串表示仍待选配音。 */
export function clientLocale(client: RememberedClient, active: RememberedClient | null, locale: string) {
  return client.path === active?.path ? locale : undefined;
}

/** 只有发起切库的窗口仍在等待时才刷新，迟到的提交不能接管后开的来源。 */
export async function applyLibrarySelection(
  api: Pick<typeof operations, 'setup'>,
  boot: Boot | undefined,
  root: string,
  signal: AbortSignal,
  navigation: Navigation = history,
  page: Pick<Location, 'reload'> = location,
) {
  if (signal.aborted) return;
  await api.setup({ action: 'library', root, ...setupRevision(boot) }, signal);
  if (signal.aborted) return;
  navigation.replaceState({ ...navigation.state, openLibrary: true }, '');
  page.reload();
}

/** 同一预选目录补选配音只打开一次。首次确认单独保存存储位置，不能连带保存启动参数。 */
export async function applyClientSelection(
  api: Pick<typeof operations, 'setup' | 'open'>,
  boot: Boot,
  path: string,
  locale: string,
  root: string | undefined,
  signal: AbortSignal,
  onCommit?: () => void,
) {
  const revision = setupRevision(boot);
  async function commit(input: Parameters<typeof api.setup>[0]) {
    if (signal.aborted) return;
    onCommit?.();
    const result = await api.setup(input, signal);
    if (!signal.aborted) return result;
  }
  if (boot.preselection?.kind !== 'game' || boot.client?.path !== path) {
    return commit(
      root === undefined
        ? { action: 'client', path, locale, ...revision }
        : { action: 'onboard', path, locale, root, ...revision },
    );
  }
  const source = await api.open({ path, locale }, signal);
  if (signal.aborted) return;
  const stored =
    root === undefined
      ? boot
      : await commit({ action: 'output', root, onboarding: true, previous_root: boot.custom, ...revision });
  if (!stored || signal.aborted) return;
  if (stored.moving) return stored;
  return { moving: false, temporary: true, source, paths: stored.paths } as const;
}
