import { traceBody } from './geometry';
import type { Sliver } from './types';

/** 只用到这几个 2D 能力；用结构类型声明，方便替换实现或写假对象测试 */
export interface Ctx2D {
  save(): void;
  restore(): void;
  translate(x: number, y: number): void;
  rotate(a: number): void;
  beginPath(): void;
  closePath(): void;
  moveTo(x: number, y: number): void;
  lineTo(x: number, y: number): void;
  ellipse(x: number, y: number, r: number, s2: number, rot: number, a0: number, a1: number): void;
  fillRect(x: number, y: number, w: number, h: number): void;
  fill(): void;
  stroke(): void;
  createLinearGradient(x0: number, y0: number, x1: number, y1: number): {
    addColorStop(o: number, c: string): void;
  };
  fillStyle: unknown;
  strokeStyle: unknown;
  lineWidth: number;
  globalAlpha: number;
  filter: string;
  globalCompositeOperation: string;
}

const rgb = (c: [number, number, number], a = 1) =>
  a >= 1 ? `rgb(${c[0] | 0},${c[1] | 0},${c[2] | 0})` : `rgba(${c[0] | 0},${c[1] | 0},${c[2] | 0},${a})`;

/** 暗色描边/竹纹用的“比底色更暗的一版” */
const darker = (c: [number, number, number], by: number): [number, number, number] => [
  Math.max(0, c[0] - by),
  Math.max(0, c[1] - by * 1.1),
  Math.max(0, c[2] - by * 0.9),
];

/**
 * 画一根签子（可整体替换的渲染层）。
 * 软化边缘 + 断续高光 + 方向一致的投影，让它看起来是照片里的东西而不是矢量贴纸。
 */
export function drawSliver(g: Ctx2D, s: Sliver): void {
  const base = s.fill.stops[0]!.rgb;
  const ink = rgb(darker(base, 31), 0.3);
  g.save();
  g.translate(s.x, s.y);
  g.rotate(s.ang);
  g.globalAlpha = s.isDecoy ? 0.93 : 0.98;

  // 1. 投影：虚边 + 贴合接触影，方向不随签子旋转
  if (s.fill.shade > 0) {
    g.save();
    g.rotate(-s.ang);
    g.translate(2.4, 3.4);
    g.filter = 'blur(2.4px)';
    g.fillStyle = `rgba(0,0,0,${(s.fill.shade * 0.55).toFixed(3)})`;
    g.beginPath();
    traceBody(g, s.shape);
    g.fill();
    g.save();
    g.translate(-1.2, -1.6);
    g.filter = 'blur(0.9px)';
    g.fillStyle = `rgba(0,0,0,${(s.fill.shade * 0.5).toFixed(3)})`;
    g.beginPath();
    traceBody(g, s.shape);
    g.fill();
    g.restore();
    g.restore();
  }

  // 2. 签身 + 3. 圆柱感
  g.save();
  g.filter = 'blur(0.45px)';
  const grd = g.createLinearGradient(-s.len / 2, 0, s.len / 2, 0);
  for (const st of s.fill.stops) grd.addColorStop(st.at, rgb(st.rgb));
  g.fillStyle = grd;
  g.beginPath();
  traceBody(g, s.shape);
  g.fill();

  const [h0, h1] = s.fill.hi;
  g.globalCompositeOperation = 'source-atop';
  const cross = g.createLinearGradient(0, -s.w / 2, 0, s.w / 2);
  cross.addColorStop(0, 'rgba(0,0,0,.20)');
  cross.addColorStop(0.3, `rgba(255,252,238,${s.isDecoy ? 0.16 : 0.3})`);
  cross.addColorStop(0.55, 'rgba(255,250,232,.05)');
  cross.addColorStop(1, 'rgba(0,0,0,.26)');
  g.filter = 'blur(0.7px)';
  g.fillStyle = cross;
  g.fillRect(-s.len / 2 - 4, -s.w, s.len + 8, s.w * 2);
  g.restore();

  // 4. 竹纹：一条断续暗丝 + 几粒竹节斑
  g.save();
  g.filter = 'blur(0.35px)';
  g.strokeStyle = ink;
  g.lineWidth = 0.55;
  g.beginPath();
  s.shape.forEach((p, i) => {
    const t = i / (s.shape.length - 1);
    const f = t < h0 || t > h1 ? -0.3 : 0.34;
    const x = p.x + p.nx * p.hw * f;
    const y = p.y + p.ny * p.hw * f;
    i ? g.lineTo(x, y) : g.moveTo(x, y);
  });
  g.stroke();
  g.fillStyle = ink;
  for (const [fx, fy, r] of s.fill.flecks) {
    const p = s.shape[Math.round((fx * 0.5 + 0.5) * (s.shape.length - 1))]!;
    g.beginPath();
    g.ellipse(
      p.x + p.nx * p.hw * fx * 0.6,
      p.y + p.ny * p.hw * fy * 0.6,
      Math.max(0.35, s.w * 0.13 * r),
      Math.max(0.3, s.w * 0.1 * r),
      0,
      0,
      6.3,
    );
    g.fill();
  }

  // 5. 断掉的亮丝 —— 反光不会是完整一条
  g.strokeStyle = `rgba(255,251,240,${s.isDecoy ? 0.14 : 0.3})`;
  g.lineWidth = Math.max(0.6, s.w * 0.19);
  g.beginPath();
  let started = false;
  s.shape.forEach((p, i) => {
    const t = i / (s.shape.length - 1);
    if (t < h0 || t > h1) return;
    const x = p.x + p.nx * p.hw * -0.46;
    const y = p.y + p.ny * p.hw * -0.46;
    if (started) g.lineTo(x, y);
    else {
      g.moveTo(x, y);
      started = true;
    }
  });
  g.stroke();
  g.restore();
  g.restore();
}

export function drawScene(g: Ctx2D, decoys: Sliver[], pick: Sliver | null): void {
  for (const d of decoys) drawSliver(g, d);
  if (pick) drawSliver(g, pick);
}
