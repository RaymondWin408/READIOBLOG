#!/usr/bin/env node
/**
 * READIOBLOG 统一构建脚本
 * ---------------------------------------------------------------------------
 * 把三个独立模块聚合成一个可直接部署的 dist/：
 *
 *   modules/primary  ->  dist/                 （主基地，URL: /）
 *   modules/about    ->  dist/about/           （A 面 + journey.html，URL: /about/）
 *   modules/garden   ->  dist/garden/          （Vite 构建产物，URL: /garden/）
 *   src/blog         ->  dist/blog/            （占位页，URL: /blog/）
 *
 * 设计原则：
 * 1. 只搬运、不改写。静态模块按原样复制，构建期**不做**任何字符串替换，
 *    所以链接改动必须落在 modules 下各模块的源码里，可被别人 review、可回滚。
 * 2. 所有站内链接都是相对路径，只有 garden 的 Vite `base` 需要知道根前缀，
 *    由 BASE_PATH 注入（默认 `/`，GitHub Pages 仓库页传 `/仓库名/`）。
 *
 * 用法：
 *   node scripts/build.mjs                       # 根路径构建（本地 / 自定义域名）
 *   BASE_PATH=/READIOBLOG/ node scripts/build.mjs # 仓库子路径构建
 *   node scripts/build.mjs --skip-garden         # 跳过 garden 构建，复用已有产物（调试用）
 *   node scripts/build.mjs --no-clean           # 保留 dist 里已有文件
 */
import { cpSync, existsSync, mkdirSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { spawnSync } from 'node:child_process'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const DIST = join(ROOT, 'dist')

const argv = process.argv.slice(2)
const SKIP_GARDEN = argv.includes('--skip-garden')
const NO_CLEAN = argv.includes('--no-clean')

/** 把任意写法归一成 `/xxx/`；`./` 表示纯相对（不推荐，仅兼容 garden 文档里的写法） */
function normalizeBase(raw) {
  const v = (raw ?? '/').trim()
  if (!v) return '/'
  if (v === './' || v === '.') return './'
  if (/^https?:\/\//i.test(v)) return v.endsWith('/') ? v : `${v}/`
  const trimmed = v.replace(/^\/+|\/+$/g, '')
  return trimmed ? `/${trimmed}/` : '/'
}

const BASE_PATH = normalizeBase(process.env.BASE_PATH)
/** garden 在 dist 里的子路径：`/` -> `/garden/`，`/REPO/` -> `/REPO/garden/` */
const GARDEN_BASE = BASE_PATH === './' ? './' : `${BASE_PATH}garden/`

const log = (msg) => console.log(`\x1b[36m[build]\x1b[0m ${msg}`)
const step = (msg) => console.log(`\n\x1b[1m▸ ${msg}\x1b[0m`)

/**
 * 递归复制，跳过不该进 dist 的东西。
 * 只过滤「文档/工程噪音」，**不过滤**任何 assets、样式、脚本、字体或图片。
 */
function copyModule(src, dest, { label }) {
  if (!existsSync(src)) throw new Error(`缺少模块目录：${src}`)
  let files = 0
  cpSync(src, dest, {
    recursive: true,
    filter: (from) => {
      const name = from.split(/[\\/]/).pop()
      if (['.git', 'node_modules', 'dist', '.DS_Store', 'Thumbs.db'].includes(name)) return false
      if (/^(README|readme)(\..*)?\.md$/i.test(name)) return false
      if (name === '.gitignore') return false
      return true
    },
  })
  const walk = (dir) => {
    for (const entry of readdirSync(dir)) {
      const p = join(dir, entry)
      if (statSync(p).isDirectory()) walk(p)
      else files += 1
    }
  }
  walk(dest)
  log(`${label} → ${dest.replace(ROOT, '.')}  (${files} 个文件)`)
}

function buildGarden() {
  const dir = join(ROOT, 'modules/garden')
  if (!existsSync(join(dir, 'node_modules'))) {
    throw new Error(
      'garden 依赖未安装。先执行：\n  cd modules/garden && npm ci\n（或 npm install）',
    )
  }
  log(`garden 构建：BASE_PATH=${GARDEN_BASE}`)
  const npm = process.platform === 'win32' ? 'npm.cmd' : 'npm'
  // shell:true 才能让 Windows 找到 npm.cmd；参数已全部是常量，不接受外部输入
  const res = spawnSync(npm, ['run', 'build'], {
    cwd: dir,
    stdio: 'inherit',
    shell: process.platform === 'win32',
    env: { ...process.env, BASE_PATH: GARDEN_BASE, CI: '1' },
  })
  if (res.status !== 0) throw new Error(`garden 构建失败（exit ${res.status}）`)

  const out = join(dir, 'dist')
  if (!existsSync(join(out, 'index.html'))) throw new Error(`garden 产物缺失：${out}/index.html`)
  cpSync(out, join(DIST, 'garden'), { recursive: true })
  log('garden → ./dist/garden')
}

function main() {
  console.log(`\nREADIOBLOG 构建  |  BASE_PATH=${BASE_PATH}  |  GARDEN_BASE=${GARDEN_BASE}`)

  if (!NO_CLEAN && existsSync(DIST)) {
    rmSync(DIST, { recursive: true, force: true })
    log('清理旧 dist/')
  }
  mkdirSync(DIST, { recursive: true })

  step('1/4 复制静态模块')
  // 主基地：index.html / main.js / styles.css / assets/ 原样落到根
  copyModule(join(ROOT, 'modules/primary'), DIST, { label: 'primary  → ./dist' })
  // About：整目录落到 /about/，正式入口只有 index.html（about.html 与 garden.html 旧双入口已移除）
  copyModule(join(ROOT, 'modules/about'), join(DIST, 'about'), { label: 'about    → ./dist/about' })

  step('2/4 构建 garden')
  if (SKIP_GARDEN) log('已跳过（--skip-garden），dist/garden 保持现状')
  else buildGarden()

  step('3/4 生成 /blog/ 占位页')
  copyModule(join(ROOT, 'src/blog'), join(DIST, 'blog'), { label: 'blog     → ./dist/blog' })

  step('4/4 写入 Pages 元文件')
  // GitHub Pages 默认跑 Jekyll，会忽略下划线开头的目录；Vite 产物不含下划线目录，
  // 但保险起见关掉，避免以后接 Astro / 带 _astro 的产物时莫名丢资源。
  writeFileSync(join(DIST, '.nojekyll'), '')
  // 构建元信息：给 scripts/serve.mjs 用，保证「构建时用的前缀」和「预览时的前缀」永远一致，
  // 避免出现「按 / 构建、按 /REPO/ 预览」这种假故障。
  writeFileSync(
    join(DIST, '.build-meta.json'),
    `${JSON.stringify({ basePath: BASE_PATH, gardenBase: GARDEN_BASE, builtAt: new Date().toISOString() }, null, 2)}\n`,
  )
  log('.nojekyll、.build-meta.json')

  console.log('\n\x1b[32m✓ 构建完成\x1b[0m')
  console.log(`  输出目录：${DIST}`)
  console.log(`  本地预览：npm run preview   （自动按 ${BASE_PATH} 前缀提供服务）`)
}

try {
  main()
} catch (err) {
  console.error(`\n\x1b[31m✗ 构建失败：${err.message}\x1b[0m`)
  process.exit(1)
}
