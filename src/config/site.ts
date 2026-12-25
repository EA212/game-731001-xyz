/**
 * 站点级常量。所有跨页面共享的元信息只在这里定义一次。
 */
export const SITE = {
  name: '小游戏馆',
  tagline: '一个仓库，多个小游戏；每款游戏挂在 /游戏名/ 子路径下。',
  lang: 'zh-CN',
  /** 生产域名（用于 sitemap / OG 绝对地址）。子域名部署时改这里。 */
  origin: 'https://game.731001.xyz',
} as const;
