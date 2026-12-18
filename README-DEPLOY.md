# READIOBLOG 部署与维护说明

一个静态多模块聚合站：**主基地（PrimaryBase）+ About（含 Journey 彩蛋）+ Garden + Blog 占位**，
统一构建成一个 `dist/`，用**子路径**串联，可以直接部署到 GitHub Pages，也能整体搬到别的服务器。

---

## 1. 部署目标

| 项 | 值 |
| --- | --- |
| 部署方式 | GitHub Pages（**Project Pages 项目子路径站点**） |
| GitHub 仓库 | https://github.com/RaymondWin408/READIOBLOG |
| Pages 地址 | https://RaymondWin408.github.io/READIOBLOG/ |
| BASE_PATH | `/READIOBLOG/`（工作流自动推导，无需手动设置） |

这是项目子路径站点（Project Pages），**不需要**改造成 `RaymondWin408.github.io` 根仓库：
`.github/workflows/deploy.yml` 会从 `GITHUB_REPOSITORY` 自动推导 `BASE_PATH=/READIOBLOG/`。

---

## 2. 本地构建与预览

> **核心规则：构建时用的 `BASE_PATH`，决定预览时的 URL。**
> `npm run build` 会把这次的前缀写进 `dist/.build-meta.json`；`npm run preview` 启动后
> 会读它（也可用环境变量 `BASE_PATH` 临时覆盖），并在终端打印**唯一正确的入口地址**。
> 打开打印出来的地址即可，不要自己猜。端口默认 `4173`，被占用自动顺延到下一个可用端口。

**模式 A：根路径（本地调试 / 自定义域名）**

```powershell
cd C:\ATools\myblog_module\READIOBLOG

# 首次：装 garden 的依赖（只有它需要依赖）
npm ci --prefix modules/garden

# 1) 按根路径构建
$env:BASE_PATH='/'; npm run build

# 2) 预览；启动后按打印的地址打开（默认 http://localhost:4173/）
npm run preview
```

根路径模式下四个入口全部直连：

- `http://localhost:4173/`
- `http://localhost:4173/about/`
- `http://localhost:4173/about/journey.html`
- `http://localhost:4173/garden/`
- `http://localhost:4173/blog/`

**模式 B：子路径（和 GitHub Pages 仓库页一致）**

```powershell
cd C:\ATools\myblog_module\READIOBLOG

# 1) 按仓库子路径构建
$env:BASE_PATH='/READIOBLOG/'; npm run build

# 2) 预览；启动后按打印的地址打开（默认 4173，若已被根模式占用会顺延到 4174 并打印）
npm run preview
```

子路径模式下，访问裸 `/` 只会 **302 一次**跳到 `/READIOBLOG/`，然后直接返回首页：

- `http://localhost:4173/READIOBLOG/`（端口以启动日志为准）
- `http://localhost:4173/READIOBLOG/about/`
- `http://localhost:4173/READIOBLOG/about/journey.html`
- `http://localhost:4173/READIOBLOG/garden/`
- `http://localhost:4173/READIOBLOG/blog/`

**其它命令：**

| 命令 | 作用 |
| --- | --- |
| `npm run build` | 完整构建到 `dist/`（前缀由 `BASE_PATH` 决定，默认 `/`） |
| `npm run build:no-garden` | 跳过 garden（复用上次产物），只改静态模块时用 |
| `npm run preview` | 起本地静态服务器，前缀自动跟随 `dist/.build-meta.json` |
| `npm run garden:install` | 安装 garden 依赖（等价 `npm ci --prefix modules/garden`） |
| `npm run garden:dev` | 单独开发花园（Vite dev server，热更新） |

> **预览前建议清缓存或开无痕窗口**：预览服务器对所有响应都返回 `no-store`，
> 但浏览器仍可能缓存 favicon / 图片。看到旧页面先 `Ctrl+Shift+R` 或开无痕。
>
> 请**不要**用 `file://` 双击 `dist/index.html` 验收：garden 的多模块脚本会被 CORS 拦，
> journey 的目录 URL 行为在 `file://` 下也和线上不一致。

---

## 3. 统一构建流程（scripts/build.mjs）

四步，全部可重复执行（每次都重建 `dist/`）：

