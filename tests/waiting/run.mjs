import { readFileSync, readdirSync } from 'node:fs';
import { parseArgs } from 'node:util';
import { runChecks } from './server.mjs';

const {
  values: { session, fault, trace, group },
} = parseArgs({
  options: Object.fromEntries(['session', 'fault', 'trace', 'group'].map((key) => [key, { type: 'string' }])),
});
if (!session || (fault && !['replay', 'visual', 'move', 'hide', 'clock', 'late'].includes(fault)))
  throw Error(
    '用法：aube run test:waiting --session <BSK 会话> [--group <组名>] [--fault replay|visual|move|hide|clock|late] [--trace <新文件>]',
  );
const files = new Map();
for (const name of readdirSync('dist', { withFileTypes: true })) {
  if (name.isFile()) files.set('/workbench/dist/' + name.name, readFileSync('dist/' + name.name));
}

const groups = readdirSync(import.meta.dirname)
  .filter((n) => n.endsWith('.case.mjs'))
  .map((n) => n.split('.')[0]);
const plan = group ? [group] : groups;
if (!plan.length || (group && !groups.includes(group)) || (fault && !plan.includes('control')))
  throw Error('检查组无效');
await runChecks({ files, session, trace, plan, fault });
