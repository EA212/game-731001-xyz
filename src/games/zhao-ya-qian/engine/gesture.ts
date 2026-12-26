import { TOUCH } from '../levels';
import type { Vec } from './types';

/**
 * 手势判别：把一次「按下 → 抬起」翻译成「下针」还是「白划了一下」。
 *
 * 判分曾经发生在 pointerdown 上，于是手机上三件事全崩：
 * 想按住拖动拿放大镜 → 先吃一发误敲扣分；想上滑翻页 → 也算一次敲击；
 * 落点被指尖挡住、抬手才发现点歪 → 已经扣完了。
 * 所以按下只登记，抬起才定性，位移过线的按拖动处理（放大镜开着时除外，见 aim）。
 * 纯函数，鼠标与触摸走同一条路。
 */

/** 一次按压的起点（CSS 像素，即 clientX/clientY 量纲） */
export interface Press {
  x: number;
  y: number;
  /** pointerId：多指同时按的时候只认第一根 */
  id: number;
}

export type GestureKind = 'tap' | 'drag';

export interface Gesture {
  kind: GestureKind;
  /** 下针点（CSS 像素）。aim 模式下取抬手处 —— 拖到哪儿就是瞄准到哪儿 */
  at: Vec;
}

export interface GestureOptions {
  /** 超过这个位移算拖动（CSS 像素） */
  slop?: number;
  /** 放大镜/瞄准模式：拖动是有效瞄准动作，抬手就在准星处下针 */
  aim?: boolean;
}

export function gestureOf(down: Press, up: Vec, opts: GestureOptions = {}): Gesture {
  const slop = opts.slop ?? TOUCH.slopCss;
  const moved = Math.hypot(up.x - down.x, up.y - down.y) > slop;
  if (opts.aim) return { kind: 'tap', at: moved ? up : { x: down.x, y: down.y } };
  return moved ? { kind: 'drag', at: up } : { kind: 'tap', at: { x: down.x, y: down.y } };
}

export interface Box {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

/** 抬手点还在不在盆面里：甩出画面外不该算一次误敲 */
export const within = (p: Vec, b: Box) =>
  p.x >= b.left && p.x <= b.right && p.y >= b.top && p.y <= b.bottom;
