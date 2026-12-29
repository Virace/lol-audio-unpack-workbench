import { capabilities, has } from '../shared/runtime';
import { Locked } from '../shared/Locked';
import { formats, samples, oggNote, type ExportFormat, type SampleFormat } from './formats';
import { settings } from '../settings/preferences';
import { t, useLanguage } from '../shared/i18n';

export type DeliveryPreferences = {
  format: ExportFormat;
  sample_format: SampleFormat;
  group_type: boolean;
  group_event: boolean;
  hardlink: boolean;
};

export function deliveryPreferences(format = settings.format): DeliveryPreferences {
  const { sample_format, group_type, group_event, hardlink } = settings;
  return { format, sample_format, group_type, group_event, hardlink };
}

type SelectProps<K extends string> = {
  id: string;
  label: string;
  labels: Record<K, string>;
  value: K;
  disabled?: boolean;
  onChange: (value: K) => void;
};

function SelectBox<K extends string>({ id, label, labels, value, disabled, onChange }: SelectProps<K>) {
  const choices: readonly string[] =
    id === 'format' ? capabilities.delivery.formats : (capabilities.delivery.samples ?? []);
  const permitted = (key: string) => choices.includes(key);
  return (
    <div className="line space">
      <label htmlFor={id}>{label}</label>
      <select
        className="input"
        id={id}
        value={value}
        disabled={disabled}
        onChange={(event) => onChange(event.target.value as K)}
      >
        {Object.keys(labels)
          .filter((key) => !has('setup') || permitted(key))
          .map((key) => (
            <option key={key} value={key} disabled={!permitted(key)}>
              {labels[key as K]}
              {!permitted(key) && t('（不支持）', ' (unavailable)')}
            </option>
          ))}
      </select>
    </div>
  );
}

type Props = {
  values: DeliveryPreferences;
  onChange: (values: DeliveryPreferences) => void;
  exporting?: boolean;
  organized?: boolean;
  alongside?: boolean;
  disabled?: boolean;
};

// 平铺或批量期间另存只限制本次可用的选项，保留用户在设置中选择的默认分组和硬链接偏好。
export function DeliveryFields({
  values,
  onChange,
  exporting = false,
  organized = true,
  alongside = false,
  disabled,
}: Props) {
  useLanguage();
  return (
    <div className="export-options">
      <SelectBox
        id="format"
        label={exporting ? t('保存格式', 'Format') : t('默认导出格式', 'Default export format')}
        labels={formats}
        value={values.format}
        disabled={disabled}
        onChange={(format) => onChange({ ...values, format })}
      />
      <div id="samples" hidden={values.format === 'wem'}>
        {capabilities.delivery.keepOgg && <small>{oggNote()}</small>}
        <SelectBox
          id="sampling"
          label={t('WAV 采样格式', 'WAV sample format')}
          labels={samples}
          value={values.sample_format}
          disabled={disabled}
          onChange={(sample_format) => onChange({ ...values, sample_format })}
        />
      </div>
      <div className="line wrap" hidden={!organized}>
        <span>{t('输出分组', 'Group by')}</span>
        <label>
          <input
            type="checkbox"
            id="group_type"
            checked={values.group_type}
            disabled={disabled || !organized}
            onChange={(event) => onChange({ ...values, group_type: event.target.checked })}
          />
          {t('按音频类型', 'Audio type')}
        </label>
        <label hidden={alongside}>
          <input
            type="checkbox"
            id="group_event"
            checked={values.group_event}
            disabled={disabled || !organized || alongside}
            onChange={(event) => onChange({ ...values, group_event: event.target.checked })}
          />
          {t('按事件', 'Event')}
        </label>
      </div>
      {!has('setup') && !capabilities.delivery.targets.includes('task') && (
        <Locked label={t('原件使用硬链接', 'Use hard links for originals')} />
      )}
      {capabilities.delivery.targets.includes('task') && has('library') && (
        <div id="link-option" hidden={values.format === 'wav' || alongside}>
          <label>
            <input
              type="checkbox"
              id="hardlink"
              checked={values.hardlink}
              disabled={disabled}
              onChange={(event) => onChange({ ...values, hardlink: event.target.checked })}
            />
            {t('原件使用硬链接', 'Use hard links for originals')}
          </label>
          <small>
            {t(
              '仅限同一卷。原地修改会同时改动库内原件，WAV 始终独立保存。',
              'Both folders must be on the same volume. Editing a linked file in place also changes the library original. WAV files are always separate.',
            )}
          </small>
        </div>
      )}
    </div>
  );
}
