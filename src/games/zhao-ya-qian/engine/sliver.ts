import { profile, rand, toWorld, clamp } from './geometry';
import type { Rng, Sampler, Sliver, TierConfig, Vec } from './types';

/** 竹头偏暖；幌子（面渣 / 姜丝）更接近白绿 */
const WARM_PICK: [number, number, number] = [1.0, 0.72, 0.3];
const WARM_DECOY: [number, number, number] = [-0.1, 0.55, 0.25];

/**
 * 造一根签子：几何 + 配色，全部由 Sampler 的取色结果推导，
 * 因此牙签永远是“这碗面自己的颜色”。不产生任何 canvas 依赖。
 */
export function makeSliver(s: Sampler, at: Vec, tier: TierConfig, isDecoy: boolean, rng: Rng): Sliver {
  const ang = rand(rng, -Math.PI, Math.PI);
  const len = isDecoy ? tier.len * rand(rng, 0.5, 0.78) : tier.len;
  const w = isDecoy ? tier.w * rand(rng, 0.8, 1.15) : tier.w;
  const shape = profile(len, w, len * rand(rng, -0.26, 0.26), rng);
  const base = s.colorAt(at);
  const lift = Math.max(-24, tier.con * rand(rng, 0.75, 1.15));
  const warm = isDecoy ? WARM_DECOY : WARM_PICK;

  const stops = Array.from({ length: 5 }, (_, i) => {
    const t = i / 4;
    const bulge = Math.sin(t * Math.PI) * 0.5 + 0.5;
    const rgb: [number, number, number] = [
      clamp(base[0] + lift * warm[0] * (0.6 + 0.5 * bulge) + rand(rng, -6, 6), 0, 255),
      clamp(base[1] + lift * warm[1] * (0.6 + 0.5 * bulge) + rand(rng, -6, 6), 0, 255),
      clamp(base[2] + lift * warm[2] * (0.5 + 0.6 * bulge) + rand(rng, -4, 4), 0, 255),
    ];
    return { at: t, rgb };
  });

  const h0 = rand(rng, 0.1, 0.3);
  return {
    x: at.x,
    y: at.y,
    ang,
    len,
    w,
    shape,
    pts: toWorld(shape, at, ang),
    hit: w / 2 + (isDecoy ? 6.5 : 8),
    isDecoy,
    fill: {
      stops,
      hi: [h0, Math.min(0.94, h0 + rand(rng, 0.3, 0.6))],
      flecks: Array.from(
        { length: 4 },
        () => [rand(rng, -0.5, 0.5), rand(rng, -0.7, 0.7), rand(rng, 0.2, 0.9)] as [number, number, number],
      ),
      shade: isDecoy ? tier.sh * 0.45 : tier.sh,
      lift,
    },
  };
}

/** 命中判定：签子是细长折线，取点到折线距离 */
export const isHit = (sliver: Sliver, p: Vec) => {
  let m = Infinity;
  for (let i = 0; i < sliver.pts.length - 1; i++) {
    const a = sliver.pts[i]!;
    const b = sliver.pts[i + 1]!;
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const l2 = dx * dx + dy * dy;
    let t = l2 ? ((p.x - a.x) * dx + (p.y - a.y) * dy) / l2 : 0;
    t = clamp(t, 0, 1);
    m = Math.min(m, Math.hypot(p.x - (a.x + t * dx), p.y - (a.y + t * dy)));
  }
  return m <= sliver.hit;
};
