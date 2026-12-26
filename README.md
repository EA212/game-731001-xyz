# 小游戏站（Astro）

一个仓库放多款小游戏：**主页是游戏大厅，每款游戏挂在 `/{游戏名}/` 子路径**，不作为站点根页。

线上示例：`/zhao-ya-qian/` —— 一碗面里找竹牙签（找茬 + 限时）。

## 快速开始

```bash
npm install
npm run dev        # http://localhost:4321
npm run verify     # astro check + vitest + astro build
```

## 目录结构

```
src/
  config/
    site.ts               站点元信息（名称/语言/描述）
    games.ts              ★ 游戏注册表：站内唯一清单（路由、卡片、SEO 都由它派生）
  types/game.ts           GameMeta 契约
  lib/
    url.ts                withBase / page —— 站内路径唯一出口
    storage.ts            localStorage 适配（隐私模式不炸）
    leaderboard.ts        跨游戏成绩表 + leaderboard:update 事件
  layouts/
    BaseLayout.astro      <head> / meta / 字体 / skip link
    GameLayout.astro      页头 + 面包屑 + 游戏视图 + 页脚
  components/
    ui/                   Button / Stat / Chip 原子（按钮的 data-* 钩子走 hooks 属性）
    site/                 SiteHeader / SiteFooter / GameCard
  games/
    zhao-ya-qian/
      levels.ts           ★ 关卡与计分规则（纯数据，改数值不碰逻辑）
      game.css            视图样式（tt- 前缀）
      ToothpickGame.astro 结构 + 客户端入口
      engine/             纯逻辑层，全部可单测（见下）
  pages/
    index.astro           大厅：遍历注册表渲染卡片
    [slug].astro          getStaticPaths 由注册表生成 → 每个 slug 一个子路径
tests/                    vitest：几何 / 取样 / 选点 / 命中 / 计分 / 状态机
public/games/<slug>/      底图等静态资源
```

## 引擎分层（`src/games/*/engine/`）

| 模块 | 职责 | 依赖 |
| --- | --- | --- |
| `types.ts` | 数据结构契约 | 无 |
| `geometry.ts` | 贝塞尔轮廓、点到折线距离、路径描边 | 无 DOM |
| `sampler.ts` | 像素 → 颜色/亮度/纹理网格 | 只吃 `Pixels` 数组 |
| `placement.ts` | 选“好藏”的落点 | `Sampler` 接口 |
| `sliver.ts` | 造一根签子（几何 + 取色） | `Sampler` 接口 |
| `round.ts` | 摆一局：1 根真签 + N 个幌子，互不重叠 | 上面几个 |
| `render.ts` | 把签子画进任意 2D context | `Ctx2D` 结构类型 |
| `hit.ts` | 点击归类 hit/near/decoy/miss | `distToPath` |
| `scoring.ts` | 计分、总分、称号 | `levels.ts` 常量 |
| `session.ts` | 状态机（reducer + 纯查询函数） | 无 DOM |
| `clock.ts` | 时钟抽象 + 单调倒计时换算 | 可注入假时钟 |
| `audio.ts` | 音效总线（WebAudio 合成，失败即静默） | 站点级单例 |
| `fx.ts` | 涟漪 / 印章 / 提示圈等动效绘制函数 | `CanvasRenderingContext2D` |
| `display.ts` | 显示折算：图像像素 ↔ CSS 像素、命中容差、放大镜取景与浮层锚点 | 无 DOM |
| `gesture.ts` | 按下→抬起定性：这是下针还是白划了一下 | 无 DOM |
| `controller.ts` | **唯一碰 DOM 的文件**：装配以上并绑定事件 | DOM |

因此：换一套渲染（比如 WebGL）、换一套关卡数据、或把这款游戏搬到别的站点，都只动一处。

## 量纲约定（手机适配的地基）

引擎内部**只有一个量纲：图像像素**（画布恒定 1024，见 `ToothpickGame.astro` 的 `SIZE`）。
但玩家看到的是 CSS 像素，两者之比随屏幕变化：桌面盆面约 787px → 1 CSS px ≈ 1.3 图像 px；
手机盆面约 321px → 1 CSS px ≈ 3.2 图像 px。同一根牙签在手机上既看不见也点不中。

所以约定：**关卡数据只写图像像素，凡是“看得清 / 点得到 / 划得动”的门槛一律用 CSS 像素声明**，
集中在 `levels.ts` 的 `TOUCH` 表里，再由 `engine/display.ts` 折算回去：

| 折算 | 做什么 |
| --- | --- |
| `tierForDisplay` | 盆面越小，签子的绘制宽度有 2.2 CSS px 的下限（长度与对比度不动，难度仍分档） |
| `toleranceFor` | 真签的可点半径补到 9 CSS px；**幌子不补**，否则手指误差全变成误敲 |
| `hudClear` | HUD 是 CSS 定位的，量出它压住盆面多深再换算选点避让，不是写死 130 |
| `lensCrop` / `lensZoom` | 放大镜按屏取景，标注的是真实倍率 |
| `overlayAnchor` | 触屏把放大镜摆在指尖**上方**，摆在指尖处等于摆在自己手指底下 |
| `gesture.ts` | 按下只登记、抬起才定性：划屏翻页与拖动取景都不该扣分 |

`tests/mobile.test.ts` 锁住这套折算；`npm run verify` 会跑。

## 加一款新游戏

1. `public/games/<slug>/` 放资源，`src/games/<slug>/` 写 `levels` + `engine` + `<Name>Game.astro`；
2. 在 `src/config/games.ts` 追加一条 `GameMeta`；
3. 完事 —— `/​<slug>/` 路由、大厅卡片、页头导航、meta 全部自动出现。

## 部署与子路径

静态输出在 `dist/`（`astro build`）。路径全部经 `withBase()` 生成，所以两种托管方式都行：

```bash
npx astro build                                    # 挂在域名根：game.731001.xyz/zhao-ya-qian/
PUBLIC_BASE=/game-731001-xyz npx astro build       # GitHub Project Pages 等仓库子路径
```

部署：`esa.jsonc` 指向 `./dist`（子域名根，`npm run build` 即可）。
想用 GitHub Actions：把 `platform/github/*.yml` 拷到 `.github/workflows/` 再推 —— 往 `.github/workflows/`
写入需要 PAT 带 `workflow` 权限，当前密钥没有该 scope，所以先放在仓库里。
需要子域名时：仓库 Settings → Pages → Custom domain，再加一条 DNS `CNAME`（ ESA/Pages 都会自动签发证书）。

## 关于“找牙签”的画面

- 四碗面底图由 `qwen-image-3.0`（最低计费档，1024×1024，关闭提示词改写）生成，AI 水印已用周围纹理克隆覆盖；
- 牙签**不是**模型画的：`engine/` 读取落点周边的面色，实时绘出一根只亮一档、带竹纹与断续高光、投影方向一致的竹签 —— 既保证“颜色接近”，也让命中判定有精确坐标；
- 幌子（面渣 / 姜丝 / 葱白）用同一套绘制函数，只是更短、更白、影子更淡。

## License

MIT
