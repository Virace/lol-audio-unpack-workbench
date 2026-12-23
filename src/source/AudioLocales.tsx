import { localeLabel } from '../shared/game-locales';
import { t } from '../shared/i18n';

type Props = {
  locales: string[];
  value?: string;
  onChange: (locale: string) => void;
  disabled?: boolean;
  client?: number;
};

export function AudioLocales({ locales, value, onChange, disabled, client }: Props) {
  const label = t('游戏配音', 'Game audio');
  return (
    <div className="line wrap audio-choices" role="group" aria-label={label}>
      <span className="muted" aria-hidden="true">
        {label}
      </span>
      {locales.length ? (
        locales.map((code) => (
          <button
            key={code}
            type="button"
            className={value === code ? 'fchip active' : 'fchip'}
            aria-pressed={value === undefined ? undefined : value === code}
            data-client={client}
            data-locale={code}
            disabled={disabled}
            onClick={() => onChange(code)}
          >
            {localeLabel(code)}
          </button>
        ))
      ) : (
        <small>{t('未找到音频语言包', 'No audio packs found')}</small>
      )}
    </div>
  );
}
