import { t } from '../shared/i18n';
import type { Mode } from '../shared/navigation';
import { capabilities, has } from '../shared/runtime';

export function tourSteps(mode: Mode) {
  const steps: { selector: string; title: string; body: string }[] = [];
  const add = (selector: string, title: string, body: string) => steps.push({ selector, title, body });
  if (mode === 'welcome') {
    add(
      '#welcome .onboard-card',
      t('选择音频来源', 'Choose an audio source'),
      t(
        '选择游戏客户端和配音，或打开已有的媒体库。进入工作台后，点「教程」查看各栏的用法。',
        'Choose a game client and audio language or open an existing library. Select Tour in the workbench for a guide to each panel.',
      ),
    );
  } else if (mode === 'batch') {
    add(
      '#batch .batch:not(.show-records) .col-left',
      t('选择处理范围', 'Choose a batch'),
      t(
        '按内容和对象快速选择，也可以粘贴英雄或地图编号。任务记录里可查看上次的结果。',
        'Pick a group or paste champion or map IDs. Open task history to review earlier results.',
      ),
    );
    add(
      '#batch .batch:not(.show-records) .col-mid',
      t('核对对象与皮肤', 'Review targets and skins'),
      t(
        '用搜索和分类缩小范围，逐项调整要处理的对象。切换筛选会保留勾选。',
        'Search and filter the list, then adjust your selection. Checked entries stay selected when you change filters.',
      ),
    );
    add(
      '#batch .batch:not(.show-records) .col-right',
      t('确认批量任务', 'Review the job'),
      t(
        '选择操作和保存格式，核对数量与输出位置后再开始。任务运行时仍可返回检索页试听。',
        'Choose an action and format. Check the count and destination before starting. You can listen to sounds while the job runs.',
      ),
    );
    add(
      '#batch .history-panel .col-mid',
      t('选择任务记录', 'Choose a past task'),
      t(
        '按时间查看已运行的任务，点一条记录核对当时的处理范围。',
        'Select an earlier job to review its status and original selection.',
      ),
    );
    add(
      '#batch .history-panel .col-right',
      t('检查任务结果', 'Inspect the results'),
      t(
        '查看任务进度、完成数和失败原因。重试时沿用原任务的命名语言。',
        'Check progress, completed files and any errors. Retries use the original naming language.',
      ),
    );
  } else {
    if (mode === 'favorites') {
      add(
        '#favorites',
        t('查找已保存的声音', 'Browse saved sounds'),
        t(
          '在「我的收藏」或「全部已保存」里按版本和配音筛选。取消收藏后，媒体库仍保留原件。',
          'Filter Favorites or All saved by version and audio language. Removing a favorite keeps the original in your library.',
        ),
      );
    } else {
      add(
        '#find .col-left',
        t('查找英雄、地图或装备', 'Browse game audio'),
        t(
          '在分类下输入名称或编号。找英雄时可以搜「亚索」或 Yasuo，点名单中的名字查看声音。',
          'Choose a category and search by name or ID. Try Yasuo under Champions, then select a name to see the sounds.',
        ),
      );
      add(
        '#find .mid-hero-hd',
        t('切换皮肤，筛选声音', 'Choose a skin and filter sounds'),
        t(
          '在英雄名旁切换皮肤。搜索「大招 语音」、原始事件名或 id:238018645，也可以直接点分类。',
          'Change skins beside the champion name. Try “ultimate voice”, an event name or id:238018645, or pick a category.',
        ),
      );
      add(
        '#find .mid-hero-hd[hidden] ~ #selection-bar',
        t('核对已选清单', 'Review selected sounds'),
        t(
          '在清单里移除不需要的声音。点「返回查找」可继续按原来的条件筛选。',
          'Remove unwanted sounds here. Back to results restores your search and filters.',
        ),
      );
      add(
        '#results',
        t('点一条声音试听', 'Play a sound'),
        t(
          '点击声音开始播放。焦点离开输入框后，按空格暂停或继续，用 ↑ ↓ 切换声音。右键可以复制媒体 ID 或事件名。',
          'Click a row to listen. Outside text fields, press Space to pause or resume and ↑ ↓ to change tracks. Right-click to copy a media ID or event name.',
        ),
      );
    }
    add(
      '#inspector',
      t('控制播放，查看来源', 'Playback and details'),
      has('favorites')
        ? t(
            '在这里调整音量和播放顺序，查看原始事件与文件来源。点心形按钮将原件收藏到媒体库。',
            'Adjust the volume and play order, inspect events and file sources, or click the heart to save an original to the library.',
          )
        : t(
            '在这里调整音量、切换播放顺序，查看原始事件与文件来源。带锁的心形表示网页版无法收藏原件。',
            'Adjust volume and play order and inspect events and sources here. A locked heart means this version cannot save originals to a library.',
          ),
    );
    if (mode === 'find' && has('bookmarks'))
      add(
        '#bookmarks',
        t('用书签找回声音', 'Find a bookmarked sound'),
        t(
          '点声音旁的书签，只保存位置。再次打开相同版本和配音后，从这里找回声音。要保留文件，请导出音频。',
          'The bookmark beside a track saves its location. Reopen the same version and audio language and find it here. Export a file to keep the audio.',
        ),
      );
    add(
      '#actions',
      t('导出音频', 'Export audio'),
      capabilities.delivery.multiple
        ? t(
            '默认导出当前声音。勾选多条后，只导出勾选的声音。确认前可检查格式和文件名。',
            'Export the current sound, or tick several rows to export just those sounds. Review the format and names before confirming.',
          )
        : t(
            '选择声音后，在这里导出当前文件。此版本一次只能导出一条。',
            'Choose a sound and export it here. This version exports one sound at a time.',
          ),
    );
    if (mode === 'find')
      add(
        '#source',
        t('切换来源与配音', 'Switch sources and audio'),
        t(
          '在这里更换游戏来源或配音。旁边的地球按钮只切换界面语言。想再看一次，点顶栏「教程」。',
          'Change the source or audio language here. The globe changes the interface language independently. Select Tour to replay these tips.',
        ),
      );
    else
      add(
        '#sources',
        t('切回游戏目录', 'Switch back to the game'),
        t(
          '在这里切换游戏目录与媒体库。两边各自保留勾选，点「教程」可重看当前页面的提示。',
          'Switch between Game and Library here. Each keeps its own selection. Choose Tour to replay tips for the current page.',
        ),
      );
  }
  return steps;
}
