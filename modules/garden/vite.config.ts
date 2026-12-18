import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

/**
 * base 可配置：
 * - 默认 '/'（独立部署根路径，保持当前独立构建不变）；
 * - 挂到主博客子路径：`BASE_PATH=/garden/ npm run build`；
 * - 单页相对路径直开：`BASE_PATH=./ npm run build`。
 * 资源 URL 由 src/data/assets.ts 的 assetUrl()（import.meta.env.BASE_URL）与
 * index.html 的 %BASE_URL% / src/index.css 随 base 一起重写，避免子路径 404。
 */
function normalizeBase(raw: string): string {
  if (!raw || raw === '/') return '/'
  if (raw === './' || raw === '.') return './'
  if (/^https?:\/\//i.test(raw)) return raw.endsWith('/') ? raw : `${raw}/`
  const trimmed = raw.replace(/^\/+|\/+$/g, '')
  return trimmed ? `/${trimmed}/` : '/'
}

export default defineConfig(() => {
  const base = normalizeBase(process.env.BASE_PATH || '/')
  return {
    base,
    plugins: [react()],
    build: { chunkSizeWarningLimit: 1500 },
    server: { port: 5173, strictPort: false },
    preview: { port: 4173, strictPort: false },
  }
})