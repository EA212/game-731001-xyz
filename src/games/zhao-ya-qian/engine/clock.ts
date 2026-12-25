export interface Clock {
  now(): number;
  setTimeout(cb: () => void, ms: number): number;
  clearTimeout(id: number): void;
  raf(cb: (t: number) => void): number;
  cancelRaf(id: number): void;
}

/** 生产用时钟；测试里替换成假时钟即可让“限时”变成同步断言 */
export const wallClock: Clock = {
  now: () => performance.now(),
  setTimeout: (cb, ms) => window.setTimeout(cb, ms) as unknown as number,
  clearTimeout: (id) => window.clearTimeout(id),
  raf: (cb) => requestAnimationFrame(cb),
  cancelRaf: (id) => cancelAnimationFrame(id),
};

/** 单调倒计时：只依赖 deadline，切后台回来也不会漂 */
export function remaining(deadline: number, now: number, total: number): number {
  return Math.min(total, Math.max(0, (deadline - now) / 1000));
}
