import { recordTotal } from '@/lib/leaderboard';
import { withBase } from '@/lib/url';
import { advance, canHint, initialState, isOver, reducer, total } from './session';
import { classifyTap } from './hit';
import { createSampler } from './sampler';
import { buildRound } from './round';
import { drawScene } from './render';
import { hintRing, reveal, ripple, stamp } from './fx';
import { AUDIO_MUTE_EVENT, getAudio, setMuted } from './audio';
import { remaining, wallClock } from './clock';
import { createRng, rankOf, RULES, TAUNTS } from '../levels';
import type { Level, Sliver } from './types';
import type { Effect } from './fx';
import type { Action, CurtainMode, GameState, Tone } from './session';

export interface MountOptions {
  slug: string;
  levels: Level[];
  /** 画布边长，等于底图像素 */
  size?: number;
}

const q = <T extends HTMLElement>(root: HTMLElement, sel: string) => root.querySelector<T>(sel);
const fmt = (n: number) => String(n).padStart(4, '0');
const priceList = (levels: Level[]) => levels.map((lv) => `<s>${lv.no}</s>${lv.name} <b>${lv.seconds}s</b><br>`).join('');

/**
 * 挂载点 —— 这款游戏中唯一接触 DOM 的模块。
 * 几何 / 取样 / 选点 / 配色 / 计分 / 状态机都在 engine 里，是纯函数，可单测、可整体替换。
 */
