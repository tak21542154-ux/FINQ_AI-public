// 통합 디자인 — Card (v10.2 — 2026-05-13)
// 일관된 surface + border + radius + padding. 모든 어드민 페이지에서 이걸 우선 사용.

import { type ReactNode } from 'react'
import cn from '../../lib/cn'

interface CardProps {
  title?: ReactNode
  subtitle?: ReactNode
  action?: ReactNode
  children: ReactNode
  className?: string
  padding?: 'sm' | 'md' | 'lg' | 'none'
  glow?: 'none' | 'blue' | 'red'
}

const PADDING_MAP: Record<NonNullable<CardProps['padding']>, string> = {
  none: '',
  sm: 'p-3',
  md: 'p-5',
  lg: 'p-6',
}

const GLOW_MAP: Record<NonNullable<CardProps['glow']>, string> = {
  none: '',
  blue: 'shadow-glow-blue',
  red: 'shadow-glow-red',
}

export default function Card({
  title,
  subtitle,
  action,
  children,
  className,
  padding = 'md',
  glow = 'none',
}: CardProps) {
  const hasHeader = !!(title || subtitle || action)
  return (
    <section
      className={cn(
        'bg-alpha-surface border border-alpha-border rounded-xl shadow-card',
        GLOW_MAP[glow],
        className,
      )}
    >
      {hasHeader && (
        <header className="flex items-start justify-between gap-3 px-5 pt-5 pb-3 border-b border-alpha-border/60">
          <div>
            {title && <h3 className="text-sm font-bold text-white">{title}</h3>}
            {subtitle && <p className="text-xs text-gray-500 mt-0.5">{subtitle}</p>}
          </div>
          {action}
        </header>
      )}
      <div className={PADDING_MAP[padding]}>{children}</div>
    </section>
  )
}

export function CardGrid({ cols = 4, children, className }: {
  cols?: 1 | 2 | 3 | 4 | 5 | 6
  children: ReactNode
  className?: string
}) {
  const map: Record<number, string> = {
    1: 'grid-cols-1',
    2: 'grid-cols-1 md:grid-cols-2',
    3: 'grid-cols-1 md:grid-cols-2 lg:grid-cols-3',
    4: 'grid-cols-2 md:grid-cols-4',
    5: 'grid-cols-2 md:grid-cols-5',
    6: 'grid-cols-2 md:grid-cols-3 lg:grid-cols-6',
  }
  return <div className={cn('grid gap-3', map[cols], className)}>{children}</div>
}
