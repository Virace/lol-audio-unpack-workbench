import { has } from './runtime';
import { phone } from './phone';

type SearchMode = 'find' | 'favorites';
export type Mode = SearchMode | 'batch' | 'welcome';

export function offlinePage(page: Mode) {
  if (has('setup') || phone) return;
  if (page === 'favorites' && !has('library')) return page;
  if (page === 'batch' && !has('batch')) return page;
}

// 批量页和离线功能说明页不接管检索来源、播放队列或持久化的启动偏好。
export let mode: Mode = 'welcome';
export let searchMode: SearchMode = 'find';

export function changePage(next: Exclude<Mode, 'welcome'>) {
  mode = next;
  if (next !== 'batch' && !offlinePage(next)) searchMode = next;
}
