import { recordTotal } from '@/lib/leaderboard';
import { withBase } from '@/lib/url';
import { advance, canHint, canPlay, initialState, isOver, reducer, total } from './session';
import { classifyTap } from './hit';
import { createSampler } from './sampler';
import { buildRound } from './round';
import { drawScene } from './render';
import { hintRing, reveal, ripple, stamp } from './fx';
import { AUDIO_MUTE_EVENT, getAudio, setMuted } from './audio';
import { remaining, wallClock } from './clock';
import {
  fxScale,
  hudClear,
  lensBoxCss,
  lensCrop,
  lensZoom,
  overlayAnchor,
  pxPerCss,
  tierForDisplay,
  toleranceFor,
} from './display';
import { gestureOf, within, type Press } from './gesture';
import { createRng, rankOf, RULES, TAUNTS, TOUCH } from '../levels';
import type { Level, Sliver, Vec } from './types';
import type { Effect } from './fx';
import type { Action, CurtainMode, GameState, Tone } from './session';

export interface MountOptions {
  slug: string;
  levels: Level[];
  /** 画布边长，等于底图像素（量纲基准，全站的签子尺寸都以它为单位，不随屏幕改） */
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
    hud: q(root, '[data-hud]'),
    lutNo: q(root, '[data-lut-no]')!,
    lutName: q(root, '[data-lut-name]')!,
    clock: q(root, '[data-clock]')!,
    msg: q(root, '[data-msg]')!,
    hint: q<HTMLButtonElement>(root, '[data-hint]')!,
    hintLeft: q(root, '[data-hint-left]')!,
    lensBtn: q<HTMLButtonElement>(root, '[data-lens-toggle]')!,
    pause: q<HTMLButtonElement>(root, '[data-pause]')!,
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

  /** 每碗一份底图像素 + 取样器，解码一次后常驻。
   *  只留 ImageData（取样器也要它），不再另存一张 base canvas —— 四碗面能省一半显存，
   *  低端安卓 / iOS Safari 的画布总量是有上限的。 */
  const prepared = new Map<string, { img: ImageData; sampler: ReturnType<typeof createSampler> }>();

  let state: GameState = initialState(levels.length);
  let round: { pick: Sliver; decoys: Sliver[] } | null = null;
  let fx: Effect[] = [];
  let raf = 0;
  let deadline = 0;
  let lastSecond = -1;
  let lensOn = false;
  let pausedAt = 0;
  let alive = true;
  /** 按下的那一指/那一击：抬起时才定性（见 engine/gesture.ts） */
  let press: Press | null = null;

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
    el.pause.disabled = !playing;
    /* 幕布 / 结算期间把放大镜藏起来，但保留开关状态，下一碗接着用 */
    el.lensBox.hidden = !lensOn || !playing;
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
    /* 中转一张临时画布只为取像素，拿完就丢：常驻的只有 ImageData */
    const buf = document.createElement('canvas');
    buf.width = buf.height = size;
    const bctx = buf.getContext('2d', { willReadFrequently: true })!;
    bctx.drawImage(img, 0, 0, size, size);
    const pixels = bctx.getImageData(0, 0, size, size);
    const entry = { img: pixels, sampler: createSampler(pixels) };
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
    cctx.putImageData(entry.img, 0, 0);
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

