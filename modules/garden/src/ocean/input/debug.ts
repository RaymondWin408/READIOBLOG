/**
 * 输入层调试开关。默认静默；地址栏加 ?inputdebug=1 才打点。
 *
 * 除了 console，还镜像最后一条到 `<html data-ocean-dbg>`：
 * 浏览器自动化工具在隔离世界里读不到页面的 window 全局，但能读 DOM，
 * 所以运行时断言（命中半径、是否 near miss）要靠这个属性取回。
 */
export const inputDebug =
  typeof location !== 'undefined' && new URLSearchParams(location.search).get('inputdebug') === '1'

let seq = 0
/** 最近 8 条，供自动化侧一次读回完整因果链（pointerdown → pick / spawn） */
const ring: string[] = []

export function dbg(...args: unknown[]) {
  if (!inputDebug) return
  console.debug(...args)
  try {
    const [tag, payload] = args
    seq += 1
    const body = (() => {
      try {
        return JSON.stringify(payload ?? null)
      } catch {
        return String(payload)
      }
    })()
    const line = `${seq}|${String(tag)}|${body}`
    ring.push(line)
    if (ring.length > 8) ring.shift()
    const el = document.documentElement
    el.dataset.oceanDbg = line
    el.dataset.oceanDbgLog = ring.join('\n')
    el.dataset.oceanDbgAt = String(Date.now())
  } catch {
    // DOM 还没准备好就算了，调试设施不能影响主流程
  }
}