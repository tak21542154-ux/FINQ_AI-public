// 페이지 헤더 — 일관된 타이틀 + 부제 + 액션 (v10.2)

import { type ReactNode } from 'react'

interface Props {
  icon?: string
  title: ReactNode
  subtitle?: ReactNode
  actions?: ReactNode
}

export default function PageHeader({ icon, title, subtitle, actions }: Props) {
  return (
    <header className="mb-6 flex flex-wrap items-end justify-between gap-3">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-white flex items-center gap-2">
          {icon && <span className="text-3xl leading-none">{icon}</span>}
          {title}
        </h1>
        {subtitle && (
          <p className="text-xs text-gray-500 mt-1.5 max-w-2xl">{subtitle}</p>
        )}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </header>
  )
}
