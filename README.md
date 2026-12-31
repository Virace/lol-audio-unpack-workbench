# LoL Audio Unpack Workbench

[English](README.en.md) · [在线工作台](https://lauw.oogoo.top/) · [接入指南](contract/v1/README.md) · [发行与本地交接](RELEASING.md) · [开发规范](PROJECT_STANDARD.md) · [界面实现](PROJECT_DESIGN.md)

[LoL Audio Unpack](https://github.com/Virace/lol-audio-unpack) V4 的独立前端工作台。支持在浏览器（WASM）或本机桌面端（`lau-web`）中检索、试听、筛选并导出英雄联盟游戏音频。

![LoL Audio Unpack Workbench 界面预览：涵盖海克斯三栏工作台、清爽浅色英文界面、星轨来源页与移动端深色视图](docs/images/workbench-showcase.png)

## 快速使用

- **在线网页版（免安装）**：直接打开 [lauw.oogoo.top](https://lauw.oogoo.top/)。由 [LAU Web](https://github.com/Virace/lol-audio-unpack-web) 的同源 WASM 后端驱动，支持在浏览器中只读读取**本机游戏目录**（文件留在本地，不上传）或按版本加载 **Riot CDN** 在线清单（GAME 必填、LCU 选填）。
- **离线桌面版（完整功能）**　从 [LAU 发行页](https://github.com/Virace/lol-audio-unpack/releases) 下载对应系统的 V4 便携包，完整解压后运行 `lau-web`。可直接打开游戏目录、Riot CDN 或已有 V4 媒体库。命令行入口 `lau` 可独立运行。4.0.0-pre.1 请选择 `full` 包，后续版本每个平台只有一份便携包。如需在本地 LAU 中替换为本仓构建的工作台，见[本地交接](RELEASING.md#本地交接)。

支持 `lau web` 的本机版本搭配本页时，可用 `lau web --game ./game --locale zh_CN` 临时打开游戏，或用 `lau web --cdn 16.24` 检测指定版本。预选只在每个窗口首次打开时生效，切换来源后刷新也不会重新套用。`--output ./clips` 只指定初始导出目录，首次使用仍需确认媒体库位置。

## 主要特性

- **三栏检索与试听**：左栏按英雄、地图或装备定位（支持多语言正式名、称号、外号、拼音与 ID 检索）；中栏按技能、事件、声音类型或媒体 ID 筛选；右栏提供皮肤原画与快捷换肤、音频波形试听、流参数、原始事件及来源追踪。
- **独立语言与导出命名**：界面支持简体中文与 English，切换时保留当前搜索、勾选与试听；游戏资料显示语言与导出目录/文件命名语言可分别跟随界面或游戏配音，单次导出亦可临时覆盖。
- **三套外观与响应式适配**：内置**海克斯**、**清爽浅色**与**清爽深色**主题（清爽主题支持按当前头像/封面动态取色），并提供紧凑行高；移动端自动切换窄屏目录与可展开的底部迷你播放器。
- **灵活导出与打包**：支持导出 WEM 原件、转码 WAV 或双格式；支持按对象、类型或事件分目录及仅保留独有音频，确认前可预览输出路径与 ZIP 结构。

### 在线网页版与离线桌面版对比

| 能力 | 在线网页版（WASM） | 离线桌面版（LAU V4） |
| --- | --- | --- |
| 游戏来源 | 本机只读目录（桌面浏览器）/ Riot CDN | 本机只读目录 / Riot CDN / 已有媒体库 |
| 检索、原画与波形试听 | 支持（移动端默认使用 Riot CDN） | 支持 |
| 浏览器跨列表多选导出 | 支持，单次最多 **500** 个音频位置，自动打包 ZIP（支持进度与部分交付） | 支持直接下载与本机写入 |
| 收藏原件与离线媒体库 | 桌面浏览器仅显示说明，手机隐藏 | 支持收藏原件与离线试听 |
| 按英雄 / 地图批量导出 | 桌面浏览器仅显示说明，手机隐藏 | 支持后台任务、历史记录与失败重试 |
| 站点偏好与来源记忆 | 随浏览器站点存储保存，清除站点数据即移除 | 由本机配置文件持久化 |

本机工作台默认导出 WAV，原件同时保存在媒体库。需要带走原件时，选「原始文件」或「WAV + 原件」。批量处理还可选「仅保存到媒体库」，导出目录不会新增文件。

本机服务支持硬链接检查时，原件默认使用硬链接，已有设置优先。删除导出文件不影响库内原件，原地修改会同时改动原件。需要独立副本时可取消勾选。跨卷时可更改目录，或选择「关闭硬链接并继续」并将复制设为默认。WAV 始终独立保存。

## 版本与兼容

当前为 **Web 1.5.0-pre.1**，要求后端提供 **API 1.3** 或更高的 `1.x` 次版本，业务资源格式为 `1`。

网页版和测试版在左上角显示当前构建号。打开「关于」可核对已加载的站点修订、工作台、WASM 和 API 版本，查看来源提交或复制版本信息。旧标签页保留原版本。

- 旧版 LAU 继续使用其随包内置页面；工作台静态包无法脱离后端单独读取游戏目录。
- 各可选能力（Riot CDN 双清单、皮肤原画、资料译名、下载进度与部分交付等）均在启动握手时按能力声明独立启用，详见 [contract/v1/README.md](contract/v1/README.md)。

## 开发与接入

本仓构建仅需 **Node.js 24**（`mise` 可自动读取 `.node-version`）及 [package.json](package.json) 中 `devEngines.packageManager` 指定的 **aube** 版本，不依赖 Python、游戏文件或其他源码仓库。

```sh
aube install --frozen-lockfile
aube run check
aube run build
```

- `aube run check` 校验页面、协议、示例和挂载入口的 TypeScript 类型，检查脚本格式，并运行本机预选、更新渠道和站点交付的回归检查。
- `aube run build` / `aube run watch`：构建或监听输出至 `dist/`。
- 修改本机更新后，先构建，再运行 `aube run test:updates`。用专用 BSK 会话和同源模拟服务核对三平台提示、错件、换线和点击目标，不下载附件。构建工作流在制包后运行同一检查。
- 修改等待反馈、检索或下载后，先构建，再运行 `aube run test:waiting`。命令在 BSK 的 `default` 浏览器中新建专用会话，挂载当前 `dist/`，在本机控制后端回报，完成后关闭该会话。调试可传 `--session <会话 ID>` 复用专用前台空白页或等待检查页。加 `--trace <新文件>` 保存逐帧记录，加 `--fault replay` 验证重播会使检查失败。
- [构建工作流](.github/workflows/release.yml)制包后、上传前自动运行同一命令。隔离运行器通过 `WAITING_CHROME` 指定 Chrome 可执行文件名或路径，每组使用独立的空配置。默认检查包括慢检索、跨阶段、交接和并发下载。新增 `*.case.mjs` 会自动执行，必测操作在 [run.mjs](tests/waiting/run.mjs) 登记，缺失或未完成会失败。
- 用 `node tests/waiting/site.mjs --session <会话 ID> --site <站点 ZIP>` 在同样的专用会话中核对归档内两端成品。该命令访问真实 Riot CDN，用 16.24 双清单首进阿木木再切阿狸。默认在可提前进入时点击，加 `--full` 则等头像准备完成。可加 `--trace <新文件>`。
- 保留 [aube-workspace.yaml](aube-workspace.yaml)（用于 React 类型解析与许可证收集）；变更依赖时同步提交 `aube-lock.yaml`。检索词、技能词、标签和业务错误均由后端在握手时提供，无需向本仓复制词表 JSON。

### 下一步文档

- 用独立的 [语音历史模块](docs/audio-history.md)读取同源目录和两份快照，离线比较原件与归属。页面不会自动读取历史数据。
- 用 `aube run site <工作台清单> <Web 清单> --serve` 按部署方式预览[在线工作台](RELEASING.md#在线工作台)，版本由 WASM 提供。
- **打包并交接给本地 LAU**：运行 `aube run package` 生成 `release/` 下的清单与静态包，交给主仓 `tools/workbench.py install`，详见[本地交接](RELEASING.md#本地交接)。
- **接入自定义后端**：解压 `-contract.zip`，在同源宿主页面导入 `dist/workbench.js` 的 `mountWorkbench`；从[基础示例](contract/v1/examples/basic.js)和[接入指南](contract/v1/README.md)开始。
- **架构与交互细节**：界面基线与工程约束见 [PROJECT_STANDARD.md](PROJECT_STANDARD.md)，模块分工与交互细则见 [PROJECT_DESIGN.md](PROJECT_DESIGN.md)。

## 来源与许可

初始源码源自 LAU 主仓 `v4-pre` 基线 `8e52caa` 的 `frontend/`。本仓采用 [AGPL-3.0-only](LICENSE) 许可，依赖版本与第三方许可随发行包一并提供。本仓及所有发行包均不包含任何游戏资源。
