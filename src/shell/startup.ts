import { languagePreference, setLanguage } from '../shared/i18n';
import { namingNote, restoreLanguage } from '../shared/LanguagePicker';
import { nameFallback } from '../shared/game-names';
import { toast } from '../shared/dialog';
import { has } from '../shared/runtime';
import { browserPreferences } from '../settings/browser-preferences';
import { settings, loadSettings } from '../settings/preferences';
import { appearance } from './Studio';
import '../shared/controls';

export function restoreBrowser() {
  if (!has('browserPreferences')) return;
  const { ui_language, ...savedSettings } = browserPreferences();
  restoreLanguage(ui_language);
  loadSettings(savedSettings);
}

export function applyPreferences() {
  appearance(settings);
  document.body.classList.toggle('dense', settings.dense);
}

window.addEventListener('languagechange', () => {
  if (languagePreference() === 'auto' && setLanguage('auto')) toast(nameFallback() || namingNote());
});
window.addEventListener('language-save-error', (event) => toast((event as CustomEvent<string>).detail));
