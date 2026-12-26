# 语音历史快照

这是供宿主按需导入的开发入口。工作台启动、版本选择与后端能力协商保持原流程。模块只读[语音历史数据 v1](https://github.com/Virace/lol-game-data-snapshot/blob/ba20d8b0efb19695d6d081919c684fc07f30e2d7/docs/audio-data-v1.md)，不会打开游戏来源、预取音频或写入站点存储。

## 用两份快照比较

运行 `aube run build`，在同一安全上下文提供整个 `dist/` 目录及数据路由。可用[安妮样本](https://github.com/Virace/lol-game-data-snapshot/tree/ba20d8b0efb19695d6d081919c684fc07f30e2d7/examples/annie/site/audio-data/v1)的目录与两个对象验证。示例从与 `dist/` 同级的宿主页运行，需要 Fetch、Web Crypto 和 DecompressionStream。

```js
import { AudioHistory, compareSnapshots } from './dist/audio-history.js';

const history = new AudioHistory();
await history.refresh();
const result = await history.open('10.11', '16.24');
if (result.status === 'compared') {
  console.log(result.report.summary);
  const reverse = compareSnapshots(result.right.data, result.left.data);
  console.log(reverse.summary);
} else {
  console.log(result.left, result.right);
}
history.close();
```

- `refresh()` 读取 `/audio-data/v1/index.json`，有 ETag 时重新验证。成功后更新 `directory`，不会把 `session` 换到新的清单对。刷新失败时保留上次目录，调用方应提示失败。条目带 `stale` 时展示原 `verifiedAt`。
- `select(key)` 只读当前目录。补丁号只选正式服，`latest` 选最后一项，`pbe` 只选当前预览。结果含 `status`、`entry` 和 `gaps`。缺侧为 `gap`，不会改选邻近补丁。未分析的 `pending` 仍有 `entry.pair.game` 和 `entry.pair.lcu`，可用原双清单流程重新检测来源。对 `failed` 或 `unavailable` 展示条目中的原因。
- `open(left, right)` 固定当前目录修订。任一侧没有快照时返回 `incomplete` 和两侧选择，不取对象。两侧均为 `ready` 或 `partial` 时，要求规则修订相同，只取选中的同源对象。服务应返回 `application/gzip`，不附 `Content-Encoding`。成功后用 `compared` 结果替换 `session`，两侧分别保留目录项 `entry` 和已核验事实 `data`。结果只读，最近一次比较按左右有序压缩摘要和规则复用。
- 失败时捕获 `HistoryError`，按 `stage` 和可用的 `path` 定位。失败或缺侧均保留上次成功会话。新读取、`cancel()` 或 `close()` 会取消在途读取，旧请求以 `AbortError` 结束。`close()` 同时释放当前目录和会话。

已有本地文件时，用 `parseDirectory(json)` 核对目录，对其中两个可读条目分别调用 `await decodeSnapshot(entry, arrayBuffer)`，传入原始 gzip 字节。将返回值传给 `compareSnapshots(left, right)` 即可离线比较。目录中的来源地址只供追溯。

## 读懂结果

安妮 10.11 与 16.24 各有 48 条完整原件，去重后分别是 47 和 48 种内容。两份均为中文包，即使新版命中的是 `en_US` 路径。按 `summary.originals` 计算新增 48 条。新版 82 个皮肤与炫彩共用这些记录，`summary.byOwner.added` 因而是 3,936 次。

`groups` 按英雄、皮肤与角色列出变化或未决记录。组内先抵消编号、摘要和长度均相同的原件。剩余记录按内容识别换号，按编号识别同号更改，两者可以重叠。路径、事件、绑定和片段另列。覆盖不完整时应同时显示 `coverage`、`issues` 和 `unresolved`。原件统计为 `partial` 或 `unknown` 时，增删均为 `null`。端点比较不能确定期间哪一次热修发生了变化。
