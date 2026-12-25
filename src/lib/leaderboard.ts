/** 任何一款游戏都可以往这里记一笔成绩，页头/主页共用同一份数据 */
export interface Entry {
  slug: string;
  total: number;
  best: number;
  updatedAt: number;
}

export const LEADERBOARD_EVENT = 'leaderboard:update';

const KEY = 'games.scores';
type Table = Record<string, Omit<Entry, 'slug'>>;

const read = (): Table => {
  try {
    return JSON.parse(localStorage.getItem(KEY) ?? '{}') as Table;
  } catch {
    return {};
  }
};

const write = (t: Table) => {
  try {
    localStorage.setItem(KEY, JSON.stringify(t));
  } catch {
    /* 隐私模式忽略 */
  }
};

/** 记一次通关总分，返回该游戏的最新成绩（只升不降） */
export function recordTotal(slug: string, total: number): Entry {
  const t = read();
  const prev = t[slug];
  const next = { total, best: Math.max(total, prev?.best ?? 0), updatedAt: Date.now() };
  t[slug] = next;
  write(t);
  dispatch();
  return { slug, ...next };
}

/** 站内最佳：给页头/主页用 */
export function bestOf(slug?: string): number {
  const t = read();
  if (slug) return t[slug]?.best ?? 0;
  return Object.values(t).reduce((m, e) => Math.max(m, e.best), 0);
}

export function summary(): { played: number; best: number } {
  const t = read();
  return { played: Object.keys(t).length, best: bestOf() };
}

function dispatch() {
  window.dispatchEvent(new CustomEvent(LEADERBOARD_EVENT));
}
