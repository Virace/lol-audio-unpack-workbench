/**
 * 逐个 POST 的反例。元组依次给出触发条件、HTTP 状态、错误码。
 * 省略第三项时按该行所说的空值或分支处理。错误原文由资源版本与界面语言决定。
 */
import type { ErrorRecord, Operations, PreviewStreamRequest, PreviewStreamResponse } from '../operations';

type Failure =
  | [condition: string, status: 400 | 409, error_code: string]
  | [condition: string, status: 200 | 204, error_code?: string];

export const failures = {
  'lau-update-status': ['签名无效，返回 failed 和空附件', 200, 'lau_update_invalid'],
  'check-lau-update': ['试图覆盖平台', 400, 'invalid_workbench_request'],
  'lau-update-notes': ['日志不可读，仍可下载已确认的包', 400, 'lau_update_notes_failed'],
  'lau-update-settings': ['更新配置保存失败，保留原值', 400, 'lau_update_save_failed'],
  'lau-update-reminder': ['版本或修订已变，重读状态', 409, 'lau_update_changed'],
  init: ['读取配置时发现存储目录不可用。检查 output_error，保留原位置', 200],
  profile: ['偏好数据库是符号链接，先检查配置目录', 400, 'profile_link'],
  'profile-update': ['同一请求同时给出设置和收藏，请分开操作', 400, 'profile_update_conflict'],
  'archive-favorite': ['补存完成前用户已取消收藏，返回 null，不能重新收藏', 200],
  'inspect-client': ['path 只有空白，先选择客户端', 400, 'client_path_required'],
  open: ['指定了未安装的音频语言，重新取 locales', 400, 'audio_locale_unavailable'],
  setup: ['交付仍在运行，等任务终态后重新核对路径', 409, 'setup_task_busy'],
  'storage-preview': ['待迁往的目录已有另一份库，不得覆盖', 400, 'storage_library_exists'],
  'hardlink-preview': ['传入存储根 root，未指定实际导出目录 output', 400, 'invalid_workbench_request'],
  migration: ['迁移中断，status 为 paused，需恢复后再访问库', 200],
  pick: ['另一窗口正在选目录，等待对方完成', 409, 'picker_busy'],
  folder: ['把音频文件本身作为 path，应传所在目录', 400, 'local_folder_required'],
  diagnostics: ['日志级别填入 trace，应从列出的四级中选择', 400, 'log_level_invalid'],
  'page-error': ['frames 是整段浏览器报错字符串，应只传脚本位置数组', 400, 'page_report_invalid'],

  details: ['英雄资料缺少原皮肤，检查资料版本', 400, 'base_skin_missing'],
  media: ['只给了游戏路径，遗漏范围的音频语言', 400, 'game_scope_required'],
  relations: ['迁移启动后不能刷新关系，完成后连同目录重读', 400, 'migration_running'],
  'skin-sharing': ['误用离线标记，改用游戏来源的英雄范围', 400, 'game_scope_required'],
  'skin-family': ['classic 指向另一位英雄的经典模式，重新确认关联', 400, 'family_unverified'],
  'classic-champions': ['同时传 champion 和 all，改为二选一', 400, 'invalid_workbench_request'],
  'family-media': ['classic_skins 是空数组，改查一侧或传两侧明确选择', 400, 'family_skins_required'],
  items: ['当前仅有离线库，关闭装备目录', 400, 'offline_items_unavailable'],
  ownership: ['范围缺音频语言，重新打开游戏来源', 400, 'game_scope_required'],
  locate: ['媒体 ID 为 -1，改用无符号 32 位整数', 400, 'media_id_out_of_range'],
  portrait: ['公共地图 0 没有图标，使用占位符', 204],
  cover: ['同时指定两款皮肤，显示通用背景', 204],
  'item-icon': ['资料包没有这个装备图标，使用占位符', 400, 'item_icon_missing'],
  parameters: ['items 为空或者超过 16 个位置', 400, 'probe_count_invalid'],
  pcm: ['游戏更新后仍使用旧 stamp，重新查询', 400, 'source_changed'],
  preview: ['只传媒体 ID，没有指定实际来源位置', 400, 'preview_source_required'],
  waveform: ['旧凭据已释放，返回 null，忽略上一条的状态', 200],
  'preview-save': ['入库队列已满，status 为 failed，试听仍可继续', 200, 'preview_queue_full'],
  release: ['传入裸字符串而非 key 对象，修正格式后可再次释放', 400, 'invalid_workbench_request'],

  library: ['请求负页码，第一页应传 0', 400, 'library_query_invalid'],
  'library-usage': ['有一个版本的索引不可读，在 warning_details 提示统计不完整', 200, 'library_usage_incomplete'],
  'batch-music': ['targets 中夹有地图，请只提交英雄', 400, 'music_champions_only'],
  'export-preview': ['来源在页面打开后发生变化，重新选取位置', 400, 'source_changed'],
  start: ['沿用提交号却改了输出位置，先核对上一份任务', 409, 'task_submission_changed'],
  'save-single': ['旁路另存已受理，不能当作新请求重放', 409, 'task_submission_accepted'],

  task: ['迁移期间查询任务，先读取迁移状态', 400, 'migration_running'],
  cancel: ['另一任务已替换显示的任务，刷新并重新确认', 409, 'task_changed'],
  retry: ['原任务未结束，仍在占用交付通道', 409, 'task_busy'],
  'retry-failed': ['只有关系警告，没有可单独重试的失败位置', 400, 'task_no_failures'],
  repeat: ['旧记录为另存，用户还未选择本次另存目录', 400, 'task_repeat_output_required'],
  log: ['读取了上一个任务的进程内日志，刷新当前任务', 400, 'task_record_changed'],
  report: ['target 为 -1，应用结果数组的零基下标', 400, 'task_report_target_invalid'],
  exports: ['历史记录与偏好共用的数据库是符号链接', 400, 'profile_link'],
  'task-detail': ['以已被替换的 task_id 访问当前详情，改查历史数字 id', 400, 'task_record_changed'],
  'clear-exports': ['正在迁移，清除请求被拒绝，先刷新历史再确认', 400, 'migration_running'],
} satisfies Record<keyof Operations, Failure>;

export const changedSource = {
  status: 400,
  body: {
    error: '查询期间来源发生变化，请重新查询。',
    error_code: 'source_changed',
    error_params: {},
    request_id: 'request-a',
  },
} satisfies { status: number; body: ErrorRecord };

export const invalidRange = {
  input: { key: 'preview-a', range: 'bytes=88244-' },
  output: { status: 416, contentRange: 'bytes */88244' },
} satisfies { input: PreviewStreamRequest; output: PreviewStreamResponse };
