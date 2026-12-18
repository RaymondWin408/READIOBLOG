# READIO · Garden（B-side 跳转页归档模块）

- **归档位置**：`C:\ATools\myblog_module\garden`
- **来源**：`C:\ATools\myblog\B-side\about`（第 N+47 轮已验收状态）
- **用途**：READIO 个人站的跳转页 / 四视图交互展示模块；可独立运行，也可作为主博客的子路径页面或 iframe 模块接入。

## 技术栈

React 18 + TypeScript 5 + Vite 5 + Tailwind CSS 3 + `@react-three/fiber` / `three` + `framer-motion` + `zustand` + `gsap` + `react-router-dom`（仅 `BrowserRouter` 包壳，无路径路由）。无新增重型依赖，无 `backdrop-filter`。

## 功能概览（已验收项，均已保留）

- **Home**：全红终端行、READIO 动态蓝渐变、蓝色闪烁光标、引言描边、文本不可选中、黑玻璃品牌图标、Canvas 拖尾、二维码弹窗、Blog / Source 胶囊占位。
- **About**：仅保留三段正文、不可选中且不影响海洋交互、海洋 WebGL（生物 / 控制面板 / 测字框）、水波（波高场 + 折射焦散，`mix-blend-mode: screen`）、首进预热策略。
- **Works**：10 卡 WebGL2 弧形拱轮、惯性 + 磁吸、动态模糊 / RGB 色散、Figma 局部框选测字 + 持续节奏、ScrambleText、全屏流光（静置呼吸 + 交互增强）、圆角方块进度条 + 高亮、长按进度反向驱动、首尾视觉衔接且逻辑有限 0..9（越界切上一/下一视图）、Visit 占位提示。
- **Contact**：`contact.jpg` 等比 cover 铺满无补边、水墨 / 原彩水膜对齐、水波笔刷、签名水波 + 局部 hover 镭射、社交玻璃胶囊、WeChat / QQ 白底黑码二维码弹窗、Get in touch 同款玻璃胶囊（未配置邮箱时占位）、左下角头像平滑回顶。
- **全局**：右侧圆盘径向目录（spring 沿弧滑动、激活白竖线 / 加粗、Blog / Source 带 ↗ 箭头、Home/Contact 亮背景对比增强）、无侧边进度条 / 滚动条、标题 `READIO` + 头像 favicon、语言浮窗、预热错峰、reduced-motion 停重动效、静止 rAF 自停。

## 目录结构

```
garden/
├─ index.html                  # 标题 READIO、favicon、预加载（资源路径用 %BASE_URL%）
├─ package.json / package-lock.json
├─ vite.config.ts              # base 可由 BASE_PATH 配置（默认 '/'）
├─ tsconfig.json
├─ tailwind.config.js
├─ postcss.config.js
├─ .gitignore
├─ README.md
├─ public/
│  ├─ favicon.ico / favicon-16.png / favicon-32.png / apple-touch-icon.png
│  ├─ assets/
│  │  ├─ home-bg-mono.webp / home-bg-color-vivid.webp       # Home 背景与指针显影
│  │  ├─ contact-bg-baked.webp / contact.jpg / aurora.png  # Contact 水墨底 / 原彩 / 极光
│  │  ├─ avatar.jpg                                         # 左下头像 / 二维码中心头像
│  │  ├─ qr-qq-code.png / qr-wechat-code.png               # 白底黑码二维码
│  │  └─ fonts/great-vibes.woff2                            # 手写签名体（OFL）
│  └─ works/README.txt         # 作品封面占位说明（当前 10 卡用渐变占位，无图片）
└─ src/
   ├─ main.tsx / App.tsx / index.css / vite-env.d.ts
   ├─ components/              # ArcNav、ControlPanel、FieldCard、LangSwitch、Ocean*、QrCard、
   │                           # HomeBackdrop、WaterMembrane、Works 用 MeasuredTitle/ScrambleText 等
   ├─ views/                   # HomeView / AboutView / WorksView(+ worksGL.ts) / ContactView
   ├─ data/                    # views / about / socials / works / contact / assets / ui（文案与占位集中处）
   ├─ ocean/                   # 海洋引擎、着色器、几何、模拟（懒加载 Ocean chunk 的全部源码）
   ├─ species/ sites/ world/   # 物种、场地与模拟桥接
   ├─ hooks/ i18n/ store/ sites/ 等
   └─ 备注：海洋资源全为程序化 WebGL 源码，无外置贴图；旧背景 / 旧烘焙 / 未引用素材已清理。
```

