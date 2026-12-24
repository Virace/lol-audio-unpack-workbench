# Riot CDN 游戏来源

工作台通过 `describe().capabilities.riotCdn` 选择检测方式。GAME 提供游戏声音和配音候选，LCU 补充名称、皮肤、图像等资料。目录来源保留原来的 `sources: ['game']`、`setup`、`chooseSource` 和授权方式。参见[业务类型](index.ts)和[消息示例](examples/riot-cdn.ts)。

## 版本和能力

工作台最低要求 API 1.0、资源格式 1。游戏版本、Web 版本、后端版本与业务 API 独立。

| 握手 | 工作台行为 |
| --- | --- |
| 未声明 `riotCdn` | 可查看随包样例，检测锁定，不读文件内容、不请求 CDN |
| API 1.1 的 `riotCdn.manifests`，或新后端未声明 `pairs` | 按原列表和单 GAME 输入检测。不能用版本号推断或补选 LCU |
| API 1.2 及以上兼容次版本，另声明 `riotCdn.pairs` | 按提供方顺序显示成对候选。用户手动输入时可省略 LCU。`pairs: []` 表示仅手动输入，不改用旧列表 |

```ts
const game = { version: '16.24.8469498', manifest_id: '71598DE0893FA296' };
const lcu = { version: '16.24.848.5056', manifest_id: '02E01938AE89B069' };
const riotCdn = { manifests: [game], pairs: [{ game, lcu }] };
```

