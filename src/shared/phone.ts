// 窗口缩放和分屏不应切换设备能力，尤其不能丢失已选的游戏目录。
export const phone =
  !!(navigator as Navigator & { userAgentData?: { mobile: boolean } }).userAgentData?.mobile ||
  /iPhone|iPod|Android.*Mobile/i.test(navigator.userAgent);
