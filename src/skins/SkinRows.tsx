import { Icon } from '../shared/Icon';
import { t } from '../shared/i18n';
import { useLayoutEffect, useRef } from 'react';
import { modeName, nameOf, type SkinRow, type Variant } from './skin-model';

const labels: Record<string, [string, string]> = {
  VO: ['独立语音', 'Unique voice'],
  SFX: ['独立音效', 'Unique SFX'],
  MUS: ['独立音乐', 'Unique music'],
};

// 文字名单的标签补齐后可能换行。只在核对期间记录首个可见款式及它相对列表的偏移。
export function useSkinList(checking: boolean) {
  const list = useRef<HTMLDivElement>(null);
  const anchor = useRef<{ row: Element; offset: number } | null>(null);
  useLayoutEffect(() => {
    const node = list.current!;
    if (!checking) {
      const saved = anchor.current;
      if (saved && node.contains(saved.row)) {
        node.scrollTop += saved.row.getBoundingClientRect().top - node.getBoundingClientRect().top - saved.offset;
      }
      anchor.current = null;
      return;
    }
    function remember() {
      anchor.current = null;
      if (!node.scrollTop) return;
      const top = node.getBoundingClientRect().top;
      for (const row of node.children) {
        const box = row.getBoundingClientRect();
        if (box.bottom <= top) continue;
        anchor.current = { row, offset: box.top - top };
        break;
      }
    }
    remember();
    node.addEventListener('scroll', remember);
    return () => node.removeEventListener('scroll', remember);
  }, [checking]);
  return list;
}

function typeBadges(types: string[]) {
  return types.map((kind) => (
    <span key={kind} className={'badge b-' + (labels[kind] ? kind : 'ok')}>
      {labels[kind] ? t(...labels[kind]) : t('独立音频', 'Unique audio')}
    </span>
  ));
}

export function Badges({ row, art = false }: { row: SkinRow; art?: boolean }) {
  return <SkinBadges {...row.item} art={art} />;
}

type BadgeProps = Pick<Variant, 'skin' | 'classic' | 'special' | 'shared' | 'types' | 'link'> & { art: boolean };

export function SkinBadges({ skin, classic, special, shared, types, link, art }: BadgeProps) {
  if (link?.positions === 0) return <span className="badge b-CTRL">{t('无音频', 'No audio')}</span>;
  if (link?.unique_positions === 0 || link?.same === true)
    return <span className="badge b-CTRL">{t('与普通共用', 'Shares Standard audio')}</span>;
  if (shared != null)
    return (
      <span className="badge b-CTRL">
        {shared ? t('与主款共用', 'Shares parent audio') : t('与原皮共用', 'Shares base audio')}
      </span>
    );
  if (!skin && !classic && !special)
    return art ? <span className="badge b-CTRL">{t('基础音频', 'Base audio')}</span> : null;
  if (!types) return <span className="badge b-CTRL">{t('未核实', 'Unverified')}</span>;
  if (!types.length) return <span className="badge b-CTRL">{t('无独立音频', 'No unique audio')}</span>;
  return typeBadges(types);
}

export function describeRow({ item: skin, hint }: SkinRow) {
  const title = nameOf(skin);
  const details: string[] = [];
  const { positions, unique_positions: unique } = skin.link ?? {};
  if (positions != null && positions > 0) {
    details.push(positions + t(' 个位置', positions === 1 ? ' location' : ' locations'));
    if (unique != null && unique > 0 && unique < positions)
      details.push(positions - unique + t(' 个与普通版各款共用', ' shared with standard skins'));
  }
  if (hint) details.push(hint);
  return { title, note: details.join(' · '), info: modeName(skin) + ' #' + (skin.id < 0 ? skin.skin : skin.id) };
}

type RowProps = {
  row: SkinRow;
  index: number;
  initial: Set<number>;
  picks: Set<number>;
  multiple: boolean;
  sharing: boolean;
  toggle: (ids: number[], checked: boolean) => void;
  activate: (row: SkinRow) => void;
  fold: (id: number, open: boolean) => void;
};

export function SkinOption({ row, index, initial, picks, multiple, sharing, toggle, activate, fold }: RowProps) {
  const { item: skin, child, open } = row;
  const { id } = skin;
  const active = initial.has(id);
  const checked = picks.has(id);
  const shared = skin.skin && skin.types?.length === 0;
  const { title, note, info } = describeRow(row);
  const mode = skin.classic && !title.includes(t('经典', 'Classic')) && modeName(skin);
  const description = [mode, note].filter(Boolean).join(' · ');
  return (
    <div className={'line skin-row' + (child ? ' skin-child' : '')}>
      {child && <Icon name="branch" size={14} />}
      {multiple && (
        <input
          type="checkbox"
          aria-label={t(`勾选皮肤 ${skin.skin} ${title}`, `Select skin ${skin.skin} ${title}`)}
          value={index}
          checked={checked}
          onChange={(event) => toggle([id], event.currentTarget.checked)}
        />
      )}
      <button
        className={'skin-opt' + (active ? ' active' : '') + (shared ? ' skin-shared' : '')}
        data-skin={index}
        title={info}
        onClick={() => activate(row)}
      >
        <span className="mono">{skin.skin}</span>
        <span className="skin-name">
          {title}
          {description && <small>{description}</small>}
        </span>
        {sharing && (
          <span className="skin-labels">
            <Badges row={row} />
          </span>
        )}
      </button>
      {row.fold && (
        <button
          className="btn btn-ghost btn-xs skin-fold"
          data-fold={id}
          aria-expanded={open}
          onClick={() => fold(id, !open)}
        >
          {open ? t('收起', 'Hide') : t('展开', 'Show')} {row.fold} <Icon name="chevronDown" />
        </button>
      )}
    </div>
  );
}

type HiddenProps = { items: Variant[]; classic: boolean; remove: (id: number) => void; focusFilter: () => void };

export function HiddenSkins({ items, classic, remove, focusFilter }: HiddenProps) {
  const summary = useRef<HTMLElement>(null);
  if (!items.length) return null;
  const hidden = items;
  function discard(id: number) {
    remove(id);
    if (hidden.length > 1) summary.current?.focus({ preventScroll: true });
    else focusFilter();
  }
  return (
    <details id="hidden-skins">
      <summary ref={summary}>
        {t(
          `另有 ${items.length} 个已选来源未显示，展开可取消`,
          `${items.length} selected ${items.length === 1 ? 'source is' : 'sources are'} hidden. Expand to deselect.`,
        )}
      </summary>
      <div className="line wrap">
        {hidden.map((skin) => {
          const label = `${classic ? modeName(skin) + ' · ' : ''}${skin.skin} · ${nameOf(skin)}`;
          return (
            <button
              key={skin.id}
              className="btn btn-sec btn-xs"
              data-remove={skin.id}
              aria-label={t('取消选择 ', 'Deselect ') + label}
              onClick={() => discard(skin.id)}
            >
              {label} <Icon name="close" size={14} />
            </button>
          );
        })}
      </div>
    </details>
  );
}
