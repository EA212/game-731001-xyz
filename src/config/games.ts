import type { GameMeta } from '@/types/game';
import ToothpickGame from '@/games/zhao-ya-qian/ToothpickGame.astro';

/**
 * 游戏注册表 —— 站内唯一的游戏清单。
 * 新增一款游戏：在 src/games/<slug>/ 放视图与引擎，然后在这里加一条记录；
 * 主页卡片、/​{slug}/ 路由、meta、sitemap 全部自动跟上。
 */
export const GAMES: GameMeta[] = [
  {
    slug: 'zhao-ya-qian',
    title: '找牙签',
    summary: '四碗面里各藏一根同色竹牙签，限时把它点出来。',
    tags: ['找茬', '限时', '眼力'],
    cover: '/games/zhao-ya-qian/bowl-1.jpg',
    accent: '#CE3B22',
    status: 'ready',
    View: ToothpickGame,
  },
];

export const getGame = (slug: string | undefined): GameMeta | undefined =>
  GAMES.find((g) => g.slug === slug);

/** 供 getStaticPaths 使用 */
export const gamePaths = () => GAMES.map((g) => ({ params: { slug: g.slug } }));
