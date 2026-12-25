import { rand } from './geometry';
import type { Rng, Sampler, Vec } from './types';

export interface PlaceOptions {
  rng: Rng;
  /** 距图片边缘的安全边距 */
  margin?: number;
  /** 顶部避让（HUD 会压住画面） */
  topClear?: number;
  /** 已占用的点，彼此不能太近 */
  keepClear?: Vec[];
  clearRadius?: number;
  /** 候选点数 */
  tries?: number;
}

/**
 * 选一个“好藏”的点：纹理越花越好，亮度接近面条，避开盘沿和 HUD。
 * 返回打分最高的候选点。
 */
export function findSpot(s: Sampler, o: PlaceOptions): Vec {
  const margin = o.margin ?? 60;
  const top = (o.topClear ?? 120) + margin;
  const minGap = o.clearRadius ?? 128;
  const tries = o.tries ?? 220;
  const w = o.rng;
  const taken = o.keepClear ?? [];
  let best: Vec = { x: s.width / 2, y: s.height / 2 };
  let bestScore = -Infinity;
  let fallback: Vec | null = null;
  let fallbackGap = -1;

  for (let i = 0; i < tries; i++) {
    const p: Vec = {
      x: rand(w, margin, s.width - margin),
      y: rand(w, top, s.height - margin),
    };
    const gap = taken.length ? Math.min(...taken.map((a) => Math.hypot(a.x - p.x, a.y - p.y))) : Infinity;
    if (gap < minGap) {
      // 太挤：记下最不挤的那个，实在找不到再用
      if (gap > fallbackGap) {
        fallbackGap = gap;
        fallback = p;
      }
      continue;
    }
    const score = s.textureAt(p) * 1.6 - Math.abs(s.lumaAt(p) - 168) / 190 - (s.lumaAt(p) > 228 ? 0.9 : 0);
    if (score > bestScore) {
      bestScore = score;
      best = p;
    }
  }
  if (bestScore === -Infinity && fallback) best = fallback;
  return best;
}
