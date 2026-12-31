import { has } from '../shared/runtime';
import { toast } from '../shared/dialog';
import { t } from '../shared/i18n';

export type ExportChoice = 'ask' | 'unique' | 'include';

export type LobbyChoice = 'ask' | 'include' | 'exclude';
export type RememberBatch = { audio?: Exclude<ExportChoice, 'ask'>; lobby?: Exclude<LobbyChoice, 'ask'> };

// 本机配置没有这些字段。沿用清单历史的站点分区，不向提供方提交新键。
function preference<T extends string>(name: string, values: readonly T[]) {
  function key() {
    const side = has('setup') ? 'native' : has('browserPreferences') ? 'web' : '';
    return side && 'lau.' + name + '.' + side + '.v2';
  }
  return {
    get() {
      try {
        const id = key();
        const saved = id && localStorage.getItem(id);
        return values.find((value) => value === saved) ?? values[0];
      } catch {
        return values[0];
      }
    },
    save(value: T) {
      const id = key();
      if (id) {
        try {
          localStorage.setItem(id, value);
          if (localStorage.getItem(id) === value) return;
        } catch {
          // 仍按本次按钮执行，不在内存中假装已经保存。
        }
      }
      toast(t('本次选择有效，但未能保存偏好。', 'Your choice applies this time, but could not be saved.'));
    },
  };
}

export const lobbyChoice = preference<LobbyChoice>('batchLobby', ['ask', 'include', 'exclude']);
export const mapNotice = preference('mapNotice', ['ask', 'skip'] as const);
export const exportChoice = preference<ExportChoice>('batchAudio', ['ask', 'unique', 'include']);
