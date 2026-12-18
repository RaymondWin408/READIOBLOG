# READIOBLOG

READIO 的个人数字花园：**静态多页聚合博客**，把四个独立的子模块统一构建成一个可直接部署的 `dist/`。

- **无后端、无数据库**，纯静态部署
- 局部动态由原生 Canvas / GSAP（主基地、About）与 Garden 的 React + Vite 实现
- 所有站内链接均为相对路径，整体可挂根路径，也可挂任意子路径（如 GitHub Pages 仓库页）

## 模块与路由

| 路由 | 来源 | 说明 |
| --- | --- | --- |
| `/` | `modules/primary` | **主基地**：Kali 星空粒子、打字机与诗句、导航（GitHub / BiliBili 官网 / 邮箱 `3761512185@qq.com`） |
| `/about/` | `modules/about` | **About**：黑胶唱机、三态目录、正文章节流、彩蛋入口、Kali 爱心形成与烟花炸开动画 |
| `/about/journey.html` | `modules/about/journey.html` | **彩蛋过渡页**：从 `images/1.jpg`~`12.jpg` 随机抽**一张**全屏铺满，顶部进度条 3 秒走满后跳 `/garden/` |
| `/garden/` | `modules/garden` | **Garden**：Vite + React + TS + Tailwind，四视图 Home / About / Works / Contact，3D 海洋背景，右下角圆形头像返回主基地，Contact 的 Send e-mail 触发 `mailto:3761512185@qq.com`，中英文简介与高亮图标 |
| `/blog/` | `src/blog` | Blog 占位页，待接真正博客 |

## 目录结构

```
READIOBLOG/
├─ modules/
│  ├─ primary/                 主基地（原生 HTML/CSS/JS）
│  ├─ about/                   About + journey（原生 HTML/CSS/JS + images/）
│  └─ garden/                  Garden（Vite + React + TS 工程，独立依赖）
├─ src/blog/index.html         Blog 占位页
├─ scripts/
│  ├─ build.mjs                统一构建：复制静态模块 → 构建 garden → 拼成 dist/
│  └─ serve.mjs                零依赖本地预览服务器（自动跟随构建前缀）
├─ .github/workflows/deploy.yml  push main 自动构建并发布 GitHub Pages
├─ dist/                       构建产物（git 忽略，不提交）
├─ package.json                根脚本入口（无运行时依赖）
└─ README-DEPLOY.md            部署与维护说明
```

## 本地快速开始

```powershell
cd C:\ATools\myblog_module\READIOBLOG

# 首次：安装 Garden 依赖（只有它需要依赖）
npm ci --prefix modules/garden

# 根路径构建与预览（本地调试 / 自定义域名）
$env:BASE_PATH='/'; npm run build; npm run preview
# → 打开启动日志打印的地址（默认 http://localhost:4173/）

# 子路径构建与预览（对齐 GitHub Pages 仓库页）
$env:BASE_PATH='/READIOBLOG/'; npm run build; npm run preview
# → 打开启动日志打印的地址（默认 4173，被占用自动顺延；前缀 /READIOBLOG/）
```

> **核心规则：构建时的 `BASE_PATH` 决定预览 URL。** 前缀会写进 `dist/.build-meta.json`，
> `npm run preview` 自动跟随它。切换前缀后若看到旧页面，请用无痕窗口或清缓存。

## 已完成的细节

- **主基地**：Kali 粒子星空、打字机逐字与诗句、站点导航、邮箱直达。已移除旧版留言板 / basecamp 残留。
- **About**：彩蛋点击后 Kali 先剧烈跳动 → 烟花炸开瞬间跨页 → Journey 页续播散开 → 随机壁纸 → 3 秒进 Garden。已彻底移除评论 / 留言板与 A/B 面旧残留。
- **Garden**：四视图（Home / About / Works / Contact）、3D 海洋、右下角圆形头像返回主基地、中英文 About 简介（16 处高亮词与品牌图标）、Contact 邮件按钮。

> 已删除的旧入口：重复的 `about.html`、旧静态 `garden.html`、旧留言板代码。
> 请不要在文档或链接里恢复这些旧地址，正式入口只有 `/about/` 与 `/garden/`。

## 后续规划

- **补充 `/blog/` 实际内容**：可继续放静态页，或按 `README-DEPLOY.md` 第 9 节接独立博客工程（规划中）。
- **3D 海洋独立展示**（规划中）：如需单独成页，挂独立路由（如 `/ocean/`），**不要**默认铺满全站背景。
- **新增模块的约定**：独立目录 → 独立子路径 → 独立构建 → 产物统一进 `dist/`，**不跨模块 import 源码**。

## 部署

GitHub Pages 部署、迁移服务器、Journey 加图、常见问题见 **[README-DEPLOY.md](./README-DEPLOY.md)**。
