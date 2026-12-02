/**
 * CandleChart — /quote 데이터 누적 → SVG 캔들차트
 * 외부 라이브러리 없이 순수 SVG
 */
import { useState, useEffect, useRef } from 'react'
import type { QuoteData } from '../../hooks/useLiveData'

interface Candle {
  time: string
  open: number
  high: number
  low: number
  close: number
  volume: number
}

interface Props {
  quote: QuoteData | null
  connected: boolean
}

const MAX_CANDLES = 60
const W = 800
const H = 320
const PAD = { top: 20, right: 60, bottom: 30, left: 10 }
const VOL_H = 50

export default function CandleChart({ quote, connected }: Props) {
  const [candles, setCandles] = useState<Candle[]>([])
  const lastMinRef = useRef<string>('')

  // 매 quote 수신 → 1분 캔들로 누적
  useEffect(() => {
    if (!quote || !quote.price) return

    const now = new Date()
    const min = `${now.getHours()}:${String(now.getMinutes()).padStart(2, '0')}`

    setCandles(prev => {
      const arr = [...prev]
      const price = quote.price

      if (arr.length === 0 || lastMinRef.current !== min) {
        // 새 캔들 시작
        lastMinRef.current = min
        const newCandle: Candle = {
          time: min,
          open: price,
          high: price,
          low: price,
          close: price,
          volume: quote.volume || 0,
        }
        arr.push(newCandle)
        if (arr.length > MAX_CANDLES) arr.shift()
      } else {
        // 현재 캔들 업데이트
        const last = arr[arr.length - 1]
        last.close = price
        last.high = Math.max(last.high, price)
        last.low = Math.min(last.low, price)
        last.volume = quote.volume || last.volume
      }

      return arr
    })
  }, [quote])

  if (!connected) {
    return (
      <div className="bg-alpha-surface rounded-xl border border-alpha-border p-6 flex items-center justify-center h-[360px]">
        <div className="text-center text-gray-500">
          <div className="text-3xl mb-2">📡</div>
          <div className="font-medium">Bridge 연결 필요</div>
          <div className="text-xs mt-1">키움 OCX 브리지 연결을 확인하세요</div>
        </div>
      </div>
    )
  }

  if (candles.length === 0) {
    return (
      <div className="bg-alpha-surface rounded-xl border border-alpha-border p-6 flex items-center justify-center h-[360px]">
        <div className="text-center text-gray-500">
          <div className="text-3xl mb-2">📊</div>
          <div className="font-medium">데이터 수집 중...</div>
          <div className="text-xs mt-1">시세 데이터가 누적되면 차트가 표시됩니다</div>
        </div>
      </div>
    )
  }

  // ── Chart calculations ──────────────────────────────
  const prices = candles.flatMap(c => [c.high, c.low])
  const minP = Math.min(...prices)
  const maxP = Math.max(...prices)
  const pRange = maxP - minP || 1
  const padding = pRange * 0.05

  const chartH = H - PAD.top - PAD.bottom - VOL_H
  const chartW = W - PAD.left - PAD.right
  const candleW = Math.min(12, Math.max(3, chartW / candles.length - 2))
  const gap = (chartW - candleW * candles.length) / (candles.length + 1)

  const scaleY = (p: number) =>
    PAD.top + chartH - ((p - minP + padding) / (pRange + padding * 2)) * chartH

  const maxVol = Math.max(...candles.map(c => c.volume)) || 1

  // Price grid
  const gridCount = 5
  const gridLines = Array.from({ length: gridCount }, (_, i) => {
    const val = minP + (pRange * i) / (gridCount - 1)
    return { y: scaleY(val), val }
  })

  return (
    <div className="bg-alpha-surface rounded-xl border border-alpha-border p-4">
      <div className="flex items-center justify-between mb-2">
        <span className="text-sm font-medium text-gray-400">📊 1분봉 차트</span>
        <span className="text-xs text-gray-500">{candles.length}봉</span>
      </div>

      <svg viewBox={`0 0 ${W} ${H}`} width="100%" style={{ display: 'block' }}>
        {/* Grid lines */}
        {gridLines.map(({ y, val }, i) => (
          <g key={i}>
            <line x1={PAD.left} y1={y} x2={W - PAD.right} y2={y}
              stroke="#1e2d45" strokeWidth={0.5} strokeDasharray="3 3" />
            <text x={W - PAD.right + 4} y={y + 4} fill="#6b7280" fontSize={9} textAnchor="start">
              {val.toLocaleString()}
            </text>
          </g>
        ))}

        {/* Candles */}
        {candles.map((c, i) => {
          const x = PAD.left + gap + i * (candleW + gap)
          const isUp = c.close >= c.open
          const color = isUp ? '#ef4444' : '#3b82f6'
          const bodyTop = scaleY(Math.max(c.open, c.close))
          const bodyBot = scaleY(Math.min(c.open, c.close))
          const bodyH = Math.max(1, bodyBot - bodyTop)
          const cx = x + candleW / 2

          return (
            <g key={i}>
              {/* Wick */}
              <line x1={cx} y1={scaleY(c.high)} x2={cx} y2={scaleY(c.low)}
                stroke={color} strokeWidth={1} />
              {/* Body */}
              <rect x={x} y={bodyTop} width={candleW} height={bodyH}
                fill={isUp ? color : color} stroke={color} strokeWidth={0.5}
                rx={0.5} opacity={isUp ? 1 : 0.8} />
              {/* Volume bar */}
              <rect
                x={x}
                y={H - PAD.bottom - (c.volume / maxVol) * VOL_H}
                width={candleW}
                height={(c.volume / maxVol) * VOL_H}
                fill={color}
                opacity={0.3}
                rx={0.5}
              />
            </g>
          )
        })}

        {/* Time labels */}
        {candles
          .filter((_, i) => i % Math.max(1, Math.floor(candles.length / 8)) === 0)
          .map((c, i) => {
            const idx = candles.indexOf(c)
            const x = PAD.left + gap + idx * (candleW + gap) + candleW / 2
            return (
              <text key={i} x={x} y={H - 6} fill="#6b7280" fontSize={8} textAnchor="middle">
                {c.time}
              </text>
            )
          })}

        {/* Current price line */}
        {candles.length > 0 && (() => {
          const lastPrice = candles[candles.length - 1].close
          const y = scaleY(lastPrice)
          return (
            <g>
              <line x1={PAD.left} y1={y} x2={W - PAD.right} y2={y}
                stroke="#fbbf24" strokeWidth={0.8} strokeDasharray="4 2" />
              <rect x={W - PAD.right + 1} y={y - 8} width={52} height={16}
                fill="#fbbf24" rx={2} />
              <text x={W - PAD.right + 27} y={y + 4} fill="#000" fontSize={9}
                textAnchor="middle" fontWeight="bold">
                {lastPrice.toLocaleString()}
              </text>
            </g>
          )
        })()}
      </svg>
    </div>
  )
}
