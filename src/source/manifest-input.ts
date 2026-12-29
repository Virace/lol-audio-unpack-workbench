import type { CallContext, ManifestChoice, Preselection, StartupPart } from '../../contract/v1';
import { t } from '../shared/i18n';
import { gameVersion, manifestKey, validChoice, validId, type ManifestIdentity } from '../shared/manifests';
import { openedManifests, type CheckedManifest } from '../shared/game-source';
import { backend, capabilities, has } from '../shared/runtime';

type DraftPart = string | File | { name: string; preselection: string };
export type ManifestDraft = { game: DraftPart; lcu: DraftPart };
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

function validate(value: DraftPart, role: string) {
  if (typeof value !== 'string') {
    if ('preselection' in value) return value;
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

async function part(value: DraftPart): Promise<StartupPart> {
  if (typeof value === 'string') return { manifest_id: value };
  if ('preselection' in value) return { preselection: value.preselection };
  return { file: new Uint8Array(await value.arrayBuffer()) };
}

export function startupDraft(startup: Preselection): ManifestDraft {
  const value = (id?: string, name?: string) => (name ? { name, preselection: startup.id } : (id ?? ''));
  return {
    game: value(startup.game_manifest, startup.game_file),
    lcu: value(startup.lcu_manifest, startup.lcu_file),
  };
}

function checkedManifest(
  game: StartupPart,
  lcu: StartupPart | undefined,
  checked: ManifestChoice,
  fromDefaultIds: boolean,
) {
  if (lcu && !checked?.lcu)
    throw new Error(
      t('未收到 LCU 清单信息，请核对后重新检测。', 'The LCU manifest was missing from the response. Check again.'),
    );
  if (!validChoice({ game, lcu }, checked))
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

function requireStartup() {
  if (!has('preselection') || !backend.inspectPreselection)
    throw new Error(t('请重新选择清单。', 'Choose the manifests again.'));
  return backend.inspectPreselection.bind(backend);
}

export async function inspectStartup(startup: Preselection, ctx: CallContext): Promise<CheckedManifest> {
  ctx.signal.throwIfAborted();
  const checked = await requireStartup()({ preselection_id: startup.id }, ctx);
  ctx.signal.throwIfAborted();
  const expected = (id?: string) => (id ? { manifest_id: id.toUpperCase() } : { preselection: startup.id });
  const pair = startup.cdn || startup.lcu_manifest || startup.lcu_file;
  const entry = checkedManifest(
    expected(startup.game_manifest),
    pair ? expected(startup.lcu_manifest) : undefined,
    checked,
    !startup.game_file && !startup.lcu_file && !startup.bundle_url,
  );
  if (startup.cdn && startup.cdn !== 'pbe' && gameVersion(entry.version) !== startup.cdn)
    throw new Error(
      t(
        '检测到的游戏版本与所选版本不符，请重新选择。',
        'The detected game version differs from the selection. Choose again.',
      ),
    );
  return entry;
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
  const lcuPart = lcu ? await part(lcu) : undefined;
  ctx.signal.throwIfAborted();
  const checked =
    'preselection' in gamePart || (lcuPart && 'preselection' in lcuPart)
      ? await requireStartup()({ game: gamePart, lcu: lcuPart, bundle_url }, ctx)
      : await backend.inspectManifest(
          lcuPart ? { game: gamePart, lcu: lcuPart, bundle_url } : { ...gamePart, bundle_url },
          ctx,
        );
  ctx.signal.throwIfAborted();
  return checkedManifest(gamePart, lcuPart, checked, fromDefaultIds);
}
