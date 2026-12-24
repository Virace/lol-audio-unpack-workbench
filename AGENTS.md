# LAU 工作台

这是 [LoL Audio Unpack](https://github.com/Virace/lol-audio-unpack) V4 工作台的独立源码仓，沿用主仓 `8e52caa` 的三栏界面及[已确认的设计与交互](PROJECT_STANDARD.md)。先核对 Git 工作区，阅读 [README](README.md) 和 [v1 接入说明](contract/v1/README.md)。不要把本机安装、游戏目录或相邻源码当作前端构建条件。

- 用 `package.json` 中 `devEngines.packageManager` 固定的 aube 版本，在本仓根目录运行 `aube install --frozen-lockfile`、`aube run check`、`aube run build`。发版输入由 `aube run package` 产生，详见[交付说明](RELEASING.md)。日常改动、提交和本地打包不递增 Web 或 API 版本。仅在获准准备正式发行时确定版本，按兼容性单独评估 API。推送分支、打标签和公开发行分别按授权执行。
- `contract/v1` 维护可独立阅读的业务接口、类型和示例。后端选择只发生在启动时。新增操作同步注明来源和能力、授权、字段与错误、取消、作用范围及版本兼容性。无能力时一并核对菜单、键盘、轮询和持久化。协议变更时同轮更新[接入与兼容性说明](contract/v1/README.md#后端接入与兼容性)，说明提供方需要支持的行为与兼容范围。
- 中英文文案同时维护。界面语言与音频来源独立，切换时保留选择与播放。检索、技能、标签、业务错误来自当前后端提供的版本化资源，禁止拷贝主仓词表或跨仓导入。
- 可与本地关联仓联调，使用隔离配置和输出，按 README 校验版本、真实来源及完整成品。浏览器替身只验证接口，不能替代本机音频、真实系统权限或跨平台实测。不得提交游戏文件、用户路径、配置或凭据。
- 跨仓联调通过 `cross-repo` 查询关联的 GitHub Project。获授权后在项目内维护触发条件、表现、归属依据、预期、回归范围及验收结果。归属不确定时标为待核对。仓内只保留可复用的契约、接入说明和通用示例。具体根因和修法由接收仓结合现状判断，未明确要求时不代改其他仓库或准备补丁。
- 在线工作台按[网站交付约定](RELEASING.md#在线工作台)从两仓已公开附件组装，入口只注入同源浏览器后端。核对通知和认证使用 `verify`。生产凭据只在 `main` 的 `production` 环境使用，勿把本机静态包或相邻源码直接部署。
- 总计划与协议修订由 LAU 主仓资料区维护。本仓外部资料可用 `python "$HOME/.agents/scripts/resolve_project_document_root.py" --project (Get-Location).Path` 定位。
