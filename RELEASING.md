# 交付 LAU 工作台

工作台的 Web 版本由 [package.json](package.json) 管理。[兼容声明](contract/v1/compatibility.json) 指定业务 API 主版本、最低次版本和业务资源格式。LAU Server 有自己的版本和发版节奏。更新工作台不会触发 LAU 构建，已安装的完整版仍使用随包提供的页面。

首次交付基线为 Web 1.0.0、API 1.0、资源格式 1。应用版本、业务协议和资源修订分别判断。

向接入方提供同一构建的发行清单和 `-contract.zip`。从包内 [contract/v1/README.md](contract/v1/README.md#后端接入与兼容性) 查看握手要求、接口类型、兼容范围和通用示例。LAU 本机安装另需 `-static.zip`。

下游按发行清单筛选兼容包。Web 1.3.0 要求 API 1.3 或更高的 1.x 次版本，旧版 LAU 继续使用随包页面。[在线工作台](#在线工作台)要求随站交付的 WASM 支持双清单输入和资源格式 1，候选列表允许为空。固定标签或手动安装不自动改选，损坏的附件或清单仍须中止。详见[兼容矩阵和 CDN 约定](contract/v1/riot-cdn.md#下游选包)。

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

以 Web 1.3.0 为例，三个文件都在 `release/` 下。

| 文件 | 用途 |
| --- | --- |
| `lol-audio-unpack-workbench-1.3.0-static.zip` | 供 LAU 开发环境和 full 便携包使用。扁平页面在 `dist/`，项目许可、依赖版本与许可正文在 `licenses/` |
| `lol-audio-unpack-workbench-1.3.0-contract.zip` | 含同一份页面和许可，另带 `contract/v1/` 的类型、操作说明和接入示例。先读 [接入指南](contract/v1/README.md)，按说明导入 `dist/workbench.js` 的 `mountWorkbench` |
| `lol-audio-unpack-workbench-1.3.0-manifest.json` | 两份 ZIP 的名称、大小、SHA-256 和逐文件清单，另记版本、源码来源、兼容范围和入口 |

将同次构建的清单与静态包放在一起。先确认 [LAU 主仓](https://github.com/Virace/lol-audio-unpack)的本地源码包含 `tools/workbench.py`，并支持清单指定的 API 和资源格式。早期 V4 版本自带页面，无法直接安装独立工作台。以下命令在支持独立安装的 LAU 源码根目录执行。先停止本机服务，再将示例路径替换为实际清单路径。

```sh
uv run --locked python -B tools/workbench.py install /path/to/release/lol-audio-unpack-workbench-1.3.0-manifest.json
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

本仓的 [deploy-site](.github/workflows/deploy-site.yml) 从本仓和 [LAU Web](https://github.com/Virace/lol-audio-unpack-web) 的公开发行附件组装 [lauw.oogoo.top](https://lauw.oogoo.top/)。[宿主页](site/start.js) 在同一来源加载 `mountWorkbench`、`createBackend` 和后端配套资源。启动时不探测本机服务，未授权时不读游戏目录。这里不更新 LAU 本体或文档站。

### 本地装配

在本仓按前文安装依赖。工作台清单旁放同版 `-static.zip` 和 `-contract.zip`，Web 清单旁放同版 `-backend.zip` 与 `lau-resources-v1.json`。用独立目录保留现有包。将第二份清单替换为实收路径。

~~~sh
aube run package --out-dir .temp/site-review
aube run site .temp/site-review/lol-audio-unpack-workbench-1.3.0-manifest.json /path/to/lol-audio-unpack-web-0.0.1-pre.1-manifest.json --out-dir .temp/site-review --serve
~~~

[装配器](tools/site.mjs)默认写入 `release/site-<id>/`。`--out-dir` 可改用其他本地输出目录。加 `--serve` 后只监听 `127.0.0.1`，默认由系统分配端口，可另加 `--port 43120`。终端打印地址、组合 ID 和 PID，按 Ctrl+C 停止。重启已核验的组合用 `node tools/site-preview.mjs .temp/site-review/site-<id> 43120`。端口占用时选另一端口。预览只提供启动时读入的公开文件，重新装配不会改变运行中的快照。

[附件核验](tools/site-assets.mjs)比较两份工作台 ZIP 的页面和许可，核对 Web 清单、包内各项、模块引用、WASM、资源内容和修订。在独立 Node 进程中调用包内入口握手，核对 API、资源、`riotCdn.pairs`、选源及浏览器下载能力。声明 ZIP 时还需导出预览。`pairs` 可为空数组，此时直接显示手填和文件输入。接入文档和类型不随站点发布。构建目录的 `dependencies.json` 来自 Web 发行清单，许可见 `backend/dist/NOTICE.txt` 与 `workbench/licenses/THIRD-PARTY.txt`。

### 站点功能核对

启用[按需选版](contract/v1/riot-cdn.md#按需选版)时，进入新增清单表单才调用 WASM 的 `manifestVersions(ctx)`，恢复历史时不读表。用同源代理将 `/audio-data/v1/versions.json` 转给版本服务可核对候选顺序和双 ID。默认预览未接入版本服务。无可用候选、读取失败或响应无效时，表单直接显示手填和文件输入，不提示列表错误。使用旧工作台或后端未声明该能力时，对照握手中的 `riotCdn.pairs` 核对候选。

用 WASM 0.0.1-pre.1 从空会话选择 16.24 和 10.11，核实双 ID、配音、名单与检索。对照手填、文件和错误 LCU，失败后可继续使用原来源。用厄加特原皮 `en_US` 的 `id:4516205` 验证实际试听和下载。检查根清单、静态资源缓存和 WASM 加载。分片请求要核实实际字节，单看 206 不足以判断内容完整。

排查性能时，在同一设备和输入下区分网络等待、首次加载、检索和首次播放，按实际问题记录耗时或内存。手机操作和实听在对应设备上确认。

### 发布、验证和回退

- 从两个仓库任一方将发行草稿公开时，`release.published` 通知工作台在 `main` 重新选包。普通提交、创建标签或保存草稿不会部署。先于工作流创建的标签可能没有通知入口，首次配齐附件后可手动运行 `sync`。若用自动化公开草稿，GitHub 默认令牌发出的发布事件可能不会触发下游任务，需显式调度。
- 默认 `preview` 同时接收公开正式版及预发布版。将本仓 Actions 仓库变量 `SITE_CHANNEL` 设为 `stable` 后排除预发布标记和预发布版本号。选取版本号最高且有兼容后端的工作台，再选能搭配它的最高后端版本。同时核对站点的能力要求和双方声明的最低版本。无匹配、附件缺失、提交或摘要不一致均中止。
- 在 Actions 选择 **deploy-site**，分支选 `main`。默认 `verify` 只读取 Worker 部署记录并访问域名。`build` 只生成 `lauw-site` 站点附件，可同时指定两个完整标签。`sync` 自动选包并发布。`deploy` 必须同时指定两个公开标签，使用当前宿主重新装配。两种发布串行执行，相同组合跳过重复上传。
- `production` 环境变量 `CLOUDFLARE_ACCOUNT_ID` 和环境密钥 `CLOUDFLARE_API_TOKEN` 仅用于既有 Worker `lauw`。授权单个 Worker 的 Editor 即可。自定义域名由 Cloudflare 单独维护。[Wrangler 配置](wrangler.jsonc) 不修改域名。建议环境仅允许 `main`。
- 切换构建时保留上版延迟加载资源。上线后若核验失败，检查 Worker 部署记录，按已批准的回退方案恢复上一个通过验收的 Worker 版本，再核对根清单和实际操作。

## Handoff in English

Identify development builds by revision, commit and artifact digest. Compare the actual contract changes even when version numbers match. Verify both backends against the operations they use. Negotiate optional features explicitly. Isolate incompatible candidates and assess version requirements against the last public contract before release.

Both local and production builds require WASM API 1.3 or a later 1.x release. Verify [download progress and partial delivery](contract/v1/delivery.md#provider-checklist) against the files received and the failure report.

For the website, keep both the static and contract ZIPs beside the workbench manifest. Keep the backend ZIP and resource JSON beside the Web manifest. Run `aube run site <workbench-manifest> <backend-manifest> --serve`. Open the printed loopback URL and stop with Ctrl+C. Restart with `node tools/site-preview.mjs <site-directory> [port]`. The site requires a WASM backend declaring `riotCdn.pairs`, resource format 1, source selection, and browser downloads. A backend advertising ZIP delivery must also provide export previews.

With on-demand versions enabled, opening the form to add a manifest calls the WASM backend's `manifestVersions(ctx)`. Restoring a saved source skips this request. Proxy `/audio-data/v1/versions.json` to the version service to check updates locally. An empty list, failed request or invalid response opens manual input without a list error. Older combinations use the handshake list directly. The root `/versions.json` identifies the deployment.

The [site workflow](.github/workflows/deploy-site.yml) runs on main. Both repositories can trigger a sync when a release is published. Preview mode includes prereleases. Set the repository variable `SITE_CHANNEL` to `stable` to exclude them. Use `verify` for read-only Cloudflare checks, `build` for an artifact, `sync` for automatic deployment, or `deploy` for two explicit tags. Restore the previous Worker version to roll back the entire site.

Use Node.js 24 and the aube version pinned in `package.json` in this repository. Run `aube install --frozen-lockfile`, `aube run check`, then `aube run package`. The three files under `release/` share a versioned prefix. Keep the manifest and static ZIP together for local LAU installation. The contract ZIP also carries the public entry point, declarations and [integration guide](contract/v1/README.md). The backend provides the current search and message resources. Local installation requires an LAU checkout with `tools/workbench.py` and a compatible API. Earlier full bundles use their own embedded page.

Check the source, ZIP sizes and SHA-256 values against the manifest. The API major and resource format must match, and the server must support at least the specified API minor. A null commit identifies a local build without a verified clean checkout. Preserve older matching sets before rebuilding the same version.

The first baseline is Web 1.0.0, API 1.0 and resource format 1. Keep the current versions unchanged for routine development. Identify builds by commit and digest. Set a new version when preparing a release. A version tag pushed to this repository prepares a draft release. Review all three assets before publishing with authorization. Reruns compare existing attachments and can supply missing files only to a draft. Published frontend releases leave LAU builds and existing installations unchanged.
