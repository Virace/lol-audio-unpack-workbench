import type { LocalSource, ManifestChoice } from '../../contract/v1';
export type { Entry } from '../../contract/v1';

// 只有本机目录使用客户端路径。清单与浏览器提供方在自身会话中解释 source_ref。
export type Source = Omit<LocalSource, 'scope'> & {
  manifest?: ManifestChoice;
  scope: { client?: string; source_ref?: string; source_stamp?: string; locale: string };
};

// 每个挂载窗口只记成功打开过的清单，不缓存用户文件或目录地址。
export const openedManifests = new Map<string, ManifestChoice>();

export function expireManifest(input: object) {
  const scope = 'scope' in input ? input.scope : input;
  if (scope && typeof scope === 'object' && 'source_ref' in scope) {
    // 同 ID 重新检测后可能已有新引用，旧请求迟到时只移除当时的那份。
    for (const [id, row] of openedManifests) if (row.source_ref === scope.source_ref) openedManifests.delete(id);
  }
}
