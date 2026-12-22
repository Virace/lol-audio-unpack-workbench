import { has } from './runtime';
import { Icon } from './Icon';
import { persist, settings } from '../settings/preferences';
import { t, refreshText, useLanguage } from './i18n';
import { localeName } from './game-locales';
import { gameLocales, nameFallback } from './game-names';
import { showDialog, closeDialog } from './dialog';

export function explainNames() {
  const message = nameFallback();
  if (message)
    showDialog(
      t('游戏资料语言', 'Game name language'),
      <p>{message}</p>,
      <button className="btn btn-primary" onClick={closeDialog}>
        {t('知道了', 'OK')}
      </button>,
    );
}

export function GameNameToggle({ library = false }: { library?: boolean }) {
  const lang = useLanguage();
  if (!has('gameNames')) return null;
  const locales = gameLocales();
  const ui = library ? t('随界面', 'Interface') : locales?.[lang];
  const original = library ? t('原名', 'Original') : locales?.source;
  if (!ui || !original || ui === original) return null;
  const audio = settings.display_names === 'audio';
  const current = audio ? original : ui;
  const next = audio ? ui : original;
  const title = t('游戏资料切换为 ', 'Switch game names to ') + (library ? next : localeName(next));
  const text = library ? current : current === 'zh_CN' ? t('中文', 'Chinese') : localeName(current);
  return (
    <button
      type="button"
      className="game-name-toggle"
      aria-label={text + ' · ' + title}
      data-tip={title}
      onClick={() => {
        void persist({ display_names: audio ? 'ui' : 'audio' }).catch(() => {});
        refreshText();
        if (!library) explainNames();
      }}
    >
      <span>{text}</span>
      <Icon name="switchNames" size={14} />
    </button>
  );
}
