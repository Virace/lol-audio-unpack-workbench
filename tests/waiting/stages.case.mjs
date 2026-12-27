import { phases, verifyPhases } from './phases.mjs';
import { directory } from './fixture.mjs';

export const initial = { name: '阿木木首进跨阶段', cycle: true };

export async function run(env) {
  const { first, call, until, query, sleep, choose, check, target, busy, ready } = env;
  const details = await call('details', 'Amumu');
  await phases(details, env);
  await sleep(1500);
  details.resolve();
  const old = await call('media', 'Amumu');
  old.emit('processing');
  await until('新阶段', () => query('#result-progress [data-phase=processing]'));
  await sleep(1100);
  const row = first();
  verifyPhases(row, check);
  check(row.titles.length >= 2, '业务阶段没有更新');
  await choose('Ahri');
  const media = await call('media', 'Ahri');
  const classic = await call('classic', 'Ahri');
  old.emit('retrying', 10000000, { attempt: 79, max_attempts: 80 });
  old.resolve(directory('Amumu'));
  check(old.ctx.signal.aborted && target('Ahri') && busy(), '切换未取消旧等待');
  classic.resolve({ metadata: true, entries: [], missing: [] });
  media.resolve(directory('Ahri'));
  await ready();
  check(target('Ahri'), '迟到结果改写目标');
}
