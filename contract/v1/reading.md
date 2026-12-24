# 准备来源和读取反馈

[类型](reading.ts) · [Backend 和 CallContext](index.ts) · [调用示例](examples/reading.ts)

这两项 v1 扩展分别由 `capabilities.features` 中的 `prepareSource` 和 `readProgress` 启用。接入以握手和方法为准，不能单凭 API 次版本判断。尚未声明时，调用者使用原来的 `open` 和按需读取，显示已知的业务步骤或项目数。已有本机 HTTP 请求体、下载进度、资源格式和 API 最低要求不变。

## 候选来源

支持 `prepareSource` 时同时声明 `portraits`，实现以下三个方法和带准备上下文的 `open`。目录已通过只读授权，或已按 [CDN 约定](riot-cdn.md)检测完整清单组合。不要在握手、展开列表或悬停时建目录。

1. `prepareSource(input, ctx)` 接受与 `open` 一样的输入。返回 `{preparation, source}`，其中 `source` 具有 `Opened` 的全部字段。校验已有授权、来源引用和所选配音，构建可供提交复用的名单、搜索资料和版本身份。保留当前来源、位置、试听和勾选。
2. `preparedPortrait({preparation, champion}, ctx)` 或 `preparedPortrait({preparation, map, state}, ctx)` 只读取该候选名单中的单个头像或地图图标。英雄使用内部别名，地图使用数字编号及 `default` 或 `active` 状态。与 `portrait` 相同，通过二进制返回。合法缺图用空数据，读取或解码损坏返回可展示错误（如 `image_invalid`）。取消拒绝为 `AbortError`。不能把失败保存为缺图。
3. 完成准备或用户同意先进入后，以同一份 `input` 调用 `open(input, {...ctx, preparation})`。准备标识只在调用上下文中。复核候选、来源、配音、内容和取消信号，成功时一次切换并返回相同来源、资料修订和名单。未提交候选的权限只够准备名单和图标，不允许据此读取媒体、试听或写入。失败和取消保留原会话。旧式无标识的 `open` 依旧可用。
4. `discardPreparation({preparation}, ctx)` 释放候选，允许重复调用。提前进入时，已提交候选仍可供在途头像完成，再释放标识。释放不关闭正式打开的目录。取消、过期、失效、被替换或卸载要释放无人使用的资源。过期用 `expired`，身份冲突用 `invalid`，无法读取用 `unavailable`。界面可重新检测，不自动改用其他清单或重放写入。

每次操作使用独立 `request_id`。页面关闭时，后端的 `close()` 也要释放所有候选。浏览器宿主不得把候选、来源引用、临时授权或自定义地址写入偏好。默认来源可在有界站点缓存中复用核实过的清单和头像，按角色、内容身份、可信地址来源、格式修订、对象与规格隔离。存储受限时允许内存读取，不能持久保存游戏音频或整个 Bundle。

## 读取和诊断

只在声明 `readProgress` 且收到相应回调时报告。可用于清单检测、准备、打开、对象、事件、大厅、皮肤、图像、参数、试听和下载。读取信息独立于 [delivery.progress](delivery.md)。跨线程按请求号和执行标识转发数据，不把函数和信号放进业务载荷。

- `onReadProgress(event)` 使用本次 `request_id` 和严格递增的非负整数 `sequence`。阶段依次反映实际的等待、读取、处理、重试或缓存命中，允许多次往返。终态以业务回执、异常或取消为准。后到进度不能更改结果。
- `received_bytes` 是该调用已收到的响应正文字节累计值，含重传，不把缓存命中、解压、解码或订阅次数计作传输。可提供确切的 `total_bytes`。共享时附 `execution_id` 和该次实际响应累计的 `execution_bytes`，所有消费者沿用同一标识，重试换新标识。显示速度仅在持续读取时按近期字节变化计算。
- `completed` 和 `total` 同属一个阶段，按校验完成的唯一项目计数。未知总数时省略总数。不能按重试次数增加完成数。可带 `role`、从 1 开始的 `attempt` 和含首次的 `max_attempts`、`cached`，以及可用持久缓存 `storage: 'persistent'` 或已降级 `'memory'`。
- `onReadTrace(event)` 仅供临时诊断。每个物理尝试用同一执行标识关联一个或多个请求，标明角色、公开的 16 位十六进制 Bundle 编号、包含首尾的字节范围、尝试序号、实际正文长度与结果。仅在收到响应头后写 `status`，否则省略。取消或失败可提供枚举原因。禁止携带凭据、路径、原始内容、自定义地址和异常栈。工作台在当前挂载内最多保留 256 次业务调用与 512 次物理尝试，每次最多关联 64 个调用方，用户可在设置中查看并复制。
- 调用取消只撤销该消费者。其他调用仍在等同一响应时，诊断保留各自的取消原因和共享读取的状态。最后一个消费者离开才停止底层读取。已交给 Worker 的请求可以在业务取消后补报先前已发生的尝试、真实字节和结果。迟到的诊断不恢复进度、不改变业务结果，也不触发新读取。保持区间检查、重试上限和前台优先。不要重试整次导出、自动保存或其他写操作。图像、皮肤核对和批量参数按原操作独立报告。核对结果只在相同来源代次、内容版本、配音与同一模式的英雄内复用，未核实的款式保留在候选列表中。

## Provider checklist

Advertise `prepareSource` with `portraits` only if all three candidate methods are available. Accept an authorized folder or a checked manifest selection. Prepare a reusable roster without replacing the active session. Permit candidate portrait reads only. Commit through the original open payload and `context.preparation`, rechecking the exact source and audio locale. Discarding a handle must not close a committed session. A missing image returns zero bytes. Report read failures and cancellation separately.

`readProgress` is independent of candidate preparation and download progress. Emit per-request monotonic progress snapshots only when the optional callback exists. Attribute actual response bytes to one execution ID per physical attempt, shared by subscribers. Keep a shared read active while any consumer is waiting. If a worker reports an existing attempt after cancellation, update the trace only. A late diagnostic must never restart the request or change the business result. Report retries and cache hits separately. Omit HTTP status when no headers arrived. Keep diagnostic traces bounded and free of addresses, credentials and private data. Older clients can continue to call `open` directly.
