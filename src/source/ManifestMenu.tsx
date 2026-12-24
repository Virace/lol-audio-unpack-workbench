import { useEffect, useEffectEvent, useLayoutEffect, useRef, useState } from 'react';
import { dialogSignal } from '../shared/dialog';
import { t } from '../shared/i18n';
import { Icon } from '../shared/Icon';
import { displayVersion, manifestLabel } from '../shared/manifests';
import { browserHost, capabilities, lifetime } from '../shared/runtime';
import { ManifestIds } from './manifest-session';
import { loadVersions, versionKey, versionsUrl, type VersionRow } from './version-table';

export type ManifestMenuProps = {
  rows: VersionRow[];
  selected?: VersionRow;
  select: (row?: VersionRow) => void;
  managed?: boolean;
};

function channel(row: VersionRow) {
  if (row.channel === 'pbe') return 'PBE';
  return row.channel === 'live' ? t('正式服', 'Live') : t('随包', 'Bundled');
}

function Entry({ row, channels }: { row: VersionRow; channels: boolean }) {
  return (
    <>
      <b>
        {displayVersion(row)}
        {channels && <small>{channel(row)}</small>}
      </b>
      <ManifestIds entry={row} />
    </>
  );
}

// 每次展开都从随包行开始。收起时取消请求，过期的在线行不会留到下次展开。
function Options({ rows, selected, select, managed, url }: ManifestMenuProps & { url?: string }) {
  const [online, setOnline] = useState<VersionRow[] | 'failed'>();
  const current = selected && versionKey(selected);
  const update = useEffectEvent((list: VersionRow[]) => {
    // 即使补丁号相同，换渠道或只换 LCU 都需要重新选择并检测。
    if (selected?.channel && !list.some((row) => versionKey(row) === current && row.version === selected.version))
      select();
    setOnline(list);
  });
  useLayoutEffect(() => {
    if (!url) return;
    const controller = new AbortController();
    const signal = AbortSignal.any([lifetime, controller.signal, ...(managed ? [dialogSignal()] : [])]);
    void loadVersions(url, signal).then(
      (list) => {
        if (!signal.aborted) update(list);
      },
      () => {
        if (!signal.aborted) setOnline('failed');
      },
    );
    return () => controller.abort();
  }, [url, managed]);

  const options = Array.isArray(online) ? rows.concat(online) : rows;
  return (
    <>
      {options.map((row) => {
        const key = versionKey(row);
        return (
          <button
            type="button"
            key={key}
            className={current === key ? 'selected' : ''}
            aria-pressed={current === key}
            onClick={() => select(row)}
          >
            <Entry row={row} channels={!!url} />
            {current === key && <Icon name="check" size={14} />}
          </button>
        );
      })}
      {url && (!Array.isArray(online) || !online.length) && (
        <small className="versions-note" role="status">
          {!online
            ? t('正在更新版本列表…', 'Updating versions…')
            : online === 'failed'
              ? t('在线版本加载失败，重新展开可重试。', 'Could not load online versions. Reopen to retry.')
              : t('暂无在线版本，可选随包清单。', 'No online versions. Bundled manifests are available.')}
        </small>
      )}
    </>
  );
}

export function ManifestMenu(props: ManifestMenuProps) {
  const { selected } = props;
  const [open, set] = useState(false);
  const wrap = useRef<HTMLDivElement>(null);
  const toggle = useRef<HTMLButtonElement>(null);
  const url = capabilities.riotCdn?.pairs?.length ? versionsUrl(browserHost) : undefined;
  useEffect(() => {
    if (!open) return;
    const outside = (e: Event) => {
      if (!wrap.current?.contains(e.target as Node)) set(false);
    };
    document.addEventListener('pointerdown', outside, true);
    document.addEventListener('focusin', outside, true);
    return () => {
      document.removeEventListener('pointerdown', outside, true);
      document.removeEventListener('focusin', outside, true);
    };
  }, [open]);
  const label = t('选择游戏版本', 'Select game version');
  const name = selected
    ? [label, url && channel(selected), displayVersion(selected), manifestLabel(selected)]
        .filter(Boolean)
        .join(' · ')
    : label;
  return (
    <div
      className="menu manifest-select"
      ref={wrap}
      onKeyDown={(e) => {
        if (e.key === 'Escape' && open) {
          e.stopPropagation();
          e.preventDefault();
          set(false);
          toggle.current?.focus();
        }
        if (['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(e.key)) {
          e.preventDefault();
          if (!open) set(true);
          const direction = e.key;
          requestAnimationFrame(() => {
            const items = Array.from(
              wrap.current?.querySelectorAll<HTMLButtonElement>('.options button:not(:disabled)') ?? [],
            );
            const index = items.indexOf(document.activeElement as HTMLButtonElement);
            if (!items.length) return;
            items[
              direction === 'Home'
                ? 0
                : direction === 'End' || (index < 0 && direction === 'ArrowUp')
                  ? items.length - 1
                  : (index + (direction === 'ArrowDown' ? 1 : -1) + items.length) % items.length
            ]?.focus();
          });
        }
      }}
    >
      <button ref={toggle} type="button" aria-expanded={open} aria-label={name} onClick={() => set(!open)}>
        <Icon name="file" />
        {selected ? <Entry row={selected} channels={!!url} /> : <span>{label}</span>}
        <Icon name="chevronDown" />
      </button>
      {open && (
        <div
          className="options"
          onClick={(e) => {
            if ((e.target as HTMLElement).closest('button')) {
              set(false);
              toggle.current?.focus();
            }
          }}
        >
          <Options {...props} url={url} />
        </div>
      )}
      {!selected && (
        <small className="versions-note" role="status">
          {t('所选清单已变更，请重新选择版本。', 'The selected manifests changed. Choose a version again.')}
        </small>
      )}
    </div>
  );
}
