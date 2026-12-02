/**
 * Live Prices — 실시간 시세 캐시 모니터 (v9.4)
 *
 * KIS WS / paper / rest 등 모든 시세 소스의 in-memory 캐시 조회.
 * 5초 자동 폴링. age_seconds 로 신선도 확인.
 */
import { useEffect, useState, useMemo } from 'react'
import { get, post } from '../lib/api'

interface LivePrice {
  symbol: string
  price: number
  volume: number
  updated_at: number
  age_seconds: number
  source: string
}

interface LivePricesResp {
  count: number
  prices: Record<string, LivePrice>
}

interface WsStatus {
  running: boolean
  is_mock?: boolean
  connected?: boolean
  subscribed?: string[]
  listener_count?: number
}

export default function LivePrices() {
  const [data, setData] = useState<LivePricesResp | null>(null)
  const [ws, setWs] = useState<WsStatus | null>(null)
  const [filter, setFilter] = useState('')
  const [subSymbol, setSubSymbol] = useState('005930')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  const load = async () => {
    setError('')
    try {
      const [pricesRes, wsRes] = await Promise.all([
        get<LivePricesResp>('/api/live-prices'),
        get<WsStatus>('/api/admin/brokers/kis-ws/status').catch(() => null),
      ])
      setData(pricesRes)
      if (wsRes) setWs(wsRes)
    } catch (e: any) {
      setError(e.message || '로드 실패')
    }
  }

  useEffect(() => {
    load()
    const t = setInterval(load, 5_000)
    return () => clearInterval(t)
  }, [])

  const filtered = useMemo(() => {
    if (!data) return []
    const list = Object.values(data.prices)
    if (!filter.trim()) return list.sort((a, b) => a.symbol.localeCompare(b.symbol))
    const q = filter.trim().toLowerCase()
    return list
      .filter((p) => p.symbol.toLowerCase().includes(q))
      .sort((a, b) => a.symbol.localeCompare(b.symbol))
  }, [data, filter])

  const startWs = async () => {
    setBusy(true)
    setError('')
    try {
      await post('/api/admin/brokers/kis-ws/start', null)
      await load()
    } catch (e: any) {
      setError(e.message)
    } finally {
      setBusy(false)
    }
  }

  const stopWs = async () => {
    setBusy(true)
    try {
      await post('/api/admin/brokers/kis-ws/stop', null)
      await load()
    } catch (e: any) {
      setError(e.message)
    } finally {
      setBusy(false)
    }
  }

  const subscribeNew = async () => {
    if (!subSymbol.trim()) return
    setBusy(true)
    try {
      await post(`/api/admin/brokers/kis-ws/subscribe/${subSymbol.trim()}`, null)
      await load()
    } catch (e: any) {
      setError(e.message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="p-6 space-y-6 text-text-primary">
      <div className="flex items-center justify-between">
        <h1 className="text-2xl font-bold">📡 실시간 시세 캐시</h1>
        <button onClick={load} className="px-3 py-1.5 text-sm bg-surface hover:bg-gray-700 rounded">
          🔄 새로고침 (5초 자동)
        </button>
      </div>

      {error && <div className="p-3 bg-red-900/40 text-red-300 rounded">⚠ {error}</div>}

      {/* WS 상태 + 컨트롤 */}
      <div className="p-4 bg-surface rounded">
        <div className="flex items-center justify-between mb-3">
          <h2 className="text-lg font-bold">🔌 KIS WebSocket</h2>
          <span className={`px-3 py-1 text-xs font-semibold rounded ${
            ws?.running ? 'bg-green-700 text-white' : 'bg-gray-700 text-text-muted'
          }`}>
            {ws?.running ? `● 가동 중 (${ws.subscribed?.length || 0} 구독)` : '○ 미시작'}
          </span>
        </div>
        <div className="flex flex-wrap gap-2 items-center">
          <button
            onClick={startWs}
            disabled={busy || ws?.running}
            className="px-3 py-1.5 bg-alpha-red hover:bg-red-700 disabled:bg-gray-700 text-white rounded text-sm"
          >
            ▶ 시작
          </button>
          <button
            onClick={stopWs}
            disabled={busy || !ws?.running}
            className="px-3 py-1.5 bg-gray-700 hover:bg-gray-600 disabled:opacity-50 text-white rounded text-sm"
          >
            ✗ 중지
          </button>
          <input
            type="text"
            value={subSymbol}
            onChange={(e) => setSubSymbol(e.target.value)}
            placeholder="종목코드"
            className="px-3 py-1.5 bg-inputBg rounded text-sm w-32 ml-4"
            maxLength={6}
          />
          <button
            onClick={subscribeNew}
            disabled={busy || !ws?.running}
            className="px-3 py-1.5 bg-alpha-red hover:bg-red-700 disabled:bg-gray-700 text-white rounded text-sm"
          >
            구독 추가
          </button>
        </div>
      </div>

      {/* 필터 */}
      <div className="p-3 bg-surface rounded">
        <input
          type="text"
          value={filter}
          onChange={(e) => setFilter(e.target.value)}
          placeholder="종목코드 검색"
          className="w-full px-3 py-2 bg-inputBg rounded text-sm"
        />
      </div>

      {/* 시세 테이블 */}
      <div>
        <h2 className="text-lg font-bold mb-3">시세 ({filtered.length} / {data?.count || 0})</h2>
        {filtered.length === 0 ? (
          <div className="text-text-muted text-sm">캐시된 시세가 없습니다.</div>
        ) : (
          <table className="w-full text-sm">
            <thead className="text-text-muted text-xs">
              <tr className="border-b border-borderDark">
                <th className="text-left p-2">종목</th>
                <th className="text-right p-2">가격</th>
                <th className="text-right p-2">거래량</th>
                <th className="text-left p-2">출처</th>
                <th className="text-right p-2">갱신 시각</th>
                <th className="text-right p-2">신선도</th>
              </tr>
            </thead>
            <tbody>
              {filtered.map((p) => {
                const stale = p.age_seconds > 60
                return (
                  <tr key={p.symbol} className={`border-b border-borderDark ${stale ? 'opacity-60' : ''}`}>
                    <td className="p-2 font-semibold">{p.symbol}</td>
                    <td className="p-2 text-right font-bold">{Math.round(p.price).toLocaleString()}</td>
                    <td className="p-2 text-right text-text-muted">{p.volume.toLocaleString()}</td>
                    <td className="p-2">
                      <span className={`px-2 py-0.5 text-xs rounded ${
                        p.source === 'kis_ws' ? 'bg-green-800' :
                        p.source === 'paper' ? 'bg-blue-800' :
                        'bg-gray-700'
                      }`}>
                        {p.source}
                      </span>
                    </td>
                    <td className="p-2 text-right text-xs text-text-muted">
                      {new Date(p.updated_at * 1000).toLocaleTimeString('ko-KR')}
                    </td>
                    <td className={`p-2 text-right text-xs ${stale ? 'text-yellow-400' : 'text-green-400'}`}>
                      {p.age_seconds.toFixed(1)}s
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        )}
      </div>
    </div>
  )
}