1. **复制主基地**：`modules/primary` → `dist/`（index.html / main.js / styles.css / assets/）。
2. **复制 About**：`modules/about` → `dist/about/`（index.html / journey.html / images/ 全部图片 / assets/）。
3. **构建 garden**：在 `modules/garden` 跑 `npm run build`（`tsc --noEmit && vite build`），
   注入 `BASE_PATH=<前缀>garden/`，产物复制到 `dist/garden/`。
4. **生成 `/blog/` 并写 Pages 元文件**：`src/blog` → `dist/blog/`；写 `.nojekyll`（跳过 Jekyll 处理）
   与 `.build-meta.json`（记录本次 BASE_PATH，供预览服务器对齐前缀）。

复制时只过滤 `.git`、`node_modules`、`dist`、`README*.md`、`.gitignore`，**不过滤**任何图片、样式、脚本、字体。

构建期**不做任何字符串替换**——所有链接改动都写在 `modules/` 的源码里，可 review、可回滚。

### dist 输出概况

```
dist/  (约 66 个文件，41MB)
├─ index.html + assets + main.js + styles.css        ← 主基地（/）
├─ about/  (index.html, journey.html, images/×12, assets/)  ← /about/
├─ garden/  (Vite 产物：2 个 JS 共约 1.6MB + 图片等)   ← /garden/
├─ blog/                                              ← /blog/
└─ .nojekyll + .build-meta.json
```

体积说明：其中约 **35MB 是 `about/images/` 的 12 张 Journey 随机壁纸**（用户放入的原图）。
journey 每次只随机预加载**抽中的那一张**（单张约 0.3–9MB），不会首屏加载全部 12 张。

---

## 4. GitHub Actions 部署（.github/workflows/deploy.yml）

push 到 `main` 自动触发（也可在 Actions 页面 `Run workflow` 手动跑）：

1. `actions/checkout@v4` 拉代码。
2. `setup-node@v4`（Node 20，npm 缓存键指向 `modules/garden/package-lock.json`）。
3. `npm ci --no-audit --no-fund`（working-directory: `modules/garden`）。
4. 推导 `BASE_PATH`：`*.github.io` 仓库 → `/`；普通仓库 → `/<repo>/`；
   也可在仓库 **Settings → Secrets and variables → Actions → Variables** 加 `BASE_PATH` 手动覆盖。
5. `node scripts/build.mjs` 统一构建。
6. 校验 `dist/` 关键产物齐全后 `upload-pages-artifact` → `deploy-pages` 发布。

工作流权限：`contents: read` + **`pages: write`** + **`id-token: write`**。

**首次开通 Pages（必须做一次）：**

1. 把 READIOBLOG 作为仓库推上去（`dist/`、`node_modules/` 已被 `.gitignore` 忽略）。
2. 仓库 **Settings → Pages → Build and deployment → Source** 选 **GitHub Actions**
   （不要选 "Deploy from a branch"，那套走的是 Jekyll 分支模式）。
3. 推 `main` 后等 Actions 跑完，打开 `https://RaymondWin408.github.io/READIOBLOG/` 验收：
   `/`、`/about/`、`/about/journey.html`、`/garden/`、`/blog/`，
   以及彩蛋炸开 → Journey 随机背景 → 3 秒进 Garden → 右下角头像返回主基地。

---

## 5. 给 Journey 新增随机背景图

1. 把图片放进 `modules/about/images/`（jpg/png/webp 均可，建议按数字连续命名、长边 2000px 左右控制体积）。
2. 打开 `modules/about/journey.html`，在脚本顶部的 `WALLPAPERS` 数组里加一行：
   `"./images/新文件名.xxx"`（相对 journey 自身的路径，**不要**写 `/` 开头——否则挂到子路径下会 404）。
3. 重新构建（见第 2 节）：`scripts/build.mjs` 会把 `images/` 下**所有**图片原样复制进 `dist/about/images/`，不需要改构建脚本。
4. 确认方式：`npm run preview` 后反复刷新 `.../about/journey.html`，多次刷新后新图会随机出现；
   或在 DevTools → Network 里确认 `images/` 请求没有 404，且每次只请求 1 张（当前实现只预加载抽中的那张）。

---

## 6. 迁移到其他服务器 / 自定义域名

只有**一处**要动：`BASE_PATH`。改完重新构建即可，业务代码不用改。

