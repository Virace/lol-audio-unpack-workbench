import type { LocalSource } from '../../contract/v1';
export type { Entry } from '../../contract/v1';

// 只有本机适配器保存客户端路径。浏览器提供方在自身会话中解释 source_ref。
export type Source = Omit<LocalSource, 'scope'> & {
  scope: { client?: string; source_ref?: string; source_stamp?: string; locale: string };
};
