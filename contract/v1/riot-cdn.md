# Riot CDN 游戏来源

工作台通过 `describe().capabilities.riotCdn` 选择检测方式。GAME 提供游戏声音和配音候选，LCU 补充名称、皮肤、图像等资料。目录来源保留原来的 `sources: ['game']`、`setup`、`chooseSource` 和授权方式。参见[业务类型](index.ts)和[消息示例](examples/riot-cdn.ts)。

## 版本和能力

工作台最低要求 API 1.3、资源格式 1。游戏版本、Web 版本、后端版本与业务 API 独立。

| 握手 | 工作台行为 |
| --- | --- |
| 未声明 `riotCdn` | 直接显示输入框，检测锁定，不读文件内容、不请求 CDN |
| 声明 `riotCdn.manifests`，未声明 `pairs` | 按原列表和单 GAME 输入检测。不能用版本号推断或补选 LCU |
| 另声明 `riotCdn.pairs` | 按提供方顺序显示成对候选。用户手动输入时可省略 LCU。没有配对时不改用旧列表 |
| 同时声明 `riotCdn.pairs` 和 `riotCdn.versions: true` | 进入新增清单表单时向当前后端请求候选，始终可手填 |

```ts
const game = { version: '16.24.8469498', manifest_id: '71598DE0893FA296' };
const lcu = { version: '16.24.848.5056', manifest_id: '02E01938AE89B069' };
const riotCdn = { manifests: [game], pairs: [{ game, lcu }] };
```

- 启用 `riotCdn` 的提供方保留 `manifests`，按 GAME ID 唯一，允许空数组。工作台从 1.3.0 起在握手时校验该字段。未声明 `pairs` 时，用这份列表提供单 GAME 候选。`pairs` 按有序的 GAME、LCU 双 ID 唯一，同一个 GAME 可搭配不同的 LCU。每个 ID 为 16 位大写十六进制字符串，保留前导零。两个角色不能使用同一 ID。
- 仅比较游戏版本的数值主次号。`16.24.8469498` 和 `16.24.848.5056` 均显示为 `16.24`，与 `16.2` 不匹配。完整版本留在条目和检测回执。同版本下的不同配对分别展示。
- 声明 CDN 却缺少 `inspectManifest`、列表结构错误、候选身份重复或配对跨主次版本时握手失败。握手不查询远端、不读清单、不申请权限。
- 网站和离线版只显示提供方返回的候选。没有候选时直接输入 ID 或按角色选择文件，不显示版本菜单和「版本列表」按钮。

## 按需选版

可选能力 `riotCdn.versions: true` 要求 `pairs` 数组和 `manifestVersions(ctx)` 方法，缺一则握手失败。进入新增 CDN 清单表单时请求一次，恢复历史记录时不请求。本机适配器以同源 `POST /api/manifest-versions` 发送空 JSON 对象，使用通常的工作台请求头。当前后端负责读取和缓存列表。页面不直接访问第三方地址，不传客户端路径、分片地址或历史。

返回 [ManifestVersions](index.ts) 的 `pairs` 数组，允许为空。各项为有序 GAME、LCU 配对，另有 `channel`，可选的单条 `pbe` 排在最前，其余为从新到旧的 `live`。两渠道可有相同补丁号。列表中的 `version` 可以只有主次号，完整版本看检测回执。见[示例](examples/riot-cdn.ts)。

工作台使用本次列表，不拼接握手候选。本机握手的 `manifests` 和 `pairs` 均为空数组。刷新失败可返回 `stale:true` 并沿用缓存的正式服候选，过期 PBE 不可用。页面显示旧表状态，允许刷新或手填。有效空表直接手填。未提供状态的旧服务仍可返回 `{ "pairs": [] }`。

读取期间可随时手填或选文件，响应不覆盖已有输入和正在使用的来源。离开表单或关闭工作台时通过 `ctx.signal` 取消读取并忽略迟到响应。渠道不进入检测请求和历史。未声明能力的后端和旧页面继续使用握手列表。

## 请求和状态

### 检测

