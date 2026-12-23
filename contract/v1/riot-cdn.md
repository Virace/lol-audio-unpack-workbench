# Riot CDN 游戏来源

工作台通过可选的 `riotCdn` 能力检测并打开 GAME 清单。未声明该能力时，用户可以查看随包索引、填写地址或选择清单，但不能发起检测。工作台不读取文件内容，也不访问 CDN。接口类型见 [index.ts](index.ts)。

## 版本和能力

工作台版本、服务版本、业务 API 和资源格式各自独立。工作台最低要求 API 1.0、资源格式 1。API 1.1 增加了可选的清单操作，工作台只在 `describe().capabilities.riotCdn` 存在时启用。目录来源仍使用 `sources: ['game']`，保留原有的 `setup`、`chooseSource` 和授权方式。

```ts
riotCdn: {
  manifests: [
    { version: '16.24.8469498', manifest_id: '71598DE0893FA296' },
    { version: '16.24.8451217', manifest_id: '07080F7B5263FD9B' },
  ]
}
```

版本列表使用后端提供的顺序。ID 是 16 位大写十六进制字符串，保留前导零。ID 唯一，版本可重复。仅接收输入或文件时给空数组。声明能力却缺少 `inspectManifest` 或列表格式错误，握手失败。不要在握手期间查询远端、下载清单或申请目录权限。

