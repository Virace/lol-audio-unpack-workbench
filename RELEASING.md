# 交付 LAU 工作台

工作台的 Web 版本由 [package.json](package.json) 管理。[兼容声明](contract/v1/compatibility.json) 指定业务 API 主版本、最低次版本和业务资源格式。LAU Server 有自己的版本和发版节奏。更新工作台不会触发 LAU 构建，已安装的完整版仍使用随包提供的页面。

首次交付基线为 Web 1.0.0、API 1.0、资源格式 1。日常提交和本地打包沿用当前版本，使用提交号和摘要区分构建。仅在准备正式发行时确定新版本。Web 和 API 分开评估，新增可选能力通过握手声明。

向接入方提供同一构建的发行清单和 `-contract.zip`。从包内 [contract/v1/README.md](contract/v1/README.md#后端接入与兼容性) 查看握手要求、接口类型、兼容范围和通用示例。LAU 本机安装另需 `-static.zip`。

下游按发行清单筛选兼容包。若新版最低要求 API 1.1，仍提供 1.0 的 LAU 或 WASM 应自动匹配支持 1.0 的最高 Web 版本。当前站点装配器只接受主版本 1、资源格式 1，自动选包跳过同一清单格式中的其他主版本和资源格式。固定标签或手动安装不自动改选，损坏的附件或清单仍须中止。详见[兼容矩阵和 CDN 约定](contract/v1/riot-cdn.md#下游选包)。

## 本地交接

在工作台仓库根目录使用 Node.js 24 和 `package.json` 指定的 aube 版本。以下步骤只在本地产生文件。

```sh
aube install --frozen-lockfile
aube run check
aube run package
```

`aube run package` 会重新构建 `dist/`，再运行 [打包器](tools/package.mjs)。使用 `aube run watch` 时，等本轮构建完成后也可以在另一终端直接运行 `aube run package:dist`，复用当前 `dist/`。保留旧版本以备回退时，将同一版本的三个文件一起留存。再次构建相同版本会更新本地同名文件。

以 Web 1.1.0 为例，三个文件都在 `release/` 下。

| 文件 | 用途 |
| --- | --- |
| `lol-audio-unpack-workbench-1.1.0-static.zip` | 供 LAU 开发环境和 full 便携包使用。扁平页面在 `dist/`，项目许可、依赖版本与许可正文在 `licenses/` |
| `lol-audio-unpack-workbench-1.1.0-contract.zip` | 含同一份页面和许可，另带 `contract/v1/` 的类型、操作说明和接入示例。先读 [接入指南](contract/v1/README.md)，按说明导入 `dist/workbench.js` 的 `mountWorkbench` |
| `lol-audio-unpack-workbench-1.1.0-manifest.json` | 两份 ZIP 的名称、大小、SHA-256 和逐文件清单，另记版本、源码来源、兼容范围和入口 |

将同次构建的清单与静态包放在一起。先确认 [LAU 主仓](https://github.com/Virace/lol-audio-unpack)的本地源码包含 `tools/workbench.py`，并支持清单指定的 API 和资源格式。早期 V4 版本自带页面，无法直接安装独立工作台。以下命令在支持独立安装的 LAU 源码根目录执行。先停止本机服务，再将示例路径替换为实际清单路径。

```sh
uv run --locked python -B tools/workbench.py install /path/to/release/lol-audio-unpack-workbench-1.1.0-manifest.json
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

获得发布授权后，由维护者核对三份附件和接入说明，再公开草稿。只有公开版本可供 LAU 自动选取。首次自动选包前，工作台需要至少一个已公开且兼容的版本。无需向 LAU 或其他仓库写入，也不需要在页面中放置发行凭据。

## 在线工作台

本仓的 [deploy-site](.github/workflows/deploy-site.yml) 从本仓和 [LAU Web](https://github.com/Virace/lol-audio-unpack-web) 的公开发行附件组装 [lauw.oogoo.top](https://lauw.oogoo.top/)。[宿主页](site/start.js) 在同一来源加载 `mountWorkbench`、`createBackend` 和后端配套资源。启动时不探测本机服务，未授权时不读游戏目录。这里不更新 LAU 本体或文档站。

### 本地装配

工作台清单旁放同版 `-contract.zip`。浏览器后端清单旁放同版 `-backend.zip` 与 `lau-resources-v1.json`。在本仓装好依赖后执行以下命令，按实际位置替换路径。

~~~sh
aube run site release/lol-audio-unpack-workbench-1.1.0-manifest.json /path/to/lol-audio-unpack-web-0.0.1-pre.1-manifest.json
~~~

终端打印 `release/site-<摘要>/`。用本机静态服务从该目录根路径打开，或运行 `wrangler dev --local --assets <该目录>`。核对 Server 与 Web 版本、同源框架、目录选择与撤权、真实检索、试听出声、单件和 ZIP 下载。站点清单 `versions.json` 保存两仓版本、来源提交、附件摘要、API、资源修订及文件列表。构建目录中的 `dependencies.json` 来自同版后端发行清单，供关于弹窗列出依赖。完整声明见同一目录的 `backend/dist/NOTICE.txt` 和 `workbench/licenses/THIRD-PARTY.txt`。工作台接入文档不随站点发布。

### 发布、验证和回退

- 从两个仓库任一方将发行草稿公开时，`release.published` 通知工作台在 `main` 重新选包。普通提交、创建标签或保存草稿不会部署。先于工作流创建的标签可能没有通知入口，首次配齐附件后可手动运行 `sync`。若用自动化公开草稿，GitHub 默认令牌发出的发布事件可能不会触发下游任务，需显式调度。
- 默认 `preview` 同时接收公开正式版及预发布版。将本仓 Actions 仓库变量 `SITE_CHANNEL` 设为 `stable` 后排除预发布标记和预发布版本号。选取版本号最高且有兼容后端的工作台，再选能搭配它的最高后端版本。后端须满足最低 API 次版本，双方 API 主版本、资源格式须一致，工作台须满足后端指定的最低版本。无匹配、附件缺失、提交或摘要不一致均中止。
- 在 Actions 选择 **deploy-site**，分支选 `main`。默认 `verify` 只读取 Worker 部署记录并访问域名。`build` 只生成 `lauw-site` 站点附件，可同时指定两个完整标签。`sync` 自动选包并发布。`deploy` 必须同时指定两个公开标签，使用当前宿主重新装配。两种发布串行执行，相同组合跳过重复上传。
- `production` 环境变量 `CLOUDFLARE_ACCOUNT_ID` 和环境密钥 `CLOUDFLARE_API_TOKEN` 仅用于既有 Worker `lauw`。授权单个 Worker 的 Editor 即可。自定义域名由 Cloudflare 单独维护。[Wrangler 配置](wrangler.jsonc) 不修改域名。建议环境仅允许 `main`。
- 每次上线保留上版的延迟加载资源，入口和清单禁用缓存，按摘要分目录缓存模块。上线后核验域名、清单、入口与 WASM。若线上检查失败，立即检查 Worker 的部署记录，在 Cloudflare 控制台将 `lauw` 回退到上一个通过验收的版本，核对 `versions.json` 和实际操作。需要连同旧宿主一起恢复时使用 Worker 版本回退。

## Handoff in English

For the website, run `aube run site <workbench-manifest> <backend-manifest>` with the contract ZIP next to the first manifest and the backend ZIP and pinned resource JSON next to the second. Serve the printed directory over localhost. The [site workflow](.github/workflows/deploy-site.yml) runs on main. Both repositories can trigger a sync when a release is published. Preview mode includes prereleases. Set the repository variable `SITE_CHANNEL` to `stable` to exclude them. Use `verify` for read-only Cloudflare checks, `build` for an artifact, `sync` for automatic deployment, or `deploy` for two explicit tags. Restore the previous Worker version to roll back the entire site.

Use Node.js 24 and the aube version pinned in `package.json` in this repository. Run `aube install --frozen-lockfile`, `aube run check`, then `aube run package`. The three files under `release/` share a versioned prefix. Keep the manifest and static ZIP together for local LAU installation. The contract ZIP also carries the public entry point, declarations and [integration guide](contract/v1/README.md). The backend provides the current search and message resources. Local installation requires an LAU checkout with `tools/workbench.py` and a compatible API. Earlier full bundles use their own embedded page.

Check the source, ZIP sizes and SHA-256 values against the manifest. The API major and resource format must match, and the server must support at least the specified API minor. A null commit identifies a local build without a verified clean checkout. Preserve older matching sets before rebuilding the same version.

The first baseline is Web 1.0.0, API 1.0 and resource format 1. Keep these versions unchanged for routine development. Identify builds by commit and digest. Set a new version when preparing a release. A version tag pushed to this repository prepares a draft release. Review all three assets before publishing with authorization. Reruns compare existing attachments and can supply missing files only to a draft. Published frontend releases leave LAU builds and existing installations unchanged.
