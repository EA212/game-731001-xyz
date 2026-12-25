import { describe, expect, it } from 'vitest';
import { rankOf, RULES, TAUNTS, createRng, LEVELS } from '@/games/zhao-ya-qian/levels';
import { isCleared, nextPending, scoreRound, totalOf } from '@/games/zhao-ya-qian/engine/scoring';

describe('scoreRound', () => {
  it('找到才给分，剩得越多分越高', () => {
    const full = scoreRound({ found: true, left: RULES.base / RULES.perSecond, misses: 0, hintsUsed: 0 });
    const late = scoreRound({ found: true, left: 5, misses: 0, hintsUsed: 0 });
    expect(full).toBeGreaterThan(late);
    expect(late).toBe(RULES.base + 5 * RULES.perSecond);
  });

  it('超时一律 0 分，不受误敲影响', () => {
    expect(scoreRound({ found: false, left: 40, misses: 9, hintsUsed: 2 })).toBe(0);
  });

  it('误敲与提示按规则扣分，并有保底分', () => {
    expect(scoreRound({ found: true, left: 10, misses: 2, hintsUsed: 1 })).toBe(
      RULES.base + 80 - 50 - 60,
    );
    expect(scoreRound({ found: true, left: 0, misses: 99, hintsUsed: 0 })).toBe(RULES.minScore);
  });
});

describe('总分与称号', () => {
  it('未完成的碗记 0，nextPending 指向第一个没打过的', () => {
    expect(totalOf([null, null, null, null])).toBe(0);
    expect(nextPending([10, null, 3])).toBe(1);
    expect(nextPending([1, 2, 3, 4])).toBeNull();
    expect(isCleared([1, 2, 3, 4])).toBe(true);
    expect(isCleared([1, null, 3, 4])).toBe(false);
  });

  it('称号按阈值降序命中', () => {
    expect(rankOf(1700)).toContain('掌柜');
    expect(rankOf(1300)).toBe('拉面师傅');
    expect(rankOf(800)).toBe('案板上的高手');
    expect(rankOf(0)).toBe('刚跑堂的');
  });
});

describe('关卡数据', () => {
  it('四碗面：时限递减、幌子递增、签子递减 —— 难度靠数据推进', () => {
    const secs = LEVELS.map((l) => l.seconds);
    const lens = LEVELS.map((l) => l.pick.len);
    const dec = LEVELS.map((l) => l.decoys);
    expect(secs).toEqual([...secs].sort((a, b) => b - a));
    expect(lens).toEqual([...lens].sort((a, b) => b - a));
    expect(dec).toEqual([...dec].sort((a, b) => a - b));
    expect(LEVELS.every((l) => l.image.startsWith('/games/'))).toBe(true);
  });

  it('提示语够用了（误敲不会循环得太快）', () => {
    expect(TAUNTS.length).toBeGreaterThanOrEqual(6);
  });
});

describe('createRng', () => {
  it('同种子同序列，异种子不同', () => {
    const a = createRng(7);
    const b = createRng(7);
    expect([a(), a()]).toEqual([b(), b()]);
    expect(createRng(1)()).not.toBe(createRng(2)());
  });

  it('落在 [0,1) 区间', () => {
    const r = createRng(1234);
    for (let i = 0; i < 500; i++) {
      const v = r();
      expect(v).toBeGreaterThanOrEqual(0);
      expect(v).toBeLessThan(1);
    }
  });
});