随包索引来自 Riot 的 [EUW1](https://sieve.services.riotcdn.net/api/v1/products/lol/version-sets/EUW1) 和 [KR](https://sieve.services.riotcdn.net/api/v1/products/lol/version-sets/KR) 公开版本集。仅保留 `platform=windows`、`riot:artifact_type_id=lol-game-client` 的 GAME 记录，以 release.id 去重，从 `riot:artifact_version_id` 去掉 `+` 后的构建说明。它是候选快照，不承诺最新或一直可用。刷新时核对 RMAN 头及游戏元数据。网页版可在产出资源时生成小索引，由后端随握手返回。版本服务可能不允许网页跨域读取。

## 请求和状态

1. 用户选版本、输入 ID 或选择文件，填写可选的 Bundle 目录 URL。选择列表项和输入时不访问网络。点「检测版本」后调用一次 `inspectManifest(input, ctx)`。输入为 `{ manifest_id, bundle_url? }` 或 `{ file: Uint8Array, bundle_url? }`，二选一。手输 ID 修剪后转大写。文件只接受非空的 `.manifest`，当前上限 64 MiB。只在用户确认检测后读入。
2. 返回 `{ manifest_id, version, source_ref, locales, locale? }`。按 RMAN 头确认 ID，校验请求 ID 一致、属于 GAME，读取根目录 `content-metadata.json` 的 `version` 并去掉 `+` 后的说明。没有元数据时才允许按需读取游戏可执行文件版本。不能用文件名、RMAN 格式号或列表文案代替检测。返回可用的配音代码，至少一个，默认值必须在列表中。无需单独查询配音。
3. 检测产生会话内候选引用，保留当前来源。确认后调用一次 `open({kind:'cdn', source_ref, locale}, ctx)`，返回既有 [Opened](index.ts)。复用检测时打开的清单、缓存和在途请求。成功才切换和记录，按 `source_ref + source_stamp + locale` 约束后续检索、试听和交付。换配音沿用同一引用重新打开。选择新来源后不得沿用旧列表和媒体凭据。
4. 同 ID 沿用会话内已打开记录，列表或手输命中时省去检测。文件必须先识别其真实 ID。不同 ID 即使游戏版本相同也不自动覆盖，用户可选已有项或另存并切换。已打开的引用和版本检测结果只在当前挂载内有效。后端可回收未确认或空闲引用，已失效的引用返回 `expired`，工作台移除会话引用并允许重新检测。关闭挂载时释放全部资源。
5. 清单缺少 LCU 资料时，`metadata_locale` 为 `null`。工作台跳过大厅加载和批量大厅选项，保留 Common 原始事件。

### 最近使用的清单

声明 `riotCdn` 并启用本机 `setup` 或网页 `browserPreferences` 时，工作台以当前浏览器和来源（协议、主机、端口）为界，在 `localStorage` 的 `lau.manifests.v1` 中保存成功打开过的清单 ID。按最近使用顺序去重，只保存 16 位大写十六进制 ID。只检测、取消或打开失败都不新增历史。未启用持久化或无法访问站点存储时，记忆仅在当前挂载内有效。

重新打开页面后，选一条历史记录可填回 ID，用户确认检测后获取新的会话引用。自定义 Bundle 地址需重新填写。工作台不会在此记录中保存地址、文件、版本、路径、授权或 `source_ref`。忘记一条历史不会中断正在使用的来源。

### 数据分片

`bundle_url` 只控制数据分片目录。默认从 `https://lol.secure.dyn.riotcdn.net/channels/public/` 的 `releases/{ID}.manifest` 和 `bundles/{ID}.bundle` 读取。自定义地址须为无凭据、查询或片段的 HTTPS 目录。提供方必须独立校验受信任的来源、路径及重定向目标，不允许任意代理或内网探测。清单文件不携带访问远端的授权。即使选择了文件，检测游戏版本也可能联网读取分片。

## 两个提供方的分工

| 环节 | 本机 LAU | 浏览器 WASM |
| --- | --- | --- |
| 检测 | 同源 `POST /api/inspect-manifest`。ID 输入走 JSON，文件走有大小限制的 multipart/form-data，字段为 `file` 和可选 `bundle_url`。保持原来的来源、语言和请求头校验，单独处理上传大小 | 同源注入方法，文件字节可转移给 Worker，文件不上传至站点 |
| 打开 | 同源 `POST /api/open-manifest`，JSON 只含 `source_ref`、`locale`。路径型 `/api/open` 不变。空配置首次使用见[存储约定](operations.md#启动偏好和本机操作) | 复用 `open`，通过 `kind` 区分目录和 CDN |
| 随机读取 | 在会话中保留 RiotManifest 实例，文件区间源交给 WAD 读取器。本地路径、stat 和目录发现只用于本地来源 | 用 riotmanifest 的 `openFile`、`readAt` 和 `readMany` 实现相同的归档输入，适配 GAME 根路径。实际启用时只给可信 CDN 配置站点连接权限 |
| 可用范围 | 检查检索、配音、媒体、导出、任务与重跑是否接受引用范围。不能把引用填到 `client` 路径字段 | 只提供已能履行的能力。缺少 LCU 资料时使用已有名称回退，避免为检查版本下载另一份清单 |

取消沿用 `CallContext.signal`。修改输入、返回、关闭、卸载时丢弃迟到结果，取消不再有人等待的网络读取。检测或打开失败保持原来源，禁止自动添加或切换。无效 ID、非 GAME 或版本不可识别返回 `invalid`，引用过期用 `expired`，网络或区间读取不可用用 `unavailable`。错误沿用 `ErrorRecord`，包含可显示的错误或可本地化的错误码和可选请求号，不能回显凭据或本机路径。

## 请求与缓存

已知 ID 冷启动通常只需一次 RMAN GET 和版本文件覆盖的 Bundle 区间。用户提供清单文件时可省去 RMAN GET。检测时不额外做 HEAD、版本发现、语言查询或逐文件探测。

合并同一 Bundle 的连续区间和并发重复读取，按字节限制缓存。区间响应须为 206，并校验长度、可见的范围头与分片内容。服务器返回整包 200 时停止读取。确认打开时复用检测结果，缓存命中时不再请求相同区间。

## 下游选包

打包先读发行清单，再下载选中的包。比较 API 主版本、最低次版本和资源格式，另外检查 WASM 的 `min_workbench`。自动选择最高兼容的工作台，再取能与它配对的最高后端。明确锁定的版本不兼容、清单损坏、提交或附件摘要异常都应失败并保留现有安装。启动握手再次校验。

| 工作台声明 | API 1.0 后端 | API 1.1 后端 |
| --- | --- | --- |
| `major=1, min_minor=0`，CDN 可选 | 目录正常，按能力启用 CDN | 按能力启用 CDN |
| `major=1, min_minor=1` | 自动选上一个仍支持 1.0 的工作台 | 可选本版 |
| 破坏性变更，`major=2` | 跳过 | 跳过 |

同一主版本内保持向后兼容。强制新增依赖时提高最低次版本。改变原有字段含义、删除必需操作或改变旧调用行为时另立主版本和对应契约入口，先更新安装器与站点装配器。单独提高 Web 版本不改变 API 下限。