- 所有提供方保留 `manifests`，按 GAME ID 唯一，允许空数组。旧工作台只读这份列表。`pairs` 按有序的 GAME、LCU 双 ID 唯一，同一个 GAME 可搭配不同的 LCU。每个 ID 为 16 位大写十六进制字符串，保留前导零。两个角色不能使用同一 ID。
- 仅比较游戏版本的数值主次号。`16.24.8469498` 和 `16.24.848.5056` 均显示为 `16.24`，与 `16.2` 不匹配。完整版本留在条目和检测回执。不得按主次号去重，也不得合并来自不同平台、渠道或地区的记录。
- 声明 CDN 却缺少 `inspectManifest`、列表结构错误、候选身份重复、配对跨主次版本，或 API 1.2 之前声明 `pairs` 时握手失败。握手不查询远端、不读清单、不申请权限。
- 未声明 CDN 时的随包样例取自 [EUW1 Windows 候选快照](https://github.com/Morilli/riot-manifests/tree/6f3882ccb145a6ac5fafee2dd53d241276ff95e4/LoL/EUW1/windows)，只用于展示。接入方自行提供候选及出处，真实身份以检测为准。

## 在线选版表 v1

只有 `riotCdn.pairs` 非空时才使用在线选版。工作台在每次展开列表时异步 GET `/audio-data/v1/versions.json`。网页挂载入口使用同源路径。本机入口使用构建时配置的 HTTPS 站点源 `VITE_LAU_VERSIONS_ORIGIN`，留空或无效时只显示随包候选。两种入口都不向业务后端增加操作，不请求完整索引、快照或差异报告。

静态服务返回 HTTP 200 和 UTF-8 JSON。在线工作台使用 `ETag` 和 `Cache-Control: no-cache`，相同内容按 `If-None-Match` 返回 304。站点组合另见根 `/versions.json`。示例中的 `pbe` 表示没有有效预览。

```json
{
  "live": [
    { "patch": "10.11", "gameId": "0B0F3C271A92C902", "lcuId": "B7BB62282C6C68D2" },
    { "patch": "16.24", "gameId": "71598DE0893FA296", "lcuId": "02E01938AE89B069" }
  ],
  "pbe": null
}
```

- `live` 按数值主次号升序排列，每个补丁最多一对，可为空数组。`pbe` 是同格式的一条记录或 `null`。供表方按同一地区、同一补丁核实 Windows 配对，排除缺侧、过期和重复配对。每行只含三个字符串，`patch` 为规范主次号，双 ID 遵循上面的格式。相同补丁可分属两个渠道。
- 请求不携带凭据，不跟随重定向。浏览器用 HTTP 缓存重验证，命中 304 时复用已缓存的响应。收起列表、离开表单或关闭工作台会取消读取。超时、网络失败或表结构无效时可以重新展开重试，随包候选、手填和文件入口仍可用，当前来源保持不变。
- 随包候选保留原顺序，随后显示有效 PBE 和从新到旧的正式服版本。选中一行只填入对应的 GAME 和 LCU。刷新按渠道和有序双 ID 保留选择。该行消失或主次号变更时清除待确认的检测结果，要求重选。渠道和补丁号不写入检测请求或清单历史。

## 请求和状态

### 检测

展开列表只读取选版表。选中候选、输入或选择文件时均不读取清单。手动点击「检测可用性」或按[启动记录](#最近使用的清单)恢复时调用 `inspectManifest(input, ctx)`，可复用的已打开会话见下节。手输 ID 去除首尾空白并转大写。单个角色使用 `{ manifest_id }` 或 `{ file: Uint8Array }` 之一。只在检测时读取非空的 `.manifest` 文件，每份最多 64 MiB。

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

### 最近使用的清单

声明 `riotCdn` 且启用本机 `setup` 或网页 `browserPreferences` 时，按当前浏览器及站点来源保存成功打开过的 ID。单 GAME 记录仍使用 `lau.manifests.v1`。支持配对时，`lau.manifests.v2` 保存有序的 `GAME_ID:LCU_ID` 和单份 ID 排序信息。只显示仍存在于 v1 的单份记录。旧后端不读写 v2，不能把历史配对降为单份。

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

本机分别限制每个文件和整体请求大小，两份文件合计最多 128 MiB，另计有界表单开销。沿用 `POST /api/open-manifest`，JSON 只含 `source_ref`、`locale`。路径型 `/api/open` 和[首次存储设置](operations.md#启动偏好和本机操作)不变。检索、批量、导出、任务及重跑须支持引用范围，不得将引用填入 `client`。

浏览器通过同源注入的 `Backend` 接收对象。可将文件字节转移给 Worker，不上传到站点。只为可信 CDN 配置站点连接权限。两端分别管理 GAME 与 LCU 的只读索引，解析 WAD 时使用同一会话中的文件区间源。

## 请求与缓存

每个 ID 首次冷检测通常读取一次 RMAN，使用文件时省去该侧 RMAN GET。检测仅核实身份、版本和配音，不逐文件探测。准备或打开时按所需语言定位 game-data WAD 目录和 `champion-summary.json`，与 GAME 可用对象核对。准备基础名单和可用头像后，等用户选择对象再取 `champions/{id}.json`、原画、媒体与关系。工作台只消费业务结果。

按角色、内容和分片来源隔离缓存。合并同一 Bundle 的连续区间和并发重复读取，按字节限额。区间响应须为 206，校验长度、可见的范围头与分片内容。遇到整包 200 停止读取。确认打开时复用检测结果，命中缓存时不重复请求相同区间。

浏览器提供方可在站点内有界缓存默认地址的纯 ID 清单和已验证头像。区分角色、清单身份、资料版本和实际资源，校验内容与有效期。单个损坏或过期项独立重新获取。文件输入、自定义地址及未授权资料不得借此绕过检测或授权。拒绝存储、配额耗尽时继续用会话内存。命中缓存不增加传输字节，重试按实际接收计入[读取反馈](reading.md)。

## 下游选包

打包先读发行清单，再下载选中的包。比较 API 主版本、最低次版本和资源格式，另外检查 WASM 的 `min_workbench`。自动选择最高兼容的工作台，再取能与它配对的最高后端。明确锁定的版本不兼容、清单损坏、提交或附件摘要异常都应失败并保留现有安装。启动握手再次校验。

| 工作台声明 | API 1.0 后端 | API 1.1 后端 | API 1.2 后端 |
| --- | --- | --- | --- |
| `major=1, min_minor=0`，CDN 可选 | 目录正常，按能力启用 CDN | 按能力启用单 GAME | 声明 `pairs` 时可配对，否则沿用单 GAME |
| `major=1, min_minor=1` | 自动选上一个仍支持 1.0 的工作台 | 可选本版 | 可选本版 |
| 破坏性变更，`major=2` | 跳过 | 跳过 | 跳过 |

同一主版本内保持向后兼容。强制新增依赖时提高最低次版本。改变原有字段含义、删除必需操作或改变旧调用行为时另立主版本和对应契约入口，先更新安装器与站点装配器。单独提高 Web 版本不改变 API 下限。
