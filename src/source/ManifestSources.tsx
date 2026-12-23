import { lazy, Suspense, useState } from 'react';
import { t, useLanguage } from '../shared/i18n';
import { Icon } from '../shared/Icon';
import { capabilities, has } from '../shared/runtime';
import { manifestKey } from '../shared/manifests';
import { Locked } from '../shared/Locked';
import { phone } from './directory';
import { opened, type SourceProps, type EntryProps } from './manifest-session';
import { ManifestHistory, useManifestHistory } from './ManifestHistory';
import { CurrentSource } from './CurrentSource';

const Form = lazy(() => import('./ManifestForm'));

export function PhoneFolder() {
  return (
    <Locked
      icon="folder"
      className="entry-option"
      label={t('游戏目录', 'Game folder')}
      hint={t(
        '手机版不支持读取游戏目录。请在电脑上打开工作台。',
        'Game folders are unavailable on mobile. Open the workbench on a computer.',
      )}
    />
  );
}

export function ManifestForm(props: EntryProps) {
  useLanguage();
  return (
    <Suspense fallback={<p role="status">{t('正在载入清单表单…', 'Loading manifest form…')}</p>}>
      <Form {...props} />
    </Suspense>
  );
}
export function ManifestSources({
  source,
  attach,
  storage,
  back,
  editing,
}: SourceProps & { back?: () => void; editing?: (value: boolean) => void }) {
  useLanguage();
  const [selection, setSelection] = useState<string>();
  const { ids, forget } = useManifestHistory();
  const current = source?.manifest && manifestKey(source.manifest);
  function select(target?: string) {
    editing?.(!!target);
    setSelection(target);
  }
  if (selection)
    return (
      <>
        <button className="back" onClick={() => select(undefined)}>
          <Icon name="back" />
          {t('返回来源列表', 'Back to sources')}
        </button>
        <h2 className="source-title">
          {selection === 'new' ? t('添加 CDN 清单', 'Add CDN manifest') : 'Riot CDN'}
        </h2>
        <ManifestForm
          managed
          existing={opened.get(selection)}
          initialKey={selection === 'new' ? undefined : selection}
          source={source}
          attach={attach}
          storage={storage}
        />
      </>
    );
  return (
    <div className="manifest-history">
      {source?.scope.source_ref && (
        <CurrentSource
          source={source}
          attach={attach}
          storage={storage}
          forget={current && ids.includes(current) ? forget : undefined}
          check={select}
        />
      )}
      <ManifestHistory ids={ids.filter((id) => id !== current)} forget={forget} choose={select} />
      <div className="manifest-footer">
        {phone && !has('setup') && <PhoneFolder />}
        {back && (
          <button className="entry-option" onClick={back}>
            <Icon name="folder" />
            {t('游戏目录', 'Game folder')}
          </button>
        )}
        <button type="button" className="entry-option" onClick={() => select('new')}>
          <Icon name="add" />
          {t('添加 CDN 清单', 'Add CDN manifest')}
          {!capabilities.riotCdn && <Icon name="lock" size={14} />}
        </button>
      </div>
    </div>
  );
}
