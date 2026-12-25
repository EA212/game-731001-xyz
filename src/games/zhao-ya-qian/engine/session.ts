import { RULES } from '../levels';
import { isCleared, nextPending, scoreRound, totalOf } from './scoring';
import type { RoundResult } from './scoring';

export type Tap = 'hit' | 'near' | 'decoy' | 'miss';
export type Phase = 'ready' | 'playing' | 'paused' | 'settled' | 'cleared';
/** 幕布语义：开场 / 下一碗 / 结算 / 继续，决定按钮点了干什么 */
export type CurtainMode = 'intro' | 'next' | 'final' | 'resume';
/** 提示语气，交给 CSS 决定颜色 */
export type Tone = 'good' | 'bad' | '';

export interface GameState {
  phase: Phase;
  level: number;
  secondsLeft: number;
  misses: number;
  hintsLeft: number;
  hintsUsed: number;
  /** 每碗最好成绩；未打过为 null */
  scores: (number | null)[];
  /** 最后一敲的反馈，驱动提示语 */
  lastTap: Tap | null;
  levelCount: number;
}

export type Action =
  | { type: 'begin'; level: number; seconds: number }
  | { type: 'tick'; secondsLeft: number }
  | { type: 'tap'; tap: Tap }
  | { type: 'hint' }
  | { type: 'pause' }
  | { type: 'resume' }
  | { type: 'settle'; result: RoundResult }
  | { type: 'skip' }
  | { type: 'cleared' }
  | { type: 'restart' };

export const initialState = (levelCount: number): GameState => ({
  phase: 'ready',
  level: 0,
  secondsLeft: 0,
  misses: 0,
  hintsLeft: RULES.hintsPerLevel,
  hintsUsed: 0,
  scores: Array.from({ length: levelCount }, () => null),
  lastTap: null,
  levelCount,
});

const fresh = (s: GameState, level: number, seconds: number): GameState => ({
  ...s,
  phase: 'playing',
  level,
  secondsLeft: seconds,
  misses: 0,
  hintsLeft: RULES.hintsPerLevel,
  hintsUsed: 0,
  lastTap: null,
});

/** 纯函数状态机：视图只 dispatch，不改数据 */
export function reducer(s: GameState, a: Action): GameState {
  switch (a.type) {
    case 'begin':
      return fresh(s, a.level, a.seconds);
    case 'tick': {
      if (s.phase !== 'playing') return s;
      const secondsLeft = Math.max(0, a.secondsLeft);
      return secondsLeft === 0 ? { ...s, secondsLeft: 0, phase: 'settled' } : { ...s, secondsLeft };
    }
    case 'tap':
      return {
        ...s,
        lastTap: a.tap,
        misses: a.tap === 'hit' ? s.misses : s.misses + 1,
      };
    case 'hint':
      if (s.phase !== 'playing' || s.hintsLeft <= 0) return s;
      return { ...s, hintsLeft: s.hintsLeft - 1, hintsUsed: s.hintsUsed + 1 };
    case 'pause':
      return s.phase === 'playing' ? { ...s, phase: 'paused' } : s;
    case 'resume':
      return s.phase === 'paused' ? { ...s, phase: 'playing' } : s;
    case 'settle': {
      const points = scoreRound(a.result);
      const scores = [...s.scores];
      scores[s.level] = Math.max(points, scores[s.level] ?? 0);
      return { ...s, phase: 'settled', scores, secondsLeft: a.result.left };
    }
    case 'skip': {
      const scores = [...s.scores];
      if (scores[s.level] === null) scores[s.level] = 0;
      return { ...s, phase: 'settled', scores };
    }
    case 'cleared':
      return { ...s, phase: 'cleared' };
    case 'restart':
      return initialState(s.levelCount);
    default:
      return s;
  }
}

/** 视图查询：还能不能操作 */
export const canPlay = (s: GameState) => s.phase === 'playing';
export const canHint = (s: GameState) => s.phase === 'playing' && s.hintsLeft > 0;
export const isOver = (s: GameState) => isCleared(s.scores);
export const total = (s: GameState) => totalOf(s.scores);
export const advance = (s: GameState) => nextPending(s.scores);
