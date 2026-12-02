import { useState } from 'react'
import { useQuery, keepPreviousData } from '@tanstack/react-query'
import api from '../lib/api'
import PageHeader from '../components/ui/PageHeader'
import EmptyState from '../components/ui/EmptyState'
import { LoadingSpinner } from '../components/QueryWrapper'

// ─────────────────────────────────────────────────────────────
// 백엔드 계약 (get_current_user 인증 — 어드민 토큰으로 호출)
//   GET /api/market/overview
//     → { indices:[{symbol,name,value,change_pct}],
//         coins:[{symbol,name,price,change_pct}],
//         fx:[{name,value,change_pct}], updated_at }
//   GET /api/market/movers?asset=coin|kr_stock|us_stock&limit=10
//     → { asset, items:[{symbol,name,price,change_pct,volume}], updated_at?, notice? }
//     ('stock'=kr_stock 하위호환. 미국주식은 일봉/지연 가능 → notice·updated_at 표기)
// §178: 프런트는 실데이터만 표시한다. 값이 없으면 정직한 빈상태.
// KRX 관례: 상승=빨강(profit), 하락=파랑(loss).
// ─────────────────────────────────────────────────────────────

interface IndexItem { symbol: string; name: string; value: number; change_pct: number }
interface CoinItem { symbol: string; name: string; price: number; change_pct: number }
interface FxItem { name: string; value: number; change_pct: number }
interface OverviewResp {
  indices: IndexItem[]
  coins: CoinItem[]
  fx: FxItem[]
  // 백엔드가 미국주식 섹션을 보내면 함께 노출 (없으면 미표기)
  us_stocks?: CoinItem[]
  updated_at: string
}

interface MoverItem { symbol: string; name: string; price: number; change_pct: number; volume: number }
interface MoversResp { asset: string; items: MoverItem[]; updated_at?: string; notice?: string }

type Asset = 'coin' | 'kr_stock' | 'us_stock'

const ASSET_LABEL: Record<Asset, string> = {
  coin: '코인',
  kr_stock: '국내주식',
  us_stock: '미국주식',
}

const cardCls = 'rounded-xl bg-navy-800 border border-navy-700 shadow-card'
const REFETCH_MS = 30_000

// ── 정직한 포맷터 (값 없으면 대시) ──
function fmtNum(v: number | null | undefined, digits = 0): string {
  if (v === null || v === undefined || isNaN(Number(v))) return '—'
  return Number(v).toLocaleString('ko-KR', {
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  })
}

function fmtPct(v: number | null | undefined): string {
  if (v === null || v === undefined || isNaN(Number(v))) return '—'
  const n = Number(v)
  return `${n > 0 ? '+' : ''}${n.toFixed(2)}%`
}

function fmtTime(s: string | undefined): string {
  if (!s) return '—'
  const d = new Date(s)
  if (isNaN(d.getTime())) return s.slice(0, 19).replace('T', ' ')
  return d.toLocaleString('ko-KR', { dateStyle: 'short', timeStyle: 'medium' })
}

// KRX 관례: 상승=빨강, 하락=파랑, 보합=회색
function changeCls(v: number | null | undefined): string {
  if (v === null || v === undefined || isNaN(Number(v))) return 'text-slate-500'
  const n = Number(v)
  if (n > 0) return 'text-profit'
  if (n < 0) return 'text-loss'
  return 'text-slate-400'
}

function changeArrow(v: number | null | undefined): string {
  if (v === null || v === undefined || isNaN(Number(v))) return ''
  const n = Number(v)
  if (n > 0) return '▲'
  if (n < 0) return '▼'
  return '—'
}

// ── 시장 개요 카드 셀 ──
function MarketCell({
  label,
  sub,
  value,
  changePct,
}: {
  label: string
  sub?: string
  value: string
  changePct: number | null | undefined
}) {
  return (
    <div className="rounded-lg bg-navy-900 border border-navy-700/60 px-4 py-3">
      <div className="flex items-baseline justify-between gap-2">
        <span className="text-xs font-bold text-slate-300 truncate">{label}</span>
        {sub && <span className="text-xxs text-slate-600 font-mono truncate">{sub}</span>}
      </div>
      <div className="mt-1.5 flex items-end justify-between gap-2">
        <span className="text-lg font-bold text-white tabular-nums">{value}</span>
        <span className={`text-sm font-bold tabular-nums whitespace-nowrap ${changeCls(changePct)}`}>
          {changeArrow(changePct)} {fmtPct(changePct)}
        </span>
      </div>
    </div>
  )
}

