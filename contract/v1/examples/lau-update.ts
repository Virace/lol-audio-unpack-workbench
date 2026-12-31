import type { LauUpdateStatus, Operations, LauUpdateOperations } from '../index';

// 合成状态。附件与摘要仅示范字段，不能用于下载或验包。
export const available = {
  phase: 'idle',
  result: 'available',
  revision: 'r42',
  last_success_at: '2026-12-27T06:32:00Z',
  stale: false,
  auto_check: true,
  channel: 'stable',
  platform: 'win-amd64',
  package: 'full',
  route: {
    selected: 'github',
    prefix: null,
    options: [
      {
        id: 'github',
        preview: 'https://raw.githubusercontent.com/Virace/lol-audio-unpack/refs/heads/lau-updates/stable.json',
      },
      { id: 'custom', preview: null },
    ],
  },
  reminder: { skipped_version: null, remind_after: null },
  release: {
    version: '4.1.0',
    published_at: '2026-12-27T05:00:00Z',
    summary: '改进音频检索。',
    notes_available: true,
  },
  asset: {
    filename: 'lol-audio-unpack-4.1.0-win-amd64.zip',
    bytes: 34183577,
    sha256: '0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef',
    download_url:
      'https://github.com/Virace/lol-audio-unpack/releases/download/v4.1.0/lol-audio-unpack-4.1.0-win-amd64.zip',
  },
  error: null,
} satisfies LauUpdateStatus;
export const checking = {
  ...available,
  phase: 'checking',
  result: null,
  revision: 'r41',
  last_success_at: null,
  release: null,
  asset: null,
} satisfies Operations['check-lau-update']['output'];

const target = { revision: available.revision, version: available.release.version };
export const updates = {
  'lau-update-status': { input: {}, output: available },
  'check-lau-update': { input: {}, output: checking },
  'lau-update-settings': {
    input: { revision: available.revision, route: { id: 'custom', prefix: 'https://proxy.example/' } },
    output: {
      ...checking,
      phase: 'idle',
      revision: 'r43',
      route: {
        selected: 'custom',
        prefix: 'https://proxy.example/',
        options: [
          available.route.options[0]!,
          {
            id: 'custom',
            preview:
              'https://proxy.example/https://raw.githubusercontent.com/Virace/lol-audio-unpack/refs/heads/lau-updates/stable.json',
          },
        ],
      },
    },
  },
  'lau-update-notes': { input: target, output: { text: '修复导出问题。' } },
  'lau-update-reminder': {
    input: { ...target, action: 'later' },
    output: {
      ...available,
      revision: 'r44',
      reminder: { skipped_version: null, remind_after: '2026-12-28T06:35:00Z' },
    },
  },
} satisfies LauUpdateOperations;
