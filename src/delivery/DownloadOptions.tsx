import type { DirectPreview, Language } from '../../contract/v1';
import { settings } from '../settings/preferences';
import { gameLocales } from '../shared/game-names';
import { localeName } from '../shared/game-locales';
import { t } from '../shared/i18n';
import { has } from '../shared/runtime';

type Names = NonNullable<DirectPreview['name_language']> | 'ui';
type Options = {
  organized: boolean;
  zip: boolean;
  filename: string;
  names: Names;
  labels: Language | 'ui';
};

export function downloadOptions(multiple: boolean): Options {
  return {
    organized: multiple,
    zip: false,
    filename: '',
    names: settings.export_names,
    labels: 'ui',
  };
}

type Props = {
  options: Options;
  onChange: (options: Options) => void;
  single: boolean;
  disabled: boolean;
  forceZip: boolean;
};

export function DownloadOptions({ options, onChange, single, disabled, forceZip }: Props) {
  const locales = gameLocales();
  const update = (patch: Partial<Options>) => onChange({ ...options, ...patch });
  return (
    <>
      {single && (
        <label className="field">
          {t('文件名（可选）', 'File name (optional)')}
          <input
            className="input"
            id="filename"
            disabled={disabled}
            placeholder={t('可写一句台词或备注，不含目录', 'Voice line or note, without a folder')}
            value={options.filename}
            onChange={(event) => update({ filename: event.target.value })}
          />
        </label>
      )}
      <div className="line wrap">
        <label>
          <input
            type="checkbox"
            id="keep-folders"
            checked={options.organized}
            disabled={disabled}
            onChange={(event) => update({ organized: event.target.checked })}
          />
          {t('按对象和皮肤分目录', 'Group by target and skin')}
        </label>
        <label>
          <input
            type="checkbox"
            id="download-zip"
            checked={forceZip || options.zip}
            disabled={disabled || forceZip}
            onChange={(event) => update({ zip: event.target.checked })}
          />
          {t('打包 ZIP', 'Download as ZIP')}
        </label>
      </div>
      <small>
        {t(
          '多个文件或包含目录时自动打包为 ZIP。',
          'Multiple files or folders are bundled in a ZIP automatically.',
        )}
      </small>
      <div className="export-names">
        {has('gameNames') && (
          <label className="line space">
            {t('游戏名称语言', 'Game names')}
            <select
              className="input"
              id="download-names"
              disabled={disabled}
              value={options.names}
              onChange={(event) => update({ names: event.target.value as Names })}
            >
              <option value="ui">{t('跟随界面', 'Interface language')}</option>
              <option value="audio">{t('跟随配音', 'Audio language')}</option>
              {(['zh', 'en'] as const).map((lang) => (
                <option value={lang} key={lang} disabled={!!locales && !locales[lang]}>
                  {localeName(locales?.[lang] || lang)}
                </option>
              ))}
            </select>
          </label>
        )}
        <label className="line space">
          {t('动作标签语言', 'Action labels')}
          <select
            className="input"
            id="download-labels"
            disabled={disabled}
            value={options.labels}
            onChange={(event) => update({ labels: event.target.value as Options['labels'] })}
          >
            <option value="ui">{t('跟随界面', 'Interface language')}</option>
            <option value="zh">{localeName('zh')}</option>
            <option value="en">{localeName('en')}</option>
          </select>
        </label>
      </div>
    </>
  );
}
