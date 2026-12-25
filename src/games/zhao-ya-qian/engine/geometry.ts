import type { Profile, Rng, Vec } from './types';

export const clamp = (v: number, lo: number, hi: number) => (v < lo ? lo : v > hi ? hi : v);

/** 区间随机 */
export const rand = (rng: Rng, lo: number, hi: number) => lo + rng() * (hi - lo);

/** 二次贝塞尔 */
export function bezier(p0: Vec, p1: Vec, p2: Vec, t: number): Vec {
  const u = 1 - t;
  return {
    x: u * u * p0.x + 2 * u * t * p1.x + t * t * p2.x,
    y: u * u * p0.y + 2 * u * t * p1.y + t * t * p2.y,
  };
}

/**
 * 签子的轮廓：中段最粗、两头收尖，沿长度有粗细游走（竹丝不匀）。
 * 返回局部坐标（未旋转），法向 nx/ny 供高光与竹纹贴合。
 */
export function profile(len: number, w: number, bend: number, rng: Rng, steps = 32): Profile[] {
  const p0: Vec = { x: -len / 2, y: 0 };
  const p2: Vec = { x: len / 2, y: 0 };
  const p1: Vec = { x: rand(rng, -0.07, 0.07) * len, y: bend };
  const out: Profile[] = [];
  let wob = 1;
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    const c = bezier(p0, p1, p2, t);
    // 端点处前向差分会退化成零向量，改用夹在区间内的中心差分
    const a = bezier(p0, p1, p2, Math.max(0, t - 0.01));
    const b = bezier(p0, p1, p2, Math.min(1, t + 0.01));
    let tx = b.x - a.x;
    let ty = b.y - a.y;
    const m = Math.hypot(tx, ty) || 1;
    tx /= m;
    ty /= m;
    const prof = clamp(Math.min(t / 0.26, (1 - t) / 0.16), 0, 1);
    wob = clamp(wob + rand(rng, -0.085, 0.085), 0.8, 1.18);
    out.push({
      x: c.x,
      y: c.y,
      nx: -ty,
      ny: tx,
      hw: (w / 2) * (0.06 + 0.94 * Math.sqrt(prof)) * wob,
    });
  }
  return out;
}

/** 局部轮廓 → 图片坐标 */
export function toWorld(shape: Profile[], at: Vec, ang: number): Vec[] {
  const co = Math.cos(ang);
  const si = Math.sin(ang);
  return shape.map((p) => ({ x: at.x + p.x * co - p.y * si, y: at.y + p.x * si + p.y * co }));
}

export function distPointSeg(p: Vec, a: Vec, b: Vec): number {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const l2 = dx * dx + dy * dy;
  let t = l2 ? ((p.x - a.x) * dx + (p.y - a.y) * dy) / l2 : 0;
  t = clamp(t, 0, 1);
  return Math.hypot(p.x - (a.x + t * dx), p.y - (a.y + t * dy));
}

/** 点到折线的最短距离 */
export function distToPath(p: Vec, path: Vec[]): number {
  let m = Infinity;
  for (let i = 0; i < path.length - 1; i++) m = Math.min(m, distPointSeg(p, path[i]!, path[i + 1]!));
  return m;
}

/** 只依赖 moveTo/lineTo 的路径绘制器，方便用假对象单测 */
export interface PathSink {
  moveTo(x: number, y: number): void;
  lineTo(x: number, y: number): void;
}

export function traceBody(g: PathSink, shape: Profile[]): void {
  shape.forEach((p, i) => {
    const x = p.x - p.nx * p.hw;
    const y = p.y - p.ny * p.hw;
    i ? g.lineTo(x, y) : g.moveTo(x, y);
  });
  for (let i = shape.length - 1; i >= 0; i--) {
    const p = shape[i]!;
    g.lineTo(p.x + p.nx * p.hw, p.y + p.ny * p.hw);
  }
}
