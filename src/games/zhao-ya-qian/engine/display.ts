import { TOUCH } from '../levels';
import { clamp } from './geometry';
import { NEAR_PX } from './hit';
import type { Sliver, TierConfig, Vec } from './types';

/**
 * 显示折算层：把「以 CSS 像素为准的手感要求」翻译成引擎的图像像素量纲。
 * 纯函数，输入全是数字 —— 不查 DOM、不碰 canvas，可以在 node 里单测。
 * 调用方（controller）负责用 getBoundingClientRect 量出盆面的显示尺寸。
 */

/** 一个「量」：图像像素 / CSS 像素。盆面越小（手机）这个值越大 */
export const pxPerCss = (size: number, stageCss: number) => size / Math.max(1, stageCss);

/** CSS 像素 → 图像像素 */
export const css2img = (cssPx: number, ppc: number) => cssPx * ppc;

export interface Tolerance {
  /** 签子几何半径之外再补的正（图像像素），只加在真签上 */
  pad: number;
  /** “近了”判定半径（图像像素） */
  near: number;
}

/** 原图量纲下的保底避让，等价于折算前控制器写死的那组数 */
const MIN_CLEAR_IMG = 130;

/**
 * 命中容差：窄屏上把真签的可点半径抬到 hitCss，幌子**不**跟着抬
 * —— 否则手指误差会变成“点哪儿都误敲”。补正另有上限 padCss。
 */
export function toleranceFor(pick: Sliver, ppc: number, cfg = TOUCH): Tolerance {
  const want = css2img(cfg.hitCss, ppc);
  const cap = css2img(cfg.padCss, ppc);
  return {
    pad: clamp(want - pick.hit, 0, cap),
    near: Math.max(NEAR_PX, css2img(cfg.nearCss, ppc)),
  };
}

/**
 * 关卡参数按屏折算：手机上面条本身才 1~2 CSS px，牙签按同比例就是看不见的。
 * 只把宽度抬到 widthCss 下限 —— 长度、对比度、影子照旧，
 * 所以窄屏上难度靠「更短更淡」分档，而不是靠「更细」。幌子共用 tier，不会因此变成穿帮线索。
 */
export function tierForDisplay(tier: TierConfig, ppc: number, cfg = TOUCH): TierConfig {
  const floor = css2img(cfg.widthCss, ppc);
  return tier.w >= floor ? tier : { ...tier, w: floor };
}

/**
 * 盆面上方要避让多少（图像像素）：HUD 是按 CSS 定位的，屏幕越小它占画面的比例越大，
 * 写死 130 只在桌面成立。传量出来的 hudBottom（HUD 底边到盆面顶部的 CSS 距离），不量就用保底值。
 */
export function hudClear(ppc: number, hudBottomCss = 0, cfg = TOUCH): number {
  if (hudBottomCss <= 0) return MIN_CLEAR_IMG;
  return Math.round(Math.max(MIN_CLEAR_IMG, css2img(hudBottomCss + cfg.hudPadCss, ppc)));
}

/** 动效（涟漪 / 标注）随屏幕放大一点，否则手机上点错了像什么都没发生 */
export const fxScale = (ppc: number) => clamp(ppc / 1.35, 1, 2.4);

/** 放大镜盒子边长（CSS 像素）；tokens.css 的 `--lens` 是同口径兜底 */
export const lensBoxCss = (viewportCss: number) => clamp(viewportCss * 0.3, 104, 150);

/**
 * 放大镜取景宽度（图像像素）：让「相对盆面的倍率」真正等于 zoom，
 * 而不是像以前那样取景写死、倍率随屏幕大小偷偷变（标注却一直印着 3×）。
 */
export function lensCrop(boxCss: number, ppc: number, cfg = TOUCH, size = 1024): number {
  const want = (boxCss * ppc) / cfg.zoom;
  return clamp(want, 44, size / 2);
}

/** 由实际取景反算倍率，标注显示它，不显示愿望值 */
export function lensZoom(spanImg: number, boxCss: number, ppc: number) {
  const z = ppc / (spanImg / Math.max(1, boxCss));
  return `${z >= 10 ? Math.round(z) : z.toFixed(1)}×`;
}

export interface AnchorView {
  /** 可视区宽高（CSS px） */
  w: number;
  h: number;
  /** 刘海/圆角安全边距（CSS px） */
  inset: number;
}

/**
 * 浮层（放大镜）锚点，返回左上角 CSS 坐标。
 * 触屏摆在指尖**上方** —— 摆在指针处等于摆在自己的手指底下，手机上白给；
 * 上方放不下就翻到下方。鼠标沿用居中跟随。
 */
export function overlayAnchor(p: Vec, box: number, view: AnchorView, coarse: boolean): Vec {
  const pad = view.inset + 8;
  const gap = coarse ? TOUCH.liftCss : 0;
  const lo = pad;
  const left = clamp(p.x - box / 2, lo, Math.max(lo, view.w - box - lo));
  const top = coarse ? (p.y - box - gap >= lo ? p.y - box - gap : p.y + gap) : p.y - box / 2;
  return { x: left, y: clamp(top, lo, Math.max(lo, view.h - box - lo)) };
}
