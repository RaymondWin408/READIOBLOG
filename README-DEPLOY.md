# READIOBLOG 部署与维护说明

一个静态多模块聚合站：**主基地（PrimaryBase）+ About（A 面）+ Garden（B 面）+ Blog 占位**，
统一构建成一个 `dist/`，用**子路径**串起来，可以直接部署到 GitHub Pages，也能整体搬到别的服务器。

---

## 1. 它是什么

```
                 ┌──────────────── /  ────────────────┐
                 │  PrimaryBase  ·  唯一主入口         │
                 │  Kali 星空 / 粒子龙 / 打字机 / 诗句  │
                 └───────┬──────────────────┬──────────┘
                         │ About            │ Blog
                 ┌───────▼────────┐   ┌─────▼──────┐
                 │  /about/       │   │  /blog/    │
                 │  A 面正文       │   │  占位页     │
                 │  （黑胶 / 粒子） │   │  待填充     │
                 └───┬────────┬───┘   └────────────┘
        ✨彩蛋入口   │        │ 底部「猜猜这里有什么」
                     └───┬────┘
                 ┌───────▼──────────┐
                 │ /about/journey.html │  3s 进度条 + 淡出
                 └───────┬──────────┘
                 ┌───────▼──────────┐
                 │  /garden/        │  Vite + React + R3F 海洋
                 └──────────────────┘
```

**为什么是「静态聚合 + 子路径」而不是 SPA 路由**：三个模块本来就是三套独立的 HTML/CSS/JS
（PrimaryBase、about-PB 是原生静态；garden 是 Vite 工程），各自有内联样式、Canvas、GSAP、
WebGL。把它们塞进一个框架里重写，等于把特效全部重做一遍。所以这里只做**搬运和串联**：
每个模块还是原来的代码，只是换了个目录，链接改成相对路径。

---

## 2. 目录结构

```
READIOBLOG/
├─ modules/                       ← 三个模块的源（可独立开发，互不干扰）
│  ├─ primary/                    PrimaryBase：index.html / main.js / styles.css / assets/
│  ├─ about/                      about-PB：index.html / journey.html / assets/ / images/
│  └─ garden/                     Vite 工程：src/ + public/ + vite.config.ts
│     └─ dist/                    garden 自己的构建产物（构建时被复制进统一 dist）
├─ src/
│  └─ blog/index.html             /blog/ 占位页（以后被真正的博客产物替代）
├─ scripts/
│  ├─ build.mjs                   统一构建：复制静态模块 → 构建 garden → 拼成 dist
│  └─ serve.mjs                   本地预览服务器（强制带子路径前缀，模拟 Pages 仓库页）
├─ .github/workflows/deploy.yml   push main 自动构建 + 发布 Pages
├─ dist/                          构建产物（git 忽略，不提交）
├─ package.json                   只有 scripts，没有运行时依赖
├─ README-DEPLOY.md               本文件
└─ README.md                      项目速览
```

`modules/` 下每个子目录都能单独打开：
`modules/primary/index.html` 双击即可看主基地，`cd modules/garden && npm run dev` 即可开发花园。

> **注意**：`C:\ATools\myblog_module\PrimaryBase`、`about-PB`、`garden` 三个原目录是**备份 / 冻结参考**，
> 现在真正驱动站点的是 `READIOBLOG/modules/` 里的副本。改东西请改副本，否则线上不会变。

---

## 3. URL 映射

| URL（仓库子路径下） | 构建来源 | 产出位置 | 说明 |
| --- | --- | --- | --- |
| `/REPO/` | `modules/primary` | `dist/index.html` | 主基地首页，唯一入口 |
| `/REPO/about/` | `modules/about` | `dist/about/index.html` | A 面正文 |
| `/REPO/about/journey.html` | 同上 | `dist/about/journey.html` | 彩蛋过渡页，3 秒后跳 `/garden/` |
| `/REPO/garden/` | `modules/garden`（Vite 构建） | `dist/garden/index.html` | 静谧花园，四视图单页 |
| `/REPO/blog/` | `src/blog` | `dist/blog/index.html` | 极简占位页 |

