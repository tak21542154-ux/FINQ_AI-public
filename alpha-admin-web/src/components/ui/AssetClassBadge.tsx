// 자산군 배지 (v10.2 — stock / us_stock / crypto / spot / futures)

import cn from '../../lib/cn'

interface Props {
  assetClass: string
  size?: 'sm' | 'md'
  className?: string
}

const META: Record<string, { label: string; color: string; icon: string }> = {
  stock: {
    label: '국내주식',
    color: 'bg-blue-500/20 text-blue-300 border-blue-500/40',
    icon: '🇰🇷',
  },
  us_stock: {
    label: '해외주식',
    color: 'bg-indigo-500/20 text-indigo-300 border-indigo-500/40',
    icon: '🇺🇸',
  },
  crypto: {
    label: '코인 KR',
    color: 'bg-orange-500/20 text-orange-300 border-orange-500/40',
    icon: '🪙',
  },
  spot: {
    label: '코인 현물',
    color: 'bg-amber-500/20 text-amber-300 border-amber-500/40',
    icon: '₿',
  },
  futures: {
    label: '코인 선물',
    color: 'bg-purple-500/20 text-purple-300 border-purple-500/40',
    icon: '⚡',
  },
}

export default function AssetClassBadge({ assetClass, size = 'sm', className }: Props) {
  const m = META[assetClass] ?? {
    label: assetClass || '?',
    color: 'bg-gray-700 text-gray-300 border-gray-600',
    icon: '•',
  }
  const sz = size === 'sm' ? 'text-[10px] px-1.5 py-0.5' : 'text-xs px-2 py-1'
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1 rounded border font-medium',
        m.color,
        sz,
        className,
      )}
    >
      <span aria-hidden>{m.icon}</span>
      {m.label}
    </span>
  )
}

export const ASSET_CLASSES = [
  { value: 'stock', label: '🇰🇷 국내주식' },
  { value: 'us_stock', label: '🇺🇸 해외주식' },
  { value: 'crypto', label: '🪙 코인 KR' },
  { value: 'spot', label: '₿ 코인 현물' },
  { value: 'futures', label: '⚡ 코인 선물' },
] as const