export function mount(root: HTMLElement, opts: MountOptions): () => void {
  const size = opts.size ?? 1024;
  const levels = opts.levels;
  const audio = getAudio();

  const stage = q<HTMLCanvasElement>(root, '[data-stage]');
  const bowl = q(root, '[data-bowl]');
  const curtain = q(root, '[data-curtain]');
  const lensBox = q(root, '[data-lens-box]');
  const lensCanvas = q<HTMLCanvasElement>(root, '[data-lens-canvas]');
  if (!stage || !bowl || !curtain || !lensBox || !lensCanvas) return () => {};

  const el = {
    stage,
    bowl,
    curtain,
    title: q(root, '[data-curtain-title]')!,
    sub: q(root, '[data-curtain-sub]')!,
    receipt: q(root, '[data-curtain-receipt]')!,
    btn: q<HTMLButtonElement>(root, '[data-curtain-btn]')!,
    lutNo: q(root, '[data-lut-no]')!,
    lutName: q(root, '[data-lut-name]')!,
    clock: q(root, '[data-clock]')!,
    msg: q(root, '[data-msg]')!,
    hint: q<HTMLButtonElement>(root, '[data-hint]')!,
    hintLeft: q(root, '[data-hint-left]')!,
    lensBtn: q<HTMLButtonElement>(root, '[data-lens-toggle]')!,
    retry: q<HTMLButtonElement>(root, '[data-retry]')!,
    skip: q<HTMLButtonElement>(root, '[data-skip]')!,
    /** 可选：游戏内静音按钮，与页头共用一条总线 */
    mute: q<HTMLButtonElement>(root, '[data-sound-toggle]'),
    lensBox,
    lensCanvas,
    siteTotal: q(root.ownerDocument!.documentElement, '[data-site-total]'),
  };

  const ctx = stage.getContext('2d')!;
  const lctx = lensCanvas.getContext('2d')!;
  const comp = document.createElement('canvas');
  comp.width = comp.height = size;
  const cctx = comp.getContext('2d', { willReadFrequently: true })!;

  /** 每碗一份底图 + 取样器，解码一次后常驻 */
  const prepared = new Map<string, { base: HTMLCanvasElement; sampler: ReturnType<typeof createSampler> }>();

  let state: GameState = initialState(levels.length);
  let round: { pick: Sliver; decoys: Sliver[] } | null = null;
  let fx: Effect[] = [];
  let raf = 0;
  let deadline = 0;
  let lastSecond = -1;
  let lensOn = false;
  let pausedAt = 0;
  let alive = true;

  /* ── 状态出口 ─────────────────────────────────────────────────── */
  const dispatch = (a: Action) => {
    state = reducer(state, a);
    sync();
  };

  function sync() {
    const lv = levels[state.level]!;
    const playing = state.phase === 'playing';
    el.lutNo.textContent = lv.no;
    el.lutName.textContent = lv.name;
    el.clock.textContent = String(Math.ceil(state.secondsLeft));
    el.hintLeft.textContent = String(state.hintsLeft);
    el.hint.disabled = !canHint(state);
    el.bowl.classList.toggle('is-playing', playing);
    el.bowl.classList.toggle('is-locked', !playing);
    el.bowl.classList.toggle('is-urgent', playing && state.secondsLeft <= 10);
    el.stage.setAttribute('aria-disabled', String(!playing));
    renderBoard();
    if (el.siteTotal) el.siteTotal.textContent = fmt(total(state));
  }

  let msgTimer = 0;
  function say(text: string, tone: Tone = '') {
    el.msg.textContent = text;
    el.msg.dataset.tone = tone;
    el.msg.classList.add('is-show');
    window.clearTimeout(msgTimer);
    msgTimer = window.setTimeout(() => el.msg.classList.remove('is-show'), 2600);
  }

  /** 黑板菜单与窄屏托盘共享 data-level，一处状态渲染两处 */
  function renderBoard() {
    for (const node of root.querySelectorAll<HTMLElement>('[data-level]')) {
      const i = Number(node.dataset.level);
      const sc = state.scores[i];
      node.classList.toggle('is-current', i === state.level);
      node.classList.toggle('is-done', sc !== null);
      node.setAttribute('aria-current', i === state.level ? 'true' : 'false');
      const price = node.querySelector<HTMLElement>('[data-price]');
      if (price) price.textContent = sc === null ? `${levels[i]!.seconds}s` : `+${sc}`;
      node.dataset.sc = sc === null ? '' : `+${sc}`;
      const nm = node.querySelector<HTMLElement>('[data-state]');
      if (nm) nm.dataset.state = sc !== null ? ' ✓ 已过' : i === state.level ? ' · 上桌中' : '';
    }
  }

  /* ── 底图与画面 ───────────────────────────────────────────────── */
  function loadImage(src: string) {
    return new Promise<HTMLImageElement>((res, rej) => {
      const img = new Image();
      img.onload = () => res(img);
      img.onerror = () => rej(new Error(`底图加载失败：${src}`));
      img.src = src;
    });
  }

  async function prepare(lv: Level) {
    const hit = prepared.get(lv.id);
    if (hit) return hit;
    const img = await loadImage(withBase(lv.image));
    const base = document.createElement('canvas');
    base.width = base.height = size;
    const bctx = base.getContext('2d', { willReadFrequently: true })!;
    bctx.drawImage(img, 0, 0, size, size);
    const entry = { base, sampler: createSampler(bctx.getImageData(0, 0, size, size)) };
    prepared.set(lv.id, entry);
    return entry;
  }

  function paintComp() {
    ctx.clearRect(0, 0, size, size);
    ctx.drawImage(comp, 0, 0);
    const now = wallClock.now();
    for (const f of fx) f.draw(ctx, now);
  }

  function composite() {
    const entry = prepared.get(levels[state.level]!.id);
    if (!entry) return;
    cctx.setTransform(1, 0, 0, 1, 0, 0);
    cctx.globalAlpha = 1;
    cctx.filter = 'none';
    cctx.globalCompositeOperation = 'source-over';
    cctx.clearRect(0, 0, size, size);
    cctx.drawImage(entry.base, 0, 0);
    if (round) drawScene(cctx, round.decoys, round.pick);
    paintComp();
  }

  /** 单条 rAF 流水线：倒计时 + 动效；没活干就自动停 */
  function pump() {
    if (raf || !alive) return;
    raf = wallClock.raf(step);
  }
  function step(t: number) {
    raf = 0;
    fx = fx.filter((f) => f.until > t);
    if (state.phase === 'playing') advanceClock(t);
    paintComp();
    if (state.phase === 'playing' || fx.length) pump();
  }

  function advanceClock(t: number) {
    const lv = levels[state.level]!;
    const left = remaining(deadline, t, lv.seconds);
    const s = Math.ceil(left);
    if (s !== lastSecond) {
      lastSecond = s;
      if (s > 0 && s <= 5) audio.cue('tick');
      el.clock.textContent = String(s);
      el.bowl.classList.toggle('is-urgent', s <= 10);
    }
    if (left <= 0) {
      dispatch({ type: 'tick', secondsLeft: 0 });
      settle(false);
    }
  }

  /* ── 一局 ─────────────────────────────────────────────────────── */
  async function startLevel(i: number) {
    const lv = levels[i]!;
    let entry: Awaited<ReturnType<typeof prepare>>;
    try {
      entry = await prepare(lv);
    } catch (err) {
      say(String(err instanceof Error ? err.message : err), 'bad');
      return;
    }
    if (!alive) return;
    round = buildRound(entry.sampler, lv.pick, lv.decoys, createRng((Date.now() & 0x7fffffff) + i), { topClear: 130 });
    fx = [];
    lastSecond = -1;
    dispatch({ type: 'begin', level: i, seconds: lv.seconds });
    composite();
    deadline = wallClock.now() + lv.seconds * 1000;
    el.curtain.hidden = true;
    pump();
  }

  /** 幕布后面先把第一碗铺好，避免白屏 */
  async function preview() {
    try {
      await prepare(levels[0]!);
      composite();
    } catch {
      /* 底图没回来也不影响开场文案 */
    }
  }

  function receipt(lv: Level, points: number, found: boolean, left: number) {
    return `<s>${found ? '找到' : '超时'} · ${lv.name}</s>用时 <b>${(lv.seconds - left).toFixed(1)}s</b>
      <br>误敲 <b>${state.misses}</b> · 提示 <b>${state.hintsUsed}</b>
      <br>本碗得分 <b>${found ? `+${points}` : '+0'}</b>`;
  }

  function settle(found: boolean) {
    if (state.phase === 'settled' || state.phase === 'cleared') return;
    const lv = levels[state.level]!;
    const left = found ? remaining(deadline, wallClock.now(), lv.seconds) : 0;
    deadline = 0;
    dispatch({ type: 'settle', result: { found, left, misses: state.misses, hintsUsed: state.hintsUsed } });
    recordTotal(opts.slug, total(state));
    const points = state.scores[state.level] ?? 0;
    if (found && round) {
      audio.cue('clear');
      fx.push(...stamp(round.pick, 1200));
      pump();
      showCurtain('找到了', `${lv.name}：那根就是它 —— 幌子只像了七成`, receipt(lv, points, true, left), nextLabel(), 'next');
    } else {
      audio.cue('over');
      if (round) fx.push(reveal(round.pick, '牙签在这儿', 1500));
      pump();
      showCurtain('这碗卖完了', '下次从碗边往中心找，注意竹头那一点青。', receipt(lv, 0, false, 0), nextLabel(), 'next');
    }
  }

  const nextLabel = () => (isOver(state) ? '看总价' : `上${levels[advance(state) ?? 0]!.no}`);

  function showCurtain(title: string, sub: string, rec: string, btn: string, mode: CurtainMode) {
    el.title.textContent = title;
    el.title.dataset.tone = mode === 'final' || title === '找到了' ? 'hot' : '';
    el.sub.textContent = sub;
    el.receipt.innerHTML = rec;
    el.btn.textContent = btn;
    el.curtain.dataset.mode = mode;
    el.curtain.hidden = false;
    el.btn.focus({ preventScroll: true });
  }

  function finalCurtain() {
    deadline = 0;
    dispatch({ type: 'cleared' });
    const t = total(state);
    recordTotal(opts.slug, t);
    audio.cue('clear');
    showCurtain(
      rankOf(t),
      '四碗都上完了。这一轮的总分：',
      `${levels.map((lv, i) => `<s>${lv.name}</s>得分 <b>${state.scores[i] ?? '—'}</b><br>`).join('')}<s style="margin-top:8px">合计</s><b>${fmt(t)}</b>`,
      '再来一轮',
      'final',
    );
  }

  function curtainAction() {
    const mode = (el.curtain.dataset.mode ?? 'next') as CurtainMode;
    audio.cue('begin');
    if (mode === 'final') {
      dispatch({ type: 'restart' });
      void startLevel(Math.floor(Math.random() * levels.length));
      return;
    }
    if (mode === 'resume') {
      dispatch({ type: 'resume' });
      deadline = wallClock.now() + pausedAt * 1000;
      lastSecond = -1;
      el.curtain.hidden = true;
      pump();
      return;
    }
    const next = advance(state);
    if (next === null) finalCurtain();
    else void startLevel(next);
  }

  /* ── 工具 ─────────────────────────────────────────────────────── */
  function useHint() {
    if (!canHint(state) || !round) return;
    dispatch({ type: 'hint' });
    fx.push(hintRing(round.pick));
    pump();
    audio.cue('tick');
    say(`圈了一下 —— 这刀扣 ${RULES.perHint} 分。`, 'bad');
  }

  function toggleLens() {
    lensOn = !lensOn;
    el.lensBtn.setAttribute('aria-pressed', String(lensOn));
    el.lensBox.hidden = !lensOn;
    say(lensOn ? '放大镜已开 —— 移动手指或鼠标看细节。' : '放大镜收了。');
  }

  function skip() {
    if (state.phase === 'ready') return;
    dispatch({ type: 'skip' });
    audio.cue('miss');
    say('这碗撤了，记 0 分。');
    const next = advance(state);
    if (next === null) finalCurtain();
    else void startLevel(next);
  }

  function pause() {
    if (state.phase !== 'playing') return;
    pausedAt = remaining(deadline, wallClock.now(), levels[state.level]!.seconds);
    deadline = 0;
    dispatch({ type: 'pause' });
    showCurtain('灶上歇会儿', `按继续接着找，时间停在 ${Math.ceil(pausedAt)} 秒。`, '', '继续', 'resume');
  }

  const toImage = (e: PointerEvent) => {
    const r = el.stage.getBoundingClientRect();
    return { x: ((e.clientX - r.left) / r.width) * size, y: ((e.clientY - r.top) / r.height) * size };
  };

  function moveLens(e: PointerEvent) {
    if (!lensOn) return;
    const p = toImage(e);
    const span = el.lensCanvas.width / 3;
    lctx.setTransform(1, 0, 0, 1, 0, 0);
    lctx.fillStyle = '#141010';
    lctx.fillRect(0, 0, el.lensCanvas.width, el.lensCanvas.height);
    lctx.imageSmoothingEnabled = false;
    lctx.drawImage(comp, p.x - span / 2, p.y - span / 2, span, span, 0, 0, el.lensCanvas.width, el.lensCanvas.height);
    const box = 150;
    el.lensBox.style.left = `${Math.min(Math.max(e.clientX - box / 2, 8), window.innerWidth - box - 8)}px`;
    el.lensBox.style.top = `${Math.max(8, e.clientY - box / 2)}px`;
  }

  function onTap(e: PointerEvent) {
    if (state.phase !== 'playing' || !round) return;
    e.preventDefault();
    const p = toImage(e);
    const { tap } = classifyTap(p, round.pick, round.decoys);
    dispatch({ type: 'tap', tap });
    if (tap === 'hit') {
      settle(true);
      return;
    }
    fx.push(ripple(p, tap === 'decoy' ? '#E5B93F' : '#CE3B22'));
    pump();
    audio.cue(tap === 'decoy' ? 'decoy' : 'miss');
    el.bowl.classList.remove('is-shake');
    void el.bowl.offsetWidth;
    el.bowl.classList.add('is-shake');
    say(tap === 'near' ? '近了，再准一点点。' : TAUNTS[state.misses % TAUNTS.length]!, 'bad');
  }

  /* ── 事件绑定（统一登记，卸载时全部摘掉） ────────────────────── */
  const bindings: Array<[EventTarget, string, (e: Event) => void]> = [];
  const bind = (target: EventTarget, type: string, fn: (e: Event) => void) => {
    target.addEventListener(type, fn);
    bindings.push([target, type, fn]);
  };

  bind(el.stage, 'pointerdown', (e) => onTap(e as PointerEvent));
  bind(el.stage, 'pointermove', (e) => moveLens(e as PointerEvent));
  bind(el.btn, 'click', curtainAction);
  bind(el.hint, 'click', useHint);
  bind(el.retry, 'click', () => {
    if (state.phase !== 'playing') return;
    say('重新下面，签子换了个位置。');
    void startLevel(state.level);
  });
  bind(el.skip, 'click', skip);
  bind(el.lensBtn, 'click', toggleLens);
  if (el.mute) bind(el.mute, 'click', () => setMuted(!audio.muted));
  bind(window, 'keydown', (e) => {
    const k = e as KeyboardEvent;
    if (k.target instanceof HTMLInputElement || k.metaKey || k.ctrlKey) return;
    const n = Number(k.key);
    if (n >= 1 && n <= levels.length) void startLevel(n - 1);
    else if (k.key.toLowerCase() === 'h') useHint();
    else if (k.key.toLowerCase() === 'm') toggleLens();
    else if (k.key === 'Escape') pause();
    else if ((k.key === 'Enter' || k.key === ' ') && !el.curtain.hidden && document.activeElement !== el.btn) {
      k.preventDefault();
      curtainAction();
    }
  });
  const onMute = (e: Event) => {
    const on = (e as CustomEvent<boolean>).detail;
    if (el.mute) {
      el.mute.setAttribute('aria-pressed', String(on));
      el.mute.classList.toggle('is-off', on);
    }
  };
  bind(window, AUDIO_MUTE_EVENT, onMute);

  for (const node of root.querySelectorAll<HTMLElement>('[data-level]')) {
    bind(node, 'click', () => {
      const i = Number(node.dataset.level);
      if (i === state.level && state.phase === 'playing') return;
      void startLevel(i).then(() => {
        audio.cue('begin');
        say(`上桌：${levels[i]!.name}。${levels[i]!.decoys ? '注意有幌子。' : '先绕着边缘看一圈。'}`, 'good');
      });
    });
  }

  /* ── 开场 ─────────────────────────────────────────────────────── */
  onMute({ detail: audio.muted } as CustomEvent<boolean>);
  sync();
  showCurtain('开张', '每碗面里藏一根竹牙签。面、菜、签子同一个色温 —— 只能靠眼睛分辨。', priceList(levels), '开火', 'intro');
  void preview();

  return () => {
    alive = false;
    if (raf) wallClock.cancelRaf(raf);
    bindings.forEach(([t, k, f]) => t.removeEventListener(k, f));
    fx = [];
  };
}