展开列表、选中候选、输入或选择文件时均不读取清单。手动点击「检测可用性」或按[启动记录](#最近使用的清单)恢复时调用 `inspectManifest(input, ctx)`，可复用的已打开会话见下节。手输 ID 去除首尾空白并转大写。单个角色使用 `{ manifest_id }` 或 `{ file: Uint8Array }` 之一。只在检测时读取非空的 `.manifest` 文件，每份最多 64 MiB。

- 单 GAME 沿用 `{ manifest_id, bundle_url? }` 或 `{ file, bundle_url? }`。响应为 `{ manifest_id, version, source_ref, locales, locale? }`。
- 配对输入为 `{ game, lcu, bundle_url? }`。两侧可独立用 ID 或文件，缺件、重复字段或混入顶层单份输入均拒绝。只有用户主动留空 LCU 才发单份输入。
- 配对响应在原结果上增加必填的 `lcu: { manifest_id, version }`，顶层身份和配音始终属于 GAME。两侧 ID 都要与各自请求匹配。缺少 LCU 回执、实测主次号不匹配、与所选配对版本冲突时不允许打开。
- 提供方按各自的 RMAN 头核实 ID、类型及内容。GAME 从根目录 `content-metadata.json` 读取 `version`，去掉 `+` 后的说明。没有元数据时才按需检查游戏可执行文件版本。LCU 核实客户端及 `Plugins/rcp-be-lol-game-data` 目录，从 `LeagueClient.exe` 等可信客户端版本信息读取版本。文件名、RMAN 格式号和列表文案均不能代替检测。
- `locales` 至少包含一个可用地区代码，建议的 `locale` 必须在列表内。检测得到与启动记录相同的有序 ID 时优先恢复原配音。原配音不可用时必须由用户重新选择。其他组合依次取本次会话中该组合已用配音、当前来源配音、`zh_CN`、后端建议、首项中的第一个可用值。地区包不保证每条音频都有独立配音。

### 打开和切换

1. 检测不替换当前来源。一个不透明 `source_ref` 绑定这次检测的角色、清单内容和分片来源。不同组合不得共用引用。默认分片地址下的纯 ID 输入只可复用同组合、同为默认地址纯 ID 且已成功打开的会话。选择文件或指定地址时重新检测。
2. 确认后以 `{kind:'cdn', source_ref, locale}` 调用 `open`，返回 [Opened](index.ts)。支持 [prepareSource](reading.md) 时先用同一输入准备候选，按候选句柄读取头像，正式调用只在 `ctx.preparation` 中传句柄。复用已读取的清单、名单、缓存和在途请求。提交成功并挂载后才记录历史。后续请求按 `source_ref + source_stamp + locale` 限定。换配音沿用同一引用，切源后重新取得列表和媒体凭据。
3. 按实测资料返回 `metadata_locale`、`name_locales`、`localized` 和图像。没有 LCU 资料时 `metadata_locale` 为 `null`，工作台跳过大厅加载和批量大厅选项，保留 Common 原始事件。单 GAME 进入前提示名单限制，仍可试听。配对成功不代表每种语言和图片都齐全，真实缺失仍按[名称回退规则](operations.md#游戏资料与导出名称)处理。
4. 无效输入、角色或版本不符返回 `invalid`，网络和区间不可用返回 `unavailable`。明确指出失败的角色，禁止自动忽略 LCU。错误使用 `ErrorRecord`，给出可显示错误或可本地化错误码和可选请求号，不回显凭据或本机路径。空闲引用可回收，失效时返回 `expired`，工作台移除对应引用，允许重新检测。
5. 修改输入、返回、关闭或卸载时沿用 `CallContext.signal`，取消两侧无人等待的读取，丢弃迟到结果。失败和取消保留原来源，不自动重试打开。关闭挂载时释放全部资源。

### 按需核对经典英雄

可选能力 `features` 中的 `classicChampions` 对应浏览器 `extensions.classicChampions(input, ctx)` 和[同源 POST](operations.md#调用与失败) `/api/classic-champions`。这是当前授权下的只读查询。仅在成功打开 CDN 后使用，不读取本机目录、媒体库或尚未交接的候选。预备和打开名单不要求逐一读取详情。

请求为 [ClassicQuery](wire-catalog.ts)。`scope` 只含本次打开的 `source_ref`、`source_stamp` 和 `locale`。另传 `champion`（名单内普通英雄的原始别名）或 `all: true`，二选一。单查只核对这一位，全查返回该来源全部已核实的经典英雄。见[两种请求及响应示例](examples/riot-cdn.ts)。

- `metadata` 表示有配套资料。单 GAME 返回 `false` 和两个空数组。有资料且查无候选时返回 `true` 和两个空数组。
- `entries` 只含已核实的经典 [Entry](operations.md#英雄名单与界面语言)。每项带自身的 `id`、`number`、`name`、`group: "champion"`、`special` 和对应普通英雄的 `prime_alias`、`prime_id`。核实双方唯一身份及归属，不能按前缀、编号偏移或检索词猜测。
- `missing` 为缺件、错配等未核实候选的别名数组。部分成功时保留可用条目并说明缺口。非法查询、来源或配音失效、授权丢失和整次读取失败沿用公开错误，不返回空成功。遵守 `ctx.signal`，切源或切配音丢弃迟到结果，只在同一会话复用已核实资料。允许重新查询缺项。

工作台选英雄时单查，批量快捷选择全部对象、全部英雄或仅经典时全查。两种模式的细选沿用 `family` 和 `multiSkin`。按 ID 添加只勾对应模式。确认前展示实际范围，确认后不得补选。浏览器仍只交付用户勾选的位置。缺省时沿用原名单，最低版本不变。

### 地图 WAD 大小

无论只提供 GAME 还是同时提供 GAME 和 LCU，后端都可在 `open` 返回的 `entries[]` 中附带 [`Entry.wad_bytes`](wire-catalog.ts)。本机 `POST /api/open-manifest` 使用相同字段。支持 [`prepareSource`](reading.md) 时，候选 `source.entries[]` 与正式打开的名单保持一致。

- 对 `group: 'map'`、`id: 'map:N'` 的地图（N 为正整数），将 GAME 清单中 `DATA/FINAL/Maps/Shipping/` 下的 `MapN.wad.client` 与 `MapN.<locale>.wad.client` 的文件大小相加。使用实际打开的配音 `locale`，换配音后重新计算。排除共享的 Common、其他配音和 LCU 资源。
- 按字节返回整数，范围为 1 至 `Number.MAX_SAFE_INTEGER`。任一文件大小未知或合计超出范围时省略该字段，保留原有的来源校验与错误处理。缺省表示未知，不填 0 或部分合计。公共资源 `map:0`、英雄、游戏目录和媒体库条目省略该字段。
- 只使用已有清单信息，不为计算大小请求 Bundle。该值只描述资源包体量，不能用来推算本次传输量、读取进度或缓存命中。提示阈值由工作台决定。

工作台仅对 CDN 中大小至少为 2 GiB 的非 Common 地图提示流量。首次确认后实际取得可用声音，当前端才记住用户已了解此类流量。取消、失败、空结果和切源后的迟到结果都不计。之后换图、换版本、换配音或缓存失效，地图旁仍提示可能消耗较多流量，不再弹窗。同一站点的本机端与网页端分别保存记录，存储不可用时仅在当前工作台会话内生效。后端无需增加字段或读取。

[示例](examples/riot-cdn.ts)中的 GAME `71598DE0893FA296`，地图 22 的基础包为 2,752,779,717 字节。选择 `zh_CN` 时加上 165,682,656 字节，返回 `2918462373`。切到 `en_US` 时加上 146,579,614 字节，返回 `2899359331`。

### 最近使用的清单

声明 `riotCdn` 且启用本机 `setup` 或网页 `browserPreferences` 时，按当前浏览器及站点来源保存成功打开过的 ID。单 GAME 记录仍使用 `lau.manifests.v1`。支持配对时，`lau.manifests.v2` 保存有序的 `GAME_ID:LCU_ID` 和单份 ID 排序信息。只显示仍存在于 v1 的单份记录。未声明配对的后端不读写 v2，不能把历史配对降为单份。

历史按身份去重，不保存文件、版本、路径、分片地址、授权或引用。选历史记录会填回完整 ID，用户按需重选文件或填写地址再检测。移除记录不影响当前已打开的来源。未启用持久化或存储不可用时仅保留本次挂载内的记录。

仅 `browserPreferences` 宿主另用 `lau.startup.v1` 记录唯一的启动选择。它不改变上述历史格式，也不作为本机配置。

- 清单记录包含 `kind: 'cdn'`、有序 ID 键 `key`、`locale` 和 `mode`。使用默认地址的纯 ID 可选 `auto` 或 `manual`。前者在新挂载握手成功后重新检测并校验原配音，后者停留在来源页。文件与自定义地址为 `confirm`，只回填 ID，明确提示重新选择或填写。经用户确认检测到同一组 ID 后再使用先前的配音。
- 记忆目录时只存 `kind: 'folder'` 和目录记录的 `revision`，句柄和配音遵循[目录授权与恢复](README.md#权限与恢复)。无新记录才尝试兼容已有目录。移除当前恢复记录或打开不记忆的目录时写入 `kind: 'manual'`，避免旧目录再次接管启动。
- 仅在打开成功后更新来源，用户可在当前来源下启停自动打开。检测或准备期间可取消。引用过期、原配音不存在、权限失效或提供方不支持原组合时就地处理，不自动改选其他来源、清单或配音。

### 数据分片

`bundle_url` 只控制数据分片目录。默认从 `https://lol.secure.dyn.riotcdn.net/channels/public/` 的 `releases/{ID}.manifest` 和 `bundles/{ID}.bundle` 读取。自定义地址须为无凭据、查询或片段的 HTTPS 目录。提供方必须独立校验受信任的来源、路径及重定向目标，不允许任意代理或内网探测。清单文件不携带访问远端的授权。即使选择了文件，检测游戏版本也可能联网读取分片。

## 两个提供方的分工

本机使用同源 `POST /api/inspect-manifest`，保留来源、语言、`X-Workbench` 和取消校验。可选的 `bundle_url` 每个请求只发一次，适用于两侧。JSON 请求不包含文件字节。

| 输入 | 本机 HTTP 正文 |
| --- | --- |
| GAME ID | JSON `{ "manifest_id": "71598DE0893FA296" }` |
| 两份 ID | JSON `{ "game": { "manifest_id": "71598DE0893FA296" }, "lcu": { "manifest_id": "02E01938AE89B069" } }` |
| 仅 GAME 文件 | multipart/form-data 的 `file` |
| GAME 文件、LCU ID | multipart/form-data 的 `game_file` 和 `lcu_manifest_id` |
| GAME ID、LCU 文件 | multipart/form-data 的 `game_manifest_id` 和 `lcu_file` |
| 双文件 | multipart/form-data 的 `game_file` 和 `lcu_file` |

本机同时声明 `setup`、`preselection` 和 `riotCdn` 时，首次通过 `inspectPreselection({preselection_id},ctx)` 将 `init.preselection.id` 发到同一检测入口。按版本启动可返回 `versions` 和 `stale`，页面沿用检测时的版本表并核对渠道、补丁和两侧 ID。指定配音不可用时返回 `locale_error`，保留已核实的候选，等待用户重新选择。

手动清单预选只展示 `game_manifest`、`lcu_manifest` 中的 ID 或 `game_file`、`lcu_file` 中的文件名。修正一侧时，另一侧若为启动时指定的文件，用同一角色的 `game_preselection` 或 `lcu_preselection` 传启动标识，其余字段沿用上表。例如保留 GAME 文件并改 LCU ID 时在表单中给 `game_preselection` 和 `lcu_manifest_id`。服务只读取启动时为该角色指定的文件，HTTP 不接受本机清单路径。改用普通 ID 或上传文件后沿用原检测流程。

本机分别限制每个文件和整体请求大小，两份文件合计最多 128 MiB，另计有界表单开销。沿用 `POST /api/open-manifest`，JSON 只含 `source_ref`、`locale`。路径型 `/api/open` 和[首次存储设置](operations.md#启动偏好和本机操作)不变。检索、批量、导出、任务及重跑须支持引用范围，不得将引用填入 `client`。

浏览器通过同源注入的 `Backend` 接收对象。可将文件字节转移给 Worker，不上传到站点。只为可信 CDN 配置站点连接权限。两端分别管理 GAME 与 LCU 的只读索引，解析 WAD 时使用同一会话中的文件区间源。

## 请求与缓存

每个 ID 首次冷检测通常读取一次 RMAN，使用文件时省去该侧 RMAN GET。检测仅核实身份、版本和配音，不逐文件探测。准备或打开时按所需语言定位 game-data WAD 目录和 `champion-summary.json`，与 GAME 可用对象核对。准备基础名单和可用头像后，等用户选择对象再取 `champions/{id}.json`、原画、媒体与关系。工作台只消费业务结果。

按角色、内容和分片来源隔离缓存。合并同一 Bundle 的连续区间和并发重复读取，按字节限额。区间响应须为 206，校验长度、可见的范围头与分片内容。遇到整包 200 停止读取。确认打开时复用检测结果，命中缓存时不重复请求相同区间。

浏览器提供方可在站点内有界缓存默认地址的纯 ID 清单和已验证头像。区分角色、清单身份、资料版本和实际资源，校验内容与有效期。单个损坏或过期项独立重新获取。文件输入、自定义地址及未授权资料不得借此绕过检测或授权。拒绝存储、配额耗尽时继续用会话内存。命中缓存不增加传输字节，重试按实际接收计入[读取反馈](reading.md)。

## 下游选包

打包先读发行清单，再下载选中的包。比较 API 主版本、最低次版本和资源格式，另外检查 WASM 的 `min_workbench`。自动选择最高兼容的工作台，再取能与它配对的最高后端。明确锁定的版本不兼容、清单损坏、提交或附件摘要异常都应失败并保留现有安装。启动握手再次校验。

| Web 1.5.0-pre.1 对接的 API | 选包结果 |
| --- | --- |
| 1.0 至 1.2 | 低于 `min_minor=3`，跳过本版 |
| 1.3 及更高的 1.x 次版本 | 核对资源格式、后端要求和可选能力 |
| 其他主版本 | 跳过本版 |

同一主版本内保持向后兼容。强制新增依赖时提高最低次版本。改变原有字段含义、删除必需操作或改变旧调用行为时另立主版本和对应契约入口，先更新安装器与站点装配器。单独提高 Web 版本不改变 API 下限。
