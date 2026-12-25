export type Cue = 'begin' | 'hit' | 'decoy' | 'miss' | 'tick' | 'clear' | 'over';

export interface AudioBus {
  cue(c: Cue): void;
  setMuted(m: boolean): void;
  readonly muted: boolean;
  dispose(): void;
}

type Tone = { f: number; d: number; type?: OscillatorType; v?: number; to?: number };

/** 音序表：不同反馈配不同的短音，不加载任何音频文件 */
const SCORE: Record<Cue, Tone[]> = {
  begin: [{ f: 520, d: 0.12, type: 'triangle', v: 0.2, to: 780 }],
  hit: [{ f: 760, d: 0.1, type: 'triangle', v: 0.3 }, { f: 1180, d: 0.16, type: 'triangle', v: 0.26 }],
  decoy: [{ f: 300, d: 0.09, type: 'square', v: 0.11, to: 220 }],
  miss: [{ f: 190, d: 0.11, v: 0.22, to: 120 }],
  tick: [{ f: 1400, d: 0.05, type: 'square', v: 0.07 }],
  clear: [{ f: 660, d: 0.18, type: 'triangle', v: 0.22 }, { f: 880, d: 0.18, type: 'triangle', v: 0.22 }, { f: 1320, d: 0.2, type: 'triangle', v: 0.22 }],
  over: [{ f: 300, d: 0.5, v: 0.22, to: 90 }],
};

/** 真·音效：懒建 AudioContext，浏览器不允许时静默降级 */
export function createAudioBus(initialMuted = false): AudioBus {
  let ctx: AudioContext | null = null;
  let muted = initialMuted;

  const tone = (t: Tone, at: number) => {
    if (!ctx) return;
    const o = ctx.createOscillator();
    const g = ctx.createGain();
    o.type = t.type ?? 'sine';
    o.frequency.setValueAtTime(t.f, at);
    if (t.to) o.frequency.exponentialRampToValueAtTime(t.to, at + t.d);
    g.gain.setValueAtTime(0.0001, at);
    g.gain.exponentialRampToValueAtTime(t.v ?? 0.2, at + 0.012);
    g.gain.exponentialRampToValueAtTime(0.0001, at + t.d);
    o.connect(g).connect(ctx.destination);
    o.start(at);
    o.stop(at + t.d + 0.02);
  };

  return {
    get muted() {
      return muted;
    },
    setMuted(m: boolean) {
      muted = m;
    },
    cue(c: Cue) {
      if (muted) return;
      try {
        const Ctor = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
        if (!Ctor) return;
        ctx ??= new Ctor();
        if (ctx.state === 'suspended') void ctx.resume();
        let at = ctx.currentTime;
        for (const t of SCORE[c]) {
          tone(t, at);
          at += c === 'clear' ? 0.11 : 0;
        }
      } catch {
        /* 音频不可用时不影响玩法 */
      }
    },
    dispose() {
      void ctx?.close();
      ctx = null;
    },
  };
}

/** 无副作用替身：单测与 prefers-reduced-motion 场景可用 */
export const silentAudio: AudioBus = {
  muted: true,
  cue() {},
  setMuted() {},
  dispose() {},
};

export const AUDIO_MUTE_EVENT = 'audio:mute';
const MUTE_KEY = 'zhao-ya-qian.muted';

let shared: AudioBus | null = null;

const persisted = () => {
  try {
    return globalThis.localStorage?.getItem(MUTE_KEY) === '1';
  } catch {
    return false;
  }
};

/** 全站共用一条音频总线：页头的静音开关和游戏内的开关指向同一个实例 */
export function getAudio(): AudioBus {
  shared ??= createAudioBus(persisted());
  return shared;
}

/** 统一切静音：落盘 + 广播，其它 UI 跟随 */
export function setMuted(on: boolean): void {
  const bus = getAudio();
  bus.setMuted(on);
  try {
    globalThis.localStorage?.setItem(MUTE_KEY, on ? '1' : '0');
  } catch {
    /* 隐私模式只保留内存态 */
  }
  window.dispatchEvent(new CustomEvent(AUDIO_MUTE_EVENT, { detail: on }));
}

export const isMuted = () => getAudio().muted;
