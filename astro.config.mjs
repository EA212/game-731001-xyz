// @ts-check
import { defineConfig } from 'astro/config';

/**
 * base 由部署位置决定，业务代码不写死路径（统一走 src/lib/url.ts）：
 *   子域名根目录（game.731001.xyz/zhao-ya-qian/）  -> 默认，base = '/'
 *   GitHub Project Pages（user/repo/）            -> PUBLIC_BASE=/repo-name npm run build
 */
const raw = process.env.PUBLIC_BASE ?? process.env.ASTRO_BASE ?? '';
const base = raw ? `/${raw.replace(/^\/+|\/+$/g, '')}` : undefined;

export default defineConfig({
  site: 'https://game.731001.xyz',
  base,
  output: 'static',
  trailingSlash: 'ignore',
  build: {
    assets: '_astro',
    inlineStylesheets: 'auto',
  },
  devToolbar: { enabled: false },
  markdown: { shikiConfig: { theme: 'github-dark', wrap: false } },
});
