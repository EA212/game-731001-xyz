// @ts-check
import { execSync } from 'node:child_process';
import { defineConfig } from 'astro/config';

/**
 * base 由部署位置决定，业务代码不写死路径（统一走 src/lib/url.ts）：
 *   子域名根目录（game.731001.xyz/zhao-ya-qian/）  -> 默认，base = '/'
 *   GitHub Project Pages（user/repo/）            -> PUBLIC_BASE=/repo-name npm run build
 */
const raw = process.env.PUBLIC_BASE ?? process.env.ASTRO_BASE ?? '';
const base = raw ? `/${raw.replace(/^\/+|\/+$/g, '')}` : undefined;

/** 构建指纹：页脚那行“构建时间 + 代码哈希”由此而来，只在构建时算一次。
 *  构建机上没有 .git（某些托管只给源码包）时用 BUILD_SHA 兜底，都没有就不显示哈希。 */
const sha =
  process.env.BUILD_SHA ??
  (() => {
    try {
      return execSync('git rev-parse --short=7 HEAD', { stdio: ['ignore', 'pipe', 'ignore'] }).toString().trim();
    } catch {
      return '';
    }
  })();
const buildAt = new Date().toISOString();

export default defineConfig({
  site: 'https://game.731001.xyz',
  base,
  output: 'static',
  trailingSlash: 'ignore',
  build: {
    assets: '_astro',
    inlineStylesheets: 'auto',
  },
  vite: {
    define: {
      __BUILD_AT__: JSON.stringify(buildAt),
      __BUILD_SHA__: JSON.stringify(sha),
    },
  },
  devToolbar: { enabled: false },
  markdown: { shikiConfig: { theme: 'github-dark', wrap: false } },
});
