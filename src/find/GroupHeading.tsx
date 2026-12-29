import { Icon } from '../shared/Icon';
import { t } from '../shared/i18n';
import { label } from '../shared/labels';
import { trackOwner } from '../shared/track-labels';
import { copyText } from '../shared/dialog';
import type { EventInfo, Group, Track } from '../shared/track-types';
import { describeEvent } from './catalog';
import { groupSelection } from './sound-selection';
import { capabilities } from '../shared/runtime';
import { SoundType, type SoundKind } from './SoundType';
import { skinLabels } from './skin-use';
import './skin-use.css';

type Props = {
  head: Group;
  kind?: SoundKind;
  index: number;
  view: {
    chosen: ReadonlySet<string>;
    multi: boolean;
    onGroup: (tracks: Track[], event?: EventInfo) => void;
  };
};

export function GroupHeading({ head, kind, index, view }: Props) {
  if (!head.section) {
    const name =
      head.heading === 'unlinked_music' ? label(head.heading) : trackOwner(head.list[0]) || head.heading;
    const detail = head.detail?.();
    return (
      <div className="event-head">
        <SoundType kind={kind} />
        <b title={name}>{name}</b>
        <span className="mono" title={detail}>
          {detail}
        </span>
        <small>
          {head.list.length}
          {t(' 条', head.list.length === 1 ? ' sound' : ' sounds')}
        </small>
      </div>
    );
  }
  const { e, section } = head;
  const usage = view.multi && e && skinLabels(e.skinUse);
  const note = e ? describeEvent(e) : '';
  // 只省去紧邻标签的同名首段，播放器、检索和收藏仍使用完整标题。
  const title = e
    ? e.label || e.category
    : label(section.tag) + (section.group === 'lobby' ? t(' · 英雄共用', ' · Champion-wide') : '');
  const tag = label(e ? e.tag : section.group);
  const [first, ...rest] = title.split(' · ');
  const repeated = first === tag;
  const heading = repeated ? rest.join(' · ') : title;
  const { selected, total } = groupSelection(head.list, view.chosen);
  return (
    <>
      <div className="event-head">
        <SoundType kind={kind} />
        <span className={repeated ? 'event-kind' : 'event-kind extra'}>{tag}</span>
        {heading && <b title={title}>{heading}</b>}
        <span className="event-name">
          {e?.name && (
            <>
              <span className="mono" title={e.name}>
                {e.name}
              </span>
              <button
                type="button"
                className="btn btn-ghost btn-xs event-copy"
                aria-label={t('复制事件名 ', 'Copy event name ') + e.name}
                data-tip={t('复制事件名', 'Copy event name')}
                onClick={() => copyText(e.name)}
              >
                <Icon name="copy" size={13} />
              </button>
            </>
          )}
        </span>
        {usage ? (
          <small className="event-skins" title={usage.detail}>
            <span className="skin-credit">{usage.short}</span>
            {usage.suffix && <span className="shared-skins">{usage.suffix}</span>}
          </small>
        ) : null}
        {total && capabilities.delivery.multiple ? (
          <button
            className="btn btn-ghost btn-xs event-select"
            data-event={index}
            aria-label={t(
              `${selected === total ? '移除' : '勾选'}本组 ${total} 条，已选 ${selected} 条`,
              `${selected === total ? 'Deselect' : 'Select'} group. ${selected} of ${total} selected.`,
            )}
            onClick={() => view.onGroup(head.list, e)}
            data-tip={t('勾选或移除此组内可用的声音', 'Select or deselect all available sounds in this group')}
          >
            {(selected === total || !selected) && <Icon name={selected ? 'check' : 'add'} size={12} />}
            <span>
              {selected && selected !== total ? selected + '/' : ''}
              {total}
              {t(' 条', '')}
            </span>
          </button>
        ) : total ? (
          <small>
            {total}
            {t(' 条', total === 1 ? ' sound' : ' sounds')}
          </small>
        ) : (
          <small>{t('无媒体', 'No media')}</small>
        )}
      </div>
      {note && <div className="ctrl-note">{note}</div>}
    </>
  );
}
