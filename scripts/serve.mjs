#!/usr/bin/env node
/**
 * 零依赖本地预览服务器 —— 专为「子路径部署」验收准备。
 *
 * 前缀来源（优先级从高到低）：
 *   1. 命令行环境变量 BASE_PATH（临时覆盖）
 *   2. dist/.build-meta.json 里构建时记录的 basePath（默认，保证和产物一致）
 *   3. /READIOBLOG/
 *
 * 行为约定：
 *   - 不产生重定向循环；任何一次请求最多发生一次重定向。
 *   - 根路径模式（PREFIX="/"）：`/` 直接返回 dist/index.html，不重定向。
 *   - 子路径模式（PREFIX="/READIOBLOG/"）：
 *       `/` 或 `/READIOBLOG`（少了末尾斜杠）→ 302 一次到 `/READIOBLOG/`；
 *       目标 `/READIOBLOG/` 直接返回 dist/index.html，不再跳。
 *   - 目录请求：目录若缺末尾斜杠，301 一次补斜杠（保证页面里的相对路径不错层），
 *     补完直接回 index.html；不会再回跳。
 *   - 端口被占用时自动顺延到下一个可用端口，并在启动时打印唯一入口。
 */
import { createReadStream, existsSync, readFileSync, statSync } from 'node:fs'
import { createServer } from 'node:http'
import { dirname, extname, join, normalize, resolve, sep } from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const DIST = join(ROOT, 'dist')
const START_PORT = Number(process.env.PORT || 4173)

function normalizeBase(raw) {
  const v = (raw ?? '/READIOBLOG/').trim() || '/'
  if (v === './' || v === '.') return '/'
  const trimmed = v.replace(/^\/+|\/+$/g, '')
  return trimmed ? `/${trimmed}/` : '/'
}

/** 读构建时记录的前缀；读不到就退回 /READIOBLOG/（最常见的验收场景） */
function builtBase() {
  try {
    const meta = JSON.parse(readFileSync(join(DIST, '.build-meta.json'), 'utf8'))
    return meta.basePath || '/READIOBLOG/'
  } catch {
    return '/READIOBLOG/'
  }
}

if (!existsSync(join(DIST, 'index.html'))) {
  console.error(`\n✗ 没有找到构建产物：${DIST}/index.html\n  先运行：npm run build\n`)
  process.exit(1)
}

const PREFIX = normalizeBase(process.env.BASE_PATH ?? builtBase())
const ROOT_MODE = PREFIX === '/'
/** 去掉末尾斜杠后的挂载点，例如 /READIOBLOG；根路径模式为空串 */
const MOUNT = PREFIX.replace(/\/$/, '')

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.map': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.avif': 'image/avif',
  '.gif': 'image/gif',
  '.ico': 'image/x-icon',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.ttf': 'font/ttf',
  '.txt': 'text/plain; charset=utf-8',
  '.webmanifest': 'application/manifest+json',
}

function send(res, status, body, type = 'text/plain; charset=utf-8') {
  res.writeHead(status, { 'content-type': type, 'cache-control': 'no-store' })
  res.end(body)
}

function redirect(res, status, location) {
  res.writeHead(status, { location, 'cache-control': 'no-store' })
  res.end()
}

/** 把 dist 里的文件流式回给客户端；HTML 明确 charset */
function serveFile(res, filePath) {
  const type = MIME[extname(filePath).toLowerCase()] || 'application/octet-stream'
  res.writeHead(200, { 'content-type': type, 'cache-control': 'no-store' })
  createReadStream(filePath).pipe(res)
}

const server = createServer((req, res) => {
  if (req.method !== 'GET' && req.method !== 'HEAD') return send(res, 405, 'Method Not Allowed')

  let urlPath
  try {
    urlPath = decodeURIComponent(new URL(req.url, 'http://localhost').pathname)
  } catch {
    return send(res, 400, 'Bad Request')
  }

  // ── 子路径模式：把裸 `/` 和少了末尾斜杠的挂载点，最多 302 一次到正式入口 ──
  if (!ROOT_MODE && (urlPath === '/' || urlPath === MOUNT)) {
    return redirect(res, 302, PREFIX)
  }

  // ── 落在挂载点之外：不重定向，直接给出可读提示（避免再制造一个循环）──
  if (!ROOT_MODE && !urlPath.startsWith(PREFIX)) {
    return send(
      res,
      404,
      `404 Not Found\n\n这个预览服务器当前前缀是 ${PREFIX}\n请打开：http://localhost:${START_PORT}${PREFIX}\n\n（若要用根路径预览：BASE_PATH=/ npm run preview）\n`,
    )
  }

  // 挂载点之后的相对路径；根路径模式下就是去掉开头 `/`
  const rel = ROOT_MODE ? urlPath.slice(1) : urlPath.slice(PREFIX.length)
  const target = normalize(join(DIST, rel))
  if (target !== DIST && !target.startsWith(DIST + sep)) return send(res, 403, 'Forbidden')

  if (!existsSync(target)) {
    return send(res, 404, `404 Not Found\n\n${urlPath}\n\n检查 dist/ 里是否真的有这个文件。\n`)
  }

  const stat = statSync(target)
  if (stat.isDirectory()) {
    // 目录缺少末尾斜杠：只补这一次斜杠，然后直接回 index.html
    if (!urlPath.endsWith('/')) {
      return redirect(res, 301, `${urlPath}/`)
    }
    const index = join(target, 'index.html')
    if (!existsSync(index)) return send(res, 404, `目录里没有 index.html：${urlPath}\n`)
    return serveFile(res, index)
  }

  serveFile(res, target)
})

function entryUrl(port) {
  return `http://localhost:${port}${PREFIX}`
}

// 端口被占用就顺延，最多试 20 个；只注册一次事件，避免重复打印入口信息。
let listenPort = START_PORT
let listenAttempts = 20

server.on('error', (err) => {
  if (err.code === 'EADDRINUSE' && listenAttempts > 0) {
    listenAttempts -= 1
    const next = listenPort + 1
    console.log(`  端口 ${listenPort} 被占用，顺延到 ${next} …`)
    listenPort = next
    server.listen(next)
    return
  }
  console.error(`\n✗ 启动失败：${err.message}\n`)
  if (err.code === 'EADDRINUSE') {
    console.error(`  可用 PORT 换一个空闲端口，例如：PORT=${listenPort + 1} npm run preview\n`)
  }
  process.exit(1)
})

server.once('listening', () => {
  const actual = server.address().port
  console.log('\n┌ READIOBLOG 本地预览')
  console.log(`│ 模式：${ROOT_MODE ? '根路径' : `子路径 ${PREFIX}`}`)
  console.log(`│ 目录：${DIST}`)
  console.log(`└ 请在浏览器打开：${entryUrl(actual)}\n`)
  console.log('  提示：改过构建前缀后若看到旧页面，请用无痕窗口或清缓存。')
  console.log('  Ctrl+C 结束\n')
})

server.listen(START_PORT)
