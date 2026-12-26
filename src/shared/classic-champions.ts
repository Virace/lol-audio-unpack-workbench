import type { ClassicResult } from '../../contract/v1';
import { expireManifest, type Source, type Entry } from './game-source';
import { errorText } from './http';
import { t } from './i18n';
import { operations } from './operations';
import { has, lifetime } from './runtime';

type Catalog = { entries: Entry[]; checked: Set<string>; complete: boolean };
export type ClassicWarning = () => string;

// 每次打开独立持有已核实的增量。原名单仍用于判断草稿、来源和配音是否发生变化。
const catalogs = new WeakMap<Source, Catalog>();
export const championEntries = (source: Source) => catalogs.get(source)?.entries ?? source.entries;
export const needsCheck = (source: Source, champion?: string) => {
  if (!source.manifest?.lcu || !has('classicChampions')) return false;
  const catalog = catalogs.get(source);
  return !catalog?.complete && !(champion && catalog?.checked.has(champion));
};

export function classicLimit(source: Source): ClassicWarning | undefined {
  if (!source.manifest || source.entries.some((e) => e.special)) return;
  if (!source.manifest.lcu)
    return () => t('未提供 LCU，无法核对经典模式。', 'Classic mode cannot be verified without LCU.');
  if (!has('classicChampions'))
    return () =>
      t(
        '当前服务仅提供初始名单，无法核对经典模式。',
        'This backend only provides the initial roster. Classic mode cannot be verified.',
      );
}

function merge(source: Source, result: ClassicResult, champion?: string): ClassicWarning | undefined {
  if (result?.metadata === false && result.entries?.length === 0 && result.missing?.length === 0)
    return () => t('缺少配套资料，无法核对经典模式。', 'Missing metadata. Classic mode could not be verified.');
  if (result?.metadata !== true || !Array.isArray(result.entries) || !Array.isArray(result.missing))
    return () => t('经典模式名单无效，请重试。', 'Invalid Classic roster. Try again.');
  const catalog = catalogs.get(source) ?? { entries: source.entries, checked: new Set<string>(), complete: false };
  const byId = new Map(catalog.entries.map((e) => [e.id, e]));
  const byNumber = new Map(catalog.entries.filter((e) => e.group === 'champion').map((e) => [e.number, e.id]));
  const linked = new Map(catalog.entries.filter((e) => e.special).map((e) => [e.prime_alias, e.id]));
  const unresolved = new Set(result.missing);
  const additions: Entry[] = [];
  let missing = result.missing.length;
  for (const row of result.entries) {
    const prime = byId.get(row?.prime_alias);
    const prior = byId.get(row?.id);
    if (
      !prime ||
      prime.special ||
      prime.group !== 'champion' ||
      prime.number !== row.prime_id ||
      (champion && prime.id !== champion) ||
      !Number.isSafeInteger(row.prime_id) ||
      row.group !== 'champion' ||
      typeof row.special !== 'string' ||
      !row.special ||
      typeof row.name !== 'string' ||
      !row.name ||
      typeof row.id !== 'string' ||
      !row.id ||
      !Number.isSafeInteger(row.number) ||
      (prior && (prior.prime_alias !== prime.id || prior.number !== row.number)) ||
      (byNumber.has(row.number) && byNumber.get(row.number) !== row.id) ||
      (linked.has(prime.id) && linked.get(prime.id) !== row.id) ||
      unresolved.has(row.id)
    ) {
      missing++;
      continue;
    }
    if (prior) continue;
    additions.push(row);
    byId.set(row.id, row);
    byNumber.set(row.number, row.id);
    linked.set(prime.id, row.id);
    catalog.checked.add(prime.id);
  }
  if (additions.length) catalog.entries = [...catalog.entries, ...additions];
  if (!missing) {
    if (champion) catalog.checked.add(champion);
    else catalog.complete = true;
  }
  catalogs.set(source, catalog);
  if (missing) {
    const examples = result.missing.slice(0, 3).join(', ');
    return () =>
      [
        t(
          `有 ${missing} 个经典模式条目未核实，仅列出已核实的范围。`,
          `${missing} Classic entries unverified. Only verified entries are listed.`,
        ),
        examples,
      ]
        .filter(Boolean)
        .join(' · ');
  }
}

export async function checkClassics(source: Source, signal: AbortSignal, champion?: string) {
  if (!needsCheck(source, champion) || signal.aborted) return;
  const { source_ref, source_stamp, locale } = source.scope;
  if (!source_ref || !source_stamp) return;
  const scope = { source_ref, source_stamp, locale };
  try {
    const result = await operations.classicChampions(
      champion ? { scope, champion } : { scope, all: true },
      signal,
    );
    if (!signal.aborted && !lifetime.aborted) return merge(source, result, champion);
  } catch (error) {
    if (signal.aborted || lifetime.aborted) return;
    if (error && typeof error === 'object' && 'error_code' in error && error.error_code === 'expired')
      expireManifest(scope);
    return () =>
      t('经典模式核对失败，仅列出已核实的范围。', 'Classic check failed. Only verified entries are listed. ') +
      errorText(error);
  }
}
