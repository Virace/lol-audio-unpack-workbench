import { Icon, type IconName } from './Icon';
import { t } from './i18n';
import { showControlTip } from './interaction';
import './locked.css';

export const originalHint = () =>
  t(
    '网页版不支持收藏音频原件。离线版可将原件存入媒体库，随时试听。',
    'Saving originals is unavailable on the web. Use the offline app to keep them in your library.',
  );

export const offlineHint = (label: string) =>
  t('网页版不支持「' + label + '」，请使用离线版。', label + ' is unavailable on the web. Use the offline app.');

type Props = {
  id?: string;
  label: string;
  hint?: string;
  icon?: IconName;
  className?: string;
  compact?: boolean;
  size?: number;
  menu?: boolean;
};

// 锁定入口只负责解释限制，不能挂接原操作，也不能让点击传给试听行。
export function Locked({
  id,
  label,
  hint = offlineHint(label),
  icon,
  className = '',
  compact,
  menu,
  size = 16,
}: Props) {
  return (
    <button
      type="button"
      id={id}
      role={menu ? 'menuitem' : undefined}
      tabIndex={menu ? -1 : undefined}
      className={'locked-control ' + className}
      aria-disabled="true"
      aria-label={label}
      aria-description={hint}
      data-tip={hint}
      onClick={(e) => {
        e.preventDefault();
        e.stopPropagation();
        showControlTip(e.currentTarget);
      }}
    >
      {icon && (
        <span className="locked-icon">
          <Icon name={icon} size={size} />
          <Icon name="lock" size={13} />
        </span>
      )}
      {!compact && <span>{label}</span>}
      {!icon && <Icon name="lock" size={13} />}
    </button>
  );
}

export function LockedFavorite({ row = false }: { row?: boolean }) {
  return (
    <Locked
      compact
      icon="heart"
      size={row ? 16 : 19}
      className={row ? 'quick-favorite' : ''}
      label={t('收藏音频原件', 'Save original to favorites')}
      hint={originalHint()}
    />
  );
}
