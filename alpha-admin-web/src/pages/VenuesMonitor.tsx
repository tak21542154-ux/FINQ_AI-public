/**
 * Venues Monitor — KRX + NXT(넥스트레이드) 거래소 어드민 (v9.3)
 */
import { useEffect, useState } from 'react'
import { get } from '../lib/api'

interface Venue {
  id: 'krx' | 'nxt' | 'auto'
  name: string
  name_en: string
  open_time: string
  close_time: string
  fee_taker_bps: number
  description: string
  weekdays_only: boolean
  currently_open: boolean
}

export default function VenuesMonitor() {
  const [venues, setVenues] = useState<Venue[]>([])
  const [members, setMembers] = useState<string[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')

  const load = async () => {
    setError('')
    try {
      const r = await get<{ venues: Venue[]; nxt_member_brokers: string[] }>('/api/venues')
      setVenues(r.venues)
      setMembers(r.nxt_member_brokers)
    } catch (e: any) {
      setError(e.message || '로드 실패')
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    load()
    const t = setInterval(load, 60_000)   // 1분 폴링
    return () => clearInterval(t)
  }, [])

  if (loading) return <div className="p-6 text-text-muted">로딩 중...</div>

  return (
    <div className="p-6 space-y-6 text-text-primary">
      <div className="flex items-center justify-between">
        <h1 className="text-2xl font-bold">🏛 거래소 (KRX + NXT)</h1>
        <button onClick={load} className="px-3 py-1.5 text-sm bg-surface hover:bg-gray-700 rounded">
          🔄 새로고침
        </button>
      </div>

      {error && <div className="p-3 bg-red-900/40 text-red-300 rounded">⚠ {error}</div>}

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        {venues.map((v) => (
          <div key={v.id} className="p-4 bg-surface rounded border-l-4 border-alpha-red">
            <div className="flex items-center justify-between mb-2">
              <h2 className="text-lg font-bold">{v.name}</h2>
              <span className={`px-2 py-1 text-xs font-semibold rounded ${
                v.currently_open ? 'bg-green-700 text-white' : 'bg-gray-700 text-text-muted'
              }`}>
                {v.currently_open ? '● 개장 중' : '○ 폐장'}
              </span>
            </div>
            <p className="text-xs text-text-muted mb-3">{v.name_en}</p>

            <div className="grid grid-cols-2 gap-2 text-sm">
              <Stat label="개장" value={v.open_time} />
              <Stat label="폐장" value={v.close_time} />
              <Stat label="수수료" value={`${v.fee_taker_bps} bps`} />
              <Stat label="주말 거래" value={v.weekdays_only ? '✗' : '✓'} />
            </div>

            <p className="text-xs text-text-muted mt-3">{v.description}</p>
          </div>
        ))}
      </div>

      {/* NXT 회원 증권사 */}
      <div>
        <h2 className="text-lg font-bold mb-3">📋 NXT 회원 증권사 ({members.length})</h2>
        <div className="flex flex-wrap gap-2">
          {members.map((m) => (
            <span key={m} className="px-3 py-1 bg-surface rounded-full text-sm">
              {m}
            </span>
          ))}
        </div>
      </div>

      {/* Smart Order Routing 설명 */}
      <div className="p-4 bg-surface rounded">
        <h2 className="text-lg font-bold mb-2">🔀 SOR (Smart Order Routing)</h2>
        <p className="text-sm text-text-muted leading-relaxed">
          NXT 가 도입되면서 동일 종목이 KRX 와 NXT 두 거래소에서 동시 거래됩니다.
          각 증권사의 SOR 엔진은 주문 시점에 두 거래소의 가격/유동성을 비교해 더 유리한 곳으로 자동 라우팅합니다.
          알파시스템은 <code>auto</code> 모드로 SOR 을 활용하며, <code>krx</code> 또는 <code>nxt</code> 로 명시적 라우팅도 가능합니다.
        </p>
        <p className="text-xs text-text-muted mt-3 italic">
          ⚠️ 위 수수료는 평균 추정치이며, 실제 수수료는 사용 증권사 + 계좌 등급에 따라 다릅니다.
        </p>
      </div>
    </div>
  )
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <div className="text-xs text-text-muted">{label}</div>
      <div className="font-semibold">{value}</div>
    </div>
  )
}
