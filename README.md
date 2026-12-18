# READIOBLOG

READIO 的个人站：主基地 + About（A 面）+ Garden（B 面）+ Blog，静态聚合、子路径串联、一键出 `dist/`。

| 路径 | 模块 | 技术形态 |
| --- | --- | --- |
| `/` | PrimaryBase | 原生 HTML/CSS/JS（Canvas 粒子龙、GSAP、打字机） |
| `/about/` | about-PB | 原生 HTML/CSS/JS（黑胶、滚动叙事） |
| `/about/journey.html` | 彩蛋过渡页 | 原生静态，3 秒后跳 `/garden/` |
| `/garden/` | garden | Vite + React + TS + Tailwind + R3F（海洋） |
| `/blog/` | Blog | 占位页，待接真正博客 |

```bash
cd modules/garden && npm ci && cd ../..
npm run build
npm run preview
```

- 部署、BASE_PATH、GitHub Pages 设置、迁移服务器、链接改动清单：见 **[README-DEPLOY.md](./README-DEPLOY.md)**
- 三个模块的源码都在 `modules/`，各自可独立运行；`dist/` 是构建产物，不进版本库。
