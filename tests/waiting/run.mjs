import { readFileSync, readdirSync } from 'node:fs';
import { parseArgs } from 'node:util';
import { runChecks } from './server.mjs';

const {
  values: { session, fault, trace, group },
} = parseArgs({
  options: Object.fromEntries(['session', 'fault', 'trace', 'group'].map((key) => [key, { type: 'string' }])),
});
if (session === '' || (fault && !['replay', 'visual', 'move', 'hide', 'clock', 'late'].includes(fault)))
  throw Error(
    '用法：aube run test:waiting [--session <BSK 会话>] [--group <组名>] [--fault replay|visual|move|hide|clock|late] [--trace <新文件>]',
  );
const files = new Map();
for (const name of readdirSync('dist', { withFileTypes: true })) {
  if (name.isFile()) files.set('/workbench/dist/' + name.name, readFileSync('dist/' + name.name));
}

// 继续发现新增用例，同时防止缺少文件或提前返回时，剩余用例全部通过。
const required = {
  choices: ['装备按需读取'],
  skins: ['阿卡丽皮肤来源'],
  scroll: ['滚动参数前的目录'],
  delivery: ['导出前读取艾希'],
  library: ['切库前检索英雄'],
  control: ['阿木木慢目录', '阿狸并发经典', 'ZIP 取消', 'ZIP 完成', '短请求', '检索失败', '减少动效下重试'],
  handoff: ['目录返回到等待层卸载', '错误返回到等待层卸载'],
  maps: ['Web 大地图取消', 'LAU 大地图取消'],
  overlap: ['关联事件时下载', '改选后迟到的下载与关联回报'],
  stages: ['阿木木首进跨阶段'],
};
const groups = readdirSync(import.meta.dirname)
  .filter((n) => n.endsWith('.case.mjs'))
  .map((n) => n.slice(0, -'.case.mjs'.length));
for (const name of Object.keys(required)) {
  if (!groups.includes(name)) throw Error('缺少必测组 ' + name);
}
const plan = group ? [group] : groups;
if (!plan.length || (group && !groups.includes(group)) || (fault && !plan.includes('control')))
  throw Error('检查组无效');
const reports = await runChecks({ files, session, trace, plan, fault });
for (const name of plan) {
  const result = reports.find((r) => r.scenario === name);
  if (name === 'scroll' && !result.scrollDone) throw Error('未完成滚动与保存回放');
  if (name === 'skins' && !result.skinsDone) throw Error('未完成普通与经典的筛选和选择');
  if (name === 'library' && !result.libraryDone) throw Error('未完成来源切换与离线库检查');
  if (name === 'delivery' && !result.deliveryDone) throw Error('未完成批量导出与仅保存检查');
  if (name === 'choices' && result.choices?.steps.at(-1)?.[0] !== 'source')
    throw Error('未完成批量确认与历史重试');
  const finished = new Set(
    result.tests.filter((t) => t.elapsedMs > 0 && t.frames === result.frames[t.name]?.length).map((t) => t.name),
  );
  for (const test of required[name] ?? []) {
    if (!finished.has(test)) throw Error(name + ' 未完成必测操作 ' + test);
  }
  if (finished.size !== result.tests.length) throw Error(name + ' 存在未完成或重复的用例');
}
