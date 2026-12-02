// 예약매매 30일 미리보기 (v10.8.5 — 2026-05-15)
//
// 백엔드 POST /api/strategies/scheduled/preview — mock random-walk 시뮬레이션.
// 입력: 자산군/심볼/entry 조건/TP/SL/trailing/일수
// 결과: entry/exit/pnl_pct/drawdown + 일별 가격 SVG sparkline + 진입/청산 마커

import { useMemo, useState } from 'react'
import { useMutation } from '@tanstack/react-query'
import api from '../lib/api'
import PageHeader from '../components/ui/PageHeader'
import Card from '../components/ui/Card'
import Kpi from '../components/ui/Kpi'

interface DailyPoint {
  date: string
  close: number
  state: 'waiting' | 'entered'
}

interface PreviewResult {
  entry_hit: boolean
  entered_at: string | null
  entry_price: number
  exited: boolean
  exited_at: string | null
  exit_price: number
  exit_reason: string
  pnl_pct: number
  max_drawdown_pct: number
  high_after_entry: number
  days_in_position: number
  daily: DailyPoint[]
  candles_count: number
}

const ASSET_CLASSES = [
  { id: 'stock', label: '국내주식', sample: '005930' },
  { id: 'us_stock', label: '미국주식', sample: 'AAPL' },
  { id: 'crypto', label: '코인 KR', sample: 'KRW-BTC' },
  { id: 'spot', label: '코인 현물', sample: 'BTC/USDT' },
  { id: 'futures', label: '코인 선물', sample: 'BTC/USDT' },
]

const ENTRY_TYPES = [
  { id: 'market', label: '시장가 (즉시)' },
  { id: 'price_below', label: '가격 이하 (지정가)' },
  { id: 'price_above', label: '가격 이상 (돌파)' },
]

function Sparkline({ daily }: { daily: DailyPoint[] }) {
  if (!daily || daily.length < 2) return null
  const W = 600, H = 180, P = 10
  const closes = daily.map(d => d.close)
  const lo = Math.min(...closes), hi = Math.max(...closes)
  const range = hi - lo || 1
  const xStep = (W - 2 * P) / (daily.length - 1)
  const points = daily.map((d, i) => ({
    x: P + i * xStep,
    y: P + (H - 2 * P) * (1 - (d.close - lo) / range),
    d,
  }))
  const path = points.map((p, i) => `${i === 0 ? 'M' : 'L'} ${p.x.toFixed(1)} ${p.y.toFixed(1)}`).join(' ')
  const entered = points.find(p => p.d.state === 'entered')
  const lastEntered = [...points].reverse().find(p => p.d.state === 'entered')

  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="w-full h-44 bg-alpha-bg rounded">
      <path d={path} fill="none" stroke="#60a5fa" strokeWidth={1.5} />
      {/* 진입 ~ 청산 영역 음영 */}
      {entered && lastEntered && entered !== lastEntered && (
        <rect
          x={entered.x}
          y={P}
          width={lastEntered.x - entered.x}
          height={H - 2 * P}
          fill="#fbbf24"
          opacity={0.08}
        />
      )}
      {/* 진입 마커 */}
      {entered && (
        <>
          <circle cx={entered.x} cy={entered.y} r={4} fill="#ef4444" />
          <text x={entered.x + 6} y={entered.y - 4} fontSize={9} fill="#ef4444">진입</text>
        </>
      )}
      {/* 청산 (마지막 entered 다음 인덱스 = waiting 으로 돌아간 점은 표시 안함 — 마지막 entered 가 청산점) */}
      {lastEntered && lastEntered !== entered && (
        <>
          <circle cx={lastEntered.x} cy={lastEntered.y} r={4} fill="#3b82f6" />
          <text x={lastEntered.x + 6} y={lastEntered.y - 4} fontSize={9} fill="#60a5fa">청산</text>
        </>
      )}
      {/* hi/lo 라벨 */}
      <text x={W - P} y={P + 8} fontSize={9} fill="#64748b" textAnchor="end">{hi.toFixed(0)}</text>
      <text x={W - P} y={H - P} fontSize={9} fill="#64748b" textAnchor="end">{lo.toFixed(0)}</text>
    </svg>
  )
}

