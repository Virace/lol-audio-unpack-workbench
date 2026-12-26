import { t, useLanguage } from '../shared/i18n';
import { errorText } from '../shared/http';
import { Icon } from '../shared/Icon';
import { ReadFeedback } from '../shared/ReadFeedback';
import type { PictureStatus } from './pictures';
import type { SkinReview } from './skin-session';

type CheckProps = {
  state: ReturnType<SkinReview['snapshot']>;
  listed: boolean;
  classic: boolean;
  retry: () => void;
};

export function ReviewFeedback({ state, listed, classic, retry }: CheckProps) {
  const { phase, unverified: count, signal } = state;
  const pending = phase === 'loading' || phase === 'idle';
  const failure = listed ? t('独立音频核对失败', 'Audio check failed') : t('皮肤读取失败', 'Could not load skins');
  function message() {
    if (count) return t(`${count} 款未核实`, `${count} unverified`);
    if (!pending) return t('独立音频已核对', 'Audio check complete');
    if (classic) return t('正在核对两种模式', 'Comparing modes');
    return listed ? t('正在核对独立音频', 'Checking unique audio') : t('正在读取皮肤', 'Loading skins');
  }
  return (
    <div className="skin-feedback">
      {phase === 'failed' ? (
        <details>
          <summary>{failure}</summary>
          {errorText(state.error)}
        </details>
      ) : (
        <span className="loading-label" role="status">
          {pending && <Icon name="spinner" size={14} />}
          {message()}
        </span>
      )}
      {pending && signal && <ReadFeedback signal={signal} layout={listed ? 'compact' : 'caption'} />}
      {(phase === 'failed' || phase === 'partial') && (
        <button className="btn btn-ghost btn-xs" onClick={retry}>
          {listed ? t('重新核对', 'Check again') : t('重试', 'Retry')}
        </button>
      )}
    </div>
  );
}

type PictureProps = {
  status: PictureStatus;
  view: 'cover' | 'slide' | 'card';
  retry: () => void;
  skin?: number;
};

export function PictureFeedback({ status, view, retry, skin }: PictureProps) {
  useLanguage();
  if (!status) return null;
  const main = view !== 'card';
  const label = main ? t('重试原画', 'Retry artwork') : t('重试缩略图', 'Retry preview');
  const failure = status.state === 'failed' && errorText(status.error);
  return (
    <span
      className={view === 'cover' ? 'cover-feedback' : 'skin-picture-info'}
      role={view === 'slide' ? 'status' : undefined}
    >
      {status.state === 'failed' ? (
        <button
          className={view === 'cover' ? undefined : 'skin-picture-retry'}
          title={failure || undefined}
          aria-label={[label, skin != null && '#' + skin, failure].filter(Boolean).join(' · ')}
          onClick={retry}
        >
          <Icon name="refresh" size={14} />
          {main ? label : t('重试', 'Retry')}
        </button>
      ) : status.state === 'loading' && view !== 'cover' ? (
        <span className="skin-checking" role="img" aria-label={t('载入中', 'Loading')}>
          <Icon name="spinner" size={main ? 24 : 18} />
        </span>
      ) : status.state === 'loading' ? (
        <>
          <span className="loading-label" role="status">
            <Icon name="spinner" size={14} />
            {t('正在载入原画', 'Loading artwork')}
          </span>
          {status.signal && <ReadFeedback signal={status.signal} layout="caption" />}
        </>
      ) : (
        <span role={view === 'cover' ? 'status' : undefined}>{t('暂无图片', 'No artwork')}</span>
      )}
    </span>
  );
}
