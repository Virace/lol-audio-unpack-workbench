import { t } from '../shared/i18n';

// 仅保存是批量操作，不能成为文件格式或快导偏好。
export const formats = {
  wav: 'WAV',
  get wem() {
    return t('原始文件', 'Original files');
  },
  get both() {
    return t('WAV + 原件', 'WAV + originals');
  },
};

function sampleLabels(short: boolean) {
  return {
    get pcm16() {
      return t('PCM 16 位', '16-bit PCM');
    },
    get pcm24() {
      return t('PCM 24 位', '24-bit PCM');
    },
    get pcm32() {
      return t('PCM 32 位', '32-bit PCM');
    },
    get float() {
      return t(short ? '浮点 32 位' : '32 位浮点', '32-bit float');
    },
    get auto() {
      return short ? t('自动', 'Auto') : t('自动 · 解码器输出', 'Auto · Decoder output');
    },
  };
}

export const samples = sampleLabels(false);
export const batchSamples = sampleLabels(true);
export type ExportFormat = keyof typeof formats;
export type SampleFormat = keyof typeof samples;

export function oggNote() {
  return t(
    '只有 WEM 转为 WAV，OGG 始终保留一份原件。',
    'Only WEM files convert to WAV. Each original OGG file is exported once.',
  );
}