所有站内链接都是**相对路径**（`./about/`、`../garden/`、`../`），所以整套东西平移到
`/blog/`、`/readio/` 或直接根域名下都不需要改 HTML —— **只有 garden 的 Vite `base` 需要知道前缀**，
由 `BASE_PATH` 注入。

---

## 4. 本地怎么跑

> **核心规则：构建时用的 `BASE_PATH`，决定预览时的 URL。**
> `npm run build` 会把这次的前缀写进 `dist/.build-meta.json`；`npm run preview` 启动后
> 会读它，并在终端打印**唯一正确的入口地址**。打开打印出来的地址即可，不要自己猜。

**模式 A：根路径预览（本地调试 / 自定义域名）**

```powershell
cd C:\ATools\myblog_module\READIOBLOG

# 首次：装 garden 的依赖（只有它需要依赖）
npm ci --prefix modules/garden

# 1) 按根路径构建
$env:BASE_PATH='/'
npm run build

# 2) 预览；启动后会打印：请在浏览器打开：http://localhost:4173/
npm run preview
```

根路径模式下四个入口全部直连，无重定向：

- `http://localhost:4173/`
- `http://localhost:4173/about/`
- `http://localhost:4173/garden/`
- `http://localhost:4173/blog/`

**模式 B：子路径预览（和 GitHub Pages 仓库页一致）**

```powershell
cd C:\ATools\myblog_module\READIOBLOG

# 1) 按仓库子路径构建（仓库名换成你自己的，比如 /myblog/）
$env:BASE_PATH='/READIOBLOG/'
npm run build

# 2) 预览；启动后会打印：请在浏览器打开：http://localhost:4173/READIOBLOG/
npm run preview
```

子路径模式下，访问裸 `/` 只会 **302 一次**跳到 `/READIOBLOG/`，然后直接返回首页：

- `http://localhost:4173/READIOBLOG/`
- `http://localhost:4173/READIOBLOG/about/`
- `http://localhost:4173/READIOBLOG/garden/`
- `http://localhost:4173/READIOBLOG/blog/`

**其它命令：**

| 命令 | 作用 |
| --- | --- |
| `npm run build` | 完整构建到 `dist/`（前缀由 `BASE_PATH` 决定，默认 `/`） |
| `npm run build:no-garden` | 跳过 garden（复用上次产物），只改静态模块时用，快很多 |
| `npm run preview` | 起本地静态服务器，前缀自动跟随 `dist/.build-meta.json` |
| `BASE_PATH=/ PORT=5000 npm run preview` | 临时改前缀 / 换端口（端口被占用会自动顺延） |
| `npm run garden:dev` | 单独开发花园（Vite dev server，热更新） |

> **预览前建议清缓存或开无痕窗口**：预览服务器对 HTML/JS/CSS 都返回 `no-store`，
> 但有些浏览器仍可能缓存 favicon / 图片，或者保留了上一次构建的 Service Worker。
> 如果看到的还是旧页面，先 `Ctrl+Shift+R`，或直接开无痕窗口。

> 请**不要**用 `file://` 双击 `dist/index.html` 验收。除了 garden 的多模块脚本会被 CORS 拦，
> journey 的 `./`、目录 URL 这些行为在 `file://` 下也和线上不一致。

---

## 5. 构建脚本做了什么

`scripts/build.mjs` 四步，全部可重复执行（每次都重建 `dist/`）：

1. **复制静态模块**：`modules/primary` → `dist/`，`modules/about` → `dist/about/`。
   复制时只过滤 `.git`、`node_modules`、`dist`、`README*.md`、`.gitignore`，
   **不过滤**任何 assets / 样式 / 脚本 / 字体 / 图片。
2. **构建 garden**：在 `modules/garden` 里跑 `npm run build`（`tsc --noEmit && vite build`），
   注入 `BASE_PATH=<前缀>garden/`，产物复制到 `dist/garden/`。
