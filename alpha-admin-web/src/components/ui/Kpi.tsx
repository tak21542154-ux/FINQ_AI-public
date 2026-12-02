// 통합 KPI 카드 — 모든 어드민 페이지에서 동일한 시각적 무게감 (v10.2)

import { type ReactNode } from 'react'
import cn from '../../lib/cn'

interface Props {
  label: ReactNode
  value: ReactNode
  sub?: ReactNode
  icon?: ReactNode
  color?: 'default' | 'profit' | 'loss' | 'warn' | 'info'
  delta?: { value: number; suffix?: string }
}

const COLOR_MAP: Record<NonNullable<Props['color']>, string> = {
  default: 'text-white',
  profit: 'text-profit',
  loss: 'text-loss',
  warn: 'text-warn',
  info: 'text-accent-bright',
}

export default function Kpi({ label, value, sub, icon, color = 'default', delta }: Props) {
  return (
    <div className="bg-alpha-surface rounded-xl border border-alpha-border p-4 hover:border-navy-600 transition-colors">
      <div className="flex items-start justify-between mb-1">
        <p className="text-xs text-gray-400 leading-tight">{label}</p>
        {icon && <span className="text-base opacity-60">{icon}</span>}
      </div>
      <p className={cn('text-2xl font-bold leading-tight tracking-tight', COLOR_MAP[color])}>
        {value}
      </p>
      <div className="flex items-center justify-between mt-1">
        {sub && <p className="text-[11px] text-gray-500">{sub}</p>}
        {delta && (
          <p
            className={cn(
              'text-xs font-mono',
              delta.value >= 0 ? 'text-profit' : 'text-loss',
            )}
          >
            {delta.value >= 0 ? '▲' : '▼'} {Math.abs(delta.value).toFixed(2)}
            {delta.suffix ?? '%'}
          </p>
        )}
      </div>
    </div>
  )
}
