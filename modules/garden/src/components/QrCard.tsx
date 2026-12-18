import { ASSETS, type QrKind } from '../data/assets'

/**
 * 二维码小卡（Home 的 QQ/微信图标、Contact 的胶囊共用）。
 *
 * 白底白边、码面已经是「白底黑码」并裁净外圈白边，中心头像与卡片同轴，
 * 底部小三角与触发元素的中心同轴；不使用 backdrop-filter。
 */
export default function QrCard({ kind, className = '' }: { kind: QrKind; className?: string }) {
  const qr = kind === 'wechat' ? ASSETS.qr.wechat.code : ASSETS.qr.qq.code
  return (
    <div
      data-qr-scope
      role="dialog"
      aria-label={kind === 'wechat' ? 'WeChat QR code' : 'QQ QR code'}
      className={`qr-pop relative w-[184px] rounded-2xl border border-white/40 bg-white p-[5px] shadow-[0_20px_50px_-14px_rgba(0,0,0,0.9),0_0_0_1px_rgba(0,0,0,0.06)] ${className}`}
    >
      <div className="relative overflow-hidden rounded-xl bg-white">
        <img
          src={qr}
          alt={kind === 'wechat' ? 'WeChat QR' : 'QQ QR'}
          className="aspect-square w-full object-cover"
          draggable={false}
        />
        <span className="absolute left-1/2 top-1/2 h-8 w-8 -translate-x-1/2 -translate-y-1/2 overflow-hidden rounded-[7px] border-2 border-white bg-white shadow-[0_2px_8px_rgba(0,0,0,0.35)]">
          <img src={ASSETS.avatar.src} alt="" className="h-full w-full object-cover" draggable={false} />
        </span>
      </div>
      <span aria-hidden className="absolute -bottom-[6px] left-1/2 h-3 w-3 -translate-x-1/2 rotate-45 rounded-[2px] bg-white" />
    </div>
  )
}