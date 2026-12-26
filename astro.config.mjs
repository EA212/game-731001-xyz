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
    build: {
      /**
       * CSS 语法下限。Vite 默认 build.target = 'baseline-widely-available'
       * （= chrome111 / safari16.4 / ios16.4），Lightning CSS 于是会把
       *   @media (max-width: 1000px)  改写成  @media (width<=1000px)
       * 后者是 Media Queries Level 4 区间语法，iOS Safari 15 以下整条规则直接当无效丢弃 ——
       * 结果手机拿不到任何移动版式，跑的还是桌面两栏，.tt 的 1fr 轨被 336px 副栏挤成 0，
       * 面盆塌成一条黑弧。老 Safari 与微信 WebView 都在这条线以下，所以把 CSS 目标压到位。
       */
      cssTarget: ['safari14', 'ios14', 'chrome90'],
    },
    define: {
      __BUILD_AT__: JSON.stringify(buildAt),
      __BUILD_SHA__: JSON.stringify(sha),
    },
  },
  devToolbar: { enabled: false },
  markdown: { shikiConfig: { theme: 'github-dark', wrap: false } },
});
