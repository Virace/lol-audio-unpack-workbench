import { operations } from '../shared/operations';
import { capabilities, has } from '../shared/runtime';
import { errorText, RequestFailure } from '../shared/http';
import { toast } from '../shared/common';
import { t } from '../shared/i18n';
import { saveBrowserPreferences } from './browser-preferences';
import type { Boot, Preferences as ProfilePreferences, ProfileRevision } from '../../contract/v1';
import { changedRevisions } from './native-startup';
type Preferences = Required<Omit<ProfilePreferences, 'collapsed' | 'ui_language'>>;

// 只将发生变化的偏好发给本机程序。输出目录、游戏客户端由 setup 单独管理。
const defaults: Preferences = {
  startup_source: 'game',
  display_names: 'ui',
  export_names: 'ui',
  last_source: 'game',
  ignore_revision: true,
  open_browser: false,
  hardlink: false,
  format: 'wav',
  open_after_export: false,
  theme: 'hextech',
  color_mode: 'light',
  adaptive_color: true,
  dense: false,
  sample_format: 'pcm16',
  group_type: true,
  group_event: false,
  separate: false,
  hide_base: true,
  skin_preview: true,
  skin_preview_art: 'loading',
  recent: false,
  region: false,
  save_visible: false,
  save_preview: false,
  volume: 0.2,
  muted: false,
  device: '',
  left: null,
  right: null,
  mode: 'once',
  speed: 1,
};
export const settings = { ...defaults, root: '', output: '', library: '' };
// 本窗口首次接收的 --output 只覆盖实际落点，不写回存储根，也不随刷新重放。
export let sessionOutput: string | undefined;
export function loadStorage({ paths, preselection }: Boot) {
  sessionOutput = preselection?.output;
  Object.assign(settings, paths, { output: sessionOutput || paths.output });
}
// 原始来源标签仍用于识别版本、收藏和重跑，只在显示时缩短数字版本。
export function versionLabel(label: string) {
  return settings.ignore_revision ? label?.replace(/(^| · )(\d+\.\d+)(?:\.\d+)+(?= · |$)/, '$1$2') : label;
}
let saved: Partial<Preferences> = { ...defaults };
let ready = false;
let revisions: ProfileRevision | undefined;
let queue = Promise.resolve();
export function loadSettings(values: Partial<Preferences>, revision?: ProfileRevision) {
  revisions = revision;
  // 旧版可能把关闭写进整份设置，不能把明确的 false 当成缺省。
  const initial = {
    ...defaults,
    hardlink: has('hardlinkPreview'),
    ...(has('retainWem') && { save_visible: true, save_preview: true }),
  };
  Object.assign(settings, initial, values);
  if (has('browserPreferences') || capabilities.delivery.targets.includes('task')) {
    const { formats, samples } = capabilities.delivery;
    if (formats.length && !formats.includes(settings.format)) settings.format = formats[0];
    if (samples?.length && !samples.includes(settings.sample_format)) settings.sample_format = samples[0];
  }
  saved = { ...initial, ...values, format: settings.format, sample_format: settings.sample_format };
  ready = true;
}
export async function updateProfile(changes: Partial<ProfilePreferences>) {
  const current = revisions;
  const result = await operations.profileUpdate({ settings: changes, ...changedRevisions(current, changes) });
  if (result?.ok !== true)
    throw new Error(
      t('本机设置未确认保存，请刷新后重试。', 'Settings were not confirmed. Refresh and try again.'),
    );
  if (current && result.settings_revision) {
    Object.assign(current, changedRevisions(result.settings_revision, changes).settings_revision);
  }
}
function write(changes: Partial<Preferences>) {
  return queue.then(async () => {
    if (has('browserPreferences')) return saveBrowserPreferences(changes);
    // 没有持久化能力的宿主仍可在本次挂载中调整外观与行高。
    if (has('profile')) await updateProfile(changes);
  });
}

// 设置窗口和即时保存共用白名单，避免旧后端收到不支持的偏好。
function changedPreferences(next: Partial<Preferences>, previous: Partial<Preferences>) {
  const keys = (Object.keys(defaults) as (keyof Preferences)[]).filter(
    (key) =>
      next[key] !== undefined &&
      next[key] !== previous[key] &&
      ((key !== 'display_names' && key !== 'export_names') || has('gameNames')) &&
      ((key !== 'skin_preview' && key !== 'skin_preview_art') || has('skinArt')),
  );
  return { keys, changes: Object.fromEntries(keys.map((key) => [key, next[key]])) };
}

// 设置弹窗的草稿只在写入成功后合入。失败时不能被之后的音量、设备等即时保存顺带写入。
export function commitPreferences(draft: Partial<Preferences>) {
  const { keys, changes } = changedPreferences(draft, settings);
  if (!keys.length) return queue;
  // 旧版只用一个键，首次切到海克斯时也要记住清爽原先的跟随系统选择。
  if (!revisions && ('theme' in changes || 'color_mode' in changes)) {
    changes.theme = draft.theme ?? settings.theme;
    changes.color_mode = draft.color_mode ?? settings.color_mode;
  }
  const request = write(changes).then(() => {
    Object.assign(settings, changes);
    Object.assign(saved, changes);
  });
  queue = request.catch(() => {});
  return request;
}

export function persist(patch: Partial<Preferences> = {}) {
  Object.assign(settings, patch);
  if (!ready) return Promise.resolve();
  const { keys, changes } = changedPreferences(settings, saved);
  if (!keys.length) return queue;
  Object.assign(saved, changes);
  const request = write(changes);
  queue = request.catch((error) => {
    // 过期的草稿只提醒刷新，不能由下一次无关设置的保存顺带重试。
    if (!(error instanceof RequestFailure && error.record.error_code === 'setup_changed'))
      for (const key of keys) if (saved[key] === changes[key]) delete saved[key];
    toast(errorText(error, t('本地设置未能保存 · ', 'Could not save local settings · ')));
  });
  return request;
}
