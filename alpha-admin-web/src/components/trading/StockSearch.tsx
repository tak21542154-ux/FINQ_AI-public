/**
 * StockSearch — 종목 검색 + 선택 → /switch 호출
 */
import { useState, useRef, useEffect } from 'react'

// 인기 종목 프리셋 (검색 시작 전 표시)
const POPULAR_STOCKS = [
  { code: '005930', name: '삼성전자' },
  { code: '000660', name: 'SK하이닉스' },
  { code: '035420', name: 'NAVER' },
  { code: '035720', name: '카카오' },
  { code: '005380', name: '현대차' },
  { code: '000270', name: '기아' },
  { code: '373220', name: 'LG에너지솔루션' },
  { code: '207940', name: '삼성바이오로직스' },
  { code: '006400', name: '삼성SDI' },
  { code: '051910', name: 'LG화학' },
  { code: '003670', name: '포스코퓨처엠' },
  { code: '068270', name: '셀트리온' },
  { code: '028260', name: '삼성물산' },
  { code: '105560', name: 'KB금융' },
  { code: '055550', name: '신한지주' },
  { code: '003550', name: 'LG' },
  { code: '012330', name: '현대모비스' },
  { code: '066570', name: 'LG전자' },
  { code: '034730', name: 'SK' },
  { code: '032830', name: '삼성생명' },
]

interface Props {
  currentCode: string
  onSwitch: (code: string) => void
}

export default function StockSearch({ currentCode, onSwitch }: Props) {
  const [query, setQuery] = useState('')
  const [open, setOpen] = useState(false)
  const ref = useRef<HTMLDivElement>(null)

  // Close on outside click
  useEffect(() => {
    const handler = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false)
    }
    document.addEventListener('mousedown', handler)
    return () => document.removeEventListener('mousedown', handler)
  }, [])

  const filtered = query.trim()
    ? POPULAR_STOCKS.filter(s =>
        s.name.includes(query) || s.code.includes(query)
      )
    : POPULAR_STOCKS

  const currentStock = POPULAR_STOCKS.find(s => s.code === currentCode)

  const handleSelect = (code: string) => {
    onSwitch(code)
    setQuery('')
    setOpen(false)
  }

  return (
    <div ref={ref} className="relative">
      <div className="flex items-center gap-2">
        {/* Current stock badge */}
        <div className="flex items-center gap-2 bg-alpha-surface border border-alpha-border rounded-lg px-3 py-2">
          <span className="text-lg">📈</span>
          <div>
            <div className="text-sm font-bold text-white">
              {currentStock?.name || currentCode}
            </div>
            <div className="text-xs text-gray-500">{currentCode}</div>
          </div>
        </div>

        {/* Search input */}
        <div className="relative flex-1">
          <input
            type="text"
            value={query}
            onChange={e => { setQuery(e.target.value); setOpen(true) }}
            onFocus={() => setOpen(true)}
            placeholder="종목명 또는 코드 검색..."
            className="w-full bg-alpha-surface border border-alpha-border rounded-lg px-3 py-2 text-sm text-white placeholder-gray-600 focus:border-alpha-red focus:outline-none"
          />
          <span className="absolute right-3 top-1/2 -translate-y-1/2 text-gray-600">🔍</span>
        </div>
      </div>

      {/* Dropdown */}
      {open && (
        <div className="absolute top-full left-0 right-0 mt-1 bg-alpha-surface border border-alpha-border rounded-xl shadow-2xl z-50 max-h-80 overflow-auto">
          {filtered.length === 0 ? (
            <div className="p-4 text-center text-sm text-gray-500">
              검색 결과가 없습니다
            </div>
          ) : (
            <div className="py-1">
              {filtered.map(s => (
                <button
                  key={s.code}
                  onClick={() => handleSelect(s.code)}
                  className={`w-full flex items-center justify-between px-4 py-2.5 text-sm hover:bg-alpha-border/50 transition-colors ${
                    s.code === currentCode ? 'bg-alpha-red/10 text-alpha-red' : 'text-gray-300'
                  }`}
                >
                  <div className="flex items-center gap-3">
                    <span className="text-base">📊</span>
                    <div className="text-left">
                      <div className="font-medium">{s.name}</div>
                      <div className="text-xs text-gray-500">{s.code}</div>
                    </div>
                  </div>
                  {s.code === currentCode && <span className="text-xs">✓ 현재</span>}
                </button>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  )
}
