import { describe, expect, it } from 'vitest';
import { advance, canHint, initialState, isOver, reducer, total } from '@/games/zhao-ya-qian/engine/session';
import { LEVELS, RULES } from '@/games/zhao-ya-qian/levels';

const N = LEVELS.length;
const begin = (i = 0) => reducer(initialState(N), { type: 'begin', level: i, seconds: LEVELS[i]!.seconds });

describe('session reducer', () => {
  it('begin 会清零本碗的误敲与提示额度', () => {
    let s = begin(1);
    expect(s.phase).toBe('playing');
    expect(s.hintsLeft).toBe(RULES.hintsPerLevel);
    s = reducer(s, { type: 'tap', tap: 'miss' });
    expect(reducer(s, { type: 'begin', level: 1, seconds: 55 }).misses).toBe(0);
  });

  it('tick 到 0 自动进入 settled；paused 期间 tick 被忽略', () => {
    let s = begin();
    s = reducer(s, { type: 'tick', secondsLeft: 12.4 });
    expect(s.secondsLeft).toBeCloseTo(12.4);
    s = reducer(s, { type: 'pause' });
    expect(reducer(s, { type: 'tick', secondsLeft: 3 }).secondsLeft).toBeCloseTo(12.4);
    s = reducer(s, { type: 'resume' });
    expect(reducer(s, { type: 'tick', secondsLeft: 0 }).phase).toBe('settled');
  });

  it('点中不累计误敲；提示只给两次', () => {
    let s = begin();
    s = reducer(s, { type: 'tap', tap: 'hit' });
    expect(s.misses).toBe(0);
    s = reducer(s, { type: 'tap', tap: 'decoy' });
    expect(s.misses).toBe(1);
    s = reducer(s, { type: 'hint' });
    s = reducer(s, { type: 'hint' });
    expect(canHint(s)).toBe(false);
    expect(reducer(s, { type: 'hint' }).hintsUsed).toBe(RULES.hintsPerLevel);
  });

  it('同一碗取最好成绩，跳过未打过的碗记 0 而不是覆盖已有分', () => {
    let s = begin();
    s = reducer(s, { type: 'settle', result: { found: true, left: 30, misses: 0, hintsUsed: 0 } });
    const good = s.scores[0];
    s = reducer(s, { type: 'begin', level: 0, seconds: 60 });
    s = reducer(s, { type: 'skip' });
    expect(s.scores[0]).toBe(good);
    expect(s.scores[1]).toBeNull();
  });

  it('打完四碗才算 cleared，advance 指向下一碗', () => {
    let s = begin();
    s = reducer(s, { type: 'settle', result: { found: true, left: 20, misses: 1, hintsUsed: 0 } });
    expect(advance(s)).toBe(1);
    expect(isOver(s)).toBe(false);
    for (let i = 1; i < N; i++) {
      s = reducer(s, { type: 'begin', level: i, seconds: LEVELS[i]!.seconds });
      s = reducer(s, { type: 'skip' });
    }
    expect(isOver(s)).toBe(true);
    expect(advance(s)).toBeNull();
    expect(total(s)).toBeGreaterThan(0);
    s = reducer(s, { type: 'cleared' });
    expect(s.phase).toBe('cleared');
    expect(total(reducer(s, { type: 'restart' }))).toBe(0);
  });
});
