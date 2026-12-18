作品封面目录（占位）。

当前 Works 的 10 张卡片使用 WebGL 渐变占位块，不依赖任何封面图。
后期拿到真实作品素材后：
1. 把封面图放到 public/works/（建议 1200×750 左右 WebP/JPG，别放未压缩大图）；
2. 在 src/data/works.ts 对应条目填 cover，例如 cover: '/works/w01.webp'；
3. 如果站点挂在子路径（BASE_PATH=/garden/），cover 路径请用 assetUrl()（src/data/assets.ts）包一层。
未填写封面时继续保持占位，不会破版。