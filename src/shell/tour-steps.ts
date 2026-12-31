import { t } from '../shared/i18n';
import type { Mode } from '../shared/navigation';
import { capabilities, has } from '../shared/runtime';
import { phone } from '../shared/phone';
import { webSelectionLimit } from '../find/sound-selection';

export type Chapter = Exclude<Mode, 'welcome'>;
export type TourRequest = Chapter | 'all';

export function chapterTitle(chapter: Chapter) {
  if (chapter === 'favorites') return t('收藏与媒体库', 'Favorites and library');
  if (chapter === 'batch') return t('批量处理', 'Batch processing');
  return t('检索与试听', 'Search and playback');
}

type Step = {
  chapter: Chapter;
  selector: string;
  title: string;
  body: string;
  offline: boolean;
};

export function tourSteps(request: TourRequest) {
  const steps: Step[] = [];
  const add = (chapter: Chapter, selector: string, title: string, body: string, offline = false) => {
    if (request === chapter || (request === 'all' && !(phone && offline)))
      steps.push({ chapter, selector, title, body, offline });
  };
  const limit = webSelectionLimit();
  add(
    'find',
    '#open-roster, #find .col-left',
    t('查找英雄、地图或装备', 'Find a champion, map or item'),
    t(
      '在目录中按名称或编号搜索。选中英雄、地图或装备，就能在中栏查看声音。手机上点当前名称打开目录。',
      'Search the directory by name or ID. Choose a champion, map or item to see its sounds. On a phone, tap the current name to open the directory.',
    ),
  );
  add(
    'find',
    '#find .mid-hero-hd, #selection-bar',
    t('换皮肤，筛选声音', 'Change skins and filter sounds'),
    t(
      '在英雄名旁切换皮肤，用分类和动作标签缩小范围。也可以搜「大招 语音」、原始事件名或 id:238018645。',
      'Change skins beside the champion name. Filter by category or action tag, or search for “ultimate voice”, an event name or id:238018645.',
    ),
  );
  add(
    'find',
    '#results',
    t('点一条声音试听', 'Play a sound'),
    t(
      '点列表中的声音开始播放。焦点离开输入框后，按空格暂停或继续，用 ↑ ↓ 切换声音。右键可以复制媒体 ID 或事件名。',
      'Click a row to listen. Outside text fields, press Space to pause or resume and ↑ ↓ to change tracks. Right-click to copy a media ID or event name.',
    ),
  );
  add(
    'find',
    '#inspector',
    t('控制播放，查看来源', 'Playback and details'),
    t(
      '在播放器里调节音量、切换播放顺序，查看原始事件与文件来源。手机上点底部的声音标题可展开播放器。',
      'Adjust volume and play order and inspect events and file sources in the player. On a phone, tap the track title at the bottom to expand the player.',
    ),
  );
  add(
    'find',
    capabilities.delivery.multiple ? '#selection-bar' : '#actions',
    t('核对清单与导出', 'Review and export'),
    capabilities.delivery.multiple
      ? t(
          '默认导出当前声音。勾选多条后，在「仅看已选」中核对清单，再从播放器导出勾选的声音。',
          'Export the current sound, or tick several rows and review your selection before exporting just those sounds from the player.',
        ) +
          (limit
            ? t(`网页版一次最多选 ${limit} 条。`, ` On the web, select up to ${limit} sounds at a time.`)
            : '')
      : t(
          '选中一条声音后，在播放器里导出当前文件。',
          'Choose a sound and export the current file from the player.',
        ),
  );
  add(
    'find',
    '#source',
    t('切换来源与配音', 'Switch sources and audio'),
    t(
      '在来源中查看或切换游戏配音。地球按钮只切换界面语言。以后可在「设置 → 使用帮助」重看任意章节。',
      'Open the source selector to change game audio. The globe changes the interface language. Replay any chapter from Settings → Help.',
    ),
  );

  add(
    'favorites',
    '#player [data-ui="favorite"], .sound-row .quick-favorite, #starred-count',
    t('收藏音频原件', 'Save an original'),
    t(
      '点声音旁或播放器里的心形，将原件加入媒体库。之后从「我的收藏」就能直接试听，无需重新打开游戏目录。',
      'Click the heart in a row or in the player to save the original. Listen from Favorites later without reopening the game folder.',
    ),
    !has('favorites'),
  );
  add(
    'favorites',
    '#open-library-filters, #library-filters, #favorite-sections',
    t('按版本和配音查找', 'Find a saved version'),
    t(
      '打开媒体库，选择游戏版本和配音，再按英雄、皮肤或地图筛选。可勾选已保存的声音再次导出。',
      'Open Library, choose a game version and audio language, then narrow the list by champion, skin or map. Select saved sounds to export them again.',
    ),
    !has('library'),
  );
  add(
    'favorites',
    '#favorite-list, #library-object, #library-storage',
    t('管理收藏和原件', 'Manage favorites and originals'),
    t(
      '再次点心形可取消收藏。取消后原件仍在「全部已保存」中。打开存储信息可以查看原件数量和占用空间。',
      'Click the heart again to remove a favorite. The original remains in All saved. Open storage details to check the number and size of saved files.',
    ),
    !has('favorites'),
  );

  const batch = !has('batch');
  add(
    'batch',
    '#batch .batch:not(.show-records) .col-left, .batch-navigation [data-value="scope"]',
    t('选择处理范围', 'Choose a batch'),
    t(
      '从批量处理页按内容选择要处理的对象，也可以粘贴英雄或地图编号，一次添加多个对象。',
      'Choose a group on the Batch page or paste champion or map IDs to add several targets at once.',
    ),
    batch,
  );
  add(
    'batch',
    '#batch .batch:not(.show-records) .col-mid, .batch-navigation [data-value="targets"]',
    t('核对对象与皮肤', 'Review targets and skins'),
    t(
      '用搜索和分类缩小范围，逐项勾选对象、调整要包含的皮肤。切换筛选会保留勾选。',
      'Search or filter the list, check the targets you want and adjust which skins to include. Changing filters keeps your selection.',
    ),
    batch,
  );
  add(
    'batch',
    '#batch .batch:not(.show-records) .col-right, .batch-navigation [data-value="task"]',
    t('确认并启动任务', 'Start the job'),
    t(
      '选择 WAV、原始文件或 WAV + 原件并核对目录。暂不导出可选「仅保存到媒体库」。处理期间仍可返回检索页试听。',
      'Choose WAV, Original files or WAV + originals and check the folder. Choose Save to library only to export later. You can listen while the batch runs.',
    ),
    batch,
  );
  add(
    'batch',
    '#batch .history-panel .col-right, #batch-history-link, .batch-navigation [data-value="history"]',
    t('查看记录和重试', 'Review and retry'),
    t(
      '在任务记录中选一次运行，查看处理范围、完成数和失败原因。可以对失败项重试，命名语言沿用原任务的设置。',
      'Select a past run in task history to inspect its scope, completed files and errors. Retry failed items using the original naming language.',
    ),
    batch,
  );
  return steps;
}
