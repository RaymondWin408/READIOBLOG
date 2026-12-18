# about-blog · 关于页（About）独立包

## 预览方式
在 READIOBLOG 根目录构建后访问 `/about/`，或直接双击本目录下的 **`index.html`** 在浏览器打开，无需安装依赖、无需起服务。

## 两个页面组成一条完整动线
| 文件 | 角色 |
| --- | --- |
| `index.html` | 关于页：左侧黑胶唱机 + 右侧章节流（一屏一段）。右上角「✨ To B 有彩蛋 →」与章末「猜猜这里有什么」两个入口，都通往过场页 |
| `journey.html` | 过场页：每次加载从 `images/` 里随机抽一张铺满全屏（cover / 无黑边、无遮罩），上面是极弱星光、一行大字「不小心被你发现了新世界」（2 秒一轮呼吸），顶部一根 3px 发光进度条 3 秒走满；走满即淡出并自动进入花园（`Esc` / 右上角 ✕ 可立刻退回 About） |

花园落地页已升级为独立的 Vite 应用，位于聚合工程的 `/garden/`（modules/garden），不再是本目录里的静态页。

跳转全部为相对路径：`index.html → journey.html → ../garden/`，本地双击即可跑通整条链路。

## 目录与核心逻辑
| 路径 | 作用 |
| --- | --- |
| `index.html` | 关于页结构 + 页面专用的内联样式与小脚本 |
| `journey.html` | 过场页：随机背景池在脚本顶部的 `WALLPAPERS` 数组里，加图往数组里塞一行即可 |
| `images/1.jpg` ~ `12.jpg` | 过场页的随机背景图池（新增图片直接放进 images/ 并登记进 WALLPAPERS 即可） |
| `main.js` | 主逻辑：章节滚轮 / 方向键 / 目录切换、黑胶自转与 3D 视差、爱心粒子 |
| `styles.css` | 全局样式表 |
| `assets/ion/kali-ion.js` | 粒子引擎：预烘焙的龙形离子坐标 |
| `assets/img/hero-640/960/1600.jpg` | 背景深海大图（响应式 srcset） |
| `assets/cd_images/disc-1.jpg` ~ `disc-5.jpg` | 左侧黑胶封面图（轮播切换） |
| `favicon.ico` / `favicon-32x32.png` / `apple-touch-icon.png` | 站点图标 |

## 约定
- 本包是纯静态页面，所有 CSS / JS / 图片引用均为相对路径，可整体拷贝到任意目录运行。
- 站内不含任何评论、表单类代码，也没有翻面那套旧设定。
- GSAP / Lenis 与两款网页字体走 jsDelivr CDN，首次打开需联网；断网时页面仍正常显示，仅动效与字体降级。
