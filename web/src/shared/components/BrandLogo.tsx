import { useId } from 'react'
import { Link } from 'react-router-dom'

interface BrandLogoProps {
  /** 深色页脚中使用白色字标。 */
  light?: boolean
}

/** JobMatc 字标：双斜杠象征职位与人才两端，不使用外部图片资源。 */
export function BrandLogo({ light = false }: BrandLogoProps) {
  // 页头和页脚各渲染一份字标，渐变必须使用唯一 id。
  const gradientId = `jm-brand-gradient-${useId().replace(/:/g, '')}`

  return (
    <Link
      to="/"
      className={`jm-brand${light ? ' jm-brand--light' : ''}`}
      aria-label="JobMatc 首页"
    >
      <svg className="jm-brand-mark" viewBox="0 0 34 34" aria-hidden="true">
        <defs>
          <linearGradient id={gradientId} x1="0" y1="0" x2="1" y2="1">
            <stop offset="0" stopColor="#6C92FF" />
            <stop offset="1" stopColor="#2053E9" />
          </linearGradient>
        </defs>
        <path d="M11 2h9L11 32H2z" fill={`url(#${gradientId})`} />
        <path d="M24 2h8l-9 30h-8z" fill="#2053E9" />
      </svg>
      <span className="jm-brand-name">JobMatc</span>
    </Link>
  )
}
