import type { Preferences } from '../../contract/v1';
import { capabilities, has } from '../shared/runtime';

const key = 'lau.preferences.v1';
const boolean = (value: unknown) => typeof value === 'boolean';
const width = (value: unknown) =>
  value === null || (typeof value === 'number' && Number.isFinite(value) && value > 0);
const names = (value: unknown) => has('gameNames') && (value === 'ui' || value === 'audio');

// 仅保留工作台能解释的偏好。路径、设备和本机存储选项不进入站点存储。
const allowed = {
  ui_language: ['auto', 'zh', 'en'],
  display_names: names,
  export_names: names,
  theme: ['clean', 'hextech'],
  color_mode: ['light', 'dark', 'auto'],
  adaptive_color: boolean,
  dense: boolean,
  left: width,
  right: width,
  hide_base: boolean,
  ignore_revision: boolean,
  recent: boolean,
  skin_preview: (v) => has('skinArt') && boolean(v),
  skin_preview_art: (v) => has('skinArt') && (v === 'loading' || v === 'tile'),
  volume: (v) => typeof v === 'number' && v >= 0 && v <= 1,
  muted: boolean,
  mode: ['once', 'continuous', 'list', 'loop', 'random'],
  speed: [0.5, 0.75, 1, 1.5],
  region: boolean,
  format: (v) => capabilities.delivery.formats.some((f) => f === v),
  sample_format: (v) => !!capabilities.delivery.samples?.some((f) => f === v),
  group_type: boolean,
  group_event: boolean,
} satisfies Partial<Record<keyof Preferences, unknown[] | ((value: unknown) => boolean)>>;

function sanitize(input: unknown): Partial<Preferences> {
  if (!input || typeof input !== 'object') return {};
  const values = input as Record<string, unknown>;
  return Object.fromEntries(
    Object.entries(allowed)
      .filter(([name, rule]) =>
        typeof rule === 'function' ? rule(values[name]) : rule.some((v) => v === values[name]),
      )
      .map(([name]) => [name, values[name]]),
  );
}

export function browserPreferences(): Partial<Preferences> {
  if (!has('browserPreferences')) return {};
  try {
    return sanitize(JSON.parse(localStorage.getItem(key) ?? '{}'));
  } catch {
    // 站点数据损坏或隐私设置禁用存储时，仍可用默认值启动。写入失败由原设置入口提示。
    return {};
  }
}

export function saveBrowserPreferences(changes: Partial<Preferences>) {
  if (!has('browserPreferences')) return;
  const patch = sanitize(changes);
  if (Object.keys(patch).length) localStorage.setItem(key, JSON.stringify({ ...browserPreferences(), ...patch }));
}
