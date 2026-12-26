import { Icon } from '../shared/Icon';
import { t } from '../shared/i18n';
import { label } from '../shared/labels';
import type { Track } from '../shared/track-types';

const icons = { VO: 'microphone', SFX: 'waveform', MUS: 'music', other: 'file', mixed: 'layers' } as const;
export type SoundKind = keyof typeof icons;

// 按当前筛选后实际呈现的媒体判断，空事件没有音频类型。
export function groupKind(list: Track[]): SoundKind | undefined {
  const first = list[0]?.type;
  if (!first || first === 'ALL') return;
  return list.some((track) => track.type !== first) ? 'mixed' : first;
}

export function typeLabel(kind: Track['type'] | 'mixed') {
  if (kind === 'mixed') return t('混合', 'Mixed');
  return kind === 'SFX' ? t('音效', 'SFX') : label(kind);
}

export function SoundType({ kind, inline }: { kind?: Track['type'] | 'mixed'; inline?: boolean }) {
  if (!kind || kind === 'ALL') return null;
  return (
    <span className={inline ? 'sound-type' : 'sound-type badge'} data-audio={kind}>
      <Icon name={icons[kind]} size={13} />
      <span>{typeLabel(kind)}</span>
    </span>
  );
}
