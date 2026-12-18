# PrimaryBase · 主基地（首页）独立包

## 预览方式
直接双击本目录下的 **`index.html`** 即可在浏览器打开，无需安装任何依赖、无需起服务。

> 说明：页面里的 GSAP / Lenis 动效库与两款网页字体走 jsDelivr CDN，首次打开需要联网；断网时页面仍可正常显示，仅动效与字体降级。

## 目录与核心逻辑
| 路径 | 作用 |
| --- | --- |
| `index.html` | 首页页面结构（头像、站名、打字机、诗句、底部导航） |
| `main.js` | 主逻辑：粒子场、打字机循环、龙形离子化、入场与悬停动效、年份填充 |
| `assets/ion/kali-ion.js` | 粒子引擎：预烘焙的双龙粒子坐标（双击打开也能直接显示粒子龙） |
| `assets/base-enhance.js` | 局部增强脚本：昵称下文字打字机（尊重 `prefers-reduced-motion`） |
| `assets/base-enhance.css` | 局部增强样式 |
| `styles.css` | 全局样式表 |
| `assets/img/hero-640/960/1600.jpg` | 背景深海大图（响应式 srcset） |
| `assets/img/kali-dragon-red.png` / `kali-dragon-blue.png` | 左侧红龙、右侧蓝龙实体图 |
| `assets/img/avatar-dalilun-200/400.jpg` | 圆形头像（响应式 srcset） |
| `favicon.ico` / `favicon-32x32.png` / `apple-touch-icon.png` | 站点图标 |

## 资源约定
- 所有 CSS / JS / 图片引用均为相对路径（`./` 或 `assets/...`），可整体拷贝到任意目录运行。
- 包内只保留首页实际用到的资源，已剔除其它文章页、封面图与脚手架文件。
- 顶部 Blog / BiliBili 为占位链接（`#`）；About 指向同级的 `../about-blog/index.html`。

## 体积
- 文件数：**17**
- 总大小：**约 841 KB（0.82 MB）**
