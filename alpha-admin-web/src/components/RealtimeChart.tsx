import React, { useMemo } from 'react'

/* ──────────────────────────────────────────
   SVG-based RealtimeChart — Line & Bar
   Dark theme (#1a1a2e), no external deps
   ────────────────────────────────────────── */

export interface DataPoint {
  label: string
  value: number
}

interface Props {
  data: DataPoint[]
  type?: 'line' | 'bar'
  color?: string
  height?: number
  showGrid?: boolean
  showLabels?: boolean
  unit?: string
}

const PAD = { top: 16, right: 16, bottom: 32, left: 52 }

export default function RealtimeChart({
  data,
  type = 'line',
  color = '#00e5ff',
  height = 180,
  showGrid = true,
  showLabels = true,
  unit = '',
}: Props) {
  const w = 600
  const h = height

  const { min, max, points, barW } = useMemo(() => {
    const vals = data.map(d => d.value)
    const rawMin = Math.min(...vals)
    const rawMax = Math.max(...vals)
    const pad = (rawMax - rawMin) * 0.12 || 1
    const mn = rawMin - pad
    const mx = rawMax + pad

    const innerW = w - PAD.left - PAD.right
    const innerH = h - PAD.top - PAD.bottom
    const bw = Math.max(4, innerW / data.length - 4)

    const pts = data.map((d, i) => ({
      x: PAD.left + (i / (data.length - 1 || 1)) * innerW,
      y: PAD.top + innerH - ((d.value - mn) / (mx - mn)) * innerH,
      label: d.label,
      value: d.value,
      barX: PAD.left + (i / data.length) * innerW + bw * 0.25,
    }))

    return { min: mn, max: mx, points: pts, barW: bw }
  }, [data, h])

  const innerH = h - PAD.top - PAD.bottom
  const innerW = w - PAD.left - PAD.right

  // Y grid lines
  const yTicks = 4
  const gridLines = Array.from({ length: yTicks + 1 }, (_, i) => {
    const val = min + ((max - min) * i) / yTicks
    const y = PAD.top + innerH - (i / yTicks) * innerH
    return { y, val }
  })

  // Line path
  const linePath =
    type === 'line'
      ? points.map((p, i) => `${i === 0 ? 'M' : 'L'} ${p.x} ${p.y}`).join(' ')
      : ''

  // Area fill path
  const areaPath =
    type === 'line'
      ? `${linePath} L ${points[points.length - 1]?.x ?? 0} ${PAD.top + innerH} L ${points[0]?.x ?? 0} ${PAD.top + innerH} Z`
      : ''

  const gradId = `grad-${color.replace('#', '')}`

  return (
    <svg
      viewBox={`0 0 ${w} ${h}`}
      width="100%"
      style={{ display: 'block', background: 'transparent' }}
      aria-label="chart"
    >
      <defs>
        <linearGradient id={gradId} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor={color} stopOpacity="0.25" />
          <stop offset="100%" stopColor={color} stopOpacity="0.01" />
        </linearGradient>
      </defs>

      {/* Grid */}
      {showGrid &&
        gridLines.map(({ y, val }, i) => (
          <g key={i}>
            <line
              x1={PAD.left}
              y1={y}
              x2={w - PAD.right}
              y2={y}
              stroke="#2a2a4a"
              strokeWidth={1}
              strokeDasharray="4 4"
            />
            <text
              x={PAD.left - 6}
              y={y + 4}
              fill="#6b7280"
              fontSize={10}
              textAnchor="end"
            >
              {val >= 1e6
                ? `${(val / 1e6).toFixed(1)}M`
                : val >= 1e3
                ? `${(val / 1e3).toFixed(0)}K`
                : val.toFixed(0)}
              {unit}
            </text>
          </g>
        ))}

      {/* Bar chart */}
      {type === 'bar' &&
        points.map((p, i) => (
          <g key={i}>
            <rect
              x={p.barX}
              y={p.y}
              width={barW}
              height={PAD.top + innerH - p.y}
              fill={color}
              opacity={0.8}
              rx={2}
            />
          </g>
        ))}

      {/* Area fill */}
      {type === 'line' && (
        <path d={areaPath} fill={`url(#${gradId})`} />
      )}

      {/* Line */}
      {type === 'line' && (
        <path
          d={linePath}
          fill="none"
          stroke={color}
          strokeWidth={2}
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      )}

      {/* Dots */}
      {type === 'line' &&
        points.map((p, i) => (
          <circle key={i} cx={p.x} cy={p.y} r={3} fill={color} opacity={0.9} />
        ))}

      {/* X labels */}
      {showLabels &&
        points
          .filter((_, i) => {
            const step = Math.ceil(points.length / 8)
            return i % step === 0 || i === points.length - 1
          })
          .map((p, i) => (
            <text
              key={i}
              x={type === 'bar' ? p.barX + barW / 2 : p.x}
              y={h - 6}
              fill="#6b7280"
              fontSize={9}
              textAnchor="middle"
            >
              {p.label}
            </text>
          ))}
    </svg>
  )
}
