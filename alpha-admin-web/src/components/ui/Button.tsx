// 통합 Button (v10.2 — 2026-05-13)
// variant: primary / secondary / danger / ghost
// size: sm / md / lg

import { type ButtonHTMLAttributes, type ReactNode, forwardRef } from 'react'
import cn from '../../lib/cn'

type Variant = 'primary' | 'secondary' | 'danger' | 'ghost' | 'success'
type Size = 'sm' | 'md' | 'lg'

interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: Variant
  size?: Size
  loading?: boolean
  icon?: ReactNode
  fullWidth?: boolean
}

const VARIANT: Record<Variant, string> = {
  primary:
    'bg-accent text-white hover:bg-accent-dim focus:ring-2 focus:ring-accent-bright disabled:bg-gray-600',
  secondary:
    'bg-navy-800 border border-alpha-border text-gray-100 hover:bg-navy-700 hover:border-navy-600',
  danger:
    'bg-red-600/20 text-red-300 border border-red-500/40 hover:bg-red-600/30',
  success:
    'bg-green-600/20 text-green-300 border border-green-500/40 hover:bg-green-600/30',
  ghost:
    'text-gray-300 hover:text-white hover:bg-navy-800/60',
}

const SIZE: Record<Size, string> = {
  sm: 'h-7 px-3 text-xs',
  md: 'h-9 px-4 text-sm',
  lg: 'h-11 px-6 text-base',
}

const Button = forwardRef<HTMLButtonElement, ButtonProps>(function Button(
  { variant = 'primary', size = 'md', loading, icon, children, className, fullWidth, disabled, ...rest },
  ref,
) {
  return (
    <button
      ref={ref}
      disabled={disabled || loading}
      className={cn(
        'inline-flex items-center justify-center gap-1.5 rounded-lg font-medium transition-all',
        'disabled:opacity-50 disabled:cursor-not-allowed',
        VARIANT[variant],
        SIZE[size],
        fullWidth && 'w-full',
        className,
      )}
      {...rest}
    >
      {loading ? (
        <span className="inline-block w-3.5 h-3.5 border-2 border-current border-t-transparent rounded-full animate-spin" />
      ) : icon}
      {children}
    </button>
  )
})

export default Button