3. **生成 `/blog/`**：`src/blog` → `dist/blog/`。
4. **写 `.nojekyll`**：避免 GitHub Pages 的 Jekyll 处理忽略下划线开头的文件/目录。
   同时写一份 `dist/.build-meta.json` 记录本次用的 `BASE_PATH`，供本地预览服务器对齐前缀。

构建期**不做任何字符串替换**——所有链接改动都写在 `modules/` 的源码里，可 review、可回滚。
链接改错了会直接在本地预览暴露，而不是被构建脚本"顺手修好"。

### 5.1 给 journey 新增随机背景图

1. 把图片放进 `modules/about/images/`（jpg/png/webp 均可，建议长边 2000px 左右控制体积）。
2. 打开 `modules/about/journey.html`，在脚本顶部的 `WALLPAPERS` 数组里加一行，
   路径写法是相对 journey 自身的 `"./images/新文件名.jpg"`（不要写 `/` 开头的绝对路径，
   否则挂到 `/READIOBLOG/` 子路径下会 404）。
3. 重新构建（见第 4 节）——`scripts/build.mjs` 会把 `modules/about/images/` 下的**所有**图片
   原样复制到 `dist/about/images/`，不需要改构建脚本。
4. 确认方式：`npm run preview` 后反复刷新 `.../about/journey.html`，多次刷新后新图会随机出现；
   也可以在 DevTools → Network 里看 `images/` 请求没有 404。

---

## 6. GitHub Pages 配置

1. 把 `READIOBLOG/` 作为仓库根目录推上去（`dist/` 和 `node_modules/` 已被 `.gitignore` 忽略）。
2. 仓库 **Settings → Pages → Build and deployment → Source** 选 **GitHub Actions**
   （不要选 "Deploy from a branch"，那套走的是 Jekyll 分支模式）。
3. 推到 `main` 即触发 `.github/workflows/deploy.yml`；也可以在 **Actions** 页面点 `Run workflow` 手动跑。
4. 首次发布后地址是 `https://<user>.github.io/<repo>/`。

工作流做的事：装 garden 依赖（带 npm 缓存，缓存键是 `modules/garden/package-lock.json`）→
推导 `BASE_PATH` → 构建 → 校验 `dist/` 关键文件存在 → 上传 artifact → `deploy-pages` 发布。

`BASE_PATH` 推导规则：

| 仓库类型 | 推导结果 |
| --- | --- |
| `user/myblog` | `/myblog/` |
| `user/user.github.io` | `/` |
| 想手动指定 | 仓库 **Settings → Secrets and variables → Actions → Variables** 加 `BASE_PATH` |

---

## 7. 换域名 / 迁服务器要改哪里

只有**一处**：`BASE_PATH`。

| 场景 | BASE_PATH | 怎么给 |
| --- | --- | --- |
| Pages 仓库页 | `/repo名/` | 工作流自动推导 |
| Pages 用户主页（`*.github.io`） | `/` | 工作流自动推导 |
| 自定义域名（`readio.com`） | `/` | Actions 变量 `BASE_PATH=/`，或本地构建时传 |
| 挂在别人域名下的子目录（`example.com/readio/`） | `/readio/` | 同上 |
| 本地根路径调试 | `/` | `BASE_PATH=/ npm run preview` |

自定义域名另外两件事（可选）：

- 在 `dist/` 里放一个 `CNAME` 文件（内容就是域名）。想长期使用，建议在 `scripts/build.mjs`
  的第 4 步里加一行 `writeFileSync(join(DIST,'CNAME'), 'readio.com\n')`，避免每次构建丢失。
- 在域名服务商加一条 `CNAME` 记录指向 `<user>.github.io`。

> `modules/primary`、`modules/about` 里的所有引用都是相对路径，**换域名完全不用改它们**。
> garden 的图片路径走 `src/data/assets.ts` 的 `assetUrl()`（读 `import.meta.env.BASE_URL`），
> CSS 里的字体由 Vite 按 base 重写——所以只要 `BASE_PATH` 对，花园就不会白屏。

---

## 8. 已修改的链接清单

只动了链接与相对路径，没有碰任何特效逻辑（Canvas / GSAP / 粒子 / 黑胶 / 海洋着色器全部原样）。

