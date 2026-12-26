import { distToPath } from './geometry';
import type { Sliver, Vec } from './types';
import type { Tap } from './session';
import type { Tolerance } from './display';

export const NEAR_PX = 40;

/** 不做折算的原始容差：桌面 + 单测的默认口径 */
export const BASE_TOL: Tolerance = { pad: 0, near: NEAR_PX };

/**
 * 把一次点击归类：命中真签子 / 差一点 / 点中幌子 / 完全落空。
 * 判据只有距离，纯函数可测。
 * tol 由 engine/display.ts 按盆面的显示尺寸算出来 —— 手机上量出来的手指落点
 * 误差比桌面大一个数量级，不折算就永远只得 'miss'。
 */
export function classifyTap(
  p: Vec,
  pick: Sliver,
  decoys: Sliver[],
  tol: number | Tolerance = BASE_TOL,
): { tap: Tap; distance: number } {
  const { pad, near } = typeof tol === 'number' ? { ...BASE_TOL, near: tol } : tol;
  const d = distToPath(p, pick.pts);
  if (d <= pick.hit + pad) return { tap: 'hit', distance: d };
  for (const s of decoys) if (distToPath(p, s.pts) <= s.hit) return { tap: 'decoy', distance: d };
  return { tap: d < near ? 'near' : 'miss', distance: d };
}
