import type { AstroComponentFactory } from 'astro/runtime/server/index.js';

/** 一款游戏在站内需要的全部元信息 + 视图组件。 */
export interface GameMeta {
  /** URL 片段：游戏挂在 /{slug}/ 下 */
  slug: string;
  /** 菜单上的名字 */
  title: string;
  /** 一句话说明，出现在卡片与 title 标签里 */
  summary: string;
  /** 玩法标签，主页筛选/展示用 */
  tags: string[];
  /** 卡片封面（相对 public/，运行时经 withBase 处理） */
  cover: string;
  /** 卡片强调色（CSS 颜色值） */
  accent: string;
  status: 'ready' | 'wip';
  /** 视图组件：负责结构与样式，客户端逻辑由视图自带入口模块挂载 */
  View: AstroComponentFactory;
}
