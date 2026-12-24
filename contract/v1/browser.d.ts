/** 浏览器宿主入口的声明；业务数据类型可单独从 index.ts 取得。 */
import type { Backend, Workbench } from './index';
export declare function mountWorkbench(
  container: HTMLElement,
  backend: Backend<Blob> | Backend,
  options?: { directoryHandles?: boolean },
): Workbench;
