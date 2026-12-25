import { distToPath } from './geometry';
import type { Sliver, Vec } from './types';
import type { Tap } from './session';

export const NEAR_PX = 40;

/**
 * 把一次点击归类：命中真签子 / 差一点 / 点中幌子 / 完全落空。
 * 判据只有距离，纯函数可测。
 */
export function classifyTap(
  p: Vec,
  pick: Sliver,
  decoys: Sliver[],
  near = NEAR_PX,
): { tap: Tap; distance: number } {
  const d = distToPath(p, pick.pts);
  if (d <= pick.hit) return { tap: 'hit', distance: d };
  for (const s of decoys) if (distToPath(p, s.pts) <= s.hit) return { tap: 'decoy', distance: d };
  return { tap: d < near ? 'near' : 'miss', distance: d };
}
