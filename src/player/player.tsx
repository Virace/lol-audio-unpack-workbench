import { createRoot, type Root } from 'react-dom/client';
import { settings, persist } from '../settings/preferences';
import { t } from '../shared/i18n';
import { PlayerPanel, modes, type PlayerActions } from './PlayerPanel';
import { closeMobilePlayer } from './MobilePlayer';
import { PreviewController, type Region, type UnloadReason } from './preview-stream';
import { publishPreview } from './preview-activity';
import { capabilities, has } from '../shared/runtime';
import type { PreviewState } from '../../contract/v1/playback';
import type { AudioInfo, Track } from '../shared/track-types';

export { closeMobilePlayer };

type Navigation = {
  step(delta: number, play: boolean, automatic: boolean, mode: string): void;
  isFavorite(item: Track): boolean;
  toggleFavorite(item: Track): void;
  locate(): void;
};

export type PlaybackState = AudioInfo & {
  key: string;
  playing: boolean;
  loading: boolean;
  progress: number;
};

type Focus = {
  item: Track;
  onState: (state: PlaybackState) => void;
  onError: (message: string) => void;
};

type Session = Focus & {
  stream: PreviewController;
  favorite: boolean;
};

let navigation: Navigation;
let current: Session | undefined;
let panel: Root | undefined;
let panelTimer: number | undefined;
let mode: (typeof modes)[number] = modes[0];
const defaultVolume = 0.2;
let volume = defaultVolume;
let muted = false;
window.addEventListener('profile-loaded', () => {
  ({ volume, muted } = settings);
  mode = modes.find((option) => option.id === settings.mode) ?? modes[0];
});

export function setNavigation(actions: Navigation) {
  navigation = actions;
}

export function skip(delta: number) {
  navigation.step(delta, true, false, mode.id);
}

export function toggle() {
  return current?.stream.toggle(current.item, { volume, muted, loop: mode.id === 'loop' });
}

export function refreshFavorite() {
  if (!current || !has('favorites')) return;
  current.favorite = navigation.isFavorite(current.item);
  render();
}

// 列表的高频进度只写入已挂载行的 CSS 变量，避免滚动时反复渲染整版结果。
const playbackRows = new Map<HTMLElement, string>();
let progressFrame = 0;

function paintProgress() {
  if (!current || !playbackRows.size) return;
  const { phase, duration, position } = current.stream.snapshot();
  const ratio = phase !== 'ended' && duration && duration > 0 ? Math.min(1, position / duration) : 0;
  for (const [row, key] of playbackRows) {
    row.style.setProperty('--played', key === current.item.key ? String(ratio) : '0');
  }
  if (!progressFrame && phase === 'playing') {
    progressFrame = requestAnimationFrame(() => {
      progressFrame = 0;
      paintProgress();
    });
  }
}

export function followPlayback(row: HTMLElement, key: string) {
  playbackRows.set(row, key);
  paintProgress();
  return () => {
    playbackRows.delete(row);
    row.style.removeProperty('--played');
  };
}

function render(state = current?.stream.snapshot()) {
  if (!current || !panel || !state) return;
  const { stream, item, favorite } = current;
  panel.render(
    <PlayerPanel
      track={item}
      favorite={favorite}
      mode={mode}
      speed={settings.speed}
      volume={volume}
      muted={muted}
      state={state}
      signal={stream.signal}
      region={stream.region}
      showRegion={!!(settings.region && capabilities.preview.region && capabilities.preview.seek)}
      actions={controls}
    />,
  );
}

function update() {
  if (!current) return;
  const { stream, item, onState } = current;
  const state = stream.snapshot();
  const playing = state.phase === 'playing',
    loading = state.phase === 'loading';
  const progress = state.duration ? Math.min(1, state.position / state.duration) : 0;
  publishPreview(item.key, state.phase);
  render(state);
  if (playing && panelTimer == null) panelTimer = window.setInterval(update, 65);
  if (!playing && panelTimer != null) {
    clearInterval(panelTimer);
    panelTimer = undefined;
  }
  onState({ key: item.key, playing, loading, progress, ...parameters(state) });
  if (!playing || !progressFrame) paintProgress();
}

