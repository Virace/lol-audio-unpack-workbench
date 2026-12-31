# 本机 LAU 本体更新

[类型](wire-update.ts) · [请求和状态示例](examples/lau-update.ts) · [同源请求与失败](operations.md#调用与失败)

仅由支持更新的安装包在 `capabilities.features` 中追加 `lauUpdate`。五个 `extensions` 方法须全部实现。旧服务、源码和 WASM 可省略，工作台不提供更新操作或轮询。当前本体版本取握手 `backend.version`。握手不联网，不依赖游戏来源。沿用 API 1.3、资源格式 1 和 CallContext。

## 请求

同源 POST 到 `/api/` 下的操作，Origin 匹配服务地址，发送 `X-Workbench: 1`、`Content-Type: application/json` 和 `X-LAU-Language: zh` 或 `en`。拒绝额外字段。除日志外均返回 200 和完整状态。

| 方法和操作 | 请求示例 | 行为 |
| --- | --- | --- |
| lauUpdateStatus · lau-update-status | `{}` | 只读本机缓存。页面就绪、恢复前台、打开关于或重连时读取。仅 checking 时在前台每秒串行查询一次。 |
| checkLauUpdate · check-lau-update | `{}` | 点击检查或重试才调用。绕过自动间隔及提醒，立即返回 checking，复用同渠道、同线路的在途检查。 |
| lauUpdateNotes · lau-update-notes | `{"revision":"r42","version":"4.1.0"}` | 查看时读签名清单内的完整原文。返回 `{"text":"修复导出问题。"}`，空串表示无日志。按纯文本显示。 |
| lauUpdateSettings · lau-update-settings | `{"revision":"r42","auto_check":false,"route":{"id":"github"}}` | 原子保存，至少提供一项改动。仅 custom 必带 prefix，例如 `{"revision":"r42","route":{"id":"custom","prefix":"https://proxy.example/"}}`。关闭自动检查保留缓存。换线立即清空结果、链接和成功时间，等用户手查。 |
| lauUpdateReminder · lau-update-reminder | `{"revision":"r42","version":"4.1.0","action":"later"}` | later 延迟 24 小时，skip 跳过当前本体版本，二者互斥且只影响主动提醒。reset 清除。 |

`revision` 是随状态变化的不透明标识，独立于清单修订及资源修订。请求中的版本和修订只做并发核对。按安装共享并保存配置、缓存和提醒，串行写入。取消和关页只停止本页等待，不撤销已受理的操作。丢弃旧响应，重连先读，禁止自动重放写入。自动检查默认自上次发起起算 24 小时，失败也计入。

## 状态和失败

所有状态键都返回。时间为 UTC 秒，Z 结尾。初始 idle，result 和 last_success_at 为 null，stale 为 false。checking 清空 result、release、asset、error。完成后回到 idle。距成功满 24 小时则 stale 为 true，撤下链接，未重查时 result 为 null。签名清单没有固定到期时间。失败保留同线路最近成功时间。无提醒时 skipped_version 和 remind_after 均为 null。

| result | 解释 |
| --- | --- |
| available | 唯一带 release 和 asset 的结果。摘要与日志原样显示，用户点击才取包。SHA-256 来自清单，用户仍需核对下载文件。 |
| up_to_date / no_match | 已核实无更高版本 / 本渠道无合格版本。 |
| offline | 明确外网不可达，error_code 为 lau_update_offline。 |
| failed | 超时、TLS 或限流用 lau_update_failed，签名或格式错误、回退、缺件分别用 lau_update_invalid、lau_update_rollback、lau_update_missing。仍可显示旧服务的 lau_update_expired。允许换线或修复后重试，绝不提供失败附件。 |

只有 offline 和 failed 在 200 内带 error，如 `{"error_code":"lau_update_offline","error_params":{},"error":"网络不可达。"}`，其他状态为 null。错误按界面语言显示。本机断连走断连提示。入口拒绝为 403。请求错误沿用错误记录和匹配的 X-Request-ID。400 包括 invalid_workbench_request、保存失败 lau_update_save_failed（保持原值）、日志失败 lau_update_notes_failed（单独重试，不撤下有效下载）。修订或版本冲突返回 409 lau_update_changed，重新读状态。

## 线路和包

route.selected 取 options 中的 id。按 GitHub 直连、已核实的项目 CNB、预设代理、自定义代理排列。各项 preview 为检查地址预览，未设置自定义值时 route.prefix 和 custom 的 preview 均为 null。第三方显示真实主机、拼接预览及黄色风险提示。清单、日志、附件使用同一线路。仅接受公开 HTTPS 前缀，服务端拒绝凭据、查询、片段、内网、回环、降级，逐跳校验重定向与实际连接地址。

工作台从状态读取本次检查的 `channel`。支持统一偏好的 LAU 优先采用已保存的渠道，未指定时沿用安装渠道。`lau-update-settings` 可选传 `channel`，值为 `stable` 或 `preview`。切换渠道或线路后撤下旧链接，两项互不改动。旧服务继续只接收自动检查和线路设置。

稳定渠道查 `stable.json`，只接受正式版。预览渠道查 `preview.json`，只接受 `-pre.N` 版本。正式安装也能使用已选预览渠道的更高版本。工作台只提供严格高于当前本体的附件，较低稳定版仅在终端明确手查时提示。

LAU 负责验证签名、清单修订及版本下限。同渠道跨线路防止回退和同修订内容变化。版本号各段按整数比较，同号正式版高于预览版。仅 Web 变化不升级。缺件不降级。

从 4.0.0-pre.1 之后的下一次预览起，每个平台只提供一份便携包。完整解压后可分别运行 `lau` 与 `lau-web`，两者选用同一附件。`package: "full"` 表示完整能力，文件名只包含项目名、`release.version`、`platform` 与扩展名。

| platform | 以 4.0.0-pre.2 为例 |
| --- | --- |
| win-amd64 | `lol-audio-unpack-4.0.0-pre.2-win-amd64.zip` |
| linux-x86_64 | `lol-audio-unpack-4.0.0-pre.2-linux-x86_64.tar.gz` |
| macos-arm64 | `lol-audio-unpack-4.0.0-pre.2-macos-arm64.tar.gz` |

GitHub 直连使用以下两个地址。使用代理时仍保留 `github` 选项的直连检查地址。

| 字段 | 直连地址 |
| --- | --- |
| `route.options` 中 `github` 的 `preview` | `https://raw.githubusercontent.com/Virace/lol-audio-unpack/refs/heads/lau-updates/{channel}.json` |
| `asset.download_url` | `https://github.com/Virace/lol-audio-unpack/releases/download/v{release.version}/{asset.filename}` |

旧示例中的 `releases/latest/download/lau-update.json` 已停用。预设或自定义代理将同一个完整 HTTPS 前缀分别拼在两个直连地址前，作为该选项的 `preview` 和选中后的 `asset.download_url`。例如 `https://ghproxy.net/` 后分别接 `https://raw.githubusercontent.com/…` 与 `https://github.com/…`。custom 还须与保存的 `route.prefix` 完全一致。换线不得沿用原线路地址。

页面仅在版本高于当前本体、渠道允许、平台与扩展名匹配、长度和摘要有效且检查与下载地址都吻合时提示更新。用户点击后先复读本机状态，修订、线路或附件有变，或复核失败时停止本次跳转。页面不自动安装或重启。

4.0.0-pre.1 没有本体更新读端。其历史附件保留原名，用户从发行页手动获取新版。新状态不接受 `-cli` 或 `-full` 文件名。

## Provider checklist

Use the status `channel` for each check. LAU builds with shared settings accept an optional `channel` in `lau-update-settings` and use the saved channel when present. The installation channel is the default. Switching routes keeps the same channel. A stable installation can upgrade to a higher `-pre.N` release on the preview channel. Stable checks accept final releases only. The workbench never offers a downgrade.

Set the GitHub option’s `preview` to `https://raw.githubusercontent.com/Virace/lol-audio-unpack/refs/heads/lau-updates/{channel}.json` using the status channel (`stable` or `preview`). Keep the asset on the tagged GitHub Release. For a proxy, retain the direct GitHub option and prepend the same full HTTPS prefix to the selected check and download URLs. For `custom`, that prefix must equal `route.prefix`.

After 4.0.0-pre.1, ship one portable archive per platform. Both launchers use the same asset. Keep `package: "full"` for the complete feature set and omit the package suffix from the filename. Use the platform extensions above and the exact release tag and route. The 24-hour refresh window applies to the local cache. Signed manifests have no fixed expiry.

Advertise all five methods together. Keep startup offline and share checks, preferences and reminders across windows and the terminal. Return a complete snapshot with an opaque revision. Require it for settings, notes and reminders. On a conflict return 409 and refresh without replaying the write. Only a fresh available result may include a verified matching asset. Use the selected route throughout. Never pass credentials or local data to a proxy. Notes are plain text and can fail independently. Only a user click starts the download.
