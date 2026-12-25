/**
 * 资源路径统一出口。
 * 站点既能挂在域名根（子域名部署），也能挂在仓库子路径（GitHub Project Pages），
 * 差别只在 astro.config 的 base / PUBLIC_BASE，业务代码一律走这里的 helper。
 */
const BASE = (import.meta.env.BASE_URL || '/').replace(/\/+$/, '');

/** 拼接部署 base，返回站内绝对路径 */
export function withBase(path = '/'): string {
  if (/^(https?:)?\/\//.test(path) || path.startsWith('data:')) return path;
  const p = path.startsWith('/') ? path : `/${path}`;
  return `${BASE}${p === '/' ? '' : p.replace(/\/+$/, '')}`;
}

/** 站内页面地址，例如 page('zhao-ya-qian') -> /zhao-ya-qian/ */
export function page(slug = ''): string {
  const path = slug ? `/${slug}` : '/';
  const out = withBase(path);
  return out.endsWith('/') ? out : `${out}/`;
}
/** 带查询参数的站内地址（游戏页 ?again=1 用来重开一局） */
export function pageWithQuery(slug: string, query: Record<string, string>): string {
  const qs = new URLSearchParams(query).toString();
  return `${page(slug)}${qs ? `?${qs}` : ''}`;
}