| 文件 | 原值 | 新值 | 原因 |
| --- | --- | --- | --- |
| `modules/primary/index.html` 头像入口 | `../about-blog/index.html` | `./about/` | 旧的同级目录结构已不存在，改指聚合后的 `/about/` |
| `modules/primary/index.html` 导航 About | `../about-blog/index.html` | `./about/` | 同上 |
| `modules/primary/index.html` 导航 Blog | `#` | `./blog/` | 指向占位页，不再死链 |
| `modules/about/index.html` `.about-brand` | `#` | `../` | 回到主基地（原先点它什么都不发生） |
| `modules/about/journey.html` `NEXT` | `./garden.html` | `../garden/` | 彩蛋终点改成真正的花园 |
| `modules/about/journey.html` `BACK` | `./about.html` | `./` | 取消时回 `/about/`，走目录 URL |
| `modules/about/journey.html` ✕ 取消链接 | `./about.html` | `./` | 同上 |
| `modules/garden/src/App.tsx` | — | 新增 `BackToBase` | 花园左下角常驻「← 返回主基地 / Back to base」，指 `../about/` |

**没动的**：`modules/primary` 的 GitHub 外链、邮件链接、BiliBili（仍是 `#` 占位）；
`modules/about` 里两处 `javascript:void(0)`（原文里的"博客变迁史"等未定稿链接）；
`modules/garden` 里所有 `TODO` 外链（GitHub / Steam / Bilibili 等）。

---

## 9. 以后接真正的博客

现在 `/blog/` 是 `src/blog/index.html` 一个静态占位页。两种接法：

**A. 用 Astro 建独立子工程（推荐）**

1. `npm create astro@latest modules/blog`
2. `modules/blog/astro.config.mjs` 里设：
   ```js
   export default defineConfig({ base: process.env.BASE_PATH ? `${process.env.BASE_PATH}blog/` : '/blog/' })
   ```
3. `scripts/build.mjs` 的第 3 步从「复制 `src/blog`」换成「构建 `modules/blog` 并把产物复制到 `dist/blog/`」。
4. 工作流里补一句 `npm ci`（`working-directory: modules/blog`），缓存键加上该目录的 lock 文件。

**B. 简单静态文章页**：继续往 `src/blog/` 里放 HTML，或在构建脚本里加一个 md → html 的生成步骤。

不管哪种，`modules/primary/index.html` 的 `./blog/` 都不用改。

---

## 10. 遗留 TODO

- **BiliBili 仍指向 `#`**：`modules/primary/index.html` 导航里没有真实地址，需要补。
- **GitHub 外链是首页**：`https://github.com/`，应换成个人主页或仓库地址。
- **about 里的两处 `javascript:void(0)`**：「我和我的个人博客」「博客变迁史」两篇文章还没写。
- **garden 的 Blog / Source 胶囊仍是「链接待接入」**：花园是独立模块，它的链接是它自己的内容，
  这次只加了返回入口。如果要接，改 `modules/garden/src/views/HomeView.tsx` 与
  `src/components/ArcNav.tsx` 顶部的 `BLOG_URL` / `SOURCE_URL` 常量（写 `../blog/` 即可，相对路径）。

---

## 11. 排查

| 现象 | 先看 |
| --- | --- |
| 线上主基地正常，`/garden/` 白屏 | `BASE_PATH` 是否等于仓库名（`/myblog/`）。看 DevTools 里 JS 是否 404 |
| 花园字体/图片 404 | 同上；确认 `dist/garden/assets/` 存在 |
| `/about/` 刷新 404 | Pages 是静态目录，`/about/` 必须有 `index.html`；检查构建产物 |
| journey 跳到 `/garden/garden.html` 之类 | `NEXT` 应为 `../garden/`，不是带文件名的相对路径 |
| 花园返回按钮 404 | 按钮是 `../about/`，只在 `/garden/` 下有效；若把花园挪到别处需同步改 |
| 部署成功但页面是 README | Pages 的 Source 还停在 "Deploy from a branch"，要切到 GitHub Actions |
