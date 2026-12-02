// v14 시세 캐시 헬스 모니터 (2026-05-20)
//
// 백엔드 라이브 데이터:
//   - GET /api/live-prices/health  → fresh/aging/stale 카운트 + stale_symbols
//   - GET /api/live-prices         → 종목별 상세 (sequence, age_seconds, freshness)
//   - POST /api/live-prices/{symbol}/resync  → 수동 재동기화
//
// 자동 새로고침 5초 + 수동 새로고침 + stale 종목 1-click resync.

import { useEffect, useState, useCallback } from 'react'
import { LoadingSpinner } from '../components/QueryWrapper'
import api from '../lib/api'

interface HealthSummary {
  total: number
  fresh: number
  aging: number
  stale: number
  oldest_age_sec: number
  stale_symbols: string[]
}

interface PriceEntry {
  symbol: string
  price: number
  volume: number
  updated_at: number
  age_seconds: number
  source: string
  sequence: number
  freshness: 'fresh' | 'aging' | 'stale'
}

interface AllPricesResponse {
  count: number
  prices: Record<string, PriceEntry>
}

interface ResyncResponse {
  ok: boolean
  symbol: string
  freshness: string
}

const FRESHNESS_STYLE: Record<string, { bg: string; text: string; dot: string; label: string }> = {
  fresh: { bg: 'bg-profit/15', text: 'text-profit', dot: 'bg-profit', label: '🟢 신선' },
  aging: { bg: 'bg-warn/15', text: 'text-warn', dot: 'bg-warn', label: '🟡 노화' },
  stale: { bg: 'bg-loss/15', text: 'text-loss', dot: 'bg-loss', label: '🔴 정체' },
}

