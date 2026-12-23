import { useEffect, useState } from 'react';
import { Icon } from '../shared/Icon';
import { closeDialog, problem, showDialog } from '../shared/dialog';
import { t, useLanguage } from '../shared/i18n';
import { rosterName } from '../shared/roster';
import type { Track } from '../shared/track-types';
import type { Source } from '../shared/game-source';
import { acceptsBookmark, changeBookmark, identify, useBookmarks, type Bookmark } from './bookmark-store';

type Target = { track: Track; event?: string; title?: string };

export function BookmarkButton({ track, event, title }: Target) {
  useLanguage();
  const items = useBookmarks();
  const preferred = event ?? track.preferred ?? track.events?.[0]?.name ?? '';
  const [result, setResult] = useState<{ track: Track; preferred: string; item?: Bookmark }>();
  useEffect(() => {
    let cancelled = false;
    identify(track, preferred)
      .catch(() => undefined)
      .then((item) => {
        if (!cancelled) setResult({ track, preferred, item });
      });
    return () => {
      cancelled = true;
    };
  }, [track, preferred]);
  const item = result?.track === track && result.preferred === preferred ? result.item : undefined;
  const active = items?.some((other) => other.digest === item?.digest) ?? false;
  const label = !item
    ? t('无法核对当前版本或音频位置', 'Could not verify the game version or sound location')
    : active
      ? t('取消位置收藏', 'Remove bookmark')
      : t('收藏音频位置', 'Bookmark sound location');
  return (
    <button
      type="button"
      className={title === undefined ? undefined : 'quick-favorite'}
      data-ui={title === undefined ? 'bookmark' : undefined}
      disabled={!item}
      aria-pressed={active}
      aria-label={title ? label + ' · ' + title : label}
      data-tip={label}
      onClick={(e) => {
        e.stopPropagation();
        if (item) changeBookmark(item, !active);
      }}
    >
      <Icon name="bookmark" size={title === undefined ? 19 : 16} filled={active} />
    </button>
  );
}

type Props = { source: Source | null; locate: (item: Bookmark) => void };
const heading = () => t('位置收藏', 'Bookmarks');

function Bookmarks({ source, locate }: Props) {
  useLanguage();
  const items = useBookmarks();
  if (!items)
    return <p className="error">{t('无法读取本站的位置收藏。', 'Could not read bookmarks for this site.')}</p>;
  return (
    <>
      <p>
        {t(
          '本站仅保存定位信息。打开相同版本和配音后，点击收藏可在当前游戏目录中重新查找。',
          'Only location details are saved on this site. Open the same game version and audio language, then select a bookmark to find it in the current game folder.',
        )}
      </p>
      {!items.length && (
        <p>{t('点击声音旁的书签按钮即可收藏位置。', 'Use the bookmark beside a sound to save its location.')}</p>
      )}
      {items.map((item) => {
        const entry = source?.entries.find((row) => row.id === item.target);
        const target = entry ? rosterName(entry) : item.target === 'items' ? t('装备', 'Items') : item.target;
        const skins = item.skins.length ? t('皮肤 ', 'Skin ') + item.skins.join(', ') : '';
        const name = [target, item.lobby ? t('大厅', 'Lobby') : skins, 'ID ' + item.id]
          .filter(Boolean)
          .join(' · ');
        const version = item.version.split('+')[0] + ' · ' + item.locale + ' · ' + item.digest.slice(0, 8);
        const description = [name, item.event, version].filter(Boolean).join(' · ');
        return (
          <div key={item.digest} className="favorite-row">
            <button
              className="favorite-play"
              aria-label={t('定位 ', 'Locate ') + description}
              onClick={() => {
                if (!source || !acceptsBookmark(item, source))
                  return problem(
                    new Error(
                      t(
                        '请先打开收藏时的客户端版本和配音。',
                        'Open the game version and audio language used for this bookmark first.',
                      ),
                    ),
                  );
                closeDialog();
                locate(item);
              }}
            >
              <span className="favorite-icon">
                <Icon name="locate" size={14} />
              </span>
              <span className="saved-event">
                <b title={name}>{name}</b>
                {item.event && <small title={item.event}>{item.event}</small>}
                <small title={item.version}>{version}</small>
              </span>
            </button>
            <button
              data-forget=""
              aria-label={t('移除 ', 'Remove ') + description}
              onClick={() => changeBookmark(item, false)}
            >
              <Icon name="bookmark" filled />
            </button>
          </div>
        );
      })}
    </>
  );
}

export function BookmarkListButton(props: Props) {
  return (
    <button
      className="toolbar-icon"
      id="bookmarks"
      aria-label={heading()}
      data-tip={heading()}
      onClick={() => showDialog(heading, <Bookmarks {...props} />)}
    >
      <Icon name="bookmark" size={17} />
    </button>
  );
}