function OverviewSection({
  title,
  icon,
  loading,
  children,
  empty,
}: {
  title: string
  icon: string
  loading: boolean
  children: React.ReactNode
  empty: boolean
}) {
  return (
    <div className={`${cardCls} p-5`}>
      <h3 className="text-sm font-bold text-white flex items-center gap-2 mb-4">
        {icon} {title}
      </h3>
      {loading ? (
        <div className="grid grid-cols-1 gap-2">
          {[0, 1, 2].map((i) => (
            <div key={i} className="h-16 rounded-lg bg-navy-900 border border-navy-700/60 animate-pulse" />
          ))}
        </div>
      ) : empty ? (
        <EmptyState icon="📭" title="데이터가 없습니다" description="표시할 시세가 없습니다." />
      ) : (
        <div className="grid grid-cols-1 gap-2">{children}</div>
      )}
    </div>
  )
}

export default function MarketOverview() {
  const [asset, setAsset] = useState<Asset>('coin')

  const overview = useQuery<OverviewResp>({
    queryKey: ['market-overview'],
    queryFn: () => api.get('/api/market/overview'),
    refetchInterval: REFETCH_MS,
    placeholderData: keepPreviousData,
  })

  const movers = useQuery<MoversResp>({
    queryKey: ['market-movers', asset],
    queryFn: () => api.get('/api/market/movers', { asset, limit: 10 }),
    refetchInterval: REFETCH_MS,
    placeholderData: keepPreviousData,
  })

  const ov = overview.data
  const indices = ov?.indices ?? []
  const coins = ov?.coins ?? []
  const fx = ov?.fx ?? []
  const usStocks = ov?.us_stocks ?? []
  const hasUsSection = usStocks.length > 0
  const moverItems = movers.data?.items ?? []

  const toggleBtn = (active: boolean) =>
    `px-4 py-1.5 rounded-lg text-sm font-bold transition-all ${
      active
        ? 'bg-gradient-to-r from-alpha-red to-red-700 text-white shadow-glow-red'
        : 'bg-navy-800 border border-navy-700 text-slate-400 hover:text-white hover:bg-navy-700'
    }`

  return (
    <div className="p-6 min-h-screen">
      <PageHeader
        icon="📊"
        title="시장 개요"
        subtitle={
          <>
            코인·주식 실시간 시장 모니터링 · /api/market/overview
            {ov?.updated_at && (
              <span className="ml-2 text-slate-600">기준 {fmtTime(ov.updated_at)}</span>
            )}
          </>
        }
        actions={
          <button
            onClick={() => {
              overview.refetch()
              movers.refetch()
            }}
            className="px-3.5 py-2 rounded-lg text-sm font-bold bg-navy-800 border border-navy-700 text-slate-300 hover:text-white hover:bg-navy-700 transition"
          >
            🔄 새로고침
          </button>
        }
      />

      {overview.isError && (
        <div className="mb-5 flex items-center gap-2 px-4 py-2.5 rounded-lg text-sm bg-loss/10 border border-loss/40 text-loss">
          ⚠️ 시장 개요를 불러오지 못했습니다 — {(overview.error as Error)?.message || '서버 연결을 확인하세요.'}
        </div>
      )}

      {/* ── 시장 개요 카드 (지수 · 주요 코인 · 환율 · 미국주식) ── */}
      <div className={`grid grid-cols-1 gap-4 mb-5 ${hasUsSection ? 'lg:grid-cols-4' : 'lg:grid-cols-3'}`}>
        <OverviewSection
          title="주요 지수"
          icon="📈"
          loading={overview.isLoading}
          empty={indices.length === 0}
        >
          {indices.map((it) => (
            <MarketCell
              key={it.symbol}
              label={it.name}
              sub={it.symbol}
              value={fmtNum(it.value, 2)}
              changePct={it.change_pct}
            />
          ))}
        </OverviewSection>

        <OverviewSection
          title="주요 코인"
          icon="🪙"
          loading={overview.isLoading}
          empty={coins.length === 0}
        >
          {coins.map((it) => (
            <MarketCell
              key={it.symbol}
              label={it.name}
              sub={it.symbol}
              value={fmtNum(it.price, 0)}
              changePct={it.change_pct}
            />
          ))}
        </OverviewSection>

        <OverviewSection
          title="환율"
          icon="💱"
          loading={overview.isLoading}
          empty={fx.length === 0}
        >
          {fx.map((it) => (
            <MarketCell
              key={it.name}
              label={it.name}
              value={fmtNum(it.value, 2)}
              changePct={it.change_pct}
            />
          ))}
        </OverviewSection>

        {/* 미국주식 섹션은 백엔드가 보낼 때만 노출 (일봉/지연 가능) */}
        {hasUsSection && (
          <OverviewSection
            title="미국주식"
            icon="🇺🇸"
            loading={overview.isLoading}
            empty={usStocks.length === 0}
          >
            {usStocks.map((it) => (
              <MarketCell
                key={it.symbol}
                label={it.name}
                sub={it.symbol}
                value={fmtNum(it.price, 2)}
                changePct={it.change_pct}
              />
            ))}
          </OverviewSection>
        )}
      </div>

      {/* ── 등락 상위 (코인 / 주식 토글) ── */}
      <div className={`${cardCls} p-5`}>
        <div className="flex items-center justify-between mb-4 gap-3 flex-wrap">
          <h3 className="text-sm font-bold text-white flex items-center gap-2">
            🔥 등락 상위
            {movers.data && (
              <span className="text-xxs text-slate-500 font-normal">
                ({ASSET_LABEL[asset]} · 상위 {moverItems.length}종목)
              </span>
            )}
          </h3>
          <div className="flex gap-2">
            <button onClick={() => setAsset('coin')} className={toggleBtn(asset === 'coin')}>
              🪙 코인
            </button>
            <button onClick={() => setAsset('kr_stock')} className={toggleBtn(asset === 'kr_stock')}>
              📉 국내주식
            </button>
            <button onClick={() => setAsset('us_stock')} className={toggleBtn(asset === 'us_stock')}>
              🇺🇸 미국주식
            </button>
          </div>
        </div>

        {/* 미국주식 등 지연/일봉 안내 (백엔드 notice·updated_at 그대로 표기) */}
        {(movers.data?.notice || movers.data?.updated_at) && (
          <div className="mb-4 flex flex-wrap items-center gap-x-3 gap-y-1 px-3.5 py-2 rounded-lg text-xxs bg-navy-900 border border-navy-700/60 text-slate-400">
            {movers.data?.notice && <span>ℹ️ {movers.data.notice}</span>}
            {movers.data?.updated_at && (
              <span className="text-slate-600">기준 {fmtTime(movers.data.updated_at)}</span>
            )}
          </div>
        )}

        {movers.isError && (
          <div className="mb-4 flex items-center gap-2 px-4 py-2.5 rounded-lg text-sm bg-loss/10 border border-loss/40 text-loss">
            ⚠️ 등락 상위를 불러오지 못했습니다 — {(movers.error as Error)?.message || '서버 연결을 확인하세요.'}
          </div>
        )}

        {movers.isLoading ? (
          <LoadingSpinner />
        ) : moverItems.length === 0 ? (
          <EmptyState
            icon="📭"
            title="등락 상위 데이터가 없습니다"
            description={`현재 표시할 ${ASSET_LABEL[asset]} 등락 정보가 없습니다.`}
          />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="text-xxs text-slate-500 uppercase tracking-wider">
                <tr className="border-b border-navy-700">
                  <th className="text-left font-bold py-2 pr-3 w-10">#</th>
                  <th className="text-left font-bold py-2 pr-3">종목</th>
                  <th className="text-right font-bold py-2 pr-3">가격</th>
                  <th className="text-right font-bold py-2 pr-3">등락률</th>
                  <th className="text-right font-bold py-2 pr-3">거래량</th>
                </tr>
              </thead>
              <tbody>
                {moverItems.map((r, i) => (
                  <tr
                    key={`${r.symbol}-${i}`}
                    className="border-b border-navy-800/60 hover:bg-navy-750/40"
                  >
                    <td className="py-2 pr-3 text-slate-600 tabular-nums">{i + 1}</td>
                    <td className="py-2 pr-3">
                      <span className="text-slate-200 font-semibold">{r.name || r.symbol}</span>
                      {r.name && r.symbol && (
                        <span className="text-slate-600 ml-1.5 text-xxs font-mono">{r.symbol}</span>
                      )}
                    </td>
                    <td className="py-2 pr-3 text-right text-slate-200 tabular-nums">
                      {fmtNum(r.price, asset === 'us_stock' ? 2 : 0)}
                    </td>
                    <td className={`py-2 pr-3 text-right font-bold tabular-nums whitespace-nowrap ${changeCls(r.change_pct)}`}>
                      {changeArrow(r.change_pct)} {fmtPct(r.change_pct)}
                    </td>
                    <td className="py-2 pr-3 text-right text-slate-400 tabular-nums">{fmtNum(r.volume, 0)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        <div className="mt-4 pt-3 border-t border-navy-800 text-xxs text-slate-600 flex items-center justify-between">
          <span>KRX 관례 · 상승 <span className="text-profit font-bold">빨강</span> / 하락 <span className="text-loss font-bold">파랑</span></span>
          <span>30초마다 자동 갱신 · /api/market/movers</span>
        </div>
      </div>
    </div>
  )
}