  /* ── 显示尺寸折算（手机 1 CSS px ≈ 3 图像 px） ─────────────────── */
  /** 盆面当前显示尺寸；宽为 0 说明还没上屏，退回原图量纲 */
  function metrics() {
    const r = el.stage.getBoundingClientRect();
    return { rect: r, css: r.width || size, ppc: pxPerCss(size, r.width || size) };
  }
  /** HUD 是 CSS 定位的，量出它压住盆面多深，换算成选点避让 */
  function topClear() {
    const { rect, ppc } = metrics();
    const h = el.hud?.getBoundingClientRect();
    return hudClear(ppc, h ? h.bottom - rect.top : 0);
  }
  /** 放大镜边长：盒子平时是 display:none 的，量不出来，所以尺寸由脚本按屏算好后直接落定，
   *  game.css 里的 `--lens` 只是无脚本时的同款兜底 */
  function lensSize() {
    const box = lensBoxCss(window.innerWidth);
    el.lensBox.style.width = `${box}px`;
    el.lensBox.style.height = `${box}px`;
    return box;
  }
  const safeInset = () => {
    const cs = getComputedStyle(document.documentElement);
    const px = (k: string) => Number.parseFloat(cs.getPropertyValue(k)) || 0;
    return Math.max(px('--safe-left'), px('--safe-right'), px('--safe-top'));
  };
  const coarse = (t: string) => t !== 'mouse';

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
    const { ppc } = metrics();
    round = buildRound(entry.sampler, tierForDisplay(lv.pick, ppc), lv.decoys, createRng((Date.now() & 0x7fffffff) + i), {
      topClear: topClear(),
    });
    fx = [];
    lastSecond = -1;
    lensSize();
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
      if (round) fx.push(reveal(round.pick, '牙签在这儿', 1500, undefined, fxScale(metrics().ppc)));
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
    el.bowl.classList.toggle('is-aim', lensOn);
    el.lensBox.hidden = !lensOn || state.phase !== 'playing';
    if (lensOn) lensSize();
    say(lensOn ? '放大镜开了：按住盆面拖动取景，松手就在准星处下这一针。' : '放大镜收了。');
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

  /** auto = 切后台自动按下的暂停，文案区分一下，免得回来不知道发生了什么 */
  function pause(auto = false) {
    if (state.phase !== 'playing') return;
    press = null;
    pausedAt = remaining(deadline, wallClock.now(), levels[state.level]!.seconds);
    deadline = 0;
    dispatch({ type: 'pause' });
    showCurtain(
      auto ? '先替你停表' : '灶上歇会儿',
      auto
        ? `来电 / 切后台不会偷跑时间 —— 回来按继续，还剩 ${Math.ceil(pausedAt)} 秒。`
        : `按继续接着找，时间停在 ${Math.ceil(pausedAt)} 秒。`,
      '',
      '继续',
      'resume',
    );
  }

  /* ── 指针：按下只登记，抬起才判分 ─────────────────────────────── */
  /** CSS 客户端坐标 → 图像像素坐标 */
  const toImage = (p: Vec) => {
    const r = el.stage.getBoundingClientRect();
    return { x: ((p.x - r.left) / (r.width || 1)) * size, y: ((p.y - r.top) / (r.height || 1)) * size };
  };

  /** 画放大镜：取景宽度按屏幕折算，中心一个准星 —— 触屏看不到指尖，准星就是「你会点到哪儿」 */
  function drawLens(at: Vec, type: string) {
    if (!lensOn) return;
    const { ppc } = metrics();
    const box = lensSize();
    const w = el.lensCanvas.width;
    const span = lensCrop(box, ppc, TOUCH, size);
    const q = toImage(at);
    lctx.setTransform(1, 0, 0, 1, 0, 0);
    lctx.fillStyle = '#141010';
    lctx.fillRect(0, 0, w, w);
    lctx.imageSmoothingEnabled = false;
    lctx.drawImage(comp, q.x - span / 2, q.y - span / 2, span, span, 0, 0, w, w);
    lctx.imageSmoothingEnabled = true;
    lctx.strokeStyle = 'rgba(206,59,34,.95)';
    lctx.lineWidth = Math.max(2, w / 90);
    lctx.beginPath();
    lctx.arc(w / 2, w / 2, w * 0.055, 0, Math.PI * 2);
    lctx.moveTo(w / 2, 0);
    lctx.lineTo(w / 2, w * 0.12);
    lctx.moveTo(w / 2, w * 0.88);
    lctx.lineTo(w / 2, w);
    lctx.moveTo(0, w / 2);
    lctx.lineTo(w * 0.12, w / 2);
    lctx.moveTo(w * 0.88, w / 2);
    lctx.lineTo(w, w / 2);
    lctx.stroke();
    el.lensBox.dataset.zoom = lensZoom(span, box, ppc);

    const a = overlayAnchor(
      { x: at.x, y: at.y },
      box,
      { w: window.innerWidth, h: window.innerHeight, inset: safeInset() },
      coarse(type),
    );
    el.lensBox.style.left = `${Math.round(a.x)}px`;
    el.lensBox.style.top = `${Math.round(a.y)}px`;
  }

