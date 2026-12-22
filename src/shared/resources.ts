import type { Description, Resources } from '../../contract/v1';
import { t } from './i18n';

export let resources: Resources;

function dictionary(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === 'object' && !Array.isArray(value);
}

function table(value: unknown, test: (item: unknown) => boolean) {
  return dictionary(value) && Object.values(value).every(test);
}
const stringValue = (item: unknown) => typeof item === 'string';
const aliases = (value: unknown) => table(value, (item) => Array.isArray(item) && item.every(stringValue));

/** 先核实用于建索引的全部必需项。失败时业务模块尚未导入，重试不会沿用半张表。 */
export function acceptResources(description: Description, data: Resources) {
  const required = description.resources;
  const terms = data?.search_terms;
  const valid =
    data?.format === required.format &&
    data.revision === required.revision &&
    table(data.hero_keywords?.classic, stringValue) &&
    table(data.hero_keywords?.keywords, stringValue) &&
    (['heroes', 'tags', 'media', 'related', 'saved', 'mapNames', 'items', 'itemActions'] as const).every((name) =>
      aliases(terms?.[name]),
    ) &&
    aliases(data.skill_terms) &&
    Array.isArray(data.skill_terms.R) &&
    table(data.messages, (item) => dictionary(item) && (stringValue(item.zh) || stringValue(item.en))) &&
    table(data.labels, (item) => dictionary(item) && stringValue(item.zh) && stringValue(item.en)) &&
    [
      'map_number',
      'common_map',
      'classic',
      'ultimate_ability',
      ...Object.keys(terms.tags),
      ...Object.keys(terms.media),
    ].every((key) => Object.hasOwn(data.labels, key));
  if (!valid)
    throw new Error(
      t(
        '检索词表不完整或版本不符，请重新加载。',
        'Search resources are incomplete or out of date. Reload the workbench.',
      ),
    );
  resources = data;
}
