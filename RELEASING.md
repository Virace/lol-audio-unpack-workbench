# 交付 LAU 工作台

工作台的 Web 版本由 [package.json](package.json) 管理。[兼容声明](contract/v1/compatibility.json) 指定业务 API 主版本、最低次版本和业务资源格式。LAU Server 有自己的版本和发版节奏。更新工作台不会触发 LAU 构建，已安装的 LAU 仍使用随包提供的页面。

首次交付基线为 Web 1.0.0、API 1.0、资源格式 1。应用版本、业务协议和资源修订分别判断。

向接入方提供同一构建的发行清单和 `-contract.zip`。从包内 [contract/v1/README.md](contract/v1/README.md#后端接入与兼容性) 查看握手要求、接口类型、兼容范围和通用示例。LAU 本机安装另需 `-static.zip`。

下游按发行清单筛选兼容包。Web 1.5.0-pre.1 要求 API 1.3 或更高的 1.x 次版本，旧版 LAU 继续使用随包页面。[在线工作台](#在线工作台)要求随站交付的 WASM 支持双清单输入和资源格式 1，候选列表允许为空。固定标签或手动安装不自动改选，损坏的附件或清单仍须中止。详见[兼容矩阵和 CDN 约定](contract/v1/riot-cdn.md#下游选包)。

## 协议变更与定版

1. 本仓维护 `contract/v1/`。内部迭代用任务修订、提交和实际接入包摘要交接。未提交构建注明可识别的制品和摘要。列出能力、字段、默认行为、失败语义及样本的变化。版本相同仍核对差异，摘要变化先看内容，不按摘要判断运行时兼容。
2. 分别核对 LAU 的静态包、安装选择、HTTP 请求和目录任务，Web 的类型快照、`min_workbench`、握手与实际调用。记录各端已接入、无需改变或待验证。站点必备的能力单独验收。
3. 可被旧端安全忽略的扩展按能力协商。内部同步替换且无独立消费者时，不逐次递增公开 API。若不同构建必须共存且无法安全协商，隔离候选或约定可执行的版本边界，不得让不兼容构建共用同一兼容声明。
4. 获准准备发行时，对照上一公开契约的净变化确定版本及最低要求。说明受影响的实际构建与原因，按[主版本与兼容范围](contract/v1/README.md#最小实现与版本)处理必填项、删除和改义。提交、标签或草稿不证明已有外部消费者。分别核实公开预览、独立附件、随包页面、部署与实际使用的试包。

## 本地交接

在工作台仓库根目录使用 Node.js 24 和 `package.json` 指定的 aube 版本。以下步骤只在本地产生文件。

```sh
aube install --frozen-lockfile
aube run check
aube run package
```

`aube run package` 会重新构建 `dist/`，再运行 [打包器](tools/package.mjs)。使用 `aube run watch` 时，等本轮构建完成后也可以在另一终端直接运行 `aube run package:dist`，复用当前 `dist/`。保留旧版本以备回退时，将同一版本的三个文件一起留存。再次构建相同版本会更新本地同名文件。

随包页面使用 LAU 本机后端候选。本地站点预览和部署都使用随站点交付的 WASM 候选。网站根目录的 `/versions.json` 记录装配版本，与游戏清单无关。

以 Web 1.5.0-pre.1 为例，三个文件都在 `release/` 下。

| 文件 | 用途 |
| --- | --- |
| `lol-audio-unpack-workbench-1.5.0-pre.1-static.zip` | 供 LAU 开发环境和 V4 便携包使用。扁平页面在 `dist/`，项目许可、依赖版本与许可正文在 `licenses/` |
| `lol-audio-unpack-workbench-1.5.0-pre.1-contract.zip` | 含同一份页面和许可，另带 `contract/v1/` 的类型、操作说明和接入示例。先读 [接入指南](contract/v1/README.md)，按说明导入 `dist/workbench.js` 的 `mountWorkbench` |
| `lol-audio-unpack-workbench-1.5.0-pre.1-manifest.json` | 两份 ZIP 的名称、大小、SHA-256 和逐文件清单，另记版本、源码来源、兼容范围和入口 |

将同次构建的清单与静态包放在一起。接入[统一便携包更新](contract/v1/lau-update.md#线路和包)时，核对清单中的两包摘要。已发行的 Web 1.4.0 会拒绝新文件名。请使用本预览版的配套附件。先确认 [LAU 主仓](https://github.com/Virace/lol-audio-unpack)的本地源码包含 `tools/workbench.py`，并支持清单指定的 API 和资源格式。早期 V4 版本自带页面，无法直接安装独立工作台。以下命令在支持独立安装的 LAU 源码根目录执行。先停止本机服务，再将示例路径替换为实际清单路径。

```sh
uv run --locked python -B tools/workbench.py install /path/to/release/lol-audio-unpack-workbench-1.5.0-pre.1-manifest.json
uv run --locked python -B tools/workbench.py verify
uv run --locked lau-web
```

刷新页面，核对工作台显示的 Server 与 Web 版本。需要回退时停止服务，运行 `uv run --locked python -B tools/workbench.py rollback` 切回上一个通过校验的兼容包，再启动服务。接入其他后端时，实际检索词、技能词、标签和错误说明由该后端按会话提供。前端构建不读取 Python 仓库或游戏文件。

## 清单与复核

- `schema: 1` 的 `web` 必须与页面 `data-web` 和 `package.json` 的 `version` 相同。Web 版本使用三段数字，可带 `-pre.1` 这样的预发布标识。依赖变更时同步更新 `aube-lock.yaml`。打包器从锁定的生产依赖树收集许可，并核对安装版本。
- `repository` 标明来源仓库，`commit` 是干净工作树的 Git 提交号。尚无提交、有本地修改或没有 Git 元数据时，此值为 `null`，仅供本地交接。公开附件应来自本仓的[正式发布渠道](https://github.com/Virace/lol-audio-unpack-workbench/releases)。摘要用于核实内容，下载前仍须核对来源。
- `api.major` 必须相同，Server 的次版本不得低于 `api.min_minor`。`resource_format` 必须相同。前端包不固定某次会话的业务词表修订号。
- `entry` 是默认同源页面，`module` 是公开装配模块，`license` 是项目许可。`types` 只在接入包中提供，TypeScript 宿主可直接从 `dist/workbench.js` 导入，保留旁边的 `workbench.d.ts` 和同级目录下的 `contract/v1/`。`static` 和 `contract` 都有 `name`、`size`、`sha256` 和 `files`。各文件项以 `path` 标识 ZIP 内的相对路径，大小以字节计，摘要按实际文件字节计算。
- 现有 LAU 安装器接收最多 2 MiB 的清单，静态包最多 2048 个文件、压缩后 32 MiB、解压后 64 MiB。[ZIP 写入器](tools/zip.mjs) 按固定顺序和日期写入普通文件，采用 [ZIP 格式](https://pkware.cachefly.net/webdocs/casestudies/APPNOTE.TXT) 的 DEFLATE 压缩。复查重复构建的摘要时应固定输入文件字节和 Node.js 版本。
- 复核包内只有交付需要的文件。用真实 LAU 检查离线检索、试听和保存，再用[基础示例](contract/v1/examples/)验证接入包可独立使用。任何一项不符都应保留旧配套包，查清差异后再切换。

## 公开版本

[工作流](.github/workflows/release.yml) 对主分支、拉取请求和手动运行只检查、制包并留存构建附件。在本仓推送与源码版本一致的标签（例如 `v1.0.0`）会核对标签、提交和包摘要并创建 GitHub Release 草稿。带预发布标识的标签会标记为预发布。重跑时先逐字节核对已有同名附件，只给草稿补齐缺项。若同名内容有变化，停止并核实版本。

获得发布授权后，核对三份附件和接入说明，再公开草稿。只有公开版本可供 LAU 自动选取。首次自动选包前，工作台需要至少一个已公开且兼容的版本。无需向 LAU 或其他仓库写入，也不需要在页面中放置发行凭据。

## 在线工作台

本地装配与部署均要求 WASM 提供 API 1.3 或更高的 1.x 次版本。核对[下载进度与部分交付](contract/v1/delivery.md)时，查看实际进度、收到的文件和失败明细。

[测试站](.github/workflows/site-preview.yml)从本仓和 [LAU Web](https://github.com/Virace/lol-audio-unpack-web) 的 `main` 推送构建装配。[主站](https://lauw.oogoo.top/)只[选用验过的成品或恢复历史](.github/workflows/deploy-site.yml)。公开发行、标签、PR 和手动制包均不触发换站。[宿主页](site/start.js) 在同一来源加载 `mountWorkbench`、`createBackend` 和后端配套资源。启动时不探测本机服务，未授权时不读游戏目录。这里不更新 LAU 本体或文档站。

### 本地装配

在本仓按前文安装依赖。工作台清单旁放同版 `-static.zip` 和 `-contract.zip`，Web 清单旁放同版 `-backend.zip` 与 `lau-resources-v1.json`。用独立目录保留现有包。将第二份清单替换为实收路径。

~~~sh
aube run package --out-dir .temp/site-review
aube run site .temp/site-review/lol-audio-unpack-workbench-1.5.0-pre.1-manifest.json /path/to/lol-audio-unpack-web-0.0.1-pre.2-manifest.json --out-dir .temp/site-review --serve
~~~

[装配器](tools/site.mjs)默认写入 `release/site-<id>/`。`--out-dir` 可改用其他本地输出目录。加 `--serve` 后只监听 `127.0.0.1`，默认由系统分配端口，可另加 `--port 43120`。终端打印地址、组合 ID 和 PID，按 Ctrl+C 停止。重启已核验的组合用 `node tools/site-preview.mjs .temp/site-review/site-<id> 43120`。端口占用时选另一端口。预览只提供启动时读入的公开文件，重新装配不会改变运行中的快照。

[附件核验](tools/site-assets.mjs)比较两份工作台 ZIP 的页面和许可，核对 Web 清单、包内各项、模块引用、WASM、资源内容和修订。在独立 Node 进程中调用包内入口握手，核对 API、资源、`riotCdn.pairs`、选源及浏览器下载能力。声明 ZIP 时还需导出预览。`pairs` 可为空数组，此时直接显示手填和文件输入。接入文档和类型不随站点发布。构建目录的 `dependencies.json` 来自 Web 发行清单，许可见 `backend/dist/NOTICE.txt` 与 `workbench/licenses/THIRD-PARTY.txt`。

本机 `gh` 能读两仓 Actions 时，可指定两次 `main` 推送的完整提交，在本地复用构建。装配采用当前检出的宿主。以下命令均不换站，旧的 Web 构建若只包含 ZIP 与清单会被拒绝，核验旧版可改用前述本地三件套。

~~~sh
node tools/site.mjs pair <工作台提交> <Web提交> --out-dir .temp/site-review --serve
~~~

### 站点功能核对

启用[按需选版](contract/v1/riot-cdn.md#按需选版)时，进入新增清单表单才调用 WASM 的 `manifestVersions(ctx)`，恢复历史时不读表。用同源代理将 `/audio-data/v1/versions.json` 转给版本服务可核对候选顺序和双 ID。默认预览未接入版本服务。无可用候选、读取失败或响应无效时，表单直接显示手填和文件输入，不提示列表错误。使用旧工作台或后端未声明该能力时，对照握手中的 `riotCdn.pairs` 核对候选。

用 WASM 0.0.1-pre.2 从空会话选择 16.24 和 10.11，核实双 ID、配音、名单与检索。对照手填、文件和错误 LCU，失败后可继续使用原来源。用厄加特原皮 `en_US` 的 `id:4516205` 验证实际试听和下载。检查根清单、静态资源缓存和 WASM 加载。分片请求要核实实际字节，单看 206 不足以判断内容完整。

排查性能时，在同一设备和输入下区分网络等待、首次加载、检索和首次播放，按实际问题记录耗时或内存。手机操作和实听在对应设备上确认。

### 测试站与主站

[接收器](tools/site-actions.mjs)只接受以下来源。工作台自己的 `workbench` 运行来自 `main` 推送且成功完成时，由 `workflow_run` 触发。Web 经同样的构建条件向本仓 `site-preview.yml@main` 发送 `workflow_dispatch`。重试通知也可以在 Actions 中手动填入同一运行的三个字符串。

| 输入 | 核对内容 |
| --- | --- |
| `web_sha` | Web 当前 `main` 的完整 40 位提交 |
| `web_run_id` | Web 的 `release.yml` 在该提交上的推送运行编号 |
| `web_artifact_id` | 该运行上传的唯一有效 `web-release` 编号 |

工作台读取两个仓库当前提交、推送运行及附件元数据。核对两份 Actions 归档的来源、大小与 SHA-256，再检查组件清单和内容。工作台要求 `workbench-release` 中的静态包、接入包与清单。Web 要求 `web-release` 中的后端包、清单和实配资源。未成功、附件过期、配对不符或握手失败时保留原站，等对应推送成功再装配。不能用其他成功版本填补缺侧。

`/versions.json` 的 `id` 绑定两端提交、清单与包摘要、宿主、入口、缓存规则、资源和文件清单。新版同号迭代按实际内容与提交区分。公开发行的同名附件仍须逐字节相同。`build` 只标识版本目录，宿主提交变化时可能仍复用原目录。

首页随包记录构建号、组合 ID 和两端来源。组合 ID 按回填前的 `data-site="SITE_ID"` 计算，回读时先核对回填值再还原占位。旧包仍按原始首页校验。只有已核实的主线推送或发行标签才标注分支或标签。本地清单不推断分支。

每个环境独立排队。已有工作台的站点先上传两个未分配流量的版本。准备版保留原入口、清单、历史和原有目录，另带新资源。准备版接流后核对旧入口和两套资源，等待 60 秒再核一遍，才切到新入口。两次切流前都重读现站和 Worker 部署，测试站还复核两端最新提交、运行尝试与产物。相同成品仅复核。尚无工作台清单的初始准备页直接首次部署。

成功资源仍由静态服务长期缓存。未命中时由 [Worker](tools/site-missing.mjs) 返回不存储的 404 和响应版本。日志中的「缺件探测」主动请求随机不存在的文件，须返回本次 Worker 的 404。切流后每隔 5 秒观察一次，最多 13 次，连续两次探针和根清单都对应目标版本才开始完整核验。真实资源失败另记地址、UTC、状态、长度、摘要和缓存头。按 [Cloudflare 的版本传播说明](https://developers.cloudflare.com/workers/versions-and-deployments/version-skew/)，等待和单点复核不能证明所有节点同步。旧配置已经缓存的错误可能持续到地址变化。

测试站切换后核对入口、清单、缓存、全部组件和站点归档。只有成功运行的 `lauw-site-<尝试次数>` 中的 `lauw-site.zip` 可供主站选用。记录运行编号、组合 ID 和运行摘要中**内层 ZIP** 的 SHA-256。通知受理不代表已切站。

在 [deploy-site](.github/workflows/deploy-site.yml) 手动选择 `main`。切换前读取[当前组合](https://lauw.oogoo.top/versions.json)的 `id`，避免排队期间覆盖其他部署。主站切换由维护者发起，重试需重新指定当前组合。旧 `sync` 和按标签部署入口已停用。

| 操作 | 输入和结果 |
| --- | --- |
| `verify-preview`、`verify` | 分别只读测试站、主站的 Worker 部署和域名，不证明写入权限 |
| `promote` | `current_id`、成功的 `preview_run` 和 `site_sha256`。从该运行取回并核对整包，原样使用入口、宿主、组件、资源和根清单 |
| `restore` | 填写 `current_id`，将主站 `/site-history.json` 中选定的 `sha256` 填入 `site_sha256`，留空 `preview_run`。直接恢复该组已部署文件 |

[站点归档](tools/site-history.mjs)只含已公开的站点文件。每个环境保留当前及此前两个不同的资源目录，供已打开的页面加载延迟模块。测试站保留对应归档，主站随每次部署保留全部已部署 ZIP，独立于临时 Actions 附件。每个归档占用一个静态文件，随主站版本数增长。原件缺失、损坏或超过 Workers 单文件 25 MiB 限制时停止。首次迁移核对旧站及原部署的两份固定附件，之后从主站自己的 `/archives/<sha256>.zip` 取回，不重新选包。

如核验失败，仅在本次部署仍接管流量时撤回并核对原组合，运行标为失败。准备阶段撤回原 Worker，切入口后撤到已验的准备版，旧入口恢复且刚打开的新页仍能加载资源。运行中断后先查部署记录、入口和归档。停在准备版时仍以原组合为准，重新按当前配对执行。其他部署已接手或无法读取状态时不要覆盖。常规人工回退用 `restore`，连同新页面所需的历史文件一起保留。

### 接通双站

- `preview` 与 `production` 各自限制为本仓 `main`。各配置环境变量 `CLOUDFLARE_ACCOUNT_ID` 和独立的环境密钥 `SITE_WORKER_TOKEN`，分别只允许编辑预先建好的 `lauw-preview` 和 `lauw`。测试站另设 `PREVIEW_ORIGIN`，填独立的 HTTPS 子域名（如 `https://lauw-preview.oogoo.top`，不带尾斜杠），以及只读 Web 仓库 Contents 与 Actions 的 `WEB_ACTIONS_TOKEN`。环境密钥不放入仓库或产物。
- 在 Cloudflare 单独核对两个自定义域名、各自 Worker 和同源 `/audio-data/v1/versions.json` 数据路由。首次测试站可先提供能访问的准备页，站点清单和历史目录均返回 404。[Wrangler](wrangler.jsonc) 不负责创建域名或数据路由。
- 迁移前暂停发布，核对两仓旧通知及部署队列，清空未结束的同步。撤销旧流程的生产令牌并移除原 `CLOUDFLARE_API_TOKEN` 环境密钥，避免重跑旧工作流仍能写主站。先更新工作台入口，再启用 Web 的 `preview` 通知权限。分别只读验证两端授权，随后核验真实推送、测试站、主站显式选版与恢复。推送、配置、部署和回滚均按获准方案执行。

## Handoff in English

Identify development builds by revision, commit and artifact digest. Compare the actual contract changes even when version numbers match. Verify both backends against the operations they use. Negotiate optional features explicitly. Isolate incompatible candidates and assess version requirements against the last public contract before release.

Both local and production builds require WASM API 1.3 or a later 1.x release. Verify [download progress and partial delivery](contract/v1/delivery.md#provider-checklist) against the files received and the failure report.

For the website, keep both the static and contract ZIPs beside the workbench manifest. Keep the backend ZIP and resource JSON beside the Web manifest. Run `aube run site <workbench-manifest> <backend-manifest> --serve`. Open the printed loopback URL and stop with Ctrl+C. Restart with `node tools/site-preview.mjs <site-directory> [port]`. The site requires a WASM backend declaring `riotCdn.pairs`, resource format 1, source selection, and browser downloads. A backend advertising ZIP delivery must also provide export previews.

With on-demand versions enabled, opening the form to add a manifest calls the WASM backend's `manifestVersions(ctx)`. Restoring a saved source skips this request. Proxy `/audio-data/v1/versions.json` to the version service to check updates locally. An empty list, failed request or invalid response opens manual input without a list error. Older combinations use the handshake list directly. The root `/versions.json` identifies the deployment.

The [preview workflow](.github/workflows/site-preview.yml) pairs successful main push builds from both repositories. Web sends only `web_sha`, `web_run_id` and `web_artifact_id`. The receiver verifies both current heads, artifacts, API capabilities and resources. Publishing a component release has no effect on either site.

Use [deploy-site](.github/workflows/deploy-site.yml) on main for read-only `verify-preview` or `verify`. To promote, specify the current production `current_id`, a successful `preview_run` and the SHA-256 of its inner `lauw-site.zip` as `site_sha256`. To restore, omit the run number and select a SHA-256 from production `/site-history.json`. Each environment keeps its own previous two asset directories. Production also retains the original deployed archives. Configure separate main-only environments and Worker credentials before enabling these workflows.

Use Node.js 24 and the aube version pinned in `package.json` in this repository. Run `aube install --frozen-lockfile`, `aube run check`, then `aube run package`. The three files under `release/` share a versioned prefix. Keep the manifest and static ZIP together for local LAU installation. The contract ZIP also carries the public entry point, declarations and [integration guide](contract/v1/README.md). The backend provides the current search and message resources. Local installation requires an LAU checkout with `tools/workbench.py` and a compatible API. Earlier full bundles use their own embedded page.

Check the source, ZIP sizes and SHA-256 values against the manifest. The API major and resource format must match, and the server must support at least the specified API minor. A null commit identifies a local build without a verified clean checkout. Preserve older matching sets before rebuilding the same version.

The first baseline is Web 1.0.0, API 1.0 and resource format 1. Keep the current versions unchanged for routine development. Identify builds by commit and digest. Set a new version when preparing a release. A version tag pushed to this repository prepares a draft release. Review all three assets before publishing with authorization. Reruns compare existing attachments and can supply missing files only to a draft. Published frontend releases leave LAU builds and existing installations unchanged.
