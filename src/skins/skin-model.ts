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
  order: number;
  special?: string;
  types?: string[] | null;
  shared?: number;
  positions?: number | null;
  unique?: number | null;
  sameSkin?: number | null;
  duplicate?: boolean;
};
type Group = { id: number; variants: Variant[]; link?: Link };
export type SkinRow = {
  id: number;
  items: Variant[];
  child: boolean;
  fold?: string;
  open?: boolean;
  split?: boolean;
  link?: Link;
  hint?: string;
  modeRow?: boolean;
  unavailable?: boolean;
};
type SkinNode = Pick<SkinRow, 'id' | 'items' | 'split' | 'link'> & { kids: SkinNode[]; folded: boolean };

export const nameOf = (skin: Skin) => skinName(localizedName(skin), skin.skin);
export const modeName = (variant: Variant) =>
  variant.classic || variant.special ? t('经典模式', 'Classic') : t('普通模式', 'Standard');

// 旧来源可能只给序号。经典模式临时使用独立的选择键，不把它显示或传回提供方。
const optionKey = (skin: Skin, classic: boolean) => skin.id ?? (classic ? -(skin.skin + 1) : skin.skin);

// 只合并已核对关联且序号相同的款式，其他经典炫彩留在各自的主款下。
function skinGroups({ ordinary, classic, links = [] }: Family) {
  const linked = new Map(links.map((link) => [link.skin, link]));
  const groups: Group[] = [];
  const prime = new Map<number, Group>();
  for (const side of [ordinary, classic]) {
    if (!side) continue;
    for (const [order, skin] of side.skins.entries()) {
      const isClassic = side === classic;
      const link = isClassic ? linked.get(skin.skin) : undefined;
      const types = side.sharing?.independent?.[skin.skin];
      // 经典款式之间可以共用同一组新增声音，不能用款间关系覆盖相对普通版的差异。
      const shared = !isClassic && types?.length === 0 ? side.sharing?.shared?.[skin.skin] : undefined;
      const variant: Variant = {
        ...skin,
        id: optionKey(skin, isClassic),
        order,
        alias: side.alias,
        classic: isClassic,
        special: side.special,
        types: isClassic ? link?.independent : types,
        duplicate: isClassic && link?.unique_positions === 0 && !!link.positions,
        shared,
        positions: link?.positions,
        unique: link?.unique_positions,
        sameSkin: link?.same_skin_positions,
      };
      const paired = prime.get(skin.skin);
      if (link?.prime === skin.skin && link.same != null && link.events_same != null && paired) {
        paired.variants[0].positions = link.prime_positions;
        paired.variants.push(variant);
        paired.link = link;
      } else {
        const group = { id: variant.id, variants: [variant] };
        groups.push(group);
        if (!isClassic) prime.set(skin.skin, group);
      }
    }
  }
  return groups;
}

