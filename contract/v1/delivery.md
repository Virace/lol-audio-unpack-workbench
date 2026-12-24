# 浏览器下载反馈 · API 1.3

[接入与兼容性](README.md#后端接入与兼容性) · [输入与能力](index.ts) · [进度和结果](delivery.ts) · [可编译样本](examples/delivery.ts)

## 协商与请求

只扩展浏览器 `target: 'download'`。仍须核实原始位置、来源和读取权限。两项能力各自要求 API 1.3 或更高的 1.x、`delivery.zip`、`download`、`exportPreview` 和 `previewDelivery`。最低 API 1.0、资源格式 1 不变。

| 声明 | 工作台对 previewDelivery 和 deliver 的行为 | 提供方的兼容行为 |
| --- | --- | --- |
| `delivery.progress: true` | 分别传入 `CallContext.onProgress` | 无回调就不发送，结果与关闭时一致 |
| `delivery.partialZip: true` | 两次输入均带 `allowPartial: true` | 未请求时保持完整交付及旧返回值 |
| 低于 1.3 或两项都没有 | 不发送上述字段，等待原结果 | 沿用原始语义 |

预览和提交使用同一份完整选择、名称、格式、位深和筛选。提交额外带唯一 `submission`，同号至多触发一次下载。预览不写入、不发包、不占提交号。两次请求分别绑定 `request_id`、来源和取消信号。回调留在调用上下文内，跨线程只传可克隆的快照，按请求号分派。拒绝或结束后停止回报并释放监听。取消、关闭、切源均须在发包前再次检查。

## 真实进度

`DeliveryProgress` 是一次阶段快照。按需报告 `planning` 规划、`preparing` 准备、`reading` 读取、`converting` 转码、`packing` 写入成员和 `finalizing` 封包。只有实际进入的阶段才发送。允许流水处理，不把不同阶段或单位相加。

- `unit` 为 `positions`（输入位置）或 `files`（音频输出）。`processed` 含本阶段已经处理的失败项。`total` 未知就省略，已知时不得小于 `processed`。可选 `failed` 按本阶段单位，`skipped` 始终按筛除位置。计数都是非负安全整数。可带 `current` 显示名。计数达到总量仍需等待最终结果。
- 每次实际重读可带 `retry: {attempt: 2, maxAttempts: 3, resource: 'bundle', error_code: 'short_read'}`，次数包含首次。重试不重复计数。资源名与错误码可省略。只有提供方管理物理读取的预算、退避和共享请求。工作台不重提整批。
- 常规快照约每 200 ms 合并一次。阶段变化、重试和终态及时发出。没有可用总量时工作台只显示实际数值和等待状态。不得根据耗时外推。

## 部分交付

仅在已协商且明确请求时生效。规划、准备和输出时均隔离可以归属的错误。预览 `files` 只列可规划的音频，`failures` 可列规划失败。有成功也有失败时须给 `archive`。预览全败展示原因，全部被筛除展示无匹配，两者都不提交。预览有成功时提交仍发送原选择，最终明细覆盖预览明细。

每个失败的目标音频对应一条 `DeliveryFailure`。必填 `index` 为原始 `items` 的零基下标，`stage` 为失败阶段，`error_code` 和 `error` 分别给机器码与可直接显示的原因。优先按错误码在配套资源中提供双语消息，可用 `error_params` 插值。资源缺失时按 `CallContext.language` 提供 `error`，避免把界面语言同音频配音或文件名语言混用。尽量提供 `version`、`object`、`id`、`path`、`format`、`attempts`。路径未知时给具体输出格式，无法确定的信息省略。只传安全相对路径或显示名，错误、清单与进度均不得包含凭据、绝对路径、请求 URL 或调用栈。

事件副本和双格式按输出分别核算。仅 WAV 失败时保留选择中的原件。不可擅自转换格式或补入未选音频。部分成功的 ZIP 只含有效音频和一份可定位的失败清单，报告名须避让，可用 `report` 返回包内路径。完成后自动触发一次下载，无需用户再次确认。全成功不加报告。所有结果都带 `succeeded`、`failed`（音频文件数，排除清单）和 `skipped`（因独有筛选而排除的位置数）。`failed` 等于最终 `failures` 长度，零失败时可省略数组。

| outcome | status | count | 结果 |
| --- | --- | --- | --- |
| complete | download_started | 1 | 成功大于零，无失败 |
| partial | download_started | 1 | 成功和失败均大于零，附明细 |
| failed | failed | 0 | 全败，附明细，无下载 |
| empty | failed | 0 | 无匹配，无成功或失败，无下载 |

`count` 仅表示已发起的下载次数。来源变更、身份或范围不可信、无法归属、取消和归档收尾失败时拒绝本次调用，不发包。工作台不自动重新提交或承诺文件已经落盘。

## Provider checklist

For API 1.3+ within v1, negotiate each flag independently on ZIP-capable browser downloads. Preserve the original request when no flag applies. Use the same items and options for preview and delivery. Only delivery adds a submission ID. Dispatch optional progress snapshots per call. Omit unknown totals and keep physical read retries within the provider. Stop on cancellation or source invalidation.

With explicit partial delivery, isolate each failed output by zero-based input index. Report all final failures once. Count audio files separately from excluded positions and download starts. Automatically start one ZIP with valid audio and one collision-free error report for partial success. Complete success needs no report. No matches, total failure, cancellation or unsafe finalization must never trigger a download. The [typed examples](examples/delivery.ts) cover each outcome.
