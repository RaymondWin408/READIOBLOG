import type { SocialKey } from '../data/socials'

/**
 * 手写的**简化占位**品牌图形（不是官方 SVG，避免体积与许可问题）。
 * 拿到官方图标后，直接替换这里的 path 即可，尺寸接口不变。
 */
export default function BrandGlyph({ name, className = 'h-[15px] w-[15px]' }: { name: SocialKey; className?: string }) {
  const common = { viewBox: '0 0 24 24', className, fill: 'none', stroke: 'currentColor', strokeWidth: 2, strokeLinecap: 'round' as const, strokeLinejoin: 'round' as const }

  switch (name) {
    case 'github':
      return (
        <svg {...common}>
          <path d="M8.2 20.4c-3.1.9-3.1-1.6-4.3-2" />
          <path d="M15.8 21.6v-3.3c0-1 .3-1.6.9-2.2 2.7-.3 4.6-1.5 4.6-5a4.6 4.6 0 0 0-1.3-3.2 4.2 4.2 0 0 0-.1-3.2s-1-.3-3.4 1.3a11.3 11.3 0 0 0-5.8 0C8 4.4 7 4.7 7 4.7a4.2 4.2 0 0 0-.1 3.2A4.6 4.6 0 0 0 5.6 11c0 3.5 1.9 4.7 4.6 5 .5.6.9 1.2.9 2.2v3.3" />
        </svg>
      )
    case 'steam':
      return (
        <svg {...common}>
          <circle cx="12" cy="12" r="9.2" />
          <circle cx="15.3" cy="9.7" r="2.3" />
          <path d="M3.2 14.4 9 16.6" />
          <circle cx="10" cy="17.4" r="1.9" />
        </svg>
      )
    case 'bilibili':
      return (
        <svg {...common}>
          <rect x="3.4" y="7.6" width="17.2" height="12" rx="3.2" />
          <path d="M7.6 4.2 10 7.4M16.4 4.2 14 7.4" />
          <path d="M9.2 11.6v1.6M14.8 11.6v1.6" />
        </svg>
      )
    case 'douyin':
      return (
        <svg {...common}>
          <path d="M14.2 3.6v10.9a3.3 3.3 0 1 1-2.6-3.2" />
          <path d="M14.2 6.4c.7 1.9 2.1 2.9 4.3 3.1" />
        </svg>
      )
    case 'wechat':
      return (
        <svg {...common}>
          <path d="M9.6 4.4c-3.1 0-5.6 2-5.6 4.6 0 1.4.8 2.7 2 3.5l-.5 2 2.2-1.1c.6.2 1.2.2 1.9.2" />
          <path d="M14.6 9.2c-2.9 0-5.2 1.9-5.2 4.3s2.3 4.3 5.2 4.3c.6 0 1.2-.1 1.7-.2l2 1-.4-1.8c1.1-.8 1.8-2 1.8-3.3 0-2.4-2.3-4.3-5.1-4.3Z" />
        </svg>
      )
    case 'heybox':
      // 小黑盒：圆角方块里一个 "H" 折线
      return (
        <svg {...common}>
          <rect x="4.2" y="4.2" width="15.6" height="15.6" rx="4.4" fill="currentColor" stroke="none" />
          <path d="M9.3 8.4v7.2M14.7 8.4v7.2M9.3 12h5.4" stroke="#ffffff" strokeWidth="1.9" />
        </svg>
      )
    case 'qq':
      // QQ：企鹅轮廓（头 + 身体 + 两只眼）
      return (
        <svg {...common}>
          <path d="M12 3.4c-3 0-4.9 2.3-4.9 5.2 0 1 .1 1.8.3 2.5-.9 1.1-1.6 2.5-1.9 3.8-.3 1.3.4 2 1.4 1.6.6-.2 1.1-.7 1.5-1.2.7 1.5 2 2.5 3.6 2.5s2.9-1 3.6-2.5c.4.5.9 1 1.5 1.2 1 .4 1.7-.3 1.4-1.6-.3-1.3-1-2.7-1.9-3.8.2-.7.3-1.5.3-2.5 0-2.9-1.9-5.2-4.9-5.2Z" />
          <circle cx="10.4" cy="8.6" r="0.7" fill="currentColor" stroke="none" />
          <circle cx="13.6" cy="8.6" r="0.7" fill="currentColor" stroke="none" />
        </svg>
      )
    case 'afdian':
      return (
        <svg {...common}>
          <circle cx="12" cy="12" r="8.8" />
          <path d="M12 16.4s-3.6-2.2-3.6-4.5a1.9 1.9 0 0 1 3.6-1 1.9 1.9 0 0 1 3.6 1c0 2.3-3.6 4.5-3.6 4.5Z" />
        </svg>
      )
    case 'email':
      return (
        <svg {...common}>
          <rect x="3" y="5.6" width="18" height="12.8" rx="2.4" />
          <path d="m4.4 7.6 7.6 5.4 7.6-5.4" />
        </svg>
      )
    case 'rss':
      return (
        <svg {...common}>
          <circle cx="6.6" cy="17.4" r="1.3" fill="currentColor" stroke="none" />
          <path d="M5 12.2a7 7 0 0 1 6.9 6.9M5 7.4a11.7 11.7 0 0 1 11.7 11.7" />
        </svg>
      )
  }
}