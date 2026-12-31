# 工作台接入指南 · API 1.3

[业务接口](index.ts) · [挂载声明](browser.d.ts) · [基础示例](examples/basic.js) · [同源操作和示例](operations.md) · [试听](playback.md) · [Riot CDN 可选协议](riot-cdn.md) · [兼容范围](compatibility.json)

工作台负责显示、筛选、勾选和操作反馈。接入方负责解释来源、核实原始位置、提供音频和交付文件。离线版直接访问 LAU 提供的首页。要在自己的页面接入另一种后端，请解压 `-contract.zip`，保留 `dist/` 与 `contract/v1/` 的相对位置。接入方无需安装 React、编译页面或提供 Python 路径。

## 后端接入与兼容性

本机服务可在 `describe.capabilities.features` 声明 [hardlinkPreview](operations.md#原件硬链接)，提供只读的 `extensions.hardlinkPreview` 和提交前的明确拒绝信号。API 仍为 1.3，资源格式仍为 1。仅在声明后，工作台才检查目录并在没有已存值时默认勾选硬链接。旧服务缺省关闭，显式保存的开关在两种服务上均优先。浏览器下载与 ZIP 不变。仅保存到媒体库是批量操作，不增加 `delivery.formats` 的取值。

Web 1.5.0-pre.1 的[最低要求](compatibility.json)为 API 1.3 和资源格式 1。握手接受同一主版本内更高的次版本。API 1.0 至 1.2 的提供方须升级后才能挂载，旧版 LAU 可继续使用随包页面。可选能力仍按声明独立启用。

本机新页面按 [StartQuery](wire-tasks.ts) 提交精确导出、批量导出或仅保存到库。仅保存沿用 `archive`，不带格式、命名、路径、分组及硬链接。精确选择保留第一次勾选的事件。共用同一服务的旧包仍可按 `LegacyStartQuery` 提交 `audit`，任务、历史、报告仍能读出该值。新页面只展示旧诊断。已安装和可回退的旧页面仍需服务端旧分支。见[本机任务](operations.md#一次提交包括什么)及[样本](examples/http.ts)。浏览器精确勾选的 ZIP 预览与交付均使用 `unique_only:false`，不再提供二次筛除开关。其他 v1 调用方仍可明确请求独有筛选，回执继续兼容。

本机按目标导出和仅保存时，`lobby` 和音频类型决定大厅范围，`unique_only` 只筛选局内音频。两个字段可同时为真。提供方使用同一规则做路径预览和实际交付。首目标没有路径不能断定其余目标也为空。旧服务会连带筛掉经典模式共用的大厅声音，两字段及握手版本无法区分该行为，需核对同一批次的服务和工作台制品。旧包与历史保留原记录，重试不改写选择。见 [classicWithLobby](examples/http.ts)。

本机回执使用任务结果的实际计数和落点。[逐项失败](operations.md#当前任务报告和历史)可附已有的 `stage`，缺少阶段时按原错误展示，旧记录无需迁移。重试只传当前主任务标识，不以当前设置重建范围。

本机可独立声明 [`retainWem`](operations.md#试听参数及保存)。仅在当前游戏来源按请求保留已经取得的完整 WEM。旧服务、库内读取及浏览器不启用。未声明时沿用原有 `autoSave` 和显式偏好。提供方须区分未设置与明确关闭，单独报告保存失败。新旧页面按实际制品配对，最低 API 和资源格式不变。

本机安装包可在 `features` 中声明 [lauUpdate](lau-update.md)，同时提供状态、手查、日志、设置和提醒五个具名扩展。使用 `backend.version` 和服务端选定的附件。4.0.0-pre.1 和未声明该能力的后端无更新入口、查询或写入。后续 V4 每个平台一份便携包，保留 `package: "full"`。GitHub 检查地址指向 `lau-updates` 分支的渠道清单，附件指向对应版本的 Release，按[线路和包](lau-update.md#线路和包)使用同一代理前缀。已发行的 Web 1.4.0 仍要求包型后缀，无法显示新版下载。接入时核对配套静态包与契约的清单摘要，最低 API 和资源格式不变。见[类型示例](examples/lau-update.ts)。

v1 可按名称独立协商 [prepareSource 与 readProgress](reading.md)。前者依赖头像能力，以独立的候选句柄预备可复用名单和图标，正式 `open` 只通过上下文绑定候选，失败不替换来源。后者在调用上下文接收读取进度和脱敏诊断，与下载进度分开。共享读取只取消退出的订阅，允许在取消后补报既有物理尝试的诊断。两项均缺省关闭，不改变本机 HTTP 正文和最低 API 版本。见[类型示例](examples/reading.ts)。

API 1.3 为浏览器下载增加两个独立的可选能力 [delivery.progress 和 delivery.partialZip](delivery.md)。前者仅在请求上下文提供 `onProgress` 时回报，后者仅在预览和提交都显式请求 `allowPartial: true` 时允许交付成功部分。原调用继续要求完整交付。本机 HTTP、目录写入、任务和资源格式不变。见[类型样本](examples/delivery.ts)。

浏览器宿主注入 `Backend`，本机服务实现[同源 HTTP 操作](operations.md)。两种方式都通过握手声明能力。[Riot CDN 来源](riot-cdn.md)可选，未声明 `riotCdn` 时仍可使用目录来源。选取兼容版本见[选包规则](riot-cdn.md#下游选包)。

Riot CDN 的地图条目可附带 [`wad_bytes`](riot-cdn.md#地图-wad-大小)，表示 GAME 清单中该地图基础包与当前配音包的文件大小之和，供界面判断资源大小。按条目读取，缺省表示未知。旧提供方可省略，旧工作台可忽略。请求、握手能力和最低 API 版本不变。见[名单示例](examples/riot-cdn.ts)。

`riotCdn.pairs` 是可选能力。提供方同时支持单 GAME 和成对输入时才声明。只要启用 `riotCdn`，工作台自 1.3.0 起握手就会校验 `manifests`，即使同时提供 `pairs` 也须返回该字段，允许空数组。未声明 `pairs` 时只发送单 GAME 请求。声明后，`inspectManifest` 须接受两份 ID、文件及混合输入，核实 GAME 和 LCU 的角色、身份与游戏主次版本。响应在原 GAME 结果上增加 `lcu`，一个 `source_ref` 绑定整对。用户明确省略 LCU 时仍走单 GAME。不要在配对失败时自动降级。见[请求和状态](riot-cdn.md#请求和状态)及[类型示例](examples/riot-cdn.ts)。

版本候选由当前后端提供。声明 `riotCdn.pairs` 的后端可另声明 [`riotCdn.versions: true`](riot-cdn.md#按需选版)，进入新增清单表单时调用 `manifestVersions(ctx)`。没有可用候选时直接手填。返回 `stale:true` 时显示缓存状态及刷新入口。旧页面继续使用握手候选。最低 API 和资源格式不变。

本机服务可通过 [`preselection`](operations.md#启动偏好和本机操作) 提供一次性预选。按版本启动时直接使用检测回执中的候选，手动清单无需提前查表。未声明时沿用原启动流程。`delivery.keepOgg` 表示目录导出仅转换 WEM，OGG 始终保留一份原件。

配音切换复用当前目录或清单提供的语言列表。使用 `source_ref` 的提供方应允许对当前引用使用所选 `locale` 再次 `open`，返回一致的引用及配音。切换失败时保留原会话。初次配置本机 CDN 存储沿用 [setup](operations.md)，工作台的清单历史按 ID 区分。浏览器另记上次成功来源的恢复偏好，参见[权限与恢复](#权限与恢复)。旧提供方返回的 `bookmarks` 会被忽略，无需增加方法或迁移原有数据。

支持[按需核对经典英雄](riot-cdn.md#按需核对经典英雄)的 CDN 提供方可在 `features` 声明 `classicChampions`，实现 `extensions.classicChampions(input, ctx)`，本机对应 `classic-champions`。声明后须支持单查、全查、单 GAME、部分结果和取消。旧提供方省略此项，工作台只使用已打开的名单。旧页面可忽略它。此扩展不授予新权限，不改变批量、勾选、最低 API 或资源格式。见[类型示例](examples/riot-cdn.ts)。

## 在宿主页面试用

将下面的页面放在解压目录顶层，用同源的本地 HTTP 或 HTTPS 静态服务打开。页面和工作台必须来自同一可信来源，允许同源模块、样式、框架和本地音频。不要直接双击文件。此处的 iframe 用于隔离每次挂载的状态，宿主和工作台可以相互访问。请只加载已核对的页面与适配器。本机 LAU 服务只提供自己的界面和业务接口，不能作为这个示例的通用文件服务器。

业务资料由提供方准备。在包含 `lol_audio_unpack.web.resources` 模块的 LAU **源码仓根目录**执行以下命令，在不存在的输出文件中生成与该版服务一致的检索词、英雄别名、技能词、标签和错误说明。将生成的 JSON 放在示例页旁边。拿到文件后，示例可脱离 LAU 运行。也可按 `Resources` 提供同结构的自有词表。

~~~sh
uv run --locked python -B -m lol_audio_unpack.web.resources --output lau-resources-v1.json
~~~

~~~html
<!doctype html>
<meta charset="utf-8">
<label>选择可试听的本地音频 <input type="file" accept="audio/*" id="audio"></label>
<p role="status" id="status"></p>
<div id="workbench" style="height:90vh"></div>
<script type="module">
  import { mountWorkbench } from './dist/workbench.js';
  import { exampleBackend } from './contract/v1/examples/basic.js';
  const host = document.querySelector('#workbench');
  const status = document.querySelector('#status');
  const response = await fetch('./lau-resources-v1.json');
  if (!response.ok) throw new Error('Missing workbench resources');
  const resources = await response.json();
  let current;
  document.querySelector('#audio').onchange = async (event) => {
    const file = event.target.files[0];
    if (!file) return;
    current?.close();
    const workbench = mountWorkbench(host, exampleBackend(resources, file));
    current = workbench;
    try {
      await workbench.ready;
      if (current === workbench) status.textContent = '点击选择游戏目录使用示例音频';
    } catch (error) {
      if (current === workbench) status.textContent = error.message;
    }
  };
</script>
~~~

用自己有权使用的短 WAV 验证。点击“选择游戏目录”即可使用已选音频，示例不再弹窗。选中 Example，在声音检索框输入 `Play_Example_R` 或 `id:101`。试听后导出原件并下载，核对文件内容。示例只把输入映射成一个内存目录，未实现游戏解析。正式接入请替换 `exampleBackend`，不需要修改工作台的检索、播放器或交付组件。

`mountWorkbench(container, backend)` 同步返回 `{ready, close}`。容器应有明确高度。`ready` 反映首次启动，未通过握手时拒绝，页面可显示重试。宿主需要重新等待时，使用新的适配器重新挂载。卸载时调用 `close()` 使等待中的操作、目录选择和试听失效，再释放提供方资源。同一容器重复挂载会先关闭原实例。不同容器应分配独立的适配器和权限状态。

## 最小实现与版本

1. `describe(context)` 只报告 API、服务身份、资源和能力，不扫描游戏、不请求用户权限。工作台支持 API 1.3 起的兼容 1.x 次版本、资源格式 1。主版或资源格式不合、缺少必要能力、方法或字段时阻止启动。新增可选字段、未知能力不激活功能。更改已有含义、必填项或去掉操作须更新主版本。
2. `resources({revision}, context)` 返回该修订的完整资料。每项业务资料变化都要换修订。LAU 以不含 revision 的紧凑 UTF-8 JSON 字节计算 SHA-256，保留生成时的键顺序。接入方原样传递修订，不自行重排键重新计算。不能拼接不同修订。失败时重新握手，不能进入待写状态。
3. `capabilities` 至少支持 `sources: ['game']`、`targets: ['champion']`、`selection: 'listing'` 或 `'session'`、`preview: {}` 及一种提供原件的交付方式。新接入可从 `delivery: {targets:['download'], formats:['wem']}` 开始。不要求 profile、持久化、任务、客户端路径或桌面选择器。`features` 可省略。
4. `chooseSource` 或 `setup` 取得来源。`open` 回传原 `source_ref` 和实际语言、可用语言、`source_stamp`、版本与可选对象。`source_ref` 是会话内不透明引用。重新选语言必须按所选值打开。`details` 给出皮肤和技能，`media` 返回范围对应的 `stamp`、位置及事件。没有 `relations` 扩展时请直接在请求事件时提供关系。命中 `known_stamp` 才可返回 `{unchanged:true, stamp}`。
5. `RawEvent.targets` 用 `[id, source]` 指向目录中的原始位置，同号不同来源分开。不可区分的重复位置不得猜测。无事件、控制动作、缺失、预加载片段和部分解析要分别说明。`Position` 传回范围、目录凭据、原始 ID、来源及可选的首选事件。禁止按标题、列表序号或孤立 ID 交付。提供方对真实范围、权限及内容重新核对。`listing` 换目录或刷新就失效，`session` 可跨查询保留，换源或音频语言后仍需失效。
6. `openPreview` 在播放手势里同步返回[试听会话](playback.md)，按需取数。`deliver` 独立于试听，`wem` 表示完整原件，保留实际容器，`wav` 和 `both` 需提供明确的 `samples`。`multiple` 缺省只交付一个位置。`naming_language` 在确认时固定。`download_started` 表示已发起下载，`written` 返回成功文件数及逐文件结果，`accepted` 表示已受理的任务。多文件要报告实际成功、失败、跳过和取消。不能将部分完成当作全部成功。

`CallContext` 携带本次的界面语言、请求标识和取消信号。异步返回前以及实际写入前均应检查信号和原始身份。请求标识只用于诊断。提交用单独的 `submission` 去重。取消等待不会撤销已经受理的任务，也不允许自动重发写入。异常可用带有 `error`、`error_code`、`error_params`、`cause`、`request_id` 的公开记录表示。提供可安全展示的后备说明，勿包含密钥、未授权路径或内部堆栈。

## 权限与恢复

默认的两参数挂载保留后端选择器。确认后端能通过 `drop` 接收只读目录句柄时，同源宿主可调用 `mountWorkbench(container, backend, { directoryHandles: true })`。仅在安全上下文且声明 `browserPreferences`、没有本机 `setup` 时启用。点选和拖放先在页内确认，再用 `drop` 交给后端扫描。手机直接打开 CDN 表单，隐藏游戏目录入口，不恢复目录或监听目录选择。

“下次自动打开此目录”默认勾选。成功打开后将只读目录句柄、配音代码和用于区分不同保存记录的修订标识存入独立的 IndexedDB，取消勾选后成功打开会清除旧记录。启动只查询权限，允许时重新扫描并用仍可用的配音打开，需要授权时等待点击。失效时可重选或忘记。关闭站点存储或未启用此选项时仍可手动选择。只有保存记录的修订标识仍匹配时，工作台才更新配音。句柄不会作为 `source_ref` 持久化，也不会进入偏好或 HTTP。

声明 `browserPreferences` 时，工作台按[站点启动记录](riot-cdn.md#最近使用的清单)选择目录、清单或手动启动。握手后才重新检测默认地址下的纯 ID，并核对上次配音。文件和自定义地址需要用户重新确认。用户手选来源优先，迟到的目录查询不能覆盖当前选择。旧站点没有启动记录时才沿用原来的目录恢复。失败保留候选和原输入，关闭自动打开或移除当前记录后不再自动转向其他来源。

- 能力说明提供方支持什么。当前授权由页面适配器管理。具体请求仍须检查目标、范围和权限是否有效。不要用授权状态代替能力声明或把句柄、私有路径发往 HTTP。只通过明确的操作发起选择、读取、写入或连接，不能在启动、轮询、重连或重试握手时弹窗。
- 点击时，`chooseSource({kind:'pick'}, ctx)` 应立即发起[只读目录选择](https://developer.mozilla.org/en-US/docs/Web/API/Window/showDirectoryPicker)，例如 `showDirectoryPicker({mode:'read'})`，不要先等待一次后端调用。拖放由工作台在 drop 的同一轮事件里调用 [getAsFileSystemHandle](https://developer.mozilla.org/en-US/docs/Web/API/DataTransferItem/getAsFileSystemHandle)，传入 `{kind:'drop', handle}`。适配器再等待 handle，拒绝空值、文件和无效目录。已获允许只需复核，不重复请求。
- 点选、拖入和恢复同一目录应返回相同的配音列表。处理来自同源子窗口的句柄时，缺少可选资料目录不影响基础包和配音包的识别。用户取消返回 `cancelled`，无权限、目录无效和实际读取失败分别报告。
- 需要后续手势时返回 `{status:'needs_action', action:'read', request_ref}` 或写入的 `action:'write'`。为原请求保留短期引用，绑定原来源、范围、交付目标和取消信号。用户点击后 `continueAction` 同步发起所需的[权限请求](https://developer.mozilla.org/en-US/docs/Web/API/FileSystemHandle/requestPermission)。验证后只继续原操作一次。取消、切源、关闭、过期或撤销时丢弃引用和迟到结果。不能把旧授权套在新文件上。未实现继续时直接返回可重选的结果。
- 游戏目录始终只读。点击“保存到目录”时才选另一个写入位置，拒绝游戏目录及其内部位置。逐次确认实际可写性，拒绝或撤销后停止未开始的写入。下载不需要目录授权。部分完成保留逐项结果，用户确认后才再次尝试。
- 明确取消返回 `cancelled`，明确拒绝返回 `denied`，授权丢失用 `revoked`，另有 `expired`、`invalid`、`unsupported` 和 `unavailable`。不能仅凭一种浏览器异常推断用户拒绝。原因不唯一时用 `unavailable` 并允许重选。正常系统确认框的位置和文案因环境而异。

## 可选能力

每项只在声明且实现后启用。网页版缺少媒体库或批量处理能力时，桌面浏览器只显示对应说明和离线版下载入口，手机隐藏对应入口。两者均不查询不可用的媒体库、不启动不受支持的任务或轮询，也不持久化不可用的来源。页面内的锁定项仅说明原因，不申请权限或写入偏好。`extensions` 的具名方法见[操作对照](operations.md)。例如 `profile-update` 对应 `profileUpdate`。同时提供下列组合时检查它们的依赖。

| 能力 | 需要同时满足 |
| --- | --- |
| `library`、`favorites`、`autoSave` | `library` 与 `sources` 内的同名值一致。收藏需要库和 `profile`。自动保存需要库及明确开启的用户偏好 |
| `retainWem` | 本机 `setup`、`library`、`parameters`。参数与试听分别接受 `retain_wem:true`，不得为保存额外读取原件 |
| `hardlinkPreview` | 本机 `setup`、`profile`、`library`、`tasks` 和 `delivery.targets` 中的 `task`。提供 `hardlink-preview`，只在请求明确指定时创建硬链接，保留旧文件和任务回执 |
| `setup`、`migration`、`picker`、`folder` | 本机设置使用 `setup`，迁移依赖设置。工作台在当前站点记住首次教程已完成或跳过。选目录和打开文件夹分别声明，受当前系统可用性限制 |
| `preselection` | 依赖 `setup`。同时声明 `riotCdn` 时提供 [`inspectPreselection`](riot-cdn.md#两个提供方的分工) |
| `tasks`、`batch`、`saveSingle` | 交付到 `task` 需要任务查询，批量和任务旁路另存还需要 `task` 交付。任务优先于直接交付 |
| `cancel`、`retry`、`history`、`reports` | 依赖任务查询。失联后先按提交或任务编号恢复，只重试明确失败的部分 |
| `items`、`multiSkin`、`lobby`、`family`、`sharing` | 按实际目标、皮肤和来源分别开放。装备还需 `item` 目标及对应地图资料 |
| `preview`、`parameters`、`portraits`、`cover` | 波形、跳播、区间、速度、设备、参数和图像各自按需提供。区间依赖跳播 |
| `skinArt` | [皮肤原画](operations.md#皮肤原画)扩展依赖 `cover`。沿用原来的读取权限和方法 |
| `gameNames` | [资料与导出名称](operations.md#游戏资料与导出名称)扩展。沿用现有操作，实际路径预览依赖 `exportPreview` |
| `browserPreferences` | 由工作台按站点保存界面、布局、播放偏好、教程状态及上次成功来源的恢复偏好。与本机 `profile`、`setup` 互斥 |
| `bookmarks` | 已弃用。保留旧声明的类型兼容，工作台不读取、写入或删除既有记录。收藏原件使用 `favorites` |
| `delivery.zip` | 要求 `download`、`exportPreview` 和 `previewDelivery`。多选另需 `delivery.multiple` |
| `delivery.progress`、`delivery.partialZip` | API 1.3 起分别依赖 `delivery.zip`，缺省为关闭 |
| `prepareSource`、`readProgress` | [候选准备](reading.md)需要 `portraits` 和三个候选方法。读取进度按回调独立协商 |

### 浏览器选择与直接下载

未启用 `setup` 且交付目标不包含 `task` 时，工作台最多保留 500 个去重的音频位置，跨列表累计。整组添加超出限额时全部拒绝，保留之前的选择和撤销历史。进入预览与提交流程前复核上限。事件目录副本和不同格式不会重复计入选择数。该限制属于工作台，提供方仍须按实际资源处理过大的任务。

`previewDelivery(input, context)` 接收去掉 `submission` 的下载参数。它使用和提交相同的完整选择，返回 `files`（按输出顺序的相对目录、文件名和扩展名）、可选 `archive`（ZIP 建议文件名）和 `skipped`（被独有筛选排除的位置数）。`folder` 使用正斜线，平铺为空。预览不触发下载或写入，不预占提交号。详情和冲突避让以同一输入、同一源版本为准。浏览器仍可改变保存名。

- 选择按首次出现的范围与 `stamp` 分组，组内相同 ID 和来源沿用第一次的 `preferred`。本机英雄目录无筛选时全选，新增位置省略 `preferred`，服务按与 CLI 相同的规则命名。已有手选、定向筛选和历史记录保留原先的事件选择。自定义 `filename` 只允许单位置文件名，不能带路径。`naming_language` 固定标签语言，`name_language` 决定游戏专名。
- `organized` 启用对象目录后可按 `group_type`、`group_event` 分组。一个位置的不同关联事件分别保留。`unique_only` 只剔除已证实共用的内容。多文件或有目录时自动打包，`zip` 可强制单文件打包。这些开关默认关闭。
- 无匹配时返回空列表，不提交。范围过期、来源变化或归属不清时拒绝操作。无法生成完整结果时默认拒绝，明确请求[部分交付](delivery.md)时才隔离可归属的失败。取消信号、切源和关闭应阻止迟到的下载。提交仍需唯一的 `submission`，一个包计一次 `download_started`，不代表已写入磁盘。

### 英雄和地图名单的双语约定

可为[英雄条目](operations.md#英雄名单与界面语言)附带 `name_en`、`title_en`。例如游戏编号 `62` 对应 `number`，内部别名 `MonkeyKing` 对应 `id`，英文正式名 `Wukong` 对应 `name_en`。这两个兼容字段仅用于英文，其他语言不新增同类字段。

支持 `gameNames` 时保留来源原文，按 `name_locales` 和 `localized` 提供经核对的中英文资料，见[HTTP 示例](examples/http.ts)。`name_language` 单独决定本次导出的游戏名称，`naming_language` 继续负责通用标签。

工作台也接受地图的 `name_en`（地图名）和 `title_en`（默认模式名）。检索和批量处理共用一份来源名单，媒体库复用相同的字段解释，详见[名单与界面语言](operations.md#英雄名单与界面语言)。

## English quick start

Local providers with `setup`, `profile`, `library`, `tasks` and a `task` delivery target can advertise [hardlinkPreview](operations.md#原件硬链接) on API 1.3 with resource format 1. Implement the read-only `hardlink-preview` operation and reject known volume or file system conflicts before accepting a task. The workbench defaults to hard links only when this feature is present and there is no saved preference. Honor the explicit `hardlink` flag on each export. Browser downloads and ZIP files are unaffected.

New local tasks use [StartQuery](wire-tasks.ts) for selection exports, batch exports and library-only saves. An `archive` request carries the source, targets and audio filters without output options. Keep `audit` available to installed and rollback clients via `LegacyStartQuery` and preserve diagnostic history. See the [HTTP examples](examples/http.ts).

For batch exports and library-only saves, apply `unique_only` to in-game audio. Keep all matching lobby sounds selected by `lobby` and the audio filter, including shared Classic lines. Both fields can be true. Preview and delivery must agree. An empty path example for the first target says nothing about later targets. Older local services may also remove shared Classic lobby sounds. Test the actual paired artifacts because the handshake is unchanged. Preserve historical requests for retries.

Local providers with `setup`, `library` and `parameters` may advertise `retainWem`. For `save:false, retain_wem:true`, retain complete WEM data obtained during probing or playback. Never fetch it just to save a copy. Report per-position `retention` separately from audio parameters and use the existing playback save receipt. Older clients and browser downloads keep their existing behavior.

CDN providers may advertise `classicChampions` in `features` and implement `extensions.classicChampions(input, ctx)` (local POST `/api/classic-champions`). See the [single and full queries](examples/riot-cdn.ts). Return only verified Classic entries, list unresolved aliases in `missing`, and return `metadata: false` with two empty arrays for GAME alone. Honor cancellation and source expiry. Existing providers can omit this feature. It changes neither permissions nor confirmed selections.

Installed LAU builds can advertise [lauUpdate](lau-update.md#provider-checklist) with all five extensions. Without this feature, including in 4.0.0-pre.1, the workbench makes no update requests. Later V4 builds use one portable archive per platform and keep `package: "full"`. Use the channel manifest on the GitHub `lau-updates` branch and the versioned Release asset through the same route. The published Web 1.4.0 expects a filename suffix and cannot offer these downloads. Check the static and contract ZIP hashes against the same manifest. API and resource requirements are unchanged. See the [typed example](examples/lau-update.ts).

The optional v1 [source preparation and read feedback features](reading.md#provider-checklist) are negotiated independently by name. With `prepareSource`, keep the current session active until a successful commit. With `readProgress`, send per-call snapshots and sanitized traces via optional context callbacks. Cancellation detaches one consumer. Late worker traces can complete the diagnostic record of an existing attempt. Existing open payloads and delivery callbacks remain valid. See the [typed example](examples/reading.ts).

API 1.3 adds independent [progress and partial download capabilities](delivery.md#provider-checklist). Each requires `delivery.zip`. Send progress only through the optional call context callback. Keep all-or-nothing behavior unless a capable client explicitly requests `allowPartial: true` for preview and delivery. See the [typed sample](examples/delivery.ts). Local HTTP, directory writes and tasks are unchanged.

Web 1.5.0-pre.1 requires API 1.3 or a later 1.x release and resource format 1. Upgrade older providers before mounting this version. [Riot CDN](riot-cdn.md) is optional. Advertise `riotCdn` only when the provider supports manifest inspection and opening. Without it, directory access remains available and the workbench makes no CDN requests.

Since 1.3.0, the workbench validates `manifests` whenever `riotCdn` is enabled. An empty array is valid. Advertise `riotCdn.pairs` only when both single GAME and paired inputs are supported. Each pair has a GAME and an LCU entry. Accept IDs and files independently for each role. Check the roles, IDs and numeric major/minor game versions. A paired result adds `lcu` to the existing GAME response. Bind both to one `source_ref` and keep the same `open` call. Reject a broken pair and preserve the active source. When the user leaves LCU blank, the workbench explicitly sends the single GAME request. See the [typed examples](examples/riot-cdn.ts).

The active backend supplies the version list. Providers with `riotCdn.pairs` can advertise `riotCdn.versions: true` and implement `manifestVersions(ctx)` to supply pairs when the user opens the form to add a manifest. An empty list opens manual input. Set `stale:true` to identify a failed refresh and offer a retry. Older pages continue to use the handshake list.

Local providers can advertise `preselection` with `setup` for a one-time startup choice per window. If they also advertise `riotCdn`, implement `inspectPreselection` to check the supplied input. A patch selection can return the same version list used for that check. Manual IDs and files skip the list. For directory exports, `delivery.keepOgg` means only WEM files are converted and each OGG original is kept once.

The optional `delivery.zip` capability requires `download`, `exportPreview` and `previewDelivery`. Preview with the same selection, language, layout and filter options as the download, omitting only `submission`. Return ordered relative paths in `files`, a suggested ZIP name in `archive` when applicable, and the number of shared positions excluded in `skipped`. A ZIP counts as one started download. Reject stale positions and cancel before initiating a download if the source changes. Use `selection: 'session'` for selections across listings and `delivery.multiple` for multiple positions.

Use `browserPreferences` without `profile` or `setup` to store site preferences, including whether the user finished or dismissed the tour. The workbench ignores the deprecated `bookmarks` flag. Use `favorites` with `library` and `profile` for saving originals. Web clients without `setup` or a `task` target limit the selection to 500 distinct positions, including positions selected across listings. Files generated in multiple formats or event folders count once per position. With `riotCdn` and either `setup` or `browserPreferences`, the site keeps a history of successfully opened manifest IDs.

With `browserPreferences`, the workbench also remembers the last successful source and audio locale. After the handshake it rechecks default-URL IDs before opening. File inputs and custom URLs require confirmation again. Never persist a source reference, file, credential or custom URL in a startup record. A manual selection takes precedence over a pending directory lookup. Cancellation, an unsupported pair or a missing locale must leave the active source intact.

Serve the extracted contract ZIP and your host document from the same trusted origin. Keep `dist/` and `contract/v1/` together. Supply the versioned JSON exported above or your own matching `Resources`. Use the HTML example with a short audio file you have permission to use. Choose the example folder, select Example, search for `id:101`, play the result and download the original. The example maps one file to a test listing. It never contacts a local LAU service.

Implement [Backend](index.ts) and pass a fresh instance to `mountWorkbench`. Wait for `ready` and call `close()` on unmount. Start with `game`, `champion`, listing-scoped selection, a [preview session](playback.md) and single-file download. Keep the exact scope, stamps, ID and source for each position. Validate these again before playback or delivery. Optional [local operations](operations.md) require explicit capabilities. Unsupported combinations stop at startup.

For champions, keep the numeric game ID in `number` and the internal alias in `id`. Providers can include optional `name_en` and `title_en` alongside the source's `name` and `title`. Preserve punctuation, spaces and capitalization. These optional English fields remain available for compatibility. Use the `gameNames` extension described below for localized names.

Find sounds and Batch use the same source entries. Map entries may supply the same optional fields for the English map name and default mode, such as `Random Map` and `ARAM` for `map:12`. Library entries follow the same display rules using saved metadata.

For Riot CDN maps, [`Entry.wad_bytes`](riot-cdn.md#地图-wad-大小) optionally gives the combined file size in bytes of the map’s base WAD and the WAD for the selected audio locale in GAME. Exclude Common and omit the field if either size is unknown. Use it only as a resource size hint. Download volume and cache state are independent. No new capability or API version is required.

For optional [skin images](operations.md#皮肤原画), advertise both `skinArt` and `cover` to accept a single champion skin number in `skin_ids` and a `skin_art` mode of `centered`, `loading` or `tile`. Return JPEG or PNG bytes from the authorized source, or an empty result if unavailable. Omit `skin_art` for a regular cover. With `profile`, users can save `skin_preview` (default `true`) and `skin_preview_art` (default `loading`, also accepts `tile`). Providers without this capability can omit these fields.

Start a read-only picker from the click itself. On drop, await the handle already captured by the workbench and check it is a directory. Never write to the game folder. Ask for a separate target only when the user chooses to save. Return `needs_action` with a short-lived request reference when a fresh gesture is required. Resume once from `continueAction`. Invalidate pending requests on cancellation, revocation or source changes. Do not replay writes, infer a specific denial from an ambiguous error, or report a download as a completed disk write.

Advertise `gameNames` to support independent display and export names. Keep the original names and expose verified translations from the same client in `name_locales`, `localized` and `ability_names`. Offline records use their own saved text. Preferences `display_names` and `export_names` each default to `ui` and can follow `audio`. Preview and deliver with the same `name_language` (`zh`, `en` or `audio`). Omission preserves the original names. Continue using `naming_language` for action labels. Without this capability, omit the new fields. The web UI can show locked controls without invoking unsupported operations. See [HTTP examples](examples/http.ts).
