/** API 1.3 的消息示例。ID 和版本为候选快照，引用仅供说明。 */
import type {
  Capabilities,
  ClassicQuery,
  ClassicResult,
  ManifestChoice,
  ManifestInput,
  ManifestPair,
  ManifestVersions,
  Opened,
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

const scope = { source_ref: open.source_ref, source_stamp: 'example-stamp', locale: open.locale };
export const oneChampion = { scope, champion: 'Annie' } satisfies ClassicQuery;
export const allChampions = { scope, all: true } satisfies ClassicQuery;
export const classic = {
  metadata: true,
  entries: [
    {
      group: 'champion',
      id: 'Jade_Annie',
      number: 60001,
      name: '安妮 · 经典',
      special: '经典召唤师峡谷',
      prime_alias: 'Annie',
      prime_id: 1,
    },
  ],
  missing: [],
} satisfies ClassicResult;
// 全查部分结果示例。单 GAME 没有配套资料。
export const partial = { ...classic, missing: ['Jade_Urgot'] } satisfies ClassicResult;
export const noMetadata = { metadata: false, entries: [], missing: [] } satisfies ClassicResult;

// 同一 GAME 清单的名单节选。地图 22 合计基础包与 zh_CN 配音包，公共资源单列。
export const mapRoster = {
  source_ref: open.source_ref,
  locale: open.locale,
  entries: [
    { group: 'map', id: 'map:0', number: 0, name: '公共资源' },
    { group: 'map', id: 'map:22', number: 22, name: '云顶之弈', wad_bytes: 2_752_779_717 + 165_682_656 },
  ],
} satisfies Pick<Opened, 'source_ref' | 'locale' | 'entries'>;