// 老列表以 rate 判断是否可补齐参数，不把尚在等待的部分信息登记为零时长。
function parameters({ duration, channels, rate }: PreviewState): AudioInfo {
  return duration && channels && rate ? { duration, channels, rate } : { duration: 0, channels: 0, rate: 0 };
}

function setRegion(region?: Region) {
  current?.stream.setRegion(region, mode.id === 'loop');
  render();
}

window.addEventListener('preferences', () => {
  if (!settings.region) setRegion();
  else render();
});

function adjustVolume() {
  if (!current) return;
  current.stream.setVolume(volume, muted);
  render();
}

const controls: PlayerActions = {
  toggle,
  skip,
  locate() {
    closeMobilePlayer();
    navigation.locate();
  },
  toggleFavorite() {
    if (current && has('favorites')) navigation.toggleFavorite(current.item);
  },
  seek(position) {
    current?.stream.seek(position);
  },
  changeMode() {
    mode = modes[(modes.indexOf(mode) + 1) % modes.length];
    void persist({ mode: mode.id });
    setRegion();
  },
  changeSpeed(speed) {
    if (!current || !capabilities.preview.rate) return;
    current.stream.setRate(speed);
    void persist({ speed });
    render();
  },
  setStart() {
    if (!current || !capabilities.preview.seek || !capabilities.preview.region) return;
    const { position: start, duration } = current.stream.snapshot();
    if (!duration) return;
    if (start >= duration)
      return current.onError(t('请先把播放位置移到起点', 'Seek to the start of the loop first.'));
    setRegion({ start });
  },
  setEnd() {
    if (!current?.stream.region) return;
    const { region } = current.stream;
    const { position: end, phase } = current.stream.snapshot();
    if (end <= region.start)
      return current.onError(t('请先移动到起点 A 之后再设置终点', 'Move past point A before setting point B.'));
    // 本次区间循环临时接管播放模式，保留用户的长期偏好。
    mode = modes[0];
    setRegion({ start: region.start, end });
    current.stream.seek(region.start);
    if (phase !== 'playing' && phase !== 'loading') void toggle();
  },
  clearRegion: () => setRegion(),
  setVolume(value) {
    volume = value;
    muted = false;
    adjustVolume();
  },
  saveVolume() {
    void persist({ volume, muted });
  },
  toggleMute() {
    muted = volume > 0 && !muted;
    if (!volume) volume = defaultVolume;
    adjustVolume();
    controls.saveVolume();
  },
};

export function stop(keepPanel = false, reason: UnloadReason = 'selection') {
  if (!keepPanel) panel?.render(null);
  if (!current) return;
  const { stream, item, onState } = current;
  current = undefined;
  cancelAnimationFrame(progressFrame);
  progressFrame = 0;
  for (const row of playbackRows.keys()) row.style.removeProperty('--played');
  clearInterval(panelTimer);
  panelTimer = undefined;
  stream.unload(reason);
  publishPreview();
  onState({ key: item.key, playing: false, loading: false, progress: 0, duration: 0, channels: 0, rate: 0 });
}

function ended() {
  if (current?.stream.region?.end != null || mode.id === 'loop') void toggle();
  else if (['continuous', 'list', 'random'].includes(mode.id)) navigation.step(1, true, true, mode.id);
}

// 右侧检视栏的播放器跨条目复用，切条释放旧流，保留控件焦点和已选输出设备。
export function mountPlayer(
  element: HTMLElement,
  item: Track,
  onState: Focus['onState'],
  onError: Focus['onError'],
) {
  panel ??= createRoot(element);
  const favorite = has('favorites') && navigation.isFavorite(item);
  if (current) {
    if (current.item.key !== item.key) current.stream.unload();
    Object.assign(current, { item, onState, onError, favorite });
  } else {
    const stream = new PreviewController({ update, ended, error: (reason) => current?.onError(reason) });
    current = { stream, item, onState, onError, favorite };
  }
  update();
}
