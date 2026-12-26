import { clamp } from './geometry';
import type { Sliver, Vec } from './types';

/** 动效 = 一段有寿命的绘制函数，控制器只负责按帧调用 */
export interface Effect {
  readonly until: number;
  draw(g: CanvasRenderingContext2D, now: number): void;
}

/**
 * 误点涟漪。scale 由 display.fxScale 按屏幕给出：画布恒为 1024，手机上会被缩到
 * 三分之一，不放大就等于“点错了但屏幕上什么都没发生”。
 */
export function ripple(at: Vec, color: string, life = 560, start = performance.now(), scale = 1): Effect {
  return {
    until: start + life,
    draw(g, now) {
      const k = clamp((now - start) / life, 0, 1);
      g.save();
      g.globalAlpha = 1 - k;
      g.strokeStyle = color;
      g.lineWidth = (3 - 2 * k) * scale;
      g.beginPath();
      g.arc(at.x, at.y, (6 + 40 * k) * scale, 0, Math.PI * 2);
      g.stroke();
      g.restore();
    },
  };
}

/** 提示圈：由外向内收，指个大概方位 */
export function hintRing(pk: Sliver, life = 1250, start = performance.now()): Effect {
  return {
    until: start + life,
    draw(g, now) {
      const k = clamp((now - start) / life, 0, 1);
      const r = 190 - 96 * k;
      g.save();
      g.translate(pk.x, pk.y);
      g.rotate(pk.ang);
      g.strokeStyle = `rgba(229,185,63,${0.85 * (1 - k) + 0.15})`;
      g.lineWidth = 3;
      g.setLineDash([10, 9]);
      g.beginPath();
      g.ellipse(0, 0, r * 1.5, r, 0, 0, Math.PI * 2);
      g.stroke();
      g.restore();
    },
  };
}

/** 命中：大红印章 + 圈出签子 */
export function stamp(pk: Sliver, life = 1600, start = performance.now()): Effect[] {
  const ring: Effect = {
    until: start + life,
    draw(g) {
      g.save();
      g.translate(pk.x, pk.y);
      g.rotate(pk.ang);
      g.strokeStyle = 'rgba(241,235,221,.9)';
      g.lineWidth = 2;
      g.setLineDash([7, 6]);
      g.beginPath();
      g.ellipse(0, 0, pk.len / 2 + 16, pk.w + 15, 0, 0, Math.PI * 2);
      g.stroke();
      g.restore();
    },
  };
  const seal: Effect = {
    until: start + life,
    draw(g, now) {
      const k = clamp((now - start) / 320, 0, 1);
      const sc = 2.4 - 1.4 * (k * k * (3 - 2 * k));
      g.save();
      g.translate(pk.x, pk.y);
      g.globalAlpha = k;
      g.rotate(-0.16);
      g.scale(sc, sc);
      g.strokeStyle = '#CE3B22';
      g.lineWidth = 7;
      g.beginPath();
      g.arc(0, 0, 44, 0, Math.PI * 2);
      g.stroke();
      g.lineWidth = 2.5;
      g.beginPath();
      g.arc(0, 0, 35, 0, Math.PI * 2);
      g.stroke();
      g.fillStyle = '#CE3B22';
      g.font = '400 52px "STKaiti","KaiTi","Songti SC",serif';
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      g.fillText('中', 0, 3);
      g.restore();
    },
  };
  return [ring, seal];
}

/** 超时：把签子圈出来并标字（字号同样按屏折算，否则手机上就是一团糊点） */
export function reveal(pk: Sliver, label = '牙签', life = 1500, start = performance.now(), scale = 1): Effect {
  return {
    until: start + life,
    draw(g, now) {
      const t = now - start;
      const k = (t % 700) / 700;
      g.save();
      g.translate(pk.x, pk.y);
      g.rotate(pk.ang);
      g.strokeStyle = `rgba(229,185,63,${0.95 - k * 0.4})`;
      g.lineWidth = 2.6 * scale;
      g.beginPath();
      g.ellipse(0, 0, pk.len / 2 + 14 + k * 10, pk.w + 13 + k * 8, 0, 0, Math.PI * 2);
      g.stroke();
      g.fillStyle = 'rgba(229,185,63,.95)';
      g.font = `400 ${Math.round(26 * scale)}px "STKaiti","KaiTi",serif`;
      g.textAlign = 'center';
      g.fillText(label, 0, -pk.w - 34 * scale);
      g.restore();
    },
  };
}
