import { findSpot } from './placement';
import { makeSliver } from './sliver';
import type { Rng, Sampler, Sliver, TierConfig } from './types';

export interface Round {
  pick: Sliver;
  decoys: Sliver[];
}

/**
 * 摆一局：先藏签子，再放幌子（彼此不重叠、不压 HUD、不贴盘沿）。
 * 给定同一个 rng 会复现同一局，方便回归测试。
 */
export function buildRound(
  s: Sampler,
  tier: TierConfig,
  decoyCount: number,
  rng: Rng,
  opts: { margin?: number; topClear?: number } = {},
): Round {
  const pick = makeSliver(s, findSpot(s, { rng, ...opts }), tier, false, rng);
  const decoys: Sliver[] = [];
  for (let i = 0; i < decoyCount; i++) {
    const at = findSpot(s, {
      rng,
      margin: (opts.margin ?? 60) + 10,
      topClear: opts.topClear,
      keepClear: [pick, ...decoys],
    });
    decoys.push(makeSliver(s, at, tier, true, rng));
  }
  return { pick, decoys };
}
