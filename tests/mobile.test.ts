import { describe, expect, it } from 'vitest';
import {
  hudClear,
  lensCrop,
  overlayAnchor,
  pxPerCss,
  tierForDisplay,
  toleranceFor,
} from '@/games/zhao-ya-qian/engine/display';
import { gestureOf, within } from '@/games/zhao-ya-qian/engine/gesture';
import { classifyTap } from '@/games/zhao-ya-qian/engine/hit';
import { makeSliver } from '@/games/zhao-ya-qian/engine/sliver';
import { createSampler } from '@/games/zhao-ya-qian/engine/sampler';
import { createRng, TOUCH, LEVELS } from '@/games/zhao-ya-qian/levels';
import type { Pixels } from '@/games/zhao-ya-qian/engine/sampler';

const flat = (size = 256): Pixels => ({
  data: new Uint8ClampedArray(size * size * 4).fill(140),
  width: size,
  height: size,
});

const sliverAt = (tier = LEVELS[3]!.pick, at = { x: 600, y: 600 }) =>
  makeSliver(createSampler(flat()), at, tier, false, createRng(7));

describe('屏幕折算', () => {
  it('手机盆面越小，1 CSS px 折出的图像像素越多', () => {
    expect(pxPerCss(1024, 342)).toBeGreaterThan(pxPerCss(1024, 786));
    expect(pxPerCss(1024, 0)).toBe(1024);
  });

  it('窄屏抬细度：签子按 tier 宽度是看不见的，折算后至少 2.2 CSS px', () => {
    const ppc = pxPerCss(1024, 342);
    const t = tierForDisplay(LEVELS[3]!.pick, ppc);
    expect(t.w).toBeGreaterThan(LEVELS[3]!.pick.w);
    expect(t.len).toBe(LEVELS[3]!.pick.len);
    expect(t.con).toBe(LEVELS[3]!.pick.con);
    // 桌面（ppc≈1.3）不该被改动，否则等于偷偷降低难度
    expect(tierForDisplay(LEVELS[3]!.pick, pxPerCss(1024, 786))).toBe(LEVELS[3]!.pick);
  });

  it('命中容差补的是手指误差，且有上限', () => {
    const ppc = pxPerCss(1024, 342);
    const s = sliverAt();
    const { pad, near } = toleranceFor(s, ppc);
    expect(pad).toBeGreaterThan(0);
    expect(pad).toBeLessThanOrEqual(TOUCH.padCss * ppc);
    expect(s.hit + pad).toBeGreaterThanOrEqual(TOUCH.hitCss * ppc * 0.99);
    expect(near).toBeGreaterThan(s.hit + pad);
    expect(toleranceFor(s, pxPerCss(1024, 786)).pad).toBeLessThan(pad);
  });

  it('补正只加在真签上：幌子半径不变，否则手指误差全变成误敲', () => {
    const ppc = pxPerCss(1024, 342);
    const pick = sliverAt(LEVELS[3]!.pick, { x: 500, y: 700 });
    const tol = toleranceFor(pick, ppc);
    const { hit: base } = pick;
    expect(classifyTap({ x: 500, y: 700 + base + tol.pad * 0.5 }, pick, [], tol).tap).toBe('hit');
    const decoy = makeSliver(createSampler(flat()), { x: 500, y: 120 }, LEVELS[3]!.pick, true, createRng(2));
    const d = decoy.hit;
    expect(classifyTap({ x: 500 + d + 6, y: 120 }, pick, [decoy], { pad: 0, near: 40 }).tap).not.toBe('decoy');
  });

  it('HUD 避让按实测深度折算，桌面量不到时退回原值 130', () => {
    expect(hudClear(pxPerCss(1024, 786))).toBe(130);
    const ppc = pxPerCss(1024, 342);
    expect(hudClear(ppc, 56)).toBeGreaterThan(hudClear(pxPerCss(1024, 786), 56));
    expect(hudClear(ppc, 56)).toBeGreaterThan(130);
  });

  it('放大镜倍率随屏折算，写死 3 倍在手机上其实是 4.5 倍', () => {
    const span = lensCrop(150, pxPerCss(1024, 342));
    expect(span).toBeGreaterThan(44);
    expect(span).toBeLessThanOrEqual(512);
  });
});

describe('浮层锚点', () => {
  const view = { w: 390, h: 800, inset: 0 };
  const box = 130;

  it('触屏摆在指尖上方，别压在自己的手指底下', () => {
    const a = overlayAnchor({ x: 195, y: 500 }, box, view, true);
    expect(a.y + box).toBeLessThanOrEqual(500);
  });

  it('上方挤不下就翻到下方，且始终留在可视区内', () => {
    const a = overlayAnchor({ x: 195, y: 60 }, box, view, true);
    expect(a.y).toBeGreaterThanOrEqual(8);
    expect(a.y + box).toBeLessThanOrEqual(view.h);
    const side = overlayAnchor({ x: 380, y: 500 }, box, view, true);
    expect(side.x + box).toBeLessThanOrEqual(view.w);
  });

  it('鼠标仍是居中跟随', () => {
    const a = overlayAnchor({ x: 800, y: 300 }, box, { w: 1440, h: 900, inset: 0 }, false);
    expect(a.x).toBeCloseTo(800 - box / 2);
    expect(a.y).toBeCloseTo(300 - box / 2);
  });
});

describe('按下/抬起定性', () => {
  const down = { id: 1, x: 100, y: 100 };

  it('原地按下抬起 = 下针，落在按下处', () => {
    const g = gestureOf(down, { x: 102, y: 101 });
    expect(g.kind).toBe('tap');
    expect(g.at).toEqual({ x: 100, y: 100 });
  });

  it('划过去 = 滚页面，不该扣分', () => {
    expect(gestureOf(down, { x: 100, y: 240 }).kind).toBe('drag');
    expect(within({ x: 400, y: 10 }, { left: 0, top: 0, right: 300, bottom: 300 })).toBe(false);
  });

  it('放大镜（瞄准）模式：拖到哪儿就在哪儿落针', () => {
    const g = gestureOf(down, { x: 200, y: 180 }, { aim: true });
    expect(g.kind).toBe('tap');
    expect(g.at).toEqual({ x: 200, y: 180 });
  });
});
