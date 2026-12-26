import type { CallContext, ManifestInput, ManifestPart } from '../../contract/v1';
import { t } from '../shared/i18n';
import { manifestKey, validChoice, validId, type ManifestIdentity } from '../shared/manifests';
import { openedManifests, type CheckedManifest } from '../shared/game-source';
import { backend, capabilities } from '../shared/runtime';

export type ManifestDraft = { game: string | File; lcu: string | File };
export type Role = keyof ManifestDraft;

export function manifestDraft(row: ManifestIdentity): ManifestDraft {
  return { game: row.manifest_id, lcu: row.lcu?.manifest_id ?? '' };
}

export function hasLcu(draft: ManifestDraft) {
  return typeof draft.lcu !== 'string' || !!draft.lcu.trim();
}

export function fileError(file: File) {
  if (!/\.manifest$/i.test(file.name) || !file.size || file.size > 64 * 1024 * 1024)
    return t('请选择非空且不超过 64 MiB 的 .manifest 文件。', 'Select a nonempty .manifest file up to 64 MiB.');
}

function validate(value: string | File, role: string) {
  if (typeof value !== 'string') {
    const error = fileError(value);
    if (error) throw new Error(role + ' · ' + error);
    return value;
  }
  const id = value.trim().toUpperCase();
  if (!validId(id))
    throw new Error(
      t(role + ' 清单 ID 应为 16 位十六进制字符。', 'Enter a 16-digit hexadecimal ' + role + ' manifest ID.'),
    );
  return id;
}

async function part(value: string | File): Promise<ManifestPart> {
  if (typeof value === 'string') return { manifest_id: value };
  return { file: new Uint8Array(await value.arrayBuffer()) };
}

function bundleUrl(text: string) {
  const value = text.trim();
  if (!value) return;
  let url: URL | undefined;
  try {
    url = new URL(value);
  } catch {}
  if (url?.protocol !== 'https:' || url.username || url.password || url.search || url.hash)
    throw new Error(
      t(
        '请填写 HTTPS Bundle 目录地址，或留空使用默认地址。',
        'Enter an HTTPS bundle directory URL or leave it blank.',
      ),
    );
  return value;
}

export async function inspectDraft(
  draft: ManifestDraft,
  bundle: string,
  ctx: CallContext,
): Promise<CheckedManifest> {
  ctx.signal.throwIfAborted();
  const cdn = capabilities.riotCdn;
  const paired = hasLcu(draft);
  if (!cdn || !backend.inspectManifest || (paired && !cdn.pairs))
    throw new Error(t('当前后端不支持此清单输入。', 'This backend cannot inspect these manifests.'));
  const bundle_url = bundleUrl(bundle);
  const game = validate(draft.game, 'GAME');
  const lcu = paired ? validate(draft.lcu, 'LCU') : undefined;
  if (game === lcu)
    throw new Error(t('GAME 和 LCU 不能使用同一份清单。', 'GAME and LCU must use different manifests.'));

  // 先核对两侧再读文件。自定义分片地址和文件一律重新检测，不能套用同 ID 的旧回执。
  const fromDefaultIds = !bundle_url && typeof game === 'string' && (!lcu || typeof lcu === 'string');
  if (fromDefaultIds) {
    const previous = openedManifests.get(
      manifestKey({ manifest_id: game, lcu: lcu ? { manifest_id: lcu } : undefined }),
    );
    if (previous?.fromDefaultIds) return previous;
  }
  const gamePart = await part(game);
  ctx.signal.throwIfAborted();
  const input: ManifestInput = lcu
    ? { game: gamePart, lcu: await part(lcu), bundle_url }
    : { ...gamePart, bundle_url };
  ctx.signal.throwIfAborted();
  const checked = await backend.inspectManifest(input, ctx);
  ctx.signal.throwIfAborted();
  if ('game' in input && !checked?.lcu)
    throw new Error(
      t('未收到 LCU 清单信息，请核对后重新检测。', 'The LCU manifest was missing from the response. Check again.'),
    );
  if (!validChoice(input, checked))
    throw new Error(
      t(
        '清单身份或版本不匹配，请核对后重新检测。',
        'Manifest identity or version mismatch. Check the input and try again.',
      ),
    );
  // 不允许不同清单共用来源引用，否则打开和过期清理都会作用到错误的记录。
  for (const [key, entry] of openedManifests)
    if (entry.source_ref === checked.source_ref && key !== manifestKey(checked))
      throw new Error(t('清单引用冲突，请重新检测。', 'Manifest reference conflict. Check again.'));
  return { ...checked, fromDefaultIds };
}
