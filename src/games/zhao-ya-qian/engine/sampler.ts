import type { Sampler, Vec } from './types';

/** 像素缓冲：与 canvas 无关，测试里可以用普通数组 */
export interface Pixels {
  data: ArrayLike<number>;
  width: number;
  height: number;
}

const CELL_DEFAULT = 8;

/**
 * 把一张面图折成网格，供“藏东西”用：每格的平均色 / 亮度 / 纹理能量。
 * 纯计算，不碰 DOM。
 */
export function createSampler(buf: Pixels, cell = CELL_DEFAULT): Sampler & { cells: number } {
  const { data, width, height } = buf;
  const n = Math.max(1, Math.floor(width / cell));
  const m = Math.max(1, Math.floor(height / cell));
  const lum = new Float32Array(n * m);
  const tex = new Float32Array(n * m);
  const rgb = new Float32Array(n * m * 3);

  const lumaAt = (x: number, y: number) => {
    const k = (y * width + x) * 4;
    return 0.2126 * data[k]! + 0.7152 * data[k + 1]! + 0.0722 * data[k + 2]!;
  };

  for (let gy = 0; gy < m; gy++) {
    for (let gx = 0; gx < n; gx++) {
      let s = 0, r = 0, g = 0, b = 0, e = 0, c = 0;
      for (let y = gy * cell; y < Math.min(height, gy * cell + cell); y += 2) {
        for (let x = gx * cell; x < Math.min(width, gx * cell + cell); x += 2) {
          const l = lumaAt(x, y);
          const k = (y * width + x) * 4;
          s += l;
          r += data[k]!;
          g += data[k + 1]!;
          b += data[k + 2]!;
          c++;
          if (x + 3 < width && y + 3 < height) {
            e += Math.abs(l - lumaAt(x + 3, y)) + Math.abs(l - lumaAt(x, y + 3));
          }
        }
      }
      const id = gy * n + gx;
      lum[id] = s / c;
      rgb[id * 3] = r / c;
      rgb[id * 3 + 1] = g / c;
      rgb[id * 3 + 2] = b / c;
      tex[id] = e / c;
    }
  }
  let mn = Infinity;
  let mx = -Infinity;
  for (const v of tex) {
    if (v < mn) mn = v;
    if (v > mx) mx = v;
  }
  const span = mx - mn || 1;
  for (let i = 0; i < tex.length; i++) tex[i] = (tex[i]! - mn) / span;

  const grid = (p: Vec) => ({
    gx: Math.min(n - 1.001, Math.max(0, p.x / cell - 0.5)),
    gy: Math.min(m - 1.001, Math.max(0, p.y / cell - 0.5)),
  });

  const cellValue = (arr: Float32Array, gx: number, gy: number, off = 0) => {
    const x0 = Math.floor(gx), y0 = Math.floor(gy);
    const fx = gx - x0, fy = gy - y0;
    const at = (x: number, y: number) => arr[(y * n + x) * 1 + off] ?? 0;
    return (
      (at(x0, y0) * (1 - fx) + at(x0 + 1, y0) * fx) * (1 - fy) +
      (at(x0, y0 + 1) * (1 - fx) + at(x0 + 1, y0 + 1) * fx) * fy
    );
  };

  return {
    width,
    height,
    cells: n,
    colorAt(p) {
      const { gx, gy } = grid(p);
      return [
        cellValue(rgb, gx, gy, 0),
        cellValue(rgb, gx, gy, 1),
        cellValue(rgb, gx, gy, 2),
      ];
    },
    textureAt(p) {
      const { gx, gy } = grid(p);
      return cellValue(tex, gx, gy);
    },
    lumaAt(p) {
      const { gx, gy } = grid(p);
      return cellValue(lum, gx, gy);
    },
  };
}