export function prepareSkins(family: Family, selected: SkinSelection, music: boolean) {
  const groups = skinGroups(family);
  const variants = groups.flatMap((group) => group.variants);
  const initial = new Set<number>();
  const parentGroups = new Map<number, number>();
  for (const group of groups) {
    for (const variant of group.variants) {
      parentGroups.set(variant.id, group.id);
      const ids = selected.get(variant.alias);
      if ((ids === null && !variant.duplicate) || ids?.includes(variant.skin)) initial.add(variant.id);
    }
  }
  const expanded = new Map<number, boolean>();
  if (initial.size < variants.length) {
    for (const variant of variants) {
      if (!initial.has(variant.id) || variant.shared == null || variant.parent == null) continue;
      const parent = parentGroups.get(variant.parent);
      if (parent != null) expanded.set(parent, true);
    }
  }
  const shared = variants.some((s) => s.shared != null);
  const independent = !music && variants.some((s) => s.types != null);
  return { family, groups, initial, expanded, independent, shared };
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

function skinTree(groups: Group[], mode: string, query: string, foldBase: boolean) {
  const nodes: SkinNode[] = [];
  const byId = new Map<number, SkinNode>();
  for (const { id, variants, link } of groups) {
    let items = variants.filter((s) => !mode || s.alias === mode);
    // 完整 ID 精确定位某一侧，序号或名称可以匹配整款。
    if (/^#?\d{4,}$/.test(query)) items = items.filter((s) => matchesSkin(s, query));
    if (!items.length) continue;
    const split = items.length > 1 && (link?.same !== true || items.some((s) => s.duplicate));
    const node = {
      id: mode ? items[0].id : id,
      items,
      split,
      link,
      kids: [],
      folded: !split && items.every((s) => s.shared != null),
    };
    nodes.push(node);
    for (const s of items) byId.set(s.id, node);
  }
  const roots: SkinNode[] = [];
  // 后台核对补齐另一模式时，保持当前名单原有次序和滚动锚点。
  if (mode) nodes.sort((a, b) => a.items[0].order - b.items[0].order);
  const parents = new Set(nodes.map((node) => node.items[0].parent));
  const parentOf = (item: Variant) => (item.parent == null ? undefined : byId.get(item.parent));
  for (const node of nodes) {
    const skin = node.items[0];
    const parent = parentOf(skin);
    // 主款与原皮共用声音时，仍要保留主款自己的炫彩。
    const foldIntoBase = foldBase && node.folded && skin.shared === 0 && !parents.has(skin.id);
    if (parent && (parent.items[0].skin !== 0 || foldIntoBase)) parent.kids.push(node);
    else roots.push(node);
  }
  return { roots, parentOf };
}

export function skinRows(
  groups: Group[],
  mode: string,
  query: string,
  only: boolean,
  collapse: boolean,
  expanded: Map<number, boolean>,
  retained?: Set<number>,
) {
  const { roots, parentOf } = skinTree(groups, mode, query, only || collapse);
  const rows: SkinRow[] = [];
  const matches = (node: SkinNode) => node.items.some((s) => matchesSkin(s, query));
  function append(node: SkinNode, child: boolean) {
    const { id, items, kids, split, link } = node;
    const direct = matches(node);
    const via = !retained && !direct && only ? kids.filter(matches) : [];
    // 原皮是独立音频的比较基准，本身没有新增类型也应可选。
    // 缺键或 null 表示尚无证据，只有明确的空数组才能排除一款。
    const excluded = (s: Variant) =>
      !!s.duplicate || (only && !s.classic && s.skin !== 0 && s.types?.length === 0);
    // 查找时保留搜索命中、已应用和提前勾选的共用款。禁用新增不应反过来改动草稿。
    const keep = (s: Variant) =>
      !excluded(s) || (s.duplicate && (!only || query)) || (retained && (query || retained.has(s.id)));
    const show = (direct || via.length > 0) && items.some(keep);
    const open = expanded.get(id) ?? (!collapse || !!query);
    if (show) {
      const count = !only && !query ? kids.filter((k) => k.folded).length : 0;
      const fold = split
        ? count
          ? t('详情', 'details')
          : t('模式', 'modes')
        : count
          ? count +
            (items[0].skin
              ? t(' 款炫彩', count === 1 ? ' chroma' : ' chromas')
              : t(' 款', count === 1 ? ' skin' : ' skins'))
          : '';
      const parent = parentOf(items[0])?.items[0];
      const hint = via.length
        ? t('匹配 ', 'Matches ') + via.map((k) => nameOf(k.items[0])).join(t('、', ', '))
        : !child && parent?.skin
          ? t('主款 ', 'Parent skin ') + nameOf(parent)
          : '';
      // 音频、事件或可选性不同的两侧直接分别展示，点一款不能顺带提交另一侧。
      if (
        items.length > 1 &&
        (items.some((s) => s.duplicate) ||
          (retained && (split || link?.events_same !== true || items.some(excluded))))
      ) {
        for (const s of items.filter(keep)) {
          rows.push({
            id: s.id,
            items: [s],
            child,
            modeRow: true,
            unavailable: excluded(s),
            hint:
              s.duplicate && link?.events_same === false
                ? t('音频共用，事件声明不同', 'Shared audio, different events')
                : hint,
          });
        }
      } else {
        rows.push({
          id,
          items,
          child,
          fold,
          open,
          split,
          link,
          hint,
          unavailable: items.every((s) => s.duplicate) || (!!retained && items.every(excluded)),
        });
        if (split && open) {
          for (const s of items) rows.push({ id: s.id, items: [s], child: true, modeRow: true });
        }
      }
    }
    for (const k of kids) {
      if (!show || open || !k.folded || query || only) append(k, show);
    }
  }
  for (const node of roots) append(node, false);
  return rows;
}
