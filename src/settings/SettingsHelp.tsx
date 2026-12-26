import { closeDialog } from '../shared/dialog';
import { Icon } from '../shared/Icon';
import { t } from '../shared/i18n';
import { mode } from '../shared/navigation';
import { has } from '../shared/runtime';
import { phone } from '../shared/phone';
import { downloads, openAbout } from '../shell/Project';
import { requestTour } from '../shell/Tour';
import { ReadingHistory } from './ReadingHistory';

export function SettingsHelp() {
  const welcome = mode === 'welcome';
  const chapters = [
    ['find', 'waveform', t('检索与试听', 'Search and playback'), true],
    ['favorites', 'heart', t('收藏与媒体库', 'Favorites and library'), has('library') && has('favorites')],
    ['batch', 'layers', t('批量处理与任务记录', 'Batch processing and history'), has('batch')],
  ] as const;

  function start(chapter: Parameters<typeof requestTour>[0]) {
    closeDialog();
    requestTour(chapter);
  }

  return (
    <>
      <div className="line space">
        <b>{t('使用教程', 'Guided tour')}</b>
        <button
          className="btn btn-sec"
          data-tour="all"
          aria-haspopup="dialog"
          disabled={welcome}
          onClick={() => start('all')}
        >
          <Icon name="undo" />
          {t('恢复教程', 'Restart tour')}
        </button>
      </div>
      {welcome && (
        <small className="pref-note">
          {t('进入工作台后即可开始教程。', 'Open the workspace to start the tour.')}
        </small>
      )}
      <div className="tour-chapters">
        {chapters
          .filter(([, , , available]) => !phone || available)
          .map(([id, icon, label, available]) => (
            <button key={id} data-tour={id} aria-haspopup="dialog" disabled={welcome} onClick={() => start(id)}>
              <Icon name={icon} />
              <span>
                {label}
                {!available && <strong>{t('离线版专属功能', 'Offline app only')}</strong>}
              </span>
              <Icon name="chevronRight" size={14} />
            </button>
          ))}
      </div>
      <div className="line wrap help-links">
        <button className="btn btn-sec" aria-haspopup="dialog" onClick={openAbout}>
          <Icon name="info" />
          {t('关于 LoL Audio Unpack', 'About LoL Audio Unpack')}
        </button>
        {!phone && !has('setup') && (
          <a className="btn btn-sec" href={downloads} target="_blank" rel="noopener noreferrer">
            <Icon name="download" />
            {t('下载离线版', 'Download offline app')}
          </a>
        )}
      </div>
      {has('readProgress') && <ReadingHistory />}
    </>
  );
}
