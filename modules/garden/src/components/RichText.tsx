import type { RichNode } from '../data/about'
import { InlineIcon } from './icons'

/**
 * 富文本渲染。
 *
 * - term：彩色文字 + 同色半透明下划线 + 前置小图标（颜色由 `data-tone` 交给 CSS）
 * - idea：斜体 + 轻下划线
 *
 * 只做一次 switch，不接 HTML 字符串：文案要保持可 diff、可检索。
 */
export default function RichText({ nodes }: { nodes: RichNode[] }) {
  return (
    <>
      {nodes.map((n, i) => {
        if (n.t === 'text') return <span key={i}>{n.v}</span>
        if (n.t === 'idea')
          return (
            <em
              key={i}
              className="italic text-white/90 underline decoration-white/25 decoration-1 underline-offset-[6px]"
            >
              {n.v}
            </em>
          )
        return (
          <span key={i} className="hl" data-tone={n.tone}>
            <InlineIcon name={n.icon} />
            {n.v}
          </span>
        )
      })}
    </>
  )
}