## 安装与运行（独立模式）

```bash
cd C:\ATools\myblog_module\garden
npm install
npm run dev        # 开发服务：http://localhost:5173
npm run build      # tsc --noEmit && vite build → dist/
npm run preview    # 预览构建产物：http://localhost:4173
```

可通过 `?view=home|about|works|contact` 直接进入指定视图（例如 `http://localhost:4173/?view=contact`）。

## base / 子路径与静态资源（联动关键）

- **默认 root 部署（保持当前独立构建）**：不设置 `BASE_PATH`，`base = '/'`；直接 `npm run build`，产物按根路径引用资源。
- **挂到主博客子路径（如 `/garden/`）**：
  ```powershell
  # PowerShell
  $env:BASE_PATH='/garden/'; npm run build; Remove-Item Env:BASE_PATH
  ```
  ```bash
  # bash
  BASE_PATH=/garden/ npm run build
  ```
  - `src/data/assets.ts` 的 `assetUrl()` 用 `import.meta.env.BASE_URL` 拼前缀，所有 JS/JSX 图片路径统一走它；
  - `index.html` 的预加载、favicon 用 `%BASE_URL%`，由 Vite 按 `base` 重写；
  - `src/index.css` 的 `@font-face` 公共字体路径由 Vite 按 `base` 重写；
  - 已实测 `BASE_PATH=/garden/` 构建：HTML / CSS 均输出 `/garden/...`，JS 通过运行时 `BASE_URL` 拼接 `/garden/assets/...`。
  - 其他可选：`BASE_PATH=./` 输出相对路径，适合单页静态直开；也支持完整 URL 前缀。
- **静态资源路径**：`public/` 下的文件原样复制到 `dist/` 根（`dist/assets/...`、`dist/favicon.*`）。后期如果新增 `public/works/` 封面并填到 `src/data/works.ts` 的 `cover`，在子路径部署时请用 `assetUrl('/works/xxx.webp')` 包装，避免 404。
- **favicon / 标题**：`index.html` 已设置 `<title>READIO</title>` 及 `favicon.ico` / `favicon-16.png` / `favicon-32.png` / `apple-touch-icon.png`。

## 构建产物与路由

- 构建产物：`dist/index.html`、`dist/assets/index-*.js`、`dist/assets/index-*.css`、懒加载 `dist/assets/Ocean-*.js`（three / 着色器 / 海洋模拟单独 chunk，体积基准 **936.79 kB**，gzip ≈ 265.68 kB，不要随意把 three 静态引入入口 chunk），以及 `public/` 复制出的静态文件。
- 路由：没有基于 pathname 的页面路由；视图切换由 `zustand` 状态驱动（`src/store/view.ts`），`react-router-dom` 仅作为 `BrowserRouter` 包壳。因此部署在 `/garden/` 时直接访问 `/garden/`（或 `/garden/index.html`）即可，无需为子路径额外配置 history fallback；查询参数 `?view=...` 仅用于直达视图。

## 与主博客联动方式

1. **子路径跳转**：主博客部署时将本模块按 `BASE_PATH=/garden/` 构建，上传 `dist/` 内容到主站 `/garden/`；主博客任意入口用 `<a href="/garden/">` 跳转。
2. **独立子域**：直接用默认 `base='/'` 构建后部署到独立域名，主博客外链指向该域名。
3. **iframe 嵌入**：本模块无 `X-Frame-Options` 限制，主博客可直接嵌入：
   ```html
   <iframe src="/garden/" title="READIO" style="width: 100%; height: 100vh; border: 0"></iframe>
   ```
   若主站 CSP 限制 frame，需要把 `/garden/` 加入 `frame-src` / `frame-ancestors`。
