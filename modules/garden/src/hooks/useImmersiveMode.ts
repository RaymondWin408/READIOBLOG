import { useEffect, useRef, useState } from 'react'

/**
 * 沉浸模式的唯一状态源（不进 ocean/store.ts —— 那是引擎级状态）。
 * body 的 overflow 在进入时快照、退出/卸载时还原快照，
 * 不硬写 'visible'：本站点默认是 ''（由 CSS 决定），写成字面量会改变默认滚动行为。
 */
export function useImmersiveMode() {
  const [immersive, setImmersive] = useState(false)
  const prevOverflow = useRef<string | null>(null)

  useEffect(() => {
    if (!immersive) return
    const body = document.body
    prevOverflow.current = body.style.overflow
    body.style.overflow = 'hidden'
    return () => {
      body.style.overflow = prevOverflow.current ?? ''
      prevOverflow.current = null
    }
  }, [immersive])

  return {
    immersive,
    setImmersive,
    toggle: () => setImmersive((v) => !v),
    exit: () => setImmersive(false),
  }
}