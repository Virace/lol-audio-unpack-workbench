# LAU 同源 HTTP 操作

[接入指南](./README.md) · [业务接口](./index.ts) · [POST 类型](./operations.ts) · [成功示例](./examples/http.ts) · [失败示例](./examples/http-errors.ts)

这里给出 v1 工作台到 LAU 的映射，便于独立实现适配器、复核请求和诊断旧服务。「公共能力」表示所有接入者都要提供相应的业务结果。「本机实现」说明 LAU 完成该能力的步骤。「可选扩展」须先检查能力和实现。「仅保留旧入口」供旧调用方使用。只有 LAU 适配器需要处理下表的路径、HTTP 头和试听凭据。

[`Operations<Binary>`](./operations.ts) 的键就是下面各行的 POST 名。`input` 对应请求对象，`output` 对应解码后的成功值。二进制默认为 `Uint8Array`，页面可改用 `Blob`。`?` 允许省略，`null` 只用于类型明确允许的位置。空对象传 `{}`，字段名和枚举区分大小写，无值时不要用空字符串代替未知编号或 `null`。下面补充随分支变化的必填条件。对新增的返回字段可以忽略，不能依赖服务忽略未知输入，更不能把整个返回对象当成下一次写请求。

本页的 JSON 限制适用于既有操作。[CDN 检测与打开](riot-cdn.md#两个提供方的分工)随 `riotCdn` 单独启用，仅 `inspect-manifest` 的文件分支使用 multipart。目录来源仍使用 `client`，CDN 来源用 `source_ref + source_stamp + locale`，两者不得混传。

## 调用与失败

1. 本机只监听 `127.0.0.1`。浏览器从服务给出的地址打开首页，向同源 `/api/{name}` 发 POST。`Host` 为该地址的主机和端口，`Origin` 为 `http://` 加该地址。使用 `Content-Type: application/json`、`X-Workbench: 1`、`X-LAU-Language: zh` 或 `en`。语言省略时用中文，音频语言单独由 `locale` 指定。正文为 UTF-8 JSON 对象，`Content-Length` 范围为 1 字节到 16 MiB（含）。
2. 先只读调用 `describe({})` 和 `resources({revision})`。前者返回 `Description`，后者的 `revision` 必须来自前者的 `resources.revision`，成功得到 `Resources`。两项均为公共能力，允许迁移期间读取。请求多传键会得到 `invalid_workbench_request`。`resource_revision_changed` 时重新握手再取资源，不能传任意文件名。
3. 核对版本与 `capabilities`。表内的英文能力名通常属于 `features`，`sources`、`targets`、`preview`、`delivery` 等另标。没有宣告的能力不启用操作、不发后台请求。网页版保留带锁的入口说明限制。已宣告的能力缺少必要方法或依赖时，启动检查会报不兼容。公共能力由 `Backend` 的方法提供，本机的扩展方法把 `skin-family` 等线上的名称转成 `skinFamily` 等驼峰名。
4. 成功通常是 200。JSON 字符串、布尔值、`null`、二进制和 204 空体都有独立含义。图片的 204 在本机页面端映射为空 `Blob`。入口拒绝为 403，可无 JSON 和请求号。业务错误通常是 400，部分互斥和提交冲突是 409。读取 `X-Request-ID` 以及 JSON 的 `error`、`error_code`、`error_params`、递归 `cause` 和 `request_id`。缺少翻译或错误码时保留服务返回的说明。连接中断、非 JSON 和响应格式不符要单独处理。请求号只用于排查，不能代替提交标识。
5. 下表中的「读」可以在相同身份有效时取消等待或重读。查询范围变化后丢弃旧响应。来源变化、授权丢失、任务已被替换时先重新确认对应身份。`warnings` 是展示文本，`warning_details` 保留原因。存在警告或单项错误时保留成功项，不能把不完整误报为零条或全部成功。
6. 「写」「登记」「系统」操作只由明确选择、用户手势或已开启的偏好触发。中断等待不撤销已开始的写入。回包丢失时先查配置、媒体库、任务或历史，结果未知就保留未知状态，禁止自动补交、弹系统窗口或重复入库。跨请求的取消、释放和确认规则见各节。
7. 下列说明中数组均按服务返回的顺序读取，字典用键关联，除明示排序外不要依赖某版本的遍历顺序。编号、页码、数量、帧数与字节数为整数，媒体 ID 为 0 至 4294967295。`bytes` 均为字节，`*_ms` 和 `ms` 均为毫秒，`duration` 和 `elapsed` 为秒，`rate` 为 Hz，`channels` 为声道数，`at` 是带时区的 ISO 时间。

本机 GET 首页从启动时登记的页面包读取，注入 `data-startup` 和 `data-language`。静态文件只提供批准的扁平资源，保留同源策略和 CSP。换包后重启服务重新登记。`--headless` 仍可核对 POST 和试听流。对外共享诊断材料前替换路径、用户偏好、来源凭据和请求标识。示例均为独立快照，未携带游戏文件。

## 启动、偏好和本机操作

安装包可声明 [lauUpdate](lau-update.md)，启用 `lau-update-status`、`check-lau-update`、`lau-update-notes`、`lau-update-settings` 和 `lau-update-reminder`。这组操作独立于游戏来源和 profile。

字段见 [wire-settings.ts](./wire-settings.ts) 和 [wire-catalog.ts](./wire-catalog.ts)。

| POST | 归属与能力 | 输入、返回和边界 |
| --- | --- | --- |
| `init` | 本机实现 · `setup` · 读 | `discover` 默认 true，打开候选列表时才需要枚举。普通启动传 false。返回 `Boot` 或只有 `{moving:true}`，后者改读 `migration`。 |
| `profile` | 可选扩展 · `profile` · 读 | `{}` 得到已设置的 `settings`、按最近保存优先的 `favorites` 及配置目录 `directory`。首次访问可初始化配置库，读取失败不能用空偏好覆盖原配置。 |
| `profile-update` | 可选扩展 · `profile`，收藏另需 `favorites` · 写 | 传 `{settings}` 增量得 `{ok:true}`。收藏传 `{favorite,active}`，添加须先入库，返回 `ok` 和带库引用的 `favorite`。取消返回 `favorite:null`，保留原件。两种请求不可混发。 |
| `archive-favorite` | 本机实现 · `favorites` · 写 | 只传已有收藏的 `key`。已有 `scope.library` 时直接返回，缺少库引用时尝试补存。已删除或期间更改返回 `null`，重读收藏。 |
| `inspect-client` | 本机实现 · `setup` · 读 | `path` 不能为空。得到校正路径、版本、区服、配对的音频语言列表和构建标识。候选无可用语言时不可据此判定能打开。 |
| `open` | 公共能力 · `sources` 含 game · 读 | 本机传 `path` 和可选 `locale`。只有一种语言时可省，`null` 或空串也表示未指定。多语言时让用户选。成功返回 `LocalSource`，可能在后台缓存头像，未更改首选客户端。 |
| `setup` | 本机实现 · `setup` · 写 | 明确提交 `client`、`onboard`、`library` 或 `output`。成功得 `paths`、`custom`，涉及客户端时还返回 `source`。开始迁移只返回 `{moving:true}`。 |
| `storage-preview` | 本机实现 · `setup` · 读 | `{root}` 得到候选 `paths` 及是否需迁移 `moving`，不创建目录。目标已有另一份库时拒绝迁入。 |
| `hardlink-preview` | 本机实现 · `hardlinkPreview` · 读 | `{output, library?}` 返回 `{status}`。仅查询两条路径所在卷的硬链接条件，见[原件硬链接](#原件硬链接)。 |
| `migration` | 可选扩展 · `migration` · 读 | `{}` 得空闲 `{}` 或迁移快照。`running` 等待，`paused` 需恢复，`failed` 检查错误与实际目录，`done` 后重读启动状态。 |
| `pick` | 可选扩展 · `picker` · 系统 | `kind` 取 `client` 或 `directory`，由用户点击触发，一次一个对话框。返回路径字符串，取消为 `""`，系统不支持或失败时保留手填。 |
| `folder` | 可选扩展 · `folder` · 系统 | `path` 是存在的本机目录。可给同层文件名 `file`，仅定位已有的 .wem、.ogg 或 .wav，其他情况仍可打开目录。成功返回 `true`。 |
| `diagnostics` | 可选扩展 · `diagnostics` · 读或写 | `{}` 读级别、日志目录、`issue` 与 `issue_type`。`prepare:true` 可创建目录，`level` 写入 error、warning、info 或 debug。默认 warning。 |
| `page-error` | 本机实现 · `diagnostics` · 写 | `name` 和 `frames` 必需。仅记录限长的异常种类和脚本位置，返回 `request_id`。日志上报失败不应再次触发上报。 |

**本机启动。** `Boot.directories.desktop` 及 `separator` 描述系统能力和分隔符。`clients` 优先保留首选和记住的路径，随后是发现结果，按校正后的路径去重。`client` 是本次匹配的首选或 `null`。`discover:false` 时不扫描其他目录，但可返回已核实的预选目录。`configured` 可以为 false，恢复来源应同时看 `gamePath`、`explicitGame`、`locale`。`onboarding` 表示还需确认存储位置，统一偏好服务依据已确认的存储根和已有库内容判断。`stored` 是库内容检查结果。`paths` 包含当前根目录、库、导出目录，`default` 是默认根目录，`custom` 为空表示使用默认。`outputError` 为空且 `output_error` 为 `null` 表示存储位置检查无错误。`task` 是当前任务或 `null`。

**一次性预选。** 声明 `preselection` 的本机服务可在 `init` 返回 [`Boot.preselection`](wire-settings.ts)。每个窗口首次接收时保留不透明的 `id`，同一窗口后续 `init` 附 `accepted_preselection`。若服务回显相同标识，按普通偏好继续，刷新和重新打开选择器都不重放。服务重启后的新预选另行接收。未声明时不发这个字段。

| `kind` | 当前窗口的处理 |
| --- | --- |
| `game` | 使用顶层目录和配音调用 `open`。有 `preselection.error` 时保留原输入和候选，允许更改目录或配音。只有明确保存才用 `setup.client` 或 `onboard` |
| `cdn` | 进入[清单检测和配音选择](riot-cdn.md#两个提供方的分工)，确认后再打开 |
| `locale` | 启动偏好没有对应游戏，停在来源选择页 |
| `output` | 沿用来源偏好，只预填本次导出目录 |

以上各类均可附 `output`，与本次 `paths.output` 一致。不要将它作为 `setup.root`。若 `preselection.output_error` 存在，提示一次，保留输入并允许继续浏览。

**并发保存。** `settings_revision` 是可选的不透明修订。`init` 返回游戏与存储位置的 `{game,storage}`，提交 `setup` 时回传。`profile` 返回按偏好键区分的修订，`profile-update` 只带修改的键及其修订，只合并这些键的成功回执。`diagnostics` 返回日志级别的单项修订，只在设置 `level` 时回传。过期的同项改动返回 409 `setup_changed`，提示刷新，保留用户的输入。没有修订的服务仍使用原请求格式。

**切换与迁移。** `setup.action=client` 传 `path` 与可选 `locale`。首次 `onboard` 还须给 `root`。`library` 给已有库的 `root`，只切换引用。`output` 给新 `root`，可用空字符串选择默认，必要时迁移媒体库，已交付文件仍留在原处。旧调用省略 `action` 时由已存客户端决定是首次设置还是切换。主任务、独立另存或试听保存未完成时切换会被拒绝。迁移运行或已暂停时停止常规目录、配置、库、试听和任务请求，仍能握手、查询迁移与诊断、释放凭据。只有待恢复的迁移才以 `setup({})` 继续。进度 `done/total` 按文件计，初始均可为 0。`message_code` 标识阶段，`message` 为当前语言说明。

**首次确认存储位置。** 当 `init.onboarding` 为真且本次挂载尚未确认存储位置时，先打开清单或临时预选的游戏，成功后调用 `setup({action:'output',root,onboarding:true,previous_root})`。`previous_root` 沿用 `init.custom` 的原值。服务在设置锁内校验，原位置已变或需迁移时拒绝。成功时只保存存储位置，不设置默认客户端。保存失败不切换来源。

统一偏好服务在 `profile.settings` 提供已保存的 `format`、`sample_format` 和 `open_browser`。缺省时页面优先用 `wav`、`pcm16` 和 `false`。导出时以[本次选择](#一次提交包括什么)为准。

**偏好和收藏。** `Preferences` 枚举全部可写键。未写入的值由页面使用默认值，主题和颜色模式会从旧配置转换。开关必须为布尔值。`volume` 为 0 至 1，`speed` 为 0.5、0.75、1 或 1.5 倍，`left/right` 为正有限宽度（CSS 像素）或 `null`，`device` 是设备标识。`ui_language` 与声音语言互不影响。收藏的 `key/stamp/source` 是非空字符串。目录来源的 `scope` 保留 `client` 和 `locale`，即使已有 `library` 也要保留。清单收藏提交 `source_ref + source_stamp + locale`。服务入库后返回含 `library` 和 `locale` 的离线位置、原 `origin` 和稳定的 `key`，不持久化会话引用。取消收藏用服务返回的键。`id/asset_id` 是无符号 32 位编号，`bytes` 非负。`owner/context/title/object` 等只用于展示，`preferred` 记录选中的原始事件名。收藏和偏好采用白名单，未列出的字段不要提交。

**页面错误。** `kind` 默认 `error`，异步拒绝用 `promise`。`page` 可为 `find/favorites/batch`，其他情况记录为 unknown。`name` 为 1 至 32 个 ASCII 字母，否则记为 Error。只检查 `frames` 前 10 项，保留匹配 `[\w-]{1,48}\.js:\d{1,8}:\d{1,8}` 的位置，禁止放入异常正文、路径和堆栈全文。

## 来源、目录和原始位置

`open` 返回的 `scope` 用于构建本机后续请求，`label` 仅供展示，`builds` 保留原构建标识。`locale` 是音频语言，`metadata_locale` 标记主要资料包，可因精简客户端缺失而为 `null`。地图用 `map:N` 作为 `id`，`number` 是地图编号。

Riot CDN 的 `open-manifest` 响应可在地图条目中附带 [`wad_bytes`](riot-cdn.md#地图-wad-大小)。该字段仅供展示资源大小提示，后续请求无需回传。

### 英雄名单与界面语言

`open` 的 `entries`、`setup` 的 `source.entries` 和媒体库的 `targets[].entry` 共用 [Entry](wire-catalog.ts)。对 `group: 'champion'` 的记录，游戏资料和 v1 的字段对应如下。

| v1 字段 | 含义 | 示例 |
| --- | --- | --- |
| `number` | 游戏数字 `id`，有资料时提供 | `62` |
| `id` | 游戏内部 `alias`，原样传给 `scope.champion` | `MonkeyKing` |
| `name`、`title` | 当前来源的显示名和可选称号 | `孙悟空`、`齐天大圣` |
| `name_en`、`title_en` | 可选英文正式名和称号 | `Wukong`、`the Monkey King` |

保留正式名的标点、空格和大小写。禁止按显示名、删标点或去前缀构造别名。经典英雄用自己的编号和别名查资料、打开和交付。`special`、`prime_alias` 和 `prime_id` 表示已核实的归属，英文名不含工作台添加的经典模式后缀。

英文资料属于当前来源。LAU 复用本客户端 `default` 的 `champion-summary.json`，按数字 ID 和别名核对，不能从其他版本补齐。资料缺失或对应不唯一时省略相应字段。新入库的目标随本地资料保存英文信息，旧库无需迁移。离线读取不得访问游戏目录。此扩展不要求新操作、权限或能力，沿用原请求取消和来源有效期。

音频检索和批量处理共用同一次打开来源返回的 `entries`。切页、切换界面语言、查找和排序均在前端进行，不为名单重新 `open`。媒体库使用离线 `targets[].entry`，按相同规则展示。未启用 `gameNames` 时，英雄在英文界面按正式名排列并显示称号，缺名时退回已知别名，缺称号时留空。中英文都能查英文名、英文称号、内部别名和编号，中文另支持来源名称、称号、外号和拼音。切换界面语言保留搜索词和勾选，批量按原始 ID 选择和提交，不从显示名反推目标。

对 `group: 'map'` 的条目，工作台也接受同一对可选字段。`name_en` 是地图英文名，`title_en` 是可核实且区别于地图名的默认模式英文名。例如 `map:12` 的 `Random Map` 和 `ARAM`，参见[接入示例](examples/http.ts)。字段是否存在取决于提供方。未启用 `gameNames` 时，英文界面在缺字段时可沿用来源中已有的拉丁字母名称或模式名，缺名时显示 `Map N`，0 号使用公共资源标签。英雄后按编号排列地图。地图与同编号英雄仍按各自的 `id` 区分，不按名称合并。

### 游戏资料与导出名称

可选能力 `gameNames` 沿用既有来源授权、请求取消、任务受理和版本凭据。只读取当前来源同一版本的可核实资料，离线仅读保存的快照。新增字段不进入媒体位置、去重、收藏或选择身份。未声明能力时不启用名称切换，不写入新偏好或导出选项。网页版在设置和导出对话框中保留带锁的提示。

- `open` 和 `setup` 返回的来源可含 `name_locales`，例如 `{"source":"ja_JP","zh":"zh_CN","en":"en_US"}`。其中 `source` 是来源原文语言，缺失时为 `null`。可选的 `zh/en` 指可用资料，与实际配音 `locale` 分开。原始 `metadata_locale` 可为 `default`。`name_stamp` 是可选的不透明资料修订标识，重新确认同源时用于发现资料包或名单变化，不替代 `source_stamp`，也不用作交付凭据。
- [条目和皮肤](wire-catalog.ts)的 `localized` 以 `zh/en` 为键，对应名称和可选称号或模式。互动对象、装备、皮肤系列沿用各自结构。技能用 `details.ability_names[语言][键位]`。核对数字编号、别名、内容标识和父级等身份。缺失或冲突仅省略对应译名，保留原文或编号并提示。游戏专名不从搜索词推断。媒体库和收藏可带已保存的 `localized`、`name_locales` 与皮肤字典 `skin_localized`，旧库无需迁移。
- `profile` 的 `display_names` 和 `export_names` 独立取 `ui`（默认）或 `audio`。前者由设置和左栏共用，后者只初始化新导出。本次修改不写回。界面语言菜单仅有 `zh/en`，仍兼容旧 `auto`。换界面和显示语言不重新打开来源，缺资料时说明实际选择，保留用户偏好。
- `deliver`、`export-preview`、`start` 的导出及 `save-single` 可用 `name_language` 指定 `zh`、`en` 或 `audio`，省略按原规则使用来源原名。非法值报 `export_name_language_invalid`。动作标签用 `naming_language`，HTTP 取请求界面语言。缺译名回退到同一来源原名，预览可带 `name_fallback:true`。预览和提交共享同一选择及路径规则，改变选项或界面语言时取消旧预览。实际配音目录、手填名称、事件名和 ID 保持原样。任务受理后固定两项选择，重试和重跑使用记录中的名称，不改既有文件。

**双语限制。** `name_en`、`title_en` 仅用于当前中文和英文两种界面。增加第三种界面语言前，须先修订协议，用独立于音频 `locale` 的资料语言参数选择返回语言。每种语言都返回相同结构的 `id`、`name`、`title`，保留数字 ID 和别名的区别。禁止继续追加 `name_*`、`title_*`。新接口按版本规则兼容现有接入方。

### 查询范围与原始位置

[`TrackScope`](./wire-catalog.ts) 共用于不同调用，按以下情形选择字段。

- 本机游戏目录查询保留 `client + locale`，另选 `champion` 或 `map` 其一。英雄用内部别名，`skin_ids` 是皮肤序号数组，0 为原皮肤，省略或空数组按原皮肤，明确多选需 `multiSkin`，LAU 按序号去重排序。地图号是非负整数，0 表示公共资源，不得附英雄或皮肤。可用非空 `category` 限定原始类别。大厅需要 `lobby`，按英雄传 `lobby:true`、`category:"Lobby"`，不拼皮肤条件。
- `SourceScope` 中 `client` 对本机必填。非路径来源使用配对的 `source_ref + source_stamp` 和音频语言。`source_ref` 只供对应提供方在授权期内解释。本机适配器把 `open` 的引用映射为 `path`，并从响应中的 `scope.client` 取得校正后的引用。`source_stamp` 是打开时客户端的版本凭据，批量请求在顶层带回。`stamp` 是特定目录依赖的凭据，只能在相同范围内使用。两者和 `origin`、版本展示名、存储库 ID 互不替代。
- 本机 `library` 是自动入库版本的原始标识，沿用库返回的 `scope` 和 `stamp`。库内原件须在实际读取时再核对。目录查询、装备、家族对照和批量来源依赖游戏，离线库走 `library`，读取单条时继续使用原位置。
- `SelectionItem` 的实际取用要求 `scope + stamp + id + source`。`source` 是目录给出的完整来源字符串，必须原样带回。`preferred` 可省或为 `null`，有值时为原始事件名。不要只交媒体 ID。目录变化后重新取得凭据并核对原位置。换源、切换语言包或丢失授权时不可把旧引用套进同名目录。

| POST | 归属与能力 | 输入、返回和边界 |
| --- | --- | --- |
| `details` | 公共能力 · `targets` 含 champion · 读 | 传英雄范围。返回 `skins` 与按技能键索引的 `abilities`。地图返回空数组和空字典。缺少英雄资料包时可仅有原皮肤。 |
| `classic-champions` | CDN 可选扩展 · `classicChampions` · 读 | 传已打开的清单范围与普通英雄别名或全查标记，返回[核实的条目、缺项和配套资料状态](riot-cdn.md#按需核对经典英雄)。 |
| `media` | 公共能力 · 已开通的来源与目标 · 读 | 传完整范围。`with_events` 默认 false，要求合并时返回 `events`。`known_stamp` 仅用于同范围已有完整缓存的刷新。命中只返回 `{stamp}`，适配器映射为 `{unchanged:true,stamp}`。未命中返回 `Directory`。响应含 `tracks` 就使用新签发的目录，即使 `stamp` 与旧值相同。补查 `details` 时保持同一对象与 `skin_ids`，不撤销刚签发的媒体位置。 |
| `relations` | 可选扩展 · `relations` · 读 | 传原范围，得到 `stamp`、`events` 和警告。只有凭据与列表相符时才合并。发生变化时整组重查。 |
| `skin-sharing` | 可选扩展 · `sharing` · 读 | 用英雄范围取得 `shared`、`independent` 和可选 `overlap`。按皮肤序号索引。核对结果按英雄复用，具体媒体授权仍限于请求的皮肤范围。缺少某款 `independent` 记录表示未核实，空数组才表示已核实无独立音频。页面只对英雄调用，旧服务遇到地图可以只返回空对象。 |
| `skin-family` | 可选扩展 · `family` · 读 | 同一客户端和音频语言，给普通 `champion` 与对应 `classic` 别名。返回 `ordinary`、`classic` 两侧及按经典皮肤关联的 `links`。关联无法核对时拒绝合并。 |
| `family-media` | 可选扩展 · `family` · 读 | 在前项输入上增加非空 `champion_skins` 和 `classic_skins`。固定先普通再经典，分别返回含事件的完整目录，各有 `stamp`。只查一侧时用 `media`。 |
| `items` | 可选扩展 · `targets` 含 item、`items` · 读 | 传来源和语言。只匹配公共地图 0 的 `ITEMS_Global`。`items` 为已确认，`hints` 为候选，均按装备编号排列。`matched/total` 按有位置的事件计，`positions` 按该装备的不同位置计。 |
| `ownership` | 可选扩展 · `ownership` · 读 | 给当前英雄范围，按需核对所在容器。每条保留 `wad/path/hash/category`、判定归属 `owner` 和声明方 `declared_by`，后两者为完整皮肤 ID 与其数组。无结果为 `[]`。 |
| `locate` | 可选扩展 · `locate` · 读 | 传 `{scope,id}`，按单个目标查询，英雄不加皮肤限制以遍历所有款式。保留每个命中的 `source` 和皮肤序号数组 `skins`。未命中为 `[]`，来源不完整则报错。 |
| `portrait` | 可选扩展 · `portraits` · 读 | 客户端加英雄别名或正地图号。`offline:true` 改读库内缓存。地图 `state` 可为 default（缺省）或 active。成功为 PNG，无匹配为 204。支持[候选准备](reading.md)时另用 `preparedPortrait` 读取候选图，不提前切换活动目录。 |
| `cover` | 可选扩展 · `cover` · 读 | 客户端加正地图号，或英雄和至多一款 0 至 999 的皮肤，省略按 0。JPEG 或 PNG，多皮肤、公共资源、离线、无法确认图像归属或确实无图时 204。支持读取反馈的提供方须另行报告读取失败、内容损坏和取消。可选的 [`skin_art`](#皮肤原画) 另需 `skinArt`。 |
| `item-icon` | 可选扩展 · `items` · 读 | 同 `items` 的来源加装备数字 `id`，仅在 `icon:true` 时请求。成功为 PNG，缺失为 400 `item_icon_missing`。 |

**位置。** `RawTrack.type` 为 VO、SFX、MUS 或 other。`bytes` 是原件长度，`multiple` 表示同号有多个位置。`position` 用于当前证据下跨范围识别物理位置，缺失时仍保留完整选择。`origin` 是来源匹配凭据，普通目录放在顶层，大厅可逐条给出。`asset_id` 是大厅实际资产号，保留逻辑 `id`。`lobby` 可为 choose、ban 或 sfx。`skins`、`base`、`ordinary`、`fragment` 和 `title` 只在有对应信息时使用。`issue` 或 `issue_detail` 标记不可正常获取的条目，不能把一处故障当成整个目录为空。

**事件。** `RawEvent` 保留 `name/category/hash` 与关联的 `[id,source]` 对。`tag/group/detail/slot`、`subject/subjects` 是展示和检索注解。`skins` 是声明皮肤序号，`base` 是原皮肤声明标记。`actions` 是动作码，`status` 表示原始解析结果，`play_status` 单列实际播放链的结果。`complete`、`empty`、`partial`、`unsupported` 要区别处理，保留其他原始状态。`control_only` 可合法地没有目标。`bank`、`paired_audio`、`companions` 说明容器证据。`missing_media` 保留缺失媒体号，`missing_ids/empty_ids/unsupported_ids` 分别保留缺失、空和不支持的节点。`missing_banks` 为库号与可空库类型，`ambiguous_banks` 为库号与候选库名。保留 `nested_events/unresolved_events` 中的嵌套和未决事件。联合读取关系失败时仍可有音频和警告，不能依据事件名推断缺失位置。

**共享与独立内容。** `Skin.skin` 是序号，`Skin.id` 是完整编号，`Skin.parent` 是父款完整编号或 `null`。`shared` 的值是共享对象的序号，0 有效。`independent` 缺键表示未知，空数组表示已核对且没有独立类型。`overlap` 给出共同路径与事件三元组 `[类别,事件名,哈希]`。`SkinLink` 的 `prime` 是对应普通款序号，`same` 比较音频，`events_same` 比较事件声明。`positions/prime_positions` 计两侧位置，`same_skin_positions` 计与对应款相同的部分，`unique_positions` 计相对于全部普通款的独立部分。`null` 表示证据不足。经典单款中的 `ordinary:true` 表示该位置与普通模式共用。提供方可以仅标出共用行。缺少标记的行单独不能证明独有。若同一来源、配音和单款的完整目录无告警或坏行、位置齐全且互异、位置总数等于 `positions`，且标出的共用数恰好等于 `positions - unique_positions`，工作台可由其余位置计算各类型的独有数。否则不按缺失字段推断。`audio_group` 只在同次 `family-media` 的两份结果内有效，不能跨请求比对或取代两侧选择身份。

### 皮肤原画

[`CoverQuery`](wire-catalog.ts) 支持可选字段 `skin_art`。仅在同时声明 `cover` 与 `skinArt` 时发送，沿用 `extensions.cover`。省略该字段时使用原封面规则。

按[当前游戏来源](#查询范围与原始位置)传入 `champion` 和只含一个皮肤序号的 `skin_ids`，原皮也要写成 `[0]`。多选时每次只查询一款。普通英雄与经典英雄分别使用各自的别名和序号。只读该来源已经授权的图片，禁止接收图片路径、跨版本补图或访问外部站点。查询复用 `CallContext.signal`，切换来源、撤销授权或关闭选择器时丢弃迟到结果。

| `skin_art` | 用途 | LAU 读取的本机资源 |
| --- | --- | --- |
| `centered` | 横版主图 | `splashPath` |
| `loading` | 竖版加载图 | `loadScreenPath` |
| `tile` | 方形头像 | `tilePath` |

炫彩在三种模式下均优先使用自己的 `chromaPath`，不借用母皮图片。经典模式炫彩缺图时，LAU 只允许在同一客户端内读取已核实的对应普通模式炫彩图。经典英雄和炫彩各自的 `relatedPrimeItemId`、`relatedPrimeContentId` 都必须与对应普通英雄和炫彩的完整 `id`、`contentId` 一致。

成功返回 JPEG 或 PNG 原始字节，参数无效、图片缺失或来源无法唯一确认时返回 HTTP 204，适配器用空二进制表示。本机单图上限为 4 MiB。预览图为空时，工作台会用同一来源、英雄和皮肤序号再请求另一种预览图。缺图不改变声音归属或选择范围。

同时支持 `profile` 时可用 `profile-update` 增量保存两项偏好。`skin_preview` 是布尔值，默认 `true`，关闭后仅显示大图幻灯片。`skin_preview_art` 为 `loading`（默认）或 `tile`，关闭预览栏时保留选项。本机服务遇到非法值会以 400 `preferences_invalid` 拒绝整组设置。未声明 `skinArt` 时不提交这两项。参见[请求示例](examples/http.ts)。

## 试听、参数及保存

业务层的 [PreviewSession](./playback.ts) 由 `openPreview` 创建，接入流程见[播放会话说明](./playback.md)。以下是 LAU 适配器的内部调用，基础端可以直接供给自己的播放实现。旧页面的额外保存受 `autoSave`、游戏来源和显式偏好共同控制。旧工具省略保存意图时仍为只读。

本机声明 `retainWem` 后，游戏目录与 CDN 的参数和试听可传 `save:false, retain_wem:true`。服务端仍须复核原会话、范围、凭据、位置和当前库。新页面对未设置的浏览、试听偏好默认请求保留，明确关闭的对应操作不请求。缺能力、库内位置、大厅 OGG 和旧只读请求不附加该字段。命中参数、只读头部、局部获取、失败和取消均不能为了保存补取正文。完整 WEM 已取得才允许登记，内容与来源关系一起提交后才报已存。切库或换源后丢弃迟到回报。不得把旧 `save:true` 当作相同语义。

参数结果按位置另附 `retention:{status:"saved"|"skipped"|"failed"}`，失败附公开错误与可选请求号。保存失败仍可返回时长、声道与采样率。无回执不能推断已保存。试听沿用 `preview-save`，已受理的保存独立于播放结束。见[示例](examples/http.ts)。

| POST | 归属与能力 | 输入、返回和边界 |
| --- | --- | --- |
| `parameters` | 可选扩展 · `parameters` · 读或入库 | 单个 `scope` 与 `stamp`，`items` 为 1 至 16 个 `{id,source}`。按输入顺序逐条返回 `AudioInfo` 或错误，`format` 可缺。`save` 默认 false，true 时可保存游戏原件。单条 `saveError` 指示取用或入库失败，不要丢弃其他结果。工作台允许按失败项重试参数，重试不重复提交入库。 |
| `pcm` | 仅保留旧入口 · 读 | 给单个完整位置，探测首块，不启动播放。返回格式、采样率、声道数、总帧数 `play_samples`、首块帧数 `first_frames`（最多 4096）、`ready_ms`、`ignore_loop:true`、`played:false`，响应为 JSON。 |
| `preview` | 本机实现 · `openPreview` · 登记 | 给单个完整位置和可选 `save`（默认 false）。返回 JSON 字符串 `key`，仅当前进程有效。最多 32 个在册，满时淘汰最早一项。缺来源、凭据变化或服务关闭时不得继续播放旧选择。 |
| `waveform` | 本机实现 · `preview.waveform` · 读 | `{key}` 得 `null`（已失效）或 `{peaks:[]}`（尚未开始）。解码后有时长、采样率、声道及最多 64 段按时间排列的峰值。发生错误时保留请求号和错误。 |
| `preview-save` | 本机实现 · `autoSave` 或 `retainWem` · 读 | `{key}` 得 `waiting/saving/saved/failed/skipped` 中的 `status`。失败有错误和可选请求号。播放结束或切条不代表入库结束。 |
| `release` | 本机实现 · `openPreview` · 释放 | `{key}` 使后续读取失效并释放对应缓存，返回 JSON `null`。重复释放无害，已排队的保存仍会继续。 |

### GET `/preview/{key}`

本机实现，读取已登记的当前播放会话。`Host` 必须匹配，`Sec-Fetch-Site` 存在时必须为 `same-origin`。成功返回 `audio/wav`（PCM16，小端，44 字节 RIFF/WAVE 头），含 `Content-Length`、`Accept-Ranges: bytes`。总长为 `44 + 帧数 × 声道数 × 2`，数据部分必须为正且不超过 `2³² − 1 − 36` 字节。`Range` 以整个 WAV 为基准，可从文件头或帧内开始。参见 [PreviewStreamRequest 与 PreviewStreamResponse](./wire-catalog.ts)。

| 请求或状态 | 处理 |
| --- | --- |
| 无 Range | 200，完整 WAV。 |
| `bytes=N-M`、`bytes=N-` 或 `bytes=-K` | 单个区间，非负整数，后缀长度 K 必须为正。结束字节包含在内，超出末尾会截短。206 带 `Content-Range: bytes N-M/总长`。 |
| 区间无效、越界、多段或等号后的范围超过 48 个字符 | 416，空体及 `Content-Range: bytes */总长`。核对长度并修正请求。 |
| 同源检查失败、主机不符或凭据失效、迁移中 | 分别为 403、404、409。重新核对来源或等待迁移，避免循环请求旧凭据。 |
| 来源或解码失败 | 发头前为 400，已发头则断流。没有追加的 JSON，仍持有凭据时查询 `waveform` 读取失败原因。 |

峰值是所读 PCM 各声道绝对值的抽样最大值，范围 0 至 32768。本机适配器把各项除以本次最大值（分母至少为 1），给业务层 0 至 1 的相对波形。跳播只更新实际解码到的区间，零值也可能还未读取。连续请求可复用原件缓存（至多 32 项、128 MiB）。停止或换条时打断旧读取、取消订阅并释放凭据，丢弃迟到的波形和播放事件。

只有游戏来源且 `save:true` 时，首次成功打开有效字节区间才把**完整原件**送入保存队列。队列上限为 16 项或 192 MiB。`waiting` 尚未入队，`saving` 已入队，`saved` 完成，`failed` 需展示原因，`skipped` 表示当前无待存或已知结果。完成状态最多保留 128 项，过期不能反推文件是否存在。保存失败不打断试听，关闭服务会等待已提交的保存。音量、变速、跳播和区间不改变交付文件。

## 媒体库与交付

字段见 [wire-settings.ts](./wire-settings.ts) 与 [wire-tasks.ts](./wire-tasks.ts)。本机适配器将 `deliver({target:"task",task}, context)` 映射为 `start`，把 `Task` 快照包装为 `{status:"accepted",task}`。直接下载或写入已授权目录的端只实现其宣告的 `delivery.targets`，无需传入本机输出路径。

| POST | 归属与能力 | 输入、返回和边界 |
| --- | --- | --- |
| `library` | 可选扩展 · `library`、`sources` 含 library · 读 | 传 `LibraryQuery`。普通查询得 `LibraryPage`，`selection:true` 得跨页的 `LibrarySelection`。两者均带 `total` 和警告。 |
| `library-usage` | 可选扩展 · `library` · 读 | `{}` 统计自动入库原件的 `bytes/count`，按内容摘要和是否大厅原件去重。只读索引，有警告时标明不完整，不替代文件校验。 |
| `batch-music` | 可选扩展 · `batch` · 读 | 传 `BatchSource`，仅接受英雄。按目标 ID 返回 `{skins}` 或单目标错误。查询每位英雄全部含音乐的款式，再与皮肤选择取交集。空数组和查询失败分开。 |
| `export-preview` | 可选扩展 · `exportPreview` · 读 | 指定 `item`、`format` 和布局选项，或给出 `kind:"batch",action:"export"` 的完整批量导出选项。返回 `{folder,stem,suffix}[]`。不创建目录或交付文件。 |
| `start` | 公共能力 · `delivery.targets` 含 task · 写 | 提交 `StartQuery`，精确导出、批量导出或仅保存到媒体库。返回 `Task` 快照，表示已受理，结果以终态为准。批量另需 `batch`，仅保存还需 `library`，跟踪需 `tasks`。 |
| `save-single` | 可选扩展 · `saveSingle` · 写 | 运行中的主批次允许一次独立另存。传 `alongside` 为当前主任务字符串 ID，提交恰好一项、`save_as:true`，禁止硬链接、按事件分组或重试字段。成功直接返回 `SingleResult`。 |

### 分页和全选

- `version` 可用版本 `id` 或非空 `patch` 汇总代号，`locale` 为音频语言，`mode` 取 ordinary、classic、map 或空。`target` 为返回的目标键，`search` 是检索词，`type` 为媒体类型，`tag` 为标签，`skins` 是皮肤序号数组。筛选字符串默认空、数组默认空，表示不限定。`group_modes:true` 将同一英雄的普通和经典模式聚合显示，仍保留每版实际来源。所有开关默认 false。
- `page` 从 0 开始，缺省 0，每页至多 100 条，超出末页返回末页。无结果时 `page=pages=0`。`versions` 按构建号的数字序列降序，`targets` 按目标键排序。`directory:true` 返回当前版本、语言、模式范围内的完整目标及计数，默认只返回实际筛选命中。`skins` 字典给出当前目标可用的款式名称。
- `tracks` 默认按版本和索引顺序读取，同版无额外筛选时按目标、编号、来源排序。`recent:true` 改为最近入库优先，跨版本合并，`saved_at` 为 Unix 毫秒或旧记录的 `null`。条目保留 `scope/stamp/id/source`、`key`、描述和 `events`。同位置有多个事件时，命中标签与检索词的事件优先，`preferred` 保留实际事件名。
- `selection:true` 使用同一筛选条件读取全部位置，无视分页和展示排序。`selection[]` 按版本和实际目标分组，`sources` 用原始来源索引 `[id,preferred或null][]`。与 `total` 不符会报 `library_selection_incomplete`。有警告时先核对缺项，不能声称已经选全。

### 一次提交包括什么

`label` 是本次任务标题。`kind` 和 `action` 选择下列一条路径。`submission` 是提交时生成的本次请求标识，见后文。多条导出要求 `delivery.multiple`，导出格式和采样格式必须在宣告范围内。

1. `kind:"selection"` 必须使用 `action:"export"`。给非空 `items` 或 `library_groups`，二选一。允许跨已授权范围，按首次出现的范围与 `stamp` 分组。组内同一 `id + source` 只处理一次，以第一次勾选的 `preferred` 命名，同号不同来源都保留。本机英雄无筛选全选时，按事件和按媒体均对新增位置省略 `preferred`，由服务按目录和导出选项自动命名。补全不重写先前勾选，手选事件、筛选全选和指定此条沿用对应行的事件。按已选快导和普通导出取同一快照，重试沿用原记录。可选 `filename` 仅供单位置另存。
2. 工作台在超过 1000 条且全为库内选择时使用 `library_groups`。每组为 `[scope,source,numbers,events,stamp?]`，其中 `scope.library` 必需。`numbers` 保留组内顺序，元素为 `[id,eventIndex]`。下标从 0 开始，指向该组 `events` 内的事件名或 `null`。`stamp` 省略时取 `scope.library`，两者不同必须单列。压缩后仍受请求体上限约束。
3. `kind:"batch"` 要求 `batch`。`action` 为 `export` 或 `archive`。`scope` 指向游戏客户端或已打开的清单及配音，带回打开时的 `source_stamp`。旧调用漏传时 LAU 在首次受理时固定，后续重试沿用。`builds` 可保留版本信息，不能代替来源凭据。
4. `targets` 必须非空，`id` 使用英雄别名或 `map:N`，不得重复。英雄的 `skins` 省略或为 `null` 表示全部，显式数组必须非空。地图不能附皮肤列表。`object/name/mode` 供汇总同一对象及区分模式。服务按目标键排序，使同一英雄的普通版在经典版之前。`filter` 默认 all，另可选 VO、SFX、MUS 或 category，最后一种需要非空 `category`。审计只接受 all 或 category。大厅限定类别 Lobby 不能含地图。`lobby` 控制附带英雄大厅声音，`unique_only` 只处理独立内容，省略时均关闭，分别受 `lobby`、`sharing` 限制。工作台批量按英雄默认包含匹配的大厅音频，VO 取选用和禁用台词，SFX 取选人音效，MUS、地图和仅 GAME 不附加。仅选人用 `filter:"category",category:"Lobby",lobby:true`，不套用皮肤的独有偏好。批量导出与仅保存都按本次确认的两项选择提交。`unique_only` 只筛局内音频。普通皮肤排除与原皮或主款共用的部分，保留明确选中的原皮，经典皮肤排除与普通模式共用的部分。已按英雄、类型和 `lobby` 选中的大厅音频不再筛除，地图不受影响。同一批两个字段可以同时为真，示例见 [classicWithLobby](examples/http.ts)。精确选择只传已选位置，不附送大厅或再次筛除。

仅保存沿用 `archive` 的原件和来源登记，沿用 `archive_errors`。只发送任务标识、来源、目标和最终范围，不带任何 `OutputOptions`，不生成导出文件、链接或 WAV，不改收藏。旧页面与直接回退包仍可通过同一 `start` 发 `LegacyStartQuery` 的 `audit`，只检查关系。新页面不创建、重试或重跑诊断。保留原任务、事件关系、日志和报告的读取。CLI 和脚本的诊断不由此接口变更。

**导出选项。** 本机 `output` 是明确的本机输出目录。`format` 取 wem（保留完整原件，大厅为 OGG）、wav 或 both。纯原件省略 `sample_format`，其余显式发送 pcm16、pcm24、pcm32、float 或 auto。`save_as` 标明另存，`hardlink` 仅用于原件输出，纯 WAV 省略。`organized` 切换目录组织方式，`include_version` 控制版本目录，`ignore_revision` 控制是否忽略修订号。`group_type/group_event/separate` 仅在组织目录时生效，分别按类型、事件分组及保留独立副本。按事件分组或分别输出时会保留不同路径。以上开关默认为 false。`start`、`save-single` 和 `export-preview` 按请求的界面语言固定动作标签，游戏名称按[本次选择](#游戏资料与导出名称)生成。切语言只更新显示和后续新选择。

本机 `profile.settings` 中未设格式时可省略 `format`，工作台优先选 WAV。已显式保存原件时，配置的 `original` 或历史 `wem` 在页面上均以 `wem` 表达。旧服务若一律返回 `wem`，工作台保留该值。仅本次草稿不写全局配置，CLI 的无偏好默认值独立。

声明 `delivery.keepOgg:true` 时，目录导出的 wav 只转换 WEM，both 额外保留 WEM 原件。OGG 在三种模式下均只写一份原件，预览也只列 `.ogg`。这适用于新提交的导出，历史任务沿用原记录。

**路径预览。** 单条可传 `prefix_lobby`（默认 false）并显示各事件分组计划。批量只查交付顺序的第一个目标的首个有效位置，both 最多返回两个路径，其他格式最多一个。首个目标筛选后为空时返回 `[]`。`folder` 是相对目录，平铺为空串，`stem` 不含后缀，`suffix` 含前导点。实际避让、复用和合并结果以文件记录为准。

**独立另存。** 主任务必须仍是 `running` 的 batch，且 `side_busy` 为 false。另存输出不可与媒体库或主任务输出相同、包含或被包含。返回值带独立的 `request_id/task_id` 和可空的 `record_id`。这次操作不替换主任务、日志、报告和重试范围，取消主任务也不撤销另存。失败或回包丢失后先核对目录与历史。

### 原件硬链接

仅在声明 `hardlinkPreview` 时使用。沿用[同源请求及语言头](#调用与失败)向 `/api/hardlink-preview` 发送 POST，或调用 `extensions.hardlinkPreview(input, context)`。只接受以下两种请求，路径均为服务所在机器的绝对本地路径。见[类型](wire-settings.ts)与[示例](examples/http.ts)。

- 设置时传 `{library, output}`。取 `storage-preview` 或当前配置解析出的 `paths.library` 和实际输出目录，考虑 CLI 配置和当前窗口的 `--output`。切库后按生效路径复核。即使默认格式为 WAV 也提示跨卷，提示不阻止保存。
- 导出时只传 `{output}`，由服务使用生效库。目录编辑时防抖，变更或关闭时取消旧读并丢弃迟到结果。提交硬链接请求前按最终路径重新检查。服务只查询已有目录或最近存在的父目录，不创建文件、目录或任务，不写偏好，也不预留路径或授予写权限。

| `status` | 本次请求 |
| --- | --- |
| `available` | 同卷且支持，仍可能遇到写入错误。 |
| `unknown` | 同卷但支持情况未知，按原选择尝试。 |
| `different_volume` | 跨卷，提示额外空间并等待选择。 |
| `unsupported` | 文件系统明确不支持，提示原因并等待选择。 |

预览失败、无结果、权限错误、断线或迁移中均不自动改为复制。新导出可保留原选择更改目录，也可明确选择关闭并继续。长期偏好开启时先用 `profile-update` 仅保存 `settings.hardlink=false` 和该键的 `settings_revision`，成功后按副本提交一次。保存冲突时保留操作，不提交。仅本次开启时只撤销本次选择。取消不提交、不写偏好。

`start` 的 `wem` 和 `both` 显式传 `hardlink:true` 才为原件请求硬链接，复制传 `false` 或省略。服务不从偏好推断，不接受检查用的 `library` 顶层参数。`archive`、`save-single` 和纯 `wav` 均省略 `hardlink`，即使包含按 `keepOgg` 保留的一份 OGG。WAV 文件始终独立。

`start` 在受理前返回 HTTP 400 且 `error_code` 为 `hardlink_volume_mismatch` 或 `hardlink_unsupported` 时，按对应冲突再次让用户选择。响应丢失先用 `task` 和 `submission` 核实受理情况。受理后 `hardlink_creation_failed` 可能伴随部分成功，只按回执报告，禁止自动复制或重跑。自动命名冲突时服务保留旧件并尝试摘要后缀。`copy_target_linked` 表示副本目标已有链接，`hardlink_target_conflict` 表示链接目标已有其他文件，均应换名或换目录。取消勾选不会解除已有链接。

`repeat` 传 `exports` 的数字记录 ID，保留原选项。另存记录可重选目录，默认目录记录使用当前服务配置，忽略窗口临时覆盖。`retry` 和 `retry-failed` 只传当前任务 ID。原记录要求链接且条件不满足时，提示恢复条件、调整相应目录或按副本新建导出，不能用当前偏好改写历史。

## 当前任务、报告和历史

| POST | 归属与能力 | 输入、返回和边界 |
| --- | --- | --- |
| `task` | 本机实现 · `tasks` · 读 | `{}` 得当前进程最近的主任务快照，尚无任务时为 `null`。只跟踪同一任务 ID，刷新期间可以被其他窗口的提交替换。 |
| `cancel` | 可选扩展 · `cancel` · 写 | 用户确认后只传当前 `{id}`，返回快照。`cancelling` 表示等待停止，保留已完成文件。若已结束可直接返回原终态。 |
| `retry` | 可选扩展 · `retry` · 写 | 传上一个主任务的 `{id}`，沿用该任务受理的范围和选项，返回新任务。主任务或独立另存忙时不受理。 |
| `retry-failed` | 可选扩展 · `retry` · 写 | 传当前 `{id}`，只重试可恢复的失败目标或确切位置，返回新任务。无可重试项为 400 `task_no_failures`。 |
| `repeat` | 可选扩展 · `history` · 写 | 传历史数字 `id`、本次 `submission` 与必要的 `output`。只恢复当时可用的入库原件，产生新的导出任务。 |
| `log` | 可选扩展 · `reports` · 读 | 传当前 `{id}`，返回该进程的 `LogEntry[]`，按发生顺序，含时间和阶段。旧 ID 返回 400 `task_record_changed`。 |
| `report` | 可选扩展 · `reports` · 读 | 传已有结果的当前 `{id}`，可加 `target/section/page`。返回报告头、单目标明细或一页记录。没有该任务结果时返回 `task_report_unavailable`。 |
| `exports` | 可选扩展 · `history` · 读 | `{}` 得本机最近至多 20 份记录的 `TaskSummary[]`，按记录号降序。旧记录可缺少新引入的字段。 |
| `task-detail` | 可选扩展 · `history` · 读 | 传 `{id:数字}` 或 `{task_id:字符串}` 之一，得到 `TaskRecord`。当前任务尚未写入历史时 `id:null`，`repeatable:false`。 |
| `clear-exports` | 可选扩展 · `history` · 写 | 用户确认后传 `{}`，成功返回 `{ok:true}`。删除本地历史及重跑记录，保留原件、已导出文件、偏好和收藏。 |

### 三种标识与断线

- `submission` 可省，工作台每次新提交使用不同的非空字符串，最多 80 个字符。进程内最多保留 128 份回执。相同标识及相同载荷仍指向当前主任务时可以返回原快照。更改载荷为 409 `task_submission_changed`，已受理但不再是当前主任务为 409 `task_submission_accepted`。已淘汰或服务重启后不再保证去重。独立另存不能靠重放请求恢复结果。
- `Task.id` 是本次主任务的字符串标识。控制请求只操作当前主任务，过期为 409 `task_changed`。日志和当前详情遇到过期标识则是 400 `task_record_changed`。重试生成新标识，`retry_of` 指明前一任务。`retry_failed` 区分失败项重试，`retryable.targets/files` 给出当前可重试的数量。入库失败按 `id + source`，文件失败另含相对 `file`。单纯关系未决不自动转成文件失败。客户端不得在 `start` 中构造 `retry`。
- `record_id` 是成功持久化后的历史正整数编号，在 `TaskSummary` 中称 `id`。`task_id` 是对应任务字符串标识。回包丢失先核对 `task` 的标识、标题、范围和时间，再看 `exports` 与 `task-detail`。无法确认则保留待核实状态。`history_error/history_error_code` 只表示历史未写成，不能覆盖真实交付结果。

### 如何读进度和结果

`running` 与 `cancelling` 为进行中。终态有 `ok`、`partial`、`cancelled`、`failed` 和 `skipped`。`partial` 可能是关系证据不完整，即使文件全部写成也要保留提示。`elapsed` 为经过的整秒。`count` 按任务类型表示位置或来源的数量，`object_count` 按对象聚合。`overall.completed/total` 的单位用 `unit_id`（tracks 或 objects）确定，`unit` 是显示文字。`object_id/object_name/mode` 指明当前对象与模式，可能缺省。

`progress` 初始为空，之后是最近一次 `start/media/done`。`index` 是从 1 起的组序，`planned` 为计划组数，`media` 的 `total/completed` 仅指当前处理批次。快速任务可跳过中间状态。日志记录 `submitted/start/done/cancelling/finished` 中实际发生的阶段，成功时 `error` 可为 `null`。任务快照和历史都不保证持有完整运行日志。

按结果的 `totals.batch.completed` 显示完成数量。导出计已写与复用的成品，不再加合并数。仅保存计已登记的位置，`written` 和 `reused` 分列。普通导出的库内统计另读各目标 `originals`。失败的 `archive_errors` 和 `export_errors` 可带 `stage`，`locate/read` 表示未取得，`archive` 表示入库失败，`decode/write` 表示解码或文件输出失败。旧记录无阶段或明细不完整时保留已有错误，不从预览数量反推。重试数量取服务给出的 `retryable`。

结果的 `output` 指输出根，`folder/reveal_file` 用来打开实际交付位置。`targets` 按执行顺序保存，`totals` 汇总 `planned/unstarted/statuses`、位置、同号来源、关系告警和读取开销。`batch` 分开记录总数、完成、新写、复用、无法取用、处理字节和写入字节，可附解码、合并和改名计数。`originals` 记录入库版本、新增与复用。`ReportRow.ids` 是不同媒体编号数量，`scope.ids` 是输入的编号列表。`wad_bytes/query_wad_bytes/catalog_wad_bytes` 分别说明读取、查询和目录开销，避免重复相加。`reason` 与 `reason_code` 说明跳过等原因。

`report` 的三种返回分支如下。

1. 只有 `id` 返回 `ReportHeader`，包括受理时的 `request`、`log` 和结果汇总，不含 `targets`。可能含本机路径与内部重试范围，禁止直接作为新请求或公开样例。
2. 加上零基 `target` 返回完整 `ReportRow`。快照的 `details` 字典记录分段总数，文件及导出、入库错误各最多保留前 8 个作为样本。完整报告中的 `ownership_issues/unresolved` 可另带对应的 `*_details`。
3. 再给 `section` 与零基 `page`（默认 0）得到 `{pages,records}`，每页至多 50 条。仅请求有记录的段。`section` 可为 `files/export_errors/archive_errors/relation_issues/missing_media/ownership_issues/unresolved`。无此段或页越界返回 `task_report_page_invalid`，目标越界为 `task_report_target_invalid`。`files` 保留实际相对路径、原位置、格式和复用信息，WAV 可另带帧数和采样格式。

**历史重跑。** `task-detail` 保留 `options`、`targets`、`items`、`overall` 和 `totals`，隐藏客户端路径和内部库引用，不能据此拼装一份 `start`。检查 `repeatable` 与 `omitted`，只重跑可恢复部分。没有原件时不重新访问客户端补齐。曾经另存的任务需重新选择绝对输出目录，其他任务只能用当前默认目录。通用标签和游戏名称取原记录，旧记录缺失时沿用中文标签和来源原名。新任务替换主任务后，旧报告和日志无法由历史重建。