4. **模块内返回主站的入口**：`ArcNav.tsx` 与 `HomeView.tsx` 中的 `BLOG_URL`（Blog 外链）、`SOURCE_URL`（仓库外链），以及 `src/data/socials.ts` 的外链，填入真实地址后即可作为与主博客的双向入口。主博客若还需要“博客端彩蛋入口”或专属按钮，建议后续在主博客侧加，或在配置好真实链接后在这里补一个外链常量；当前未编造任何地址。

## 待接入占位清单（当前保持占位，不编造）

| 项目 | 配置位置 | 当前行为 |
|---|---|---|
| Blog 地址 | `src/components/ArcNav.tsx`、`src/views/HomeView.tsx` 的 `BLOG_URL` | `TODO` → 右侧目录 / Home 胶囊显示「链接待接入 / link pending」，不跳转 |
| Source 仓库地址 | 同上，`SOURCE_URL` | `TODO` → 同上；右侧目录带 ↗ 箭头但禁用占位 |
| 社交真实链接 | `src/data/socials.ts`：GitHub / Steam / Bilibili / Douyin / Heybox / Afdian | `href: 'TODO'` → 占位按钮、不跳转；WeChat / QQ 已配白底黑码二维码 |
| 联系邮箱（Get in touch） | `src/data/contact.ts` 的 `EMAIL` | 当前 `TODO` → 胶囊占位「邮箱链接待接入 / Email link pending」，点击不跳转；填入真实邮箱后 `ContactView.tsx` 自动渲染为 `mailto:` 链接 |
| RSS 订阅地址 | `src/data/contact.ts` 的 `RSS_URL` | 预留；当前 Contact 未挂 RSS 胶囊 |
| Works 10 个项目 | `src/data/works.ts` 的 `title` / `blurb` / `href` / `cover`；封面放 `public/works/` | 全部 `href: 'TODO'`、渐变占位块，文案「项目页待接入」；未填封面不破版 |
| 部署域名 / 主博客联动 / 彩蛋入口 | 部署配置与主博客侧 | 未配置；本 README 只给出接入方式，不写假链接 |
| 可选：物种 Field Card 中文文案 | `src/data/` / `species/` 相关文案 | 当前仅英文；不影响功能 |

## 归档整理说明与校验

- 未复制：`node_modules/`、`dist/`、`.vite/`、`.bak/`、日志（`dev.log` / `dev.err.log` / `preview.log`）、旧备份、临时脚本 / 截图 / 录屏、`EXTENDING.md` 旧开发长文、IDE / 系统临时文件。
- 未复制未引用旧素材：旧多格式烘焙图（`*-baked.avif/.jpg/.png`）、旧 `home-bg-*` 系列（clean / color / cover / halftone）、旧 contact / home 封面与灰阶中间图、旧二维码原图 `qr-qq.png` / `qr-wechat.png`、`halftone.png`、`dots.png`、未引用图标（`favicon-48.png`、`favicon.svg`、`icon-192.png`）。
- 清理死代码：删除未被任何模块引用的 `src/components/HalftonePortrait.tsx`，并移除 `index.html` 中对应的无用 `home-bg-baked.webp` 预加载；`src/data/assets.ts` 收敛为当前运行时实际使用的资源并统一走 `assetUrl()`。
- 占位语义全部保留：「链接待接入 / link pending」「项目页待接入」「邮箱链接待接入 / Email link pending」；无真实素材前继续不跳转、不编地址。
- 校验结果：`npm install` 成功；`npm run build`（`tsc --noEmit && vite build`）0 error；Ocean chunk 维持 **936.79 kB** 未增长；`BASE_PATH=/garden/` 子路径构建通过且 HTML/CSS/JS 资源前缀均为 `/garden/`；原项目 `C:\ATools\myblog\B-side\about` 未改动。