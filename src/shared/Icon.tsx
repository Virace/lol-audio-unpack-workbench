// 原生控件的伪元素也使用这些轮廓，避免下拉框和自绘按钮出现两套箭头。
export const controlPaths = {
  chevronDown: 'M5.5 9l6.5 6.5L18.5 9',
  close: 'M5 5l14 14M19 5 5 19',
  check: 'M3 12l6 6L21 6',
  minus: 'M4 12h16',
};

const box = 'M5 3h14q2 0 2 2v14q0 2-2 2H5q-2 0-2-2V5q0-2 2-2Z';
const repeat = 'M3 13V9q0-3 3-3h14m-3.5-3.5L20 6l-3.5 3.5M21 11v4q0 3-3 3H4m3.5-3.5L4 18l3.5 3.5';
const speaker = 'M3 9h4l5-5v16l-5-5H3Z';
export const iconPaths = {
  ...controlPaths,
  github:
    'M12 .8a11.5 11.5 0 0 0-3.63 22.41c.57.1.78-.25.78-.56v-2.12c-3.2.7-3.87-1.36-3.87-1.36-.52-1.33-1.28-1.68-1.28-1.68-1.05-.71.08-.7.08-.7 1.16.08 1.77 1.19 1.77 1.19 1.02 1.76 2.69 1.25 3.35.96.1-.74.4-1.25.73-1.54-2.55-.29-5.24-1.28-5.24-5.69 0-1.26.45-2.29 1.19-3.1-.12-.29-.51-1.46.11-3.05 0 0 .97-.31 3.17 1.18a10.96 10.96 0 0 1 5.76 0c2.2-1.49 3.17-1.18 3.17-1.18.62 1.59.23 2.76.11 3.05.74.81 1.19 1.84 1.19 3.1 0 4.42-2.69 5.39-5.26 5.68.42.36.78 1.06.78 2.14v3.12c0 .31.21.67.79.56A11.5 11.5 0 0 0 12 .8Z',
  info: 'M22 12a10 10 0 1 1-20 0 10 10 0 0 1 20 0ZM12 11v6m0-10v.3',
  external: 'M7 17 18 6M7 6h11v11',
  help: 'M22 12a10 10 0 1 1-20 0 10 10 0 0 1 20 0ZM9 9a3 3 0 1 1 4 3q-1 .3-1 2m0 3v.3',
  lock: 'M7 10h10q2 0 2 2v7q0 2-2 2H7q-2 0-2-2v-7q0-2 2-2ZM8 10V7a4 4 0 0 1 8 0v3m-4 4v3',
  bilibili: 'M8 2l3 4m5-4-3 4M5 6h14a3 3 0 0 1 3 3v9a3 3 0 0 1-3 3H5a3 3 0 0 1-3-3V9a3 3 0 0 1 3-3ZM8 12v3m8-3v3',
  blog: 'M4 3h10M4 8h5M4 13h3m-3 5h3m3.5-3.5L19 6l3 3-8.5 8.5L9 19Z',
  sun: 'M12 2v2m0 16v2M2 12h2m16 0h2M5 5l1.5 1.5m11 11L19 19M5 19l1.5-1.5m11-11L19 5M17 12a5 5 0 1 1-10 0 5 5 0 0 1 10 0',
  moon: 'M21 13A9 9 0 0 1 11 3 9 9 0 1 0 21 13Z',
  gem: 'M12 2 3 7v10l9 5 9-5V7ZM12 6l4 6-4 6-4-6Z',
  cdn: 'M7 18H6a4.5 4.5 0 0 1-.5-9A6.5 6.5 0 0 1 18 8a5 5 0 0 1 0 10h-1M12 10.5v10m-3.3-3.4 3.3 3.4 3.3-3.4',
  cloud: 'M6 18a4.5 4.5 0 0 1-.5-9A6.5 6.5 0 0 1 18 8a5 5 0 0 1 0 10Z',
  spinner: 'M12 3a9 9 0 1 0 9 9',
  file: 'M5 2h9l5 5v15H5zM13 2v6h6M9 12h6m-6 4h6',
  id: 'M10 3 6 21m12-18-4 18M4 9h17M3 15h17',
  shield: 'M12 2 3.7 5v6q.3 7 8.3 11 8-4 8.3-11V5ZM8.5 11.5l2.5 2.6 4.7-5',
  watch: 'M3 5v5h5M3 10a9 9 0 1 1 1.5 7M12 7v5l3 2',
  switchNames: 'M3 8h17m-4-4 4 4-4 4M21 16H4m4-4-4 4 4 4',
  language: 'M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0M2 12h20M12 2C6 7 6 17 12 22C18 17 18 7 12 2Z',
  // 实心三角左侧较重，向右补偿后，列表和播放器按各自尺寸等比缩放。
  play: 'M7.1 4v16l13-8Z',
  pause: 'M6 5h3v14H6zM15 5h3v14h-3z',
  stop: 'M5.5 5.5h13v13h-13Z',
  previous: 'M5 5v14M19 5 8.5 12 19 19Z',
  next: 'M19 5v14M5 5l10.5 7L5 19Z',
  once: 'M21.5 12a9.5 9.5 0 1 1-19 0 9.5 9.5 0 1 1 19 0M10 10l2.5-2v8',
  continuous: 'M3 5h18M3 12h8M3 19h8M15 10l6 5-6 5Z',
  list: repeat,
  loop: repeat + 'M10.5 11l2-2v6',
  random: 'M3 6h2c6 0 8 12 13 12h3m-3-3 3 3-3 3M3 18h2q2 0 5-4m4-4q2-4 4-4h3m-3-3 3 3-3 3',
  volume: speaker + 'M16 9q3 3 0 6m3-9q5 6 0 12',
  mute: speaker + 'M16 9l6 6m0-6-6 6',
  locate: 'M19 12a7 7 0 1 1-14 0 7 7 0 1 1 14 0M12 2v5m0 10v5M2 12h5m10 0h5M12 12h.01',
  heart: 'M12 21 4.3 13.5C-1.7 7.4 6.5.1 12 6.4 17.5.1 25.7 7.4 19.7 13.5Z',
  chevronRight: 'M9 5l7 7-7 7',
  back: 'M20 12H4m7-7-7 7 7 7',
  forward: 'M4 12h16m-7-7 7 7-7 7',
  branch: 'M5 4v8q0 3 3 3h12m-5-5 5 5-5 5',
  add: 'M6.7 12h10.6M12 6.7v10.6',
  undo: 'M9 4 3 10l6 6M3 10h11a6 6 0 0 1 6 6v3',
  refresh: 'M21 4v6h-6M3 20v-6h6M4 9a8.5 8.5 0 0 1 15-2l2 3M20 15a8.5 8.5 0 0 1-15 2l-2-3',
  pin: 'M8 3h8M9 3l-1 7-3 3v2h14v-2l-3-3-1-7M12 15v6',
  unpin: 'M3 3l18 18M8 10l-3 3v2h10m-3 0v6M10 3h6m-1 0 1 7 3 3',
  tree: 'M4 4v13q0 2 2 2h3M4 10h5m3-6h9m-9 6h9m-9 9h9',
  columns: box + 'M8.5 3v18M15.5 3v18',
  rows: box + 'M3 9h18M3 15h18',
  dense: box + 'M3 7.5h18M3 12h18M3 16.5h18',
  settings: 'M3 7h4m6 0h8M3 17h8m6 0h4M13 7a3 3 0 1 1-6 0 3 3 0 1 1 6 0M17 17a3 3 0 1 1-6 0 3 3 0 1 1 6 0',
  square: box,
  checked: box + 'M7.5 12l3 3 6-6',
  copy: 'M8 8h13v13H8zM16 5V3H3v13h2',
  // 托盘的横线集中在下方，稍微抬高托盘并保留箭头下方的空隙。
  download: 'M12 2v12m-5-5 5 5 5-5M4 13v4q0 2 2 2h12q2 0 2-2v-4',
  music: 'M9 17V6l11-3v11M9 17a3 3 0 1 1-6 0 3 3 0 1 1 6 0M20 14a3 3 0 1 1-6 0 3 3 0 1 1 6 0',
  bolt: 'M14 2 4 13h7l-1 9 10-12h-7Z',
  library: 'M3 4v16M8 4v16m4-16v16M16 5l5 14',
  folder: 'M2 5h7l3 3h10v12H2ZM2 11h20',
  waveform: 'M3 10v4m4.5-8v12M12 3v18m4.5-14v10M21 10v4',
  microphone: 'M8 6a4 4 0 0 1 8 0v5a4 4 0 0 1-8 0ZM5 11a7 7 0 0 0 14 0m-7 7v4m-3 0h6',
  layers: 'M12 3 22 8 12 13 2 8ZM2 12l10 5 10-5M2 16l10 5 10-5',
  map: 'M3 5l6-2 6 2 6-2v16l-6 2-6-2-6 2ZM9 3v16m6-14v16',
  champion: 'M16 7a4 4 0 1 1-8 0 4 4 0 1 1 8 0ZM4 21v-2c0-7 16-7 16 0v2Z',
  item: 'M3 8l4-5h10l4 5-9 13ZM3 8h18M12 3 8 8l4 13 4-13Z',
};

export type IconName = keyof typeof iconPaths;
type Props = { name: IconName; size?: number; filled?: boolean };
const solid = new Set<IconName>(['play', 'pause', 'stop', 'previous', 'next', 'github']);

// 小图标按实际笔画校准。分组加号比半粗体数字略矮，缩短横竖笔画后补足线宽。
export function iconStroke(name: IconName, size: number) {
  if (size >= 30 && (name === 'folder' || name === 'cdn')) return 1.5;
  if (name === 'add') return 2.9;
  if (name === 'chevronDown' || (name === 'check' && size === 12)) return 2.5;
  return size <= 14 ? 2.2 : 2;
}

// 交互名称由按钮或旁边的文字提供，图标本身不参与朗读和点击定位。
export function Icon({ name, size = name === 'chevronDown' ? 12 : 16, filled = solid.has(name) }: Props) {
  return (
    <svg
      className="ui-icon"
      data-icon={name}
      aria-hidden="true"
      focusable="false"
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill={filled ? 'currentColor' : 'none'}
      stroke={name === 'github' ? 'none' : 'currentColor'}
      strokeWidth={iconStroke(name, size)}
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d={iconPaths[name]} />
    </svg>
  );
}
