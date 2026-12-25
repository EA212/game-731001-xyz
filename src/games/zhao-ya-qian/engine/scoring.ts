import { RANKS, RULES } from '../levels';

export interface RoundResult {
  found: boolean;
  /** 剩余秒数 */
  left: number;
  misses: number;
  hintsUsed: number;
}

/** 一碗面的得分：找到才有分，剩余时间换分，误敲与提示扣分 */
export function scoreRound(r: RoundResult, rules = RULES): number {
  if (!r.found) return 0;
  const raw =
    rules.base + Math.round(r.left * rules.perSecond) - r.misses * rules.perMiss - r.hintsUsed * rules.perHint;
  return Math.max(rules.minScore, raw);
}

/** 本局总分（未完成的碗记 0） */
export const totalOf = (scores: (number | null)[]): number =>
  scores.reduce<number>((a, b) => a + (b ?? 0), 0);

export const rankOf = (total: number): string =>
  RANKS.find((r) => total >= r.min)?.title ?? RANKS[RANKS.length - 1]!.title;

export const isCleared = (scores: (number | null)[]): boolean => scores.every((s) => s !== null);

/** 下一碗的序号；全部打完结算 */
export function nextPending(scores: (number | null)[]): number | null {
  const i = scores.findIndex((s) => s === null);
  return i === -1 ? null : i;
}
