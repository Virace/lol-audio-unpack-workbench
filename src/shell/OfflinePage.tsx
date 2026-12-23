import { Icon } from '../shared/Icon';
import { t, useLanguage } from '../shared/i18n';
import { capabilities } from '../shared/runtime';
import { downloads } from './Project';
import { tourSteps } from './tour-steps';
import './offline-page.css';

type Props = { page: 'batch' | 'favorites'; onReturn: () => void };

export function OfflinePage({ page, onReturn }: Props) {
  useLanguage();
  const batch = page === 'batch';
  return (
    <main aria-labelledby="offline-title" data-chapter={page}>
      <section>
        <header>
          <Icon name={batch ? 'layers' : 'library'} size={26} />
          <h1 id="offline-title">{batch ? t('批量处理', 'Batch processing') : t('媒体库', 'Library')}</h1>
        </header>
        <p className="offline-note">
          <Icon name="lock" />
          {t('网页版暂不支持此功能，请下载离线版。', 'This feature requires the offline app.')}
        </p>
        <ol>
          {tourSteps(page).map(({ title, body }) => (
            <li key={title}>
              <strong>{title}</strong>
              <p>{body}</p>
            </li>
          ))}
        </ol>
        {batch && capabilities.delivery.multiple && (
          <p>
            {t(
              '只想导出几条声音？返回音频检索，勾选后即可一起下载。',
              'For a smaller export, return to Find sounds and select several sounds to download together.',
            )}
          </p>
        )}
        <footer>
          <a className="btn btn-primary" href={downloads} target="_blank" rel="noopener noreferrer">
            <Icon name="download" /> {t('下载离线版', 'Download offline app')}
          </a>
          <button className="btn btn-sec" onClick={onReturn}>
            {t('返回音频检索', 'Back to search')}
          </button>
        </footer>
      </section>
    </main>
  );
}
