import { t } from '../shared/i18n';
import { skinName } from '../shared/track-labels';
import { localizedName } from '../shared/game-names';
import type { Skin, SkinLink as Link, SkinSharing as Sharing } from '../../contract/v1/operations';

export type { Skin, Sharing };
// 每个来源单独保存皮肤序号。null 表示整个来源，缺少键表示没有选中。
export type SkinSelection = Map<string, number[] | null>;
export type Side = { alias: string; skins: Skin[]; sharing?: Sharing | null; special?: string };
export type Family = { ordinary: Side; classic?: Side; links?: Link[] };
export type Variant = Skin & {
  id: number;
  alias: string;
  classic: boolean;
  special?: string;
  types?: string[] | null;
  shared?: number;
  link?: Link;
  repeat: boolean;
  sibling?: number;
};
export type SkinRow = {
  item: Variant;
  child: boolean;
  fold?: string;
  open?: boolean;
  hint?: string;
};

export const nameOf = (skin: Skin) => skinName(localizedName(skin), skin.skin);
export const modeName = (variant: Variant) =>
  variant.classic || variant.special ? t('经典模式', 'Classic') : t('普通模式', 'Standard');

// 旧来源可能只给序号。经典模式临时使用独立的选择键，不把它显示或传回提供方。
const optionKey = (skin: Skin, classic: boolean) => skin.id ?? (classic ? -(skin.skin + 1) : skin.skin);

// 独立款与同模式中的重复款是两条独立证据。例如经典 301/302 相对普通都有新增，彼此共用。
export function audioEvidence(skin: number, sharing?: Sharing | null, classic = false, link?: Link) {
  const local = sharing?.independent?.[skin];
  const sibling = local?.length === 0 ? sharing?.shared?.[skin] : undefined;
  const types = classic ? link?.independent : local;
  const repeat = classic
    ? link?.positions !== 0 && (link?.unique_positions === 0 || link?.same === true || types?.length === 0)
    : !!skin && local?.length === 0;
  return { types, repeat, sibling, shared: classic ? undefined : sibling, link };
}

export function prepareSkins(family: Family, selected: SkinSelection, music: boolean) {
  const variants: Variant[] = [];
  const initial = new Set<number>();
  const links = new Map(family.links?.map((link) => [link.skin, link]));
  for (const side of [family.ordinary, family.classic]) {
    if (!side) continue;
    const classic = side === family.classic;
    const ids = selected.get(side.alias);
    for (const skin of side.skins) {
      const id = optionKey(skin, classic);
      const link = classic ? links.get(skin.skin) : undefined;
      variants.push({
        ...skin,
        id,
        alias: side.alias,
        classic,
        special: side.special,
        ...audioEvidence(skin.skin, side.sharing, classic, link),
      });
      if (ids === null || ids?.includes(skin.skin)) initial.add(id);
    }
  }
  const shared = variants.some((s) => s.sibling != null || s.repeat);
  const independent = !music && variants.some((s) => s.types != null || s.link?.unique_positions != null);
  return { family, variants, initial, independent, shared };
}

export function selectedSkins(family: Family, ids: Set<number>, allowAll: boolean) {
  const result: SkinSelection = new Map();
  for (const side of [family.ordinary, family.classic]) {
    if (!side) continue;
    const numbers = side.skins.filter((s) => ids.has(optionKey(s, side === family.classic))).map((s) => s.skin);
    if (numbers.length) {
      result.set(side.alias, allowAll && numbers.length === side.skins.length ? null : numbers);
    }
  }
  return result;
}

function matchesSkin(skin: Skin, query: string) {
  if (!query) return true;
  if (/^#?\d+$/.test(query)) {
    const number = Number(query.replace('#', ''));
    return skin.skin === number || skin.id === number;
  }
  const aliases = skin.skin === 0 ? '原皮肤 base skin' : '皮肤 ' + skin.skin + ' skin ' + skin.skin;
  return [skin.name, skin.localized?.zh?.name, skin.localized?.en?.name, aliases]
    .join(' ')
    .toLowerCase()
    .includes(query);
}

// events_same 只比较经典款与对应普通款，不能用于同模式的主款和炫彩。
function sharedWithDifferentEvents({ link }: Variant) {
  return link?.prime != null && link.same === true && link.events_same === false;
}

// 折叠只改变呈现。每行对应一个真实来源，展开、搜索与全选不替用户补进另一模式。
export function skinRows(
  variants: Variant[],
  mode: string,
  query: string,
  only: boolean,
  collapse: boolean,
  expanded: Map<number, boolean>,
  current?: number,
) {
  const items = mode ? variants.filter((s) => mode === s.alias) : variants;
  const bySide = new Map(items.map((s) => [`${s.classic}/${s.skin}`, s]));
  const byId = new Map(items.map((s) => [s.id, s]));
  const children = new Map<number, Variant[]>();
  const parents = new Map<number, number>();
  for (const item of items) {
    const link = item.link;
    // 先保留相对普通版的差异，再按本模式已证实的共享关系收起炫彩。
    const peer =
      item.repeat && link?.same === true && link.prime != null ? bySide.get('false/' + link.prime) : undefined;
    const sibling = item.sibling == null ? undefined : bySide.get(`${item.classic}/${item.sibling}`);
    const parent = peer ?? sibling;
    if (!parent || parent === item) continue;
    let ancestor: number | undefined = parent.id;
    while (ancestor !== undefined && ancestor !== item.id) ancestor = parents.get(ancestor);
    if (ancestor === item.id) continue;
    parents.set(item.id, parent.id);
    const group = children.get(parent.id) ?? [];
    group.push(item);
    children.set(parent.id, group);
  }
  const rows: SkinRow[] = [];
  function append(item: Variant, child: boolean, revealed: boolean) {
    const { id } = item;
    const kids = children.get(id) ?? [];
    const matched = matchesSkin(item, query);
    const anchored = current === id || !!query;
    const base = !item.skin && (!item.classic || !parents.has(id));
    const show = matched && (base || anchored || revealed || !item.repeat || !only);
    const open = expanded.get(id) ?? (!collapse && (!only || kids.some((kid) => !kid.repeat)));
    if (show) {
      const hints: string[] = [];
      if (sharedWithDifferentEvents(item))
        hints.push(t('音频共用，事件声明不同', 'Shared audio, different events'));
      if (!query && !item.classic && kids.some(sharedWithDifferentEvents))
        hints.push(t('经典音频共用，事件声明不同', 'Classic shares audio, different events'));
      const parent = item.parent == null ? undefined : byId.get(item.parent);
      if (!child && parent?.skin) hints.push(t('主款 ', 'Parent skin ') + nameOf(parent));
      const count = kids.length;
      rows.push({
        item,
        child,
        open,
        hint: hints.join(' · '),
        fold: count && !query ? t(`${count} 款`, count === 1 ? '1 skin' : count + ' skins') : undefined,
      });
    }
    for (const kid of kids) {
      if (!show || open || query || kid.id === current)
        append(kid, show && !query, show && open && expanded.get(id) === true);
    }
  }
  for (const item of items) if (!parents.has(item.id)) append(item, false, false);
  return rows;
}
