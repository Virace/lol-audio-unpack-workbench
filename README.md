# LoL Audio Unpack Workbench

[English](README.en.md) · [接入指南](contract/v1/README.md) · [发行与本地交接](RELEASING.md) · [开发规范](PROJECT_STANDARD.md) · [界面实现](PROJECT_DESIGN.md)

这是 [LoL Audio Unpack](https://github.com/Virace/lol-audio-unpack) V4 的独立工作台。用左栏找英雄、地图或装备，在中栏按技能、事件或媒体 ID 缩小范围，再从右栏试听、查看来源和保存。界面支持简体中文和 English，可选清爽浅色、清爽深色或海克斯主题。

**1.0 基线**采用 Web 1.0.0、API 1.0 和资源格式 1。工作台需要兼容的 LAU 服务或同源宿主提供游戏资料和声音。静态包无法单独读取游戏目录。

音频检索和批量处理共用当前游戏的英雄与地图名单，媒体库按已保存的对象列出。切换界面语言时会按新语言筛选和排序，保留搜索词、勾选和音频语言。搜 `Wukong`、`the Monkey King`、`MonkeyKing` 或 `62` 都能找到孙悟空。中文界面还支持来源名称、称号、外号和拼音。

单款试听时，鼠标移到右栏原画上，两侧就会出现换肤箭头。触屏上箭头常显。点击箭头，或用 Tab 聚焦后按左右键，就能切换皮肤和声音列表。翻页优先浏览原皮和有独立音频的款式。首次选中声音时，播放器显示一排圆点，开始试听后展开为波形。滚动原始事件名、音频参数和来源时，封面、播放器和导出按钮留在原位。

要看共用音频的皮肤或一次选多款，打开皮肤选择器。支持[皮肤原画](contract/v1/operations.md#皮肤原画)的后端可在试听和批量处理时显示当前来源的皮肤图。点卡片或按左右键翻页，预览图上直接标出独立语音和音效。点“查看声音”或“只选此款”使用当前款式。多选时勾选右上角的方框后点“应用选择”。在“设置 → 工作台”可把默认的竖版加载图换成方形头像，或关闭“显示皮肤预览栏”进入大图幻灯片。

## 界面、配音、资料和导出

- **界面语言**由首次打开时的浏览器偏好决定。地球菜单只列简体中文和 English，确认后记住选择。游戏配音在顶部的客户端入口单独切换。选项仅列出本机已安装的配音，保留地区代码以区分不同地区的同一种语言。
- **游戏资料显示**默认跟随界面。点左栏搜索框旁的语言按钮，或在“设置 → 工作台”中改为跟随游戏配音。英雄、皮肤、技能、地图和装备一起切换。两套名称相同时隐藏快捷按钮。
- **默认导出名称**在“设置 → 存储与导出”中独立选择，初始跟随界面。单条和批量导出都可以临时修改，确认前查看实际路径或示例。动作标签跟随界面。手填文件名、配音地区码、旧文件和已提交任务保持原样。
- 例如用中文界面听日语、按日文找皮肤，仍可保存到 `ja_JP/亚索/西部牛仔 亚索/`。再次用日文导出可能多一份文件。

[游戏资料](contract/v1/operations.md#游戏资料与导出名称)只取自同一客户端或媒体库快照。缺少所需语言时会说明原因并保留来源名称，换回有资料的客户端会自动恢复偏好。旧后端没有此能力时沿用原有显示和导出规则。批量粘贴使用内部别名或编号，编号有歧义时写 `hero:11` 或 `map:11`。

**本机使用**　从 [LAU 发行页](https://github.com/Virace/lol-audio-unpack/releases)下载适用于当前系统的 V4 `full` 包，完整解压后运行 `lau-web`。完整包使用随包提供的页面，可能与本仓版本不同。要使用本仓的工作台，请按[本地交接步骤](RELEASING.md#本地交接)核对 LAU 是否支持独立安装。游戏目录只读，也可以直接打开已有的 V4 媒体库。

## 开发工作台

使用 Node.js 24 和 [package.json](package.json) 的 `devEngines.packageManager` 指定的 aube 版本。在仓库根目录运行以下命令。构建无需 Python、游戏文件或其他源码仓库。

mise 可读取 `.node-version` 选择 Node.js。[aube-workspace.yaml](aube-workspace.yaml) 将虚拟依赖目录留在 `node_modules/.aube/`，供 TypeScript 解析 React 类型和打包器核对许可证。依赖变更时同步提交 `aube-lock.yaml`。

~~~sh
aube install --frozen-lockfile
aube run check
aube run build
~~~

`aube run check` 检查页面、协议、示例和挂载入口的类型，并用 Prettier 检查脚本格式。`aube run build` 生成本仓 `dist/`。`aube run watch` 监听文件并重新构建。预览时按[本地交接步骤](RELEASING.md#本地交接)把成品装到 LAU，再打开 `lau-web` 打印的地址。检索词、技能词、标签和业务错误由后端随握手提供，更新数据无需复制 JSON 到本仓。

- **接入 LAU**　运行 `aube run package`，将 `release/` 中同版清单和静态包交给主仓的 `tools/workbench.py install`，重启 `lau-web`。改动后先完成新构建再换包，按[交接说明](RELEASING.md)核对 Server 和 Web 版本及回退。普通使用和打包 LAU 无需安装 Node.js。
- **接入其他实现**　解压 `-contract.zip`，由同源宿主导入 `dist/workbench.js` 中的 `mountWorkbench`。从[单文件音频示例](contract/v1/examples/basic.js)开始，参照[最小接口和授权流程](contract/v1/README.md)实现来源、检索、试听和交付。按需开启[其他操作](contract/v1/operations.md)。使用注入入口时，工作台不会主动连接本机服务。
- **验证实际操作**　用独立配置和输出打开同一版客户端，核对原事件、同号多来源、快速切条、离线取回和完整导出。用独立宿主关闭可选能力，检查菜单、键盘、自动保存和后台请求。权限模拟与系统弹窗分开记录。

## 来源与许可

初始文件来自 LAU 主仓 `v4-pre` 基线 `8e52caa` 的 `frontend/`。本仓保留 [AGPL-3.0-only](LICENSE)，依赖版本与许可随交付包提供。仓库和发行包不含游戏资源。