export default function BacktestPreview() {
  const [assetIdx, setAssetIdx] = useState(0)
  const [symbol, setSymbol] = useState(ASSET_CLASSES[0].sample)
  const [entryType, setEntryType] = useState('price_below')
  const [entryValue, setEntryValue] = useState('70000')
  const [tp, setTp] = useState('3.0')
  const [sl, setSl] = useState('2.0')
  const [trailingArm, setTrailingArm] = useState('')
  const [trailingDist, setTrailingDist] = useState('')
  const [days, setDays] = useState('30')
  const [basePrice, setBasePrice] = useState('')

  const previewMutation = useMutation<PreviewResult, Error>({
    mutationFn: () =>
      api.post('/api/strategies/scheduled/preview', {
        asset_class: ASSET_CLASSES[assetIdx].id,
        symbol,
        entry_condition_type: entryType,
        entry_value: Number(entryValue) || 0,
        take_profit_pct: Number(tp) || 0,
        stop_loss_pct: Number(sl) || 0,
        trailing_arm_pct: trailingArm.trim() ? Number(trailingArm) : null,
        trailing_distance_pct: trailingDist.trim() ? Number(trailingDist) : null,
        use_market_exit: true,
        days: Number(days) || 30,
        base_price: basePrice.trim() ? Number(basePrice) : null,
      }),
  })

  const r = previewMutation.data
  const exitReasonLabel = useMemo(() => ({
    take_profit: '익절',
    stop_loss: '손절',
    trailing_stop: '트레일링 청산',
    market_exit: '장중 청산',
    open_position: '미청산 (보유 중)',
    '': '대기',
  }[r?.exit_reason || '']), [r?.exit_reason])

  return (
    <div className="p-4 space-y-4">
      <PageHeader
        icon="🔬"
        title="예약매매 30일 미리보기"
        subtitle="Mock random-walk 시뮬레이션 — 등록 전에 TP/SL/trailing 결과 미리 확인"
      />

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        <Card title="조건 입력" className="lg:col-span-1">
          <div className="space-y-3 text-xs">
            <div>
              <label className="text-gray-400 block mb-1">자산군</label>
              <div className="grid grid-cols-2 gap-1">
                {ASSET_CLASSES.map((a, i) => (
                  <button
                    key={a.id}
                    onClick={() => {
                      setAssetIdx(i)
                      setSymbol(a.sample)
                    }}
                    className={`px-2 py-1.5 rounded border ${
                      i === assetIdx
                        ? 'bg-blue-500/20 border-blue-500 text-white'
                        : 'bg-alpha-bg border-alpha-border text-gray-300'
                    }`}
                  >
                    {a.label}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <label className="text-gray-400 block mb-1">심볼</label>
              <input
                value={symbol}
                onChange={e => setSymbol(e.target.value)}
                className="w-full bg-alpha-bg border border-alpha-border rounded px-2.5 py-1.5 text-white"
              />
            </div>

            <div>
              <label className="text-gray-400 block mb-1">진입 조건</label>
              <select
                value={entryType}
                onChange={e => setEntryType(e.target.value)}
                className="w-full bg-alpha-bg border border-alpha-border rounded px-2.5 py-1.5 text-white"
              >
                {ENTRY_TYPES.map(t => <option key={t.id} value={t.id}>{t.label}</option>)}
              </select>
            </div>

            {entryType !== 'market' && (
              <div>
                <label className="text-gray-400 block mb-1">진입 가격</label>
                <input
                  type="number"
                  value={entryValue}
                  onChange={e => setEntryValue(e.target.value)}
                  className="w-full bg-alpha-bg border border-alpha-border rounded px-2.5 py-1.5 text-white"
                />
              </div>
            )}

            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="text-gray-400 block mb-1">익절 %</label>
                <input
                  type="number"
                  step="0.1"
                  value={tp}
                  onChange={e => setTp(e.target.value)}
                  className="w-full bg-alpha-bg border border-alpha-border rounded px-2.5 py-1.5 text-white"
                />
              </div>
              <div>
                <label className="text-gray-400 block mb-1">손절 %</label>
                <input
                  type="number"
                  step="0.1"
                  value={sl}
                  onChange={e => setSl(e.target.value)}
                  className="w-full bg-alpha-bg border border-alpha-border rounded px-2.5 py-1.5 text-white"
                />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="text-gray-400 block mb-1">트레일링 arm %</label>
                <input
                  type="number"
                  step="0.1"
                  value={trailingArm}
                  onChange={e => setTrailingArm(e.target.value)}
                  placeholder="(없음)"
                  className="w-full bg-alpha-bg border border-alpha-border rounded px-2.5 py-1.5 text-white"
                />
              </div>
              <div>
                <label className="text-gray-400 block mb-1">트레일링 거리 %</label>
                <input
                  type="number"
                  step="0.1"
                  value={trailingDist}
                  onChange={e => setTrailingDist(e.target.value)}
                  placeholder="(없음)"
                  className="w-full bg-alpha-bg border border-alpha-border rounded px-2.5 py-1.5 text-white"
                />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="text-gray-400 block mb-1">시뮬 일수</label>
                <input
                  type="number"
                  value={days}
                  onChange={e => setDays(e.target.value)}
                  className="w-full bg-alpha-bg border border-alpha-border rounded px-2.5 py-1.5 text-white"
                />
              </div>
              <div>
                <label className="text-gray-400 block mb-1">기준가 (선택)</label>
                <input
                  type="number"
                  value={basePrice}
                  onChange={e => setBasePrice(e.target.value)}
                  placeholder="자동"
                  className="w-full bg-alpha-bg border border-alpha-border rounded px-2.5 py-1.5 text-white"
                />
              </div>
            </div>

            <button
              onClick={() => previewMutation.mutate()}
              disabled={previewMutation.isPending}
              className="w-full py-2 bg-blue-500 hover:bg-blue-600 text-white rounded text-sm font-medium disabled:opacity-50"
            >
              {previewMutation.isPending ? '시뮬레이션 중...' : '미리보기 실행'}
            </button>

            {previewMutation.isError && (
              <div className="px-3 py-2 bg-red-500/15 text-red-300 border border-red-500/30 rounded text-[11px]">
                {(previewMutation.error as any)?.message || '실패'}
              </div>
            )}
          </div>
        </Card>

        <div className="lg:col-span-2 space-y-3">
          {!r && (
            <Card>
              <div className="text-center text-gray-500 py-12 text-sm">
                좌측에서 조건 입력 후 "미리보기 실행" 을 눌러주세요.
              </div>
            </Card>
          )}

          {r && (
            <>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                <Kpi
                  label="진입"
                  value={r.entry_hit ? '✓' : '✗'}
                  sub={r.entered_at || '-'}
                  color={r.entry_hit ? 'profit' : 'warn'}
                />
                <Kpi
                  label="청산"
                  value={r.exited ? '✓' : '-'}
                  sub={exitReasonLabel}
                  color={r.exited ? 'info' : 'default'}
                />
                <Kpi
                  label="수익률"
                  value={`${r.pnl_pct >= 0 ? '+' : ''}${r.pnl_pct.toFixed(2)}%`}
                  color={r.pnl_pct >= 0 ? 'profit' : 'loss'}
                />
                <Kpi
                  label="MDD"
                  value={`${r.max_drawdown_pct.toFixed(2)}%`}
                  color="loss"
                />
              </div>

              <Card title="가격 곡선 + 진입/청산 마커">
                <Sparkline daily={r.daily} />
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 mt-3 text-[11px]">
                  <div className="flex justify-between bg-alpha-bg rounded px-2 py-1">
                    <span className="text-gray-500">진입가</span>
                    <span className="text-white">{r.entry_price.toFixed(2)}</span>
                  </div>
                  <div className="flex justify-between bg-alpha-bg rounded px-2 py-1">
                    <span className="text-gray-500">청산가</span>
                    <span className="text-white">{r.exit_price.toFixed(2)}</span>
                  </div>
                  <div className="flex justify-between bg-alpha-bg rounded px-2 py-1">
                    <span className="text-gray-500">고점</span>
                    <span className="text-white">{r.high_after_entry.toFixed(2)}</span>
                  </div>
                  <div className="flex justify-between bg-alpha-bg rounded px-2 py-1">
                    <span className="text-gray-500">보유일수</span>
                    <span className="text-white">{r.days_in_position}일</span>
                  </div>
                </div>
              </Card>
            </>
          )}
        </div>
      </div>
    </div>
  )
}
