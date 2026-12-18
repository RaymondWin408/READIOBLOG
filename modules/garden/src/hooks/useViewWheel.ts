import { useEffect } from 'react'
import { useView, SWITCH_MS } from '../store/view'

/**
 * 滚轮切视图（手势归并 + 边界阈值）。
 *
 * 规则：
 * 1. 当前视图**还能在滚的方向上滚** → 让给内部滚动（About 正文可能超一屏）；
 * 2. 滚到边界后，同方向滚轮累计到阈值（触控板小步也能稳定触发）才切上一/下一视图，
 *    并 `preventDefault` 吃掉惯性；界面上未越界的小抖动不会误切；
 * 3. **一次手势只切一屏**：触发后锁住，直到滚轮安静 220ms 才重新武装；
 * 4. **动画期间不接活**：距上次切换不足 `SWITCH_MS` 直接吞掉，避免连续跳页；
 * 5. scroller 只认当前激活视图（排除 `[inert]` 预热副本），焦点在输入控件/菜单里不接管。
 *
 * 键盘：↓ / PageDown 往后，↑ / PageUp 往前（Esc 交给沉浸模式自己处理）。
 */
const EDGE_TRIGGER = 34

export function useViewWheel() {
  useEffect(() => {
    let armed = true
    let idle = 0
    let edgeAcc = 0
    let edgeDir = 0

    const scrollerFor = (target: Element | null): HTMLElement | null => {
      if (target && typeof target.closest === 'function') {
        const own = target.closest('[data-view-scroll]') as HTMLElement | null
        if (own && !own.closest('[inert]')) return own
      }
      const active = useView.getState().active
      const all = Array.from(document.querySelectorAll<HTMLElement>('[data-view-scroll]')).filter(
        (el) => !el.closest('[inert]'),
      )
      return (
        all.find((el) => Boolean(el.closest(`[data-view="${active}"]`))) ||
        all.find((el) => el.offsetParent !== null) ||
        null
      )
    }

    const onWheel = (e: WheelEvent) => {
      const target = e.target instanceof Element ? (e.target as HTMLElement) : null
      if (target && target.closest('input, select, textarea, [contenteditable="true"], [role="menu"], [data-no-view-wheel]')) return
      if (Math.abs(e.deltaY) < 6) return

      // 手势计时：滚轮一停 220ms 才算新手势（清空边界累计，防跨手势拼凑触发）
      window.clearTimeout(idle)
      idle = window.setTimeout(() => {
        armed = true
        edgeAcc = 0
        edgeDir = 0
      }, 220)

      const dir: 1 | -1 = e.deltaY > 0 ? 1 : -1
      const scroller = scrollerFor(target)

      if (scroller) {
        const atTop = scroller.scrollTop <= 1
        const atBottom = scroller.scrollTop + scroller.clientHeight >= scroller.scrollHeight - 2
        if (dir > 0 && !atBottom) {
          edgeAcc = 0
          edgeDir = 0
          return
        }
        if (dir < 0 && !atTop) {
          edgeAcc = 0
          edgeDir = 0
          return
        }
      }

      // 到边界了：吃掉这次滚动，避免原生回弹/露底
      e.preventDefault()

      if (!armed) return
      if (performance.now() - useView.getState().switchAt < SWITCH_MS) return

      // 同方向边界累计到阈值才切；一次大滚轮（100+）立即满足，触控板小步累计也顺滑
      if (dir !== edgeDir) {
        edgeDir = dir
        edgeAcc = 0
      }
      edgeAcc += Math.min(Math.abs(e.deltaY), 120)
      if (edgeAcc < EDGE_TRIGGER) return
      edgeAcc = 0
      edgeDir = 0
      armed = false
      useView.getState().step(dir)
    }

    const onKey = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement | null
      if (e.metaKey || e.ctrlKey || e.altKey || e.repeat) return
      // 焦点在输入控件 / 语言菜单 / 标记为不切换视图的区域内时，方向键留给控件本身
      if (el && el.closest('input, select, textarea, [contenteditable="true"], [role="menu"], [aria-haspopup="menu"][aria-expanded="true"], [data-no-view-wheel]')) return
      if (e.key === 'ArrowDown' || e.key === 'PageDown') {
        e.preventDefault()
        if (performance.now() - useView.getState().switchAt < SWITCH_MS) return
        useView.getState().step(1)
      } else if (e.key === 'ArrowUp' || e.key === 'PageUp') {
        e.preventDefault()
        if (performance.now() - useView.getState().switchAt < SWITCH_MS) return
        useView.getState().step(-1)
      }
    }

    window.addEventListener('wheel', onWheel, { passive: false })
    window.addEventListener('keydown', onKey)
    return () => {
      window.removeEventListener('wheel', onWheel)
      window.removeEventListener('keydown', onKey)
      window.clearTimeout(idle)
    }
  }, [])
}