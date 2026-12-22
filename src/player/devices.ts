import { settings, persist } from '../settings/preferences';
import { t } from '../shared/i18n';
import type { PreviewSession } from '../../contract/v1/playback';

// 弹窗可保留上次切换失败的原因，换语言时不必再请求设备权限。
class OutputError extends Error {
  constructor(private readonly describe: () => string) {
    super();
  }
  override get message() {
    return this.describe();
  }
}

export function defaultOutputOnly() {
  return t('当前浏览器只支持系统默认输出', 'This browser can only use the system default output.');
}

let player: PreviewSession | null = null;
let switching: Promise<void> | undefined;

// 浏览器按源分配输出设备标识。切换失败时不在其他设备上开始播放。
async function route(session: PreviewSession | null, id: string) {
  if (session && !session.setDevice) throw new OutputError(defaultOutputOnly);
  try {
    if (session?.setDevice) await session.setDevice(id);
    // 没有活动试听时也先核实浏览器允许输出到该设备，不启动播放。
    else if (id) await new Audio().setSinkId(id);
  } catch {
    throw new OutputError(() =>
      t(
        '无法切换到所选输出，请在设置中检查授权或重新选择设备',
        'Could not switch audio outputs. Check browser permissions or choose another device in Settings.',
      ),
    );
  }
}

// 同一播放器串行切换设备。失败交给发起方处理，不阻塞用户重新选择。
function enqueue(action: () => Promise<void>) {
  const operation = switching ? switching.then(action) : action();
  const done = operation.catch(() => {});
  switching = done;
  void done.then(() => {
    if (switching === done) switching = undefined;
  });
  return operation;
}

export function chooseOutput(id: string) {
  return enqueue(async () => {
    await route(player, id);
    await persist({ device: id });
  });
}

export function connectOutput(session: PreviewSession) {
  player = session;
  // 使用默认设备时保留触发试听的用户手势，直接在当前调用栈中启动。
  if (!switching && !settings.device) return;
  return enqueue(async () => {
    if (player === session) await route(session, settings.device);
  });
}

export function disconnectOutput(session: PreviewSession) {
  if (player === session) player = null;
}
