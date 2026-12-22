import type { ExtensionName, Feature, MethodName } from '../../contract/v1';

// HTTP 名称只在此登记。对外扩展以具名方法调用，启动前按声明逐项检查。
export const features = {
  init: 'setup',
  profile: 'profile',
  'profile-update': 'profile',
  'archive-favorite': 'favorites',
  'inspect-client': 'setup',
  setup: 'setup',
  'storage-preview': 'setup',
  migration: 'migration',
  pick: 'picker',
  folder: 'folder',
  diagnostics: 'diagnostics',
  'page-error': 'diagnostics',
  relations: 'relations',
  'skin-sharing': 'sharing',
  'skin-family': 'family',
  'family-media': 'family',
  items: 'items',
  ownership: 'ownership',
  locate: 'locate',
  portrait: 'portraits',
  cover: 'cover',
  'item-icon': 'items',
  parameters: 'parameters',
  library: 'library',
  'library-usage': 'library',
  'batch-music': 'batch',
  'export-preview': 'exportPreview',
  'save-single': 'saveSingle',
  task: 'tasks',
  cancel: 'cancel',
  retry: 'retry',
  'retry-failed': 'retry',
  repeat: 'history',
  log: 'reports',
  report: 'reports',
  exports: 'history',
  'task-detail': 'history',
  'clear-exports': 'history',
} as const satisfies Record<ExtensionName, Feature>;
export const extensions = Object.keys(features) as ExtensionName[];
export function methodName<K extends ExtensionName>(key: K) {
  return key.replace(/-([a-z])/g, (_, c: string) => c.toUpperCase()) as MethodName<K>;
}
