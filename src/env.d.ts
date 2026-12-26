/// <reference path="../.astro/types.d.ts" />
/// <reference types="astro/client" />

/** 由 astro.config.mjs 的 vite.define 在构建时静态替换 */
declare const __BUILD_AT__: string;
declare const __BUILD_SHA__: string;
