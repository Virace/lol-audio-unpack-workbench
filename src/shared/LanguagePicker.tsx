import { has } from './runtime';
import { operations } from './operations';
import { useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { errorText } from './http';
import { Icon } from './Icon';
import { setLanguage, t, useLanguage, type Language } from './i18n';
import { localeName } from './game-locales';
import { audioLocale, gameLocales, nameFallback } from './game-names';
import { mode } from './navigation';
import { settings } from '../settings/preferences';
import { saveBrowserPreferences } from '../settings/browser-preferences';

// 与音量等即时设置分开排队，避免连点时旧请求最后写回，或其他标签页保存无关设置时覆盖语言。
let pending = Promise.resolve();
let revision = 0;

// 首屏只读偏好时数据库可能正在写入。完整初始化可以补读，但不能覆盖本页刚做的选择。
export function restoreLanguage(value: unknown) {
  if (!revision && (value === 'auto' || value === 'zh' || value === 'en')) setLanguage(value);
}

export function namingNote() {
  if (!has('gameNames'))
    return t(
      '界面语言决定新导出的动作标签，游戏配音和已有文件不变。',
      'The interface language sets action labels for new exports. Game audio and existing files stay unchanged.',
    );
  return t(
    '地球菜单切换界面，顶部客户端入口切换游戏配音。左栏可切换资料名称，导出时单独选择命名语言并预览路径。动作标签跟随界面，已有文件不变。',
    'Use the globe for interface language and the client menu for game audio. Switch game names beside the roster search. Choose export names separately and check the path. Action labels follow the interface. Existing files stay unchanged.',
  );
}

const labels = { zh: '简体中文', en: 'English' };

function LanguageImpact({ next, audio }: { next: Language; audio?: string }) {
  const locales = audio && has('gameNames') ? gameLocales() : undefined;
  const display = settings.display_names;
  const output = settings.export_names;
  const nameFor = (preference: 'ui' | 'audio') => {
    const code = (preference === 'ui' && locales?.[next]) || locales?.source;
    return code ? localeName(code) : t('原名或编号', 'original names or IDs');
  };
  const missing = locales && (nameFallback(next, display) || nameFallback(next, output));
  return (
    <>
      <p>
        {audio
          ? t(
              `网页将切换为${localeName(next)}，游戏配音仍为${localeName(audio)}。`,
              `The interface will switch to ${localeName(next)}. Game audio stays in ${localeName(audio)}.`,
            )
          : t(
              '仅切换网页语言，游戏配音不变。',
              'Only the interface language changes. Game audio stays unchanged.',
            )}
      </p>
      {locales ? (
        <p>
          {t(
            `游戏资料将显示为${nameFor(display)}。新导出默认用${nameFor(output)}命名英雄、皮肤等，动作标签用${localeName(next)}。`,
            `Game names will appear in ${nameFor(display)}. New exports will use ${nameFor(output)} for game names by default and ${localeName(next)} for action labels.`,
          )}
        </p>
      ) : (
        <p>
          {has('gameNames')
            ? t(
                '资料和导出名称按各自设置切换。新导出的动作标签跟随界面，缺少译名时保留原名。',
                'Display and export names follow their own settings. New action labels follow the interface. Missing translations keep their original names.',
              )
            : t('新导出的动作标签将随界面切换。', 'New action labels will follow the interface.')}
        </p>
      )}
      {missing && <p className="name-warning">{missing}</p>}
    </>
  );
}
export function LanguagePicker({ id }: { id: string }) {
  const current = useLanguage();
  const panel = useRef<HTMLDivElement>(null);
  const confirm = useRef<HTMLDialogElement>(null);
  const [next, setNext] = useState<Language>(current);
  const title = t('界面语言', 'Interface language');
  const audio = mode === 'favorites' ? undefined : audioLocale();

  const target = labels[next];
  const switchLabel = t('切换到 ' + target, 'Switch to ' + target);

  function select(value: Language) {
    const request = ++revision;
    setLanguage(value);
    if (!has('profile') && !has('browserPreferences')) return;
    pending = pending
      .then(async () => {
        if (has('browserPreferences')) return saveBrowserPreferences({ ui_language: value });
        await operations.profileUpdate({ settings: { ui_language: value } });
      })
      .catch((error) => {
        if (request !== revision) return;
        const warning = t('已切换，但无法保存偏好。', 'Language changed, but the preference could not be saved.');
        window.dispatchEvent(new CustomEvent('language-save-error', { detail: warning + ' ' + errorText(error) }));
      });
  }

  return (
    <>
      <button
        type="button"
        id={id}
        className="btn btn-ghost btn-sm language-trigger"
        aria-label={title}
        title={title}
        popoverTarget={id + '-options'}
        onClick={(event) => {
          const popup = panel.current;
          if (!popup) return;
          const bounds = event.currentTarget.getBoundingClientRect();
          popup.style.setProperty('--anchor-right', innerWidth - bounds.right + 'px');
          popup.style.top = Math.max(8, Math.min(bounds.bottom + 6, innerHeight - 108)) + 'px';
        }}
      >
        <Icon name="language" />
        <span>{current === 'zh' ? '简体中文' : 'English'}</span>
        <Icon name="chevronDown" />
      </button>
      <div className="language-options" ref={panel} id={id + '-options'} popover="auto">
        {(['zh', 'en'] as const).map((value) => (
          <button
            type="button"
            key={value}
            aria-pressed={value === current}
            onClick={() => {
              panel.current?.hidePopover();
              if (value === current) return select(value);
              setNext(value);
              confirm.current?.showModal();
            }}
          >
            {labels[value]}
            {value === current && <Icon name="check" size={16} />}
          </button>
        ))}
      </div>
      {createPortal(
        <dialog
          className="language-confirm"
          ref={confirm}
          aria-labelledby={id + '-prompt'}
          aria-describedby={id + '-impact'}
        >
          <h3 id={id + '-prompt'}>
            {switchLabel}
            {t('？', '?')}
          </h3>
          <div id={id + '-impact'}>
            <LanguageImpact next={next} audio={audio} />
            <p>
              {t(
                '已有文件不变。再次导出同一声音可能会多保存一份。',
                'Existing files will stay unchanged. Exporting the same sound again may create a second copy.',
              )}
            </p>
          </div>
          <div className="line">
            <button type="button" className="btn btn-sec" onClick={() => confirm.current?.close()}>
              {t('取消', 'Cancel')}
            </button>
            <button
              type="button"
              className="btn btn-primary"
              onClick={() => {
                confirm.current?.close();
                select(next);
              }}
            >
              {switchLabel}
            </button>
          </div>
        </dialog>,
        document.body,
      )}
    </>
  );
}
