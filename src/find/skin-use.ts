import { t } from '../shared/i18n';
import { label } from '../shared/labels';
import type { SkinClaim, SkinUse } from '../shared/track-types';
import { nameOf, prepareSkins, type Family, type Skin } from '../skins/skin-model';

export function skinClaims(skins: Skin[], numbers: number[], mode?: SkinClaim['mode']) {
  const claims = new Map<number, SkinClaim>();
  for (const n of numbers) {
    const skin = skins.find((s) => s.skin === n) ?? { skin: n, name: '' };
    claims.set(n, { skin, mode, group: mode === 'classic' ? -1 - n : n });
  }
  return claims;
}

// 同号只在选择器已经核实两侧关联时按一款计数。展示与归属仍按实际模式取名。
export function familyClaims(
  family: Family & { classic: NonNullable<Family['classic']> },
  selection: Map<string, number[]>,
) {
  const { ordinary, classic } = family;
  const prime = skinClaims(ordinary.skins, selection.get(ordinary.alias)!, 'ordinary');
  const other = skinClaims(classic.skins, selection.get(classic.alias)!, 'classic');
  const { groups } = prepareSkins(family, selection, false);
  for (const { variants } of groups) {
    if (variants.length !== 2) continue;
    const counterpart = prime.get(variants[0].skin);
    const variant = other.get(variants[1].skin);
    if (variant && counterpart) variant.group = counterpart.group;
  }
  return [prime, other];
}

export function skinUse(scope: Map<number, SkinClaim>, ids?: number[]): SkinUse {
  const claims: SkinClaim[] = [];
  for (const id of ids ?? []) {
    const claim = scope.get(id);
    if (claim && !claims.includes(claim)) claims.push(claim);
  }
  return { claims, count: claims.length || undefined };
}

// 只有同一次 family-media 的音频组或完全相同的事件声明才共享归属。
export function mergeSkinUse(entries: SkinUse[]): SkinUse {
  const claims = [...new Set(entries.flatMap((entry) => entry.claims))];
  const count = entries.every((entry) => entry.count) ? new Set(claims.map((s) => s.group)).size : undefined;
  return { claims, count };
}

export function skinLabels(use?: SkinUse) {
  const unverified = t('待核实', 'Unverified');
  if (!use?.claims.length) return { short: unverified, suffix: '', detail: unverified };
  const { claims, count } = use;
  const names = new Map<number, string>();
  const list = claims.map(({ skin, mode, group }) => {
    const name = nameOf(skin);
    if (!names.has(group)) names.set(group, name);
    const full = name === label('skin') + ' ' + skin.skin ? name : name + ' #' + skin.skin;
    return [mode && label(mode), full].filter(Boolean).join(' · ');
  });
  const separator = t('、', ', ');
  if (!count) list.push(unverified);
  const detail = list.join(separator);
  if (!count) return { short: unverified, suffix: '', detail };
  const values = [...names.values()];
  const short = count !== 2 ? values[0] : values[0] === values[1] ? detail : values.join(separator);
  const suffix =
    count === 1 ? '' : count === 2 ? t('共用', 'Shared') : t(`等 ${count} 款共用`, `+ ${count - 1} more · Shared`);
  return { short, suffix, detail };
}
