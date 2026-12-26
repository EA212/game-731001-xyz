import type { Level, Rng } from './engine/types';

/** 游戏标识：路由 /{SLUG}/ 与资源目录 public/games/{SLUG}/ 共用 */
export const SLUG = 'zhao-ya-qian';

/** 计分规则，改数值不动逻辑 */
export const RULES = {
  base: 300,
  perSecond: 8,
  perMiss: 25,
  perHint: 60,
  hintsPerLevel: 2,
  minScore: 30,
} as const;

/**
 * 手指折算表，改数值不动逻辑。
 *
 * 引擎里的量纲是「图像像素」（画布恒定 1024），而玩家看到的是「CSS 像素」：
 * 桌面盆面约 786px → 1 CSS px ≈ 1.3 图像 px；手机盆面约 342px → 1 CSS px ≈ 3 图像 px。
 * 同一套数值在手机上等于把精度要求提高 2.3 倍，而指尖落点误差本身就有 ±10px 上下。
 * 所以凡是「看得清 / 点得到」层面的门槛都用 CSS 像素声明，再由 engine/display.ts 按屏幕折算。
 */
export const TOUCH = {
  /** 真签的可点半径下限（CSS px） */
  hitCss: 9,
  /** 半径补正的天花板（CSS px），防止整碗变成“哪儿都中” */
  padCss: 9,
  /** “近了”判定带下限（CSS px） */
  nearCss: 14,
  /** 签子的最小绘制宽度（CSS px）：窄屏上靠长度与对比度分档，不靠粗细 */
  widthCss: 2.2,
  /** 抬起前位移超过这个值算拖动（划屏 / 拿放大镜看），不判分（CSS px） */
  slopCss: 12,
  /** HUD 顶栏在盆面上方额外预留的空白（CSS px） */
  hudPadCss: 10,
  /** 放大镜相对盆面的目标倍率，随屏幕折算实际取景宽度 */
  zoom: 3,
  /** 触屏时放大镜摆在指尖上方多远（CSS px），避免被手指自己挡住 */
  liftCss: 16,
} as const;

/** 四碗面：难度靠“签子更短更细、提亮更少、影子更淡、幌子更多”递进 */
export const LEVELS: Level[] = [
  {
    id: 'lanzhou',
    no: '一碗',
    name: '兰州牛肉面',
    desc: '清汤 · 细面 · 蒜苗',
    seconds: 60,
    decoys: 0,
    pick: { len: 70, w: 6.4, con: 21, sh: 0.4 },
    image: `/games/${SLUG}/bowl-1.jpg`,
  },
  {
    id: 'zhajiang',
    no: '二碗',
    name: '老北京炸酱面',
    desc: '黄面 · 深酱 · 菜码丝',
    seconds: 55,
    decoys: 1,
    pick: { len: 58, w: 5.3, con: 11, sh: 0.27 },
    image: `/games/${SLUG}/bowl-2.jpg`,
  },
  {
    id: 'tomato',
    no: '三碗',
    name: '番茄鸡蛋面',
    desc: '红汤 · 蛋花 · 宽面',
    seconds: 50,
    decoys: 2,
    pick: { len: 49, w: 4.5, con: 7, sh: 0.21 },
    image: `/games/${SLUG}/bowl-3.jpg`,
  },
  {
    id: 'braised',
    no: '四碗',
    name: '红烧牛肉面',
    desc: '酱色 · 牛腱 · 青江菜',
    seconds: 45,
    decoys: 2,
    pick: { len: 42, w: 3.9, con: 5, sh: 0.16 },
    image: `/games/${SLUG}/bowl-4.jpg`,
  },
];

/** 误点 / 点中幌子时的提示 */
export const TAUNTS = [
  '那是片姜，不是签子。',
  '葱白一段。牙签两头更尖。',
  '面渣而已。',
  '这根太粗了 —— 牙签比面细。',
  '再往边缘看，签子常压在面底下。',
  '颜色对了，形状还差点。',
] as const;

export const RANKS = [
  { min: 1650, title: '火眼金睛 · 面馆掌柜' },
  { min: 1200, title: '拉面师傅' },
  { min: 750, title: '案板上的高手' },
  { min: 0, title: '刚跑堂的' },
] as const;

export const rankOf = (total: number) => RANKS.find((r) => total >= r.min)!.title;

/** mulberry39: 可播种随机数，同一 seed 必得同一局 —— 便于回归测试 */
export function createRng(seed: number): Rng {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