| 场景 | BASE_PATH | 怎么给 |
| --- | --- | --- |
| Pages 项目子路径（当前） | `/READIOBLOG/` | 工作流自动推导 |
| Pages 用户主页（`*.github.io`） | `/` | 工作流自动推导 |
| 自定义域名（`readio.com`） | `/` | 本地构建传 `BASE_PATH=/`；线上可加 Actions 变量 `BASE_PATH=/` |
| 挂在别人域名下的子目录（`example.com/readio/`） | `/readio/` | 同上 |
| 本地根路径调试 | `/` | `$env:BASE_PATH='/'; npm run build` |

自定义域名另外两件事（可选）：

- 在 `dist/` 里放一个 `CNAME` 文件（内容就是域名）。想长期使用，可在 `scripts/build.mjs`
  第 4 步加一行 `writeFileSync(join(DIST,'CNAME'), 'readio.com\n')`，避免每次构建丢失。
- 在域名服务商加 `CNAME` 记录指向 `<user>.github.io`。

> `modules/primary`、`modules/about` 里的所有引用都是相对路径，换域名不用改它们；
> garden 的图片路径走 `src/data/assets.ts` 的 `assetUrl()`（读 `import.meta.env.BASE_URL`）——只要 `BASE_PATH` 对，花园就不会白屏。

---

## 7. 常见问题

| 现象 | 先看 |
| --- | --- |
| `ERR_TOO_MANY_REDIRECTS` | 旧缓存或访问的前缀与本次构建不符；用无痕窗口，并按预览服务器打印的地址打开 |
| 子路径下资源/图片 404 | `BASE_PATH` 是否等于目标前缀；检查引用的相对路径是否以 `/` 开头（子路径部署禁止） |
| `/garden/` 白屏 | 同上；DevTools 看 JS 是否 404 |
| 构建报「garden 依赖未安装」 | 执行 `npm ci --prefix modules/garden` |
| 部署成功但页面是 README | Pages 的 Source 还停在 "Deploy from a branch"，要切到 GitHub Actions |
| journey 跳到错误地址 | `journey.html` 里 `NEXT` 应为 `../garden/`，`BACK` 应为 `./` |
| 推上去仓库超大 | 检查是否误提交 `node_modules/`、`dist/`、旧备份目录（`.gitignore` 已排除前两者） |

---

## 8. 以后接真正的博客

现在 `/blog/` 是 `src/blog/index.html` 一个静态占位页。两种接法：

**A. 用 Astro 建独立子工程（推荐）**

1. `npm create astro@latest modules/blog`
2. `modules/blog/astro.config.mjs` 里设 `base` 跟随 `BASE_PATH`（参考 garden 的 vite.config.ts 做法）。
3. `scripts/build.mjs` 第 4 步从「复制 `src/blog`」换成「构建 `modules/blog` 并把产物复制到 `dist/blog/`」。
4. 工作流里补一句 `npm ci`（working-directory: `modules/blog`），缓存键加上该目录的 lock 文件。

**B. 简单静态文章页**：继续往 `src/blog/` 里放 HTML，或在构建脚本里加 md → html 生成步骤。

不管哪种，`modules/primary/index.html` 的 `./blog/` 都不用改。

---

## 9. 遗留 TODO / 维护清单

- **GitHub 外链是首页占位**：`modules/primary/index.html` 的导航仍指向 `https://github.com/`，应换成个人主页或仓库地址。
- **About 里两处 `javascript:void(0)`**：「我和我的个人博客」「博客变迁史」两篇文章还没写。
- **Garden 的 Blog / Source 仍是「链接待接入」**：改 `modules/garden/src/components/ArcNav.tsx` 顶部的 `BLOG_URL` / `SOURCE_URL` 常量（写 `../blog/` 即可）。
- **`/blog/` 内容**：占位页待接真正博客（见第 8 节）。
- **Journey 壁纸体积**：12 张共约 35MB，如需减小仓库体积，可在首次 commit 前转 WebP 并同步更新 `WALLPAPERS`。

> 已完成的旧事项（不再作为待办）：旧 `garden.html`、重复 `about.html`、旧留言板 / basecamp 均已删除，正式入口只有 `/about/`（index.html）与 `/garden/`。
