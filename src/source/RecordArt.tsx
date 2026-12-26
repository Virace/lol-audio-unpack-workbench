import { memo, useLayoutEffect, useRef, useState, type CSSProperties } from 'react';
import { AnimatePresence, motion, useIsPresent, useReducedMotion } from 'motion/react';
import { t, useLanguage } from '../shared/i18n';
import { Icon } from '../shared/Icon';
import { recordRenderer } from './record-renderer';

type Appearance = {
  theme: 'hextech' | 'dark' | 'light';
  source: 'game' | 'cdn';
  done: boolean;
  openLibrary?: () => void;
  disabled?: boolean;
};

// 前后两层共享轨迹和时钟，光点转到唱片背后时被唱片本身遮住。
function Track({ front = false }: { front?: boolean }) {
  return (
    <div className={front ? 'track near' : 'track'}>
      <canvas className={front ? 'frontRing' : 'backRing'} />
      <div className="curve">
        <div className="comet">
          <span>
            <i />
          </span>
        </div>
      </div>
    </div>
  );
}

// 只淡换画布，保持页面控件可点击，暂停状态也随主题保留。
export const RecordArt = memo(function RecordArt(props: Appearance) {
  const [paused, setPaused] = useState(false);
  return (
    <AnimatePresence initial={false}>
      <RecordLayer key={props.theme} {...props} paused={paused} toggle={() => setPaused((value) => !value)} />
    </AnimatePresence>
  );
});

function RecordLayer({
  theme,
  source,
  done,
  openLibrary,
  disabled,
  paused,
  toggle,
}: Appearance & { paused: boolean; toggle: () => void }) {
  useLanguage();
  const stage = useRef<HTMLDivElement>(null);
  const [ready, setReady] = useState<boolean>();
  const present = useIsPresent();
  const reduced = useReducedMotion();
  const action = paused ? t('播放唱片动画', 'Play record animation') : t('暂停唱片动画', 'Pause record animation');
  useLayoutEffect(() => {
    const container = stage.current!;
    const renderer = recordRenderer(container, theme, setReady);
    let frame = 0;
    const repaint = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(renderer.paint);
    };
    renderer.paint();
    let width = container.clientWidth,
      height = container.clientHeight;
    const size = new ResizeObserver(() => {
      if (width === container.clientWidth && height === container.clientHeight) return;
      width = container.clientWidth;
      height = container.clientHeight;
      repaint();
    });
    size.observe(container);

    // 浏览器回收画布或恢复页面后，已绘制的纹理可能清空，不能依赖下一次切换来补画。
    const lifetime = new AbortController();
    const options = { signal: lifetime.signal };
    for (const canvas of container.querySelectorAll('canvas')) {
      canvas.addEventListener('contextlost', () => setReady(false), options);
      canvas.addEventListener('contextrestored', repaint, options);
    }
    document.addEventListener(
      'visibilitychange',
      () => {
        if (document.visibilityState === 'visible') repaint();
      },
      options,
    );
    window.addEventListener(
      'pageshow',
      (e) => {
        if (e.persisted) repaint();
      },
      options,
    );
    return () => {
      lifetime.abort();
      cancelAnimationFrame(frame);
      size.disconnect();
      renderer.close();
    };
  }, [theme]);
  return (
    <motion.div
      className="stage"
      ref={stage}
      data-ready={ready ?? 'pending'}
      data-source={source}
      data-paused={paused}
      data-done={done}
      inert={!present}
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      transition={{ duration: reduced ? 0 : 0.26, ease: 'easeOut' }}
    >
      {ready === false && (
        <img className="record-still" src={'./orbit-' + theme + '.svg'} alt="" draggable={false} />
      )}
      <div className="record-motion" aria-hidden="true">
        <canvas className="sky" />
        <div className="dial">
          <div className="pulse">
            <canvas className="spectrum" />
          </div>
          <Track />
          <canvas className="record" />
          <div className="meter">
            {[17, 39, 25, 67, 45, 31, 15].map((height, i) => (
              <i
                key={i}
                style={
                  {
                    height: height / 4 + '%',
                    '--rate': 1.24 + i * 0.081 + 's',
                    '--phase': -i * 0.29 + 's',
                  } as CSSProperties
                }
              />
            ))}
          </div>
          <canvas className="glints" />
          <Track front />
        </div>
      </div>
      {present && openLibrary && (
        <button
          className="record-library"
          id="open-library"
          type="button"
          aria-haspopup="dialog"
          disabled={disabled}
          onClick={openLibrary}
        >
          <span>
            <Icon name="library" />
            {t('打开已有媒体库', 'Open existing library')}
          </span>
        </button>
      )}
      {ready && present && (
        <button className="pause-art" type="button" aria-label={action} title={action} onClick={toggle}>
          {openLibrary && <Icon name={paused ? 'play' : 'pause'} size={14} />}
        </button>
      )}
    </motion.div>
  );
}
