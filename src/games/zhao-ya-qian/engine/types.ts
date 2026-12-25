/** 引擎内部的公共类型，全部与 DOM 无关，可单测。 */

export interface Vec {
  x: number;
  y: number;
}

/** 一根“签子”：真牙签或幌子（面渣 / 姜丝 / 葱白） */
export interface Sliver {
  /** 中心点，图片像素坐标 */
  x: number;
  y: number;
  /** 弧度 */
  ang: number;
  /** 长 / 宽（图片像素） */
  len: number;
  w: number;
  /** 中心线轮廓（局部坐标，已含粗细抖动） */
  shape: Profile[];
  /** 世界坐标轮廓，命中判定用 */
  pts: Vec[];
  /** 命中半径 */
  hit: number;
  isDecoy: boolean;
  /** 视觉参数（重绘时复用） */
  fill: FillSpec;
}

export interface Profile {
  x: number;
  y: number;
  nx: number;
  ny: number;
  hw: number;
}

/** 签身渐变：沿长度的若干色标（0-1 位置 + rgb） */
export interface FillSpec {
  stops: { at: number; rgb: [number, number, number] }[];
  /** 断续高光的起止位置 */
  hi: [number, number];
  /** 竹节斑点：[长度方向偏移, 宽度方向偏移, 大小] */
  flecks: [number, number, number][];
  /** 投影浓度，0 表示无影子 */
  shade: number;
  /** 与底色相比的提亮量 */
  lift: number;
}

/** 取色/取纹理的最小接口：引擎不认识 canvas，测试可注入假实现 */
export interface Sampler {
  /** 该点周围面的平均色 */
  colorAt(p: Vec): [number, number, number];
  /** 0-1 纹理能量，越高越“花”，越好藏东西 */
  textureAt(p: Vec): number;
  /** 0-255 亮度 */
  lumaAt(p: Vec): number;
  width: number;
  height: number;
}

/** 一局的随机种子，便于复现（调试 / 单测） */
export type Rng = () => number;

export interface TierConfig {
  len: number;
  w: number;
  /** 与周围面条的亮度差 */
  con: number;
  /** 投影浓度 */
  sh: number;
}

export interface Level {
  id: string;
  /** 中文大写序号 */
  no: string;
  name: string;
  desc: string;
  /** 限时（秒） */
  seconds: number;
  /** 幌子数量 */
  decoys: number;
  pick: TierConfig;
  /** 底图，相对 public/ */
  image: string;
}
