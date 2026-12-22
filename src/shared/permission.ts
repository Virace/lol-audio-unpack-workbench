import type { Authorization } from '../../contract/v1';
import { errorWithId } from './http';
import { t } from './i18n';

export type Pending = Extract<Authorization, { status: 'needs_action' }>;

export function permissionMessage(result: Authorization) {
  switch (result.status) {
    case 'needs_action':
      return result.action === 'read'
        ? t(
            '请核对游戏目录并允许读取。游戏文件只在本机读取。',
            'Check the game folder and allow read access. Game files stay on this device.',
          )
        : t(
            '请允许写入另选的输出目录。不能写入游戏目录。',
            'Allow access to the separate output folder. The game folder is read-only.',
          );
    case 'cancelled':
      return t('已取消。', 'Cancelled.');
    case 'denied':
      return t(
        '未获允许。可以重选目录，或在浏览器中更改权限。',
        'Access denied. Choose another folder or change your browser permissions.',
      );
    case 'revoked':
      return t('目录权限已撤销，请重新选择。', 'Folder access was revoked. Choose the folder again.');
    case 'unsupported':
      return t('当前环境不支持此操作。', 'This action is unavailable in this environment.');
    case 'invalid':
      return errorWithId(result) || t('请选择有效的目录。', 'Choose a valid folder.');
    case 'expired':
      return t('本次授权已失效，请重新选择。', 'This access request expired. Choose again.');
    default:
      return errorWithId(result) || t('本次未取得目录访问权限。', 'Could not obtain folder access this time.');
  }
}

export function permissionError(error: unknown) {
  // 异常来自宿主窗口时 instanceof 不能跨窗口判断。
  if (error && typeof error === 'object') {
    if ('name' in error && error.name === 'AbortError') return permissionMessage({ status: 'cancelled' });
    if ('error_code' in error && typeof error.error_code === 'string')
      return errorWithId(error as { error_code: string }) || error.error_code;
    if (
      'message' in error &&
      typeof error.message === 'string' &&
      !('name' in error && error.name === 'NotAllowedError')
    )
      return error.message;
  }
  return permissionMessage({ status: 'unavailable' });
}
