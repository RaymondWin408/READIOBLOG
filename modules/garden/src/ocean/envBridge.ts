// 光照桥：页面级 UI（入口 chunk）需要切昼夜，但 gl/env.ts import 了 three。
// 直接 import 会把 three 从 Ocean chunk 拽进入口；动态 import 又会让 Vite 把 env
// 提成独立 chunk（three 单独 758 kB），两种都不理想。
//
// 这里用一个零依赖的中转：引擎挂载时把自己的 setEnvironment 注册进来，
// UI 只调 apply()。引擎没挂载时调用是 no-op（此时画面上也还没有海）。
import type { EnvId } from './gl/env'

type Apply = (env: EnvId, instant?: boolean) => void

let impl: Apply | null = null

export const envBridge = {
  set(fn: Apply | null) {
    impl = fn
  },
  apply(env: EnvId, instant?: boolean) {
    impl?.(env, instant)
  },
  get ready() {
    return impl !== null
  },
}