  function onDown(e: PointerEvent) {
    if (!canPlay(state) || !round || press) return;
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    press = { id: e.pointerId, x: e.clientX, y: e.clientY };
    try {
      el.stage.setPointerCapture(e.pointerId);
    } catch {
      /* 老浏览器没有 capture，抬起时可能收不到事件，宁可漏判也不误扣 */
    }
    if (lensOn) drawLens({ x: e.clientX, y: e.clientY }, e.pointerType);
  }

  function onMove(e: PointerEvent) {
    if (!lensOn) return;
    if (press && e.pointerId !== press.id) return;
    drawLens({ x: e.clientX, y: e.clientY }, e.pointerType);
  }

  /** 抬手：只有「没拖动」或者「开着放大镜瞄准」才下针 */
  function onUp(e: PointerEvent) {
    if (!press || e.pointerId !== press.id) return;
    const down = press;
    press = null;
    if (!canPlay(state) || !round) return;
    const g = gestureOf(down, { x: e.clientX, y: e.clientY }, { aim: lensOn });
    if (g.kind !== 'tap') return;
    const r = el.stage.getBoundingClientRect();
    if (!within(g.at, { left: r.left, top: r.top, right: r.right, bottom: r.bottom })) return;
    strike(toImage(g.at));
  }

  function onCancel(e: PointerEvent) {
    if (press && e.pointerId === press.id) press = null;
  }

  /** 落点已折成图像像素，归类、结算、给反馈 */
  function strike(p: Vec) {
    if (!round) return;
    const { ppc } = metrics();
    const { tap } = classifyTap(p, round.pick, round.decoys, toleranceFor(round.pick, ppc));
    dispatch({ type: 'tap', tap });
    if (tap === 'hit') {
      settle(true);
      return;
    }
    fx.push(ripple(p, tap === 'decoy' ? '#E5B93F' : '#CE3B22', undefined, undefined, fxScale(ppc)));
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

  bind(el.stage, 'pointerdown', (e) => onDown(e as PointerEvent));
  bind(el.stage, 'pointermove', (e) => onMove(e as PointerEvent));
  bind(el.stage, 'pointerup', (e) => onUp(e as PointerEvent));
  bind(el.stage, 'pointercancel', (e) => onCancel(e as PointerEvent));
  bind(el.btn, 'click', curtainAction);
  bind(el.hint, 'click', useHint);
  bind(el.retry, 'click', () => {
    if (state.phase !== 'playing') return;
    say('重新下面，签子换了个位置。');
    void startLevel(state.level);
  });
  bind(el.skip, 'click', skip);
  bind(el.lensBtn, 'click', toggleLens);
  bind(el.pause, 'click', () => pause());
  if (el.mute) bind(el.mute, 'click', () => setMuted(!audio.muted));
  /* 手机上来个电话 / 切出去回微信，回来不该直接判「这碗卖完了」 */
  bind(document, 'visibilitychange', () => {
    if (document.hidden) pause(true);
  });
  bind(window, 'pagehide', () => pause(true));
  /* 转屏 / 分栏后盆面尺寸变了：放大镜按新宽度重算（命中容差是每次按下现量的，不用管） */
  bind(window, 'resize', () => {
    if (lensOn) lensSize();
  });
  bind(window, 'keydown', (e) => {
    const k = e as KeyboardEvent;
    if (k.target instanceof HTMLInputElement || k.metaKey || k.ctrlKey) return;
    const n = Number(k.key);
    if (n >= 1 && n <= levels.length) void startLevel(n - 1);
    else if (k.key.toLowerCase() === 'h') useHint();
    else if (k.key.toLowerCase() === 'm') toggleLens();
    else if (k.key === 'Escape' || k.key.toLowerCase() === 'p') pause();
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