export default function LivePriceHealth() {
  const [summary, setSummary] = useState<HealthSummary | null>(null)
  const [prices, setPrices] = useState<Record<string, PriceEntry>>({})
  const [loading, setLoading] = useState(true)
  const [autoRefresh, setAutoRefresh] = useState(true)
  const [resyncingSymbol, setResyncingSymbol] = useState<string | null>(null)
  const [lastResync, setLastResync] = useState<string | null>(null)

  const load = useCallback(async () => {
    try {
      const [h, p] = await Promise.all([
        api.get<HealthSummary>('/api/live-prices/health'),
        api.get<AllPricesResponse>('/api/live-prices'),
      ])
      setSummary(h)
      setPrices(p.prices || {})
    } catch (e) {
      console.warn('헬스 로드 실패', e)
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    load()
  }, [load])

  useEffect(() => {
    if (!autoRefresh) return
    const t = setInterval(load, 5000)
    return () => clearInterval(t)
  }, [autoRefresh, load])

  const handleResync = async (symbol: string) => {
    setResyncingSymbol(symbol)
    try {
      const r = await api.post<ResyncResponse>(`/api/live-prices/${symbol}/resync`)
      setLastResync(`${symbol}: ${r.ok ? '성공' : '실패'} (freshness=${r.freshness})`)
      await load()
    } catch (e: any) {
      setLastResync(`${symbol}: 오류 - ${e?.message || e}`)
    } finally {
      setResyncingSymbol(null)
    }
  }

  if (loading && !summary) return <LoadingSpinner />
  if (!summary) return <div className="p-4 text-textMuted">시세 헬스 데이터를 불러올 수 없습니다.</div>

  // 종목 목록 — stale 우선 정렬
  const priceList = Object.values(prices).sort((a, b) => {
    const order = { stale: 0, aging: 1, fresh: 2 }
    const diff = (order[a.freshness] ?? 9) - (order[b.freshness] ?? 9)
    if (diff !== 0) return diff
    return b.age_seconds - a.age_seconds
  })

  return (
    <div className="p-4 space-y-4">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold text-textPrimary">📡 시세 캐시 헬스 (v14)</h1>
          <p className="text-sm text-textMuted mt-1">
            KIS WebSocket / 페이퍼 / REST 폴링 기반 in-memory 캐시 신선도. 60초 자동 복구 cron 가동 중.
          </p>
        </div>
        <div className="flex gap-2 items-center">
          <label className="flex items-center gap-1.5 text-xs text-textMuted">
            <input
              type="checkbox"
              checked={autoRefresh}
              onChange={(e) => setAutoRefresh(e.target.checked)}
              className="accent-primary"
            />
            5초 자동 새로고침
          </label>
          <button
            onClick={load}
            className="px-3 py-1.5 bg-surface border border-border rounded text-xs text-textPrimary hover:bg-surfaceLight"
          >
            🔄 새로고침
          </button>
        </div>
      </div>

      {/* KPI 4장 */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
        <Kpi label="전체 종목" value={summary.total} suffix="개" />
        <Kpi label="🟢 신선" value={summary.fresh} suffix="개" color="text-profit" />
        <Kpi label="🟡 노화" value={summary.aging} suffix="개" color="text-warn" />
        <Kpi label="🔴 정체" value={summary.stale} suffix="개" color="text-loss" />
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
        <div className="bg-surface rounded-lg p-3 border border-border">
          <div className="text-xs text-textMuted">최고령 age</div>
          <div className="text-xl font-bold text-textPrimary mt-1">
            {summary.oldest_age_sec.toFixed(1)} <span className="text-sm text-textMuted">초</span>
          </div>
        </div>
        <div className="bg-surface rounded-lg p-3 border border-border">
          <div className="text-xs text-textMuted">정체 종목 ({summary.stale_symbols.length})</div>
          <div className="text-sm text-textPrimary mt-1 truncate">
            {summary.stale_symbols.length === 0 ? '없음 ✅' : summary.stale_symbols.slice(0, 8).join(', ')}
            {summary.stale_symbols.length > 8 && ` 외 ${summary.stale_symbols.length - 8}개`}
          </div>
        </div>
      </div>

      {lastResync && (
        <div className="text-xs text-textMuted bg-surface/40 px-3 py-2 rounded border border-border">
          최근 수동 resync: {lastResync}
        </div>
      )}

      {/* 종목 테이블 */}
      <div className="bg-surface rounded-lg border border-border overflow-hidden">
        <h2 className="text-base font-semibold text-textPrimary px-4 py-3 border-b border-border">
          종목별 상세 ({priceList.length})
        </h2>
        {priceList.length === 0 ? (
          <div className="p-8 text-center text-textMuted">캐시된 종목이 없습니다.</div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-background border-b border-border">
                <tr>
                  <th className="text-left px-4 py-2 text-xs text-textMuted">상태</th>
                  <th className="text-left px-4 py-2 text-xs text-textMuted">종목</th>
                  <th className="text-right px-4 py-2 text-xs text-textMuted">현재가</th>
                  <th className="text-right px-4 py-2 text-xs text-textMuted">age (초)</th>
                  <th className="text-right px-4 py-2 text-xs text-textMuted">seq</th>
                  <th className="text-left px-4 py-2 text-xs text-textMuted">source</th>
                  <th className="text-center px-4 py-2 text-xs text-textMuted">resync</th>
                </tr>
              </thead>
              <tbody>
                {priceList.map((p) => {
                  const style = FRESHNESS_STYLE[p.freshness] ?? FRESHNESS_STYLE.fresh
                  return (
                    <tr key={p.symbol} className="border-b border-border/40 hover:bg-background/50">
                      <td className="px-4 py-2">
                        <div className="flex items-center gap-1.5">
                          <span className={`w-2 h-2 rounded-full ${style.dot}`} />
                          <span className={`text-xs ${style.text}`}>{style.label}</span>
                        </div>
                      </td>
                      <td className="px-4 py-2 font-mono text-textPrimary">{p.symbol}</td>
                      <td className="px-4 py-2 text-right text-textPrimary">{p.price.toLocaleString()}</td>
                      <td className={`px-4 py-2 text-right ${style.text}`}>{p.age_seconds.toFixed(1)}</td>
                      <td className="px-4 py-2 text-right text-textMuted">{p.sequence}</td>
                      <td className="px-4 py-2 text-xs text-textMuted">{p.source}</td>
                      <td className="px-4 py-2 text-center">
                        <button
                          onClick={() => handleResync(p.symbol)}
                          disabled={resyncingSymbol === p.symbol}
                          className="px-2 py-1 text-xs bg-background border border-border rounded hover:bg-surfaceLight disabled:opacity-50"
                        >
                          {resyncingSymbol === p.symbol ? '⏳' : '🔄'}
                        </button>
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      <div className="text-xs text-textMuted leading-relaxed p-3 bg-surface/40 rounded border border-border">
        💡 freshness 분류:{' '}
        <b className="text-profit">🟢 fresh</b> = age &lt; 5s,{' '}
        <b className="text-warn">🟡 aging</b> = 5~30s,{' '}
        <b className="text-loss">🔴 stale</b> = ≥30s. 60초 cron 이 stale 자동 resync 시도. Prometheus 메트릭 7개는{' '}
        <code className="text-textPrimary">/metrics</code> 에 노출 (Grafana 연결).
      </div>
    </div>
  )
}

function Kpi({ label, value, suffix, color }: { label: string; value: number; suffix?: string; color?: string }) {
  return (
    <div className="bg-surface rounded-lg p-3 border border-border">
      <div className="text-xs text-textMuted">{label}</div>
      <div className={`text-2xl font-bold mt-1 ${color ?? 'text-textPrimary'}`}>
        {value.toLocaleString()}
        {suffix && <span className="text-sm text-textMuted ml-1">{suffix}</span>}
      </div>
    </div>
  )
}
