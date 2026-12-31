import type { ManifestInput, StartupManifest } from '../../contract/v1';

/** 只有上传文件或保留某一侧的启动文件时才组装分角色的表单。 */
export function manifestUpload(input: ManifestInput | StartupManifest) {
  if ('preselection_id' in input || 'manifest_id' in input) return input;
  const form = new FormData();
  if ('game' in input) {
    const { game, lcu, bundle_url } = input;
    if ('manifest_id' in game && lcu && 'manifest_id' in lcu) return { game, lcu, bundle_url };
    for (const role of ['game', 'lcu'] as const) {
      const part = input[role];
      if (!part) continue;
      if ('file' in part) form.append(role + '_file', new Blob([part.file]), role + '.manifest');
      else if ('preselection' in part) form.append(role + '_preselection', part.preselection);
      else form.append(role + '_manifest_id', part.manifest_id);
    }
  } else {
    form.append('file', new Blob([input.file]), 'game.manifest');
  }
  if (input.bundle_url) form.append('bundle_url', input.bundle_url);
  return form;
}
