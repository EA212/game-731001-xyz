import { describe, expect, it } from 'vitest';
import { profile, traceBody, distToPath, clamp } from '@/games/zhao-ya-qian/engine/geometry';
import { createSampler } from '@/games/zhao-ya-qian/engine/sampler';
import { findSpot } from '@/games/zhao-ya-qian/engine/placement';
import { buildRound } from '@/games/zhao-ya-qian/engine/round';
import { classifyTap } from '@/games/zhao-ya-qian/engine/hit';
import { makeSliver } from '@/games/zhao-ya-qian/engine/sliver';
import { createRng, LEVELS, RULES, TAUNTS } from '@/games/zhao-ya-qian/levels';
import type { Level, TierConfig } from '@/games/zhao-ya-qian/engine/types';

const tier: TierConfig = { len: 70, w: 6, con: 20, sh: 0.4 };

/** 造一张假图：棋盘格纹理 + 一块纯亮区，用于验证“往花的地方藏” */
function fakePixels(size = 512) {
  const data = new Uint8ClampedArray(size * size * 4);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const k = (y * size + x) * 4;
      const noisy = (x * 7 + y * 13) % 29;
      const flat = x < size / 4 && y < size / 4;
      const v = flat ? 250 : 120 + noisy * 4;
      data[k] = v;
      data[k + 1] = v * 0.9;
      data[k + 2] = v * 0.7;
      data[k + 3] = 255;
    }
  }
  return { data, width: size, height: size };
}

describe('geometry', () => {
  it('两头收尖、中段最粗', () => {
    const p = profile(80, 6, 0, createRng(3));
    const ends = [p[0]!.hw, p[p.length - 1]!.hw];
    const mid = Math.max(...p.map((s) => s.hw));
    expect(Math.max(...ends)).toBeLessThan(mid);
    expect(mid).toBeCloseTo(3, 0);
  });

  it('轮廓闭合：首尾 x 对称，法向为单位向量', () => {
    const p = profile(60, 5, 8, createRng(11));
    expect(p[0]!.x).toBeCloseTo(-30, 3);
    expect(p[p.length - 1]!.x).toBeCloseTo(30, 3);
    for (const s of p) expect(Math.hypot(s.nx, s.ny)).toBeCloseTo(1, 5);
  });

  it('traceBody 只用到 moveTo/lineTo：去 25 点、回 25 点，闭合一条圈', () => {
    const calls: string[] = [];
    const sink = { moveTo: () => calls.push('m'), lineTo: () => calls.push('l') };
    const steps = 24;
    traceBody(sink, profile(30, 4, 0, createRng(5), steps));
    expect(calls.filter((c) => c === 'm')).toHaveLength(1);
    expect(calls.filter((c) => c === 'l')).toHaveLength(2 * (steps + 1) - 1);
  });

  it('distToPath：线上为 0，垂距正确', () => {
    const line = [
      { x: 0, y: 0 },
      { x: 100, y: 0 },
    ];
    expect(distToPath({ x: 40, y: 0 }, line)).toBe(0);
    expect(distToPath({ x: 40, y: 7 }, line)).toBe(7);
    expect(distToPath({ x: -20, y: 0 }, line)).toBe(20);
    expect(clamp(5, 0, 1)).toBe(1);
  });
});

describe('sampler + placement', () => {
  const s = createSampler(fakePixels());

  it('取色落在图内量级，纹理归一化到 0-1', () => {
    const c = s.colorAt({ x: 256, y: 256 });
    expect(c.every((v) => v > 90 && v < 260)).toBe(true);
    const t = s.textureAt({ x: 200, y: 200 });
    expect(t).toBeGreaterThanOrEqual(0);
    expect(t).toBeLessThanOrEqual(1);
  });

  it('纯亮区纹理低，棋盘区纹理高', () => {
    expect(s.textureAt({ x: 40, y: 40 })).toBeLessThan(s.textureAt({ x: 400, y: 400 }));
  });

  it('选点避开边缘与 HUD 顶栏', () => {
    for (let i = 0; i < 30; i++) {
      const p = findSpot(s, { rng: createRng(i), margin: 24, topClear: 48, tries: 80 });
      expect(p.x).toBeGreaterThanOrEqual(24);
      expect(p.x).toBeLessThanOrEqual(s.width - 24);
      expect(p.y).toBeGreaterThanOrEqual(72);
      expect(p.y).toBeLessThanOrEqual(s.height - 24);
    }
  });

  it('keepClear 保证签子之间互不重叠（否则一次点击会同时命中两根）', () => {
    const rng = createRng(9);
    const a = findSpot(s, { rng, margin: 40, topClear: 40 });
    const b = findSpot(s, { rng, margin: 40, topClear: 40, keepClear: [a], clearRadius: 128 });
    expect(Math.hypot(a.x - b.x, a.y - b.y)).toBeGreaterThanOrEqual(128);
  });
});

describe('sliver & round', () => {
  const s = createSampler(fakePixels());

  it('牙签比幌子长，命中半径更宽', () => {
    const rng = createRng(21);
    const pick = makeSliver(s, { x: 256, y: 320 }, tier, false, rng);
    const decoy = makeSliver(s, { x: 400, y: 400 }, tier, true, rng);
    expect(pick.len).toBeGreaterThan(decoy.len);
    expect(pick.hit).toBeGreaterThan(decoy.hit);
    expect(pick.isDecoy).toBe(false);
    expect(decoy.isDecoy).toBe(true);
  });

  it('配色来自底图：亮度只比面亮 con 左右', () => {
    const pick = makeSliver(s, { x: 256, y: 320 }, tier, false, createRng(4));
    const base = s.colorAt({ x: 256, y: 320 });
    const lift = pick.fill.stops[0]!.rgb[0] - base[0];
    expect(lift).toBeGreaterThan(-25);
    expect(lift).toBeLessThan(tier.con * 1.3 + 8);
  });

  it('buildRound 产出 1 根真签 + N 个幌子，彼此分离', () => {
    const { pick, decoys } = buildRound(s, tier, 2, createRng(8));
    expect(decoys).toHaveLength(2);
    for (const d of decoys) {
      expect(Math.hypot(d.x - pick.x, d.y - pick.y)).toBeGreaterThanOrEqual(128);
    }
  });

  it('点中真签 → hit；点中标记位置 → decoy；空白 → miss', () => {
    const { pick, decoys } = buildRound(s, tier, 1, createRng(17));
    expect(classifyTap({ x: pick.x, y: pick.y }, pick, decoys).tap).toBe('hit');
    const d = decoys[0]!;
    expect(classifyTap({ x: d.x, y: d.y }, pick, decoys).tap).toBe('decoy');
    expect(classifyTap({ x: pick.x + 400, y: pick.y + 300 }, pick, decoys).tap).not.toBe('hit');
  });
});

describe('关卡与提示语', () => {
  it('四碗面各有独立 id、时限递减、规则齐全', () => {
    const ids = LEVELS.map((l) => l.id);
    expect(new Set(ids).size).toBe(ids.length);
    expect(RULES.hintsPerLevel).toBe(2);
    expect(TAUNTS.length).toBeGreaterThan(4);
    expect(LEVELS.map((l) => l.seconds)).toEqual([60, 55, 50, 45]);
  });

  it('Level 形状可直接被视图序列化', () => {
    const json = JSON.stringify(LEVELS as Level[]);
    expect(JSON.parse(json)[0]).toHaveProperty('pick.len');
  });
});
