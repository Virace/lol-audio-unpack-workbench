/** API 1.3 的消息示例。ID 和版本为候选快照，引用仅供说明。 */
import type {
  Capabilities,
  ManifestChoice,
  ManifestInput,
  ManifestPair,
  ManifestVersions,
  OpenInput,
} from '../index';

const pair: ManifestPair = {
  game: { manifest_id: '71598DE0893FA296', version: '16.24.8469498' },
  lcu: { manifest_id: '02E01938AE89B069', version: '16.24.848.5056' },
};

export const riotCdn = {
  manifests: [],
  pairs: [],
  versions: true,
} satisfies NonNullable<Capabilities['riotCdn']>;

export const versions = {
  pairs: [
    {
      channel: 'live',
      game: { manifest_id: pair.game.manifest_id, version: '16.24' },
      lcu: { manifest_id: pair.lcu.manifest_id, version: '16.24' },
    },
  ],
} satisfies ManifestVersions;

const game = { manifest_id: pair.game.manifest_id };
const lcu = { manifest_id: pair.lcu.manifest_id };
export const single = game satisfies ManifestInput;
export const paired = { game, lcu } satisfies ManifestInput;

// 浏览器直接接收字节。本机适配器把两侧分别映射到具名的 multipart 字段。
export function withFiles(gameFile: Uint8Array<ArrayBuffer>, lcuFile: Uint8Array<ArrayBuffer>) {
  return [
    { file: gameFile },
    { game: { file: gameFile }, lcu },
    { game, lcu: { file: lcuFile } },
    { game: { file: gameFile }, lcu: { file: lcuFile } },
  ] satisfies ManifestInput[];
}

export const result = {
  ...pair.game,
  lcu: pair.lcu,
  source_ref: 'example-pair-ref',
  locales: ['en_US', 'zh_CN'],
  locale: 'zh_CN',
} satisfies ManifestChoice;

export const open = { kind: 'cdn', source_ref: result.source_ref, locale: 'zh_CN' } satisfies OpenInput;
