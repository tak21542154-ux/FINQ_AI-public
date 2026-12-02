// 자산군 통합 개요 (v10.2 — 2026-05-13)
//
// 5개 자산군 (국내주식/해외주식/코인 KR/코인 현물/코인 선물) 의
// 인스턴스 수 + 활성 봇 + 누적 거래량을 단일 화면에서 비교.
//
// 판매용 UX 핵심:
// - 한눈에 보이는 명확한 한글 라벨
// - 자산군별 컬러 코딩 (red/blue/orange/amber/purple)
// - 클릭 시 해당 자산군 인스턴스 모니터로 이동

import { useMemo } from 'react'
import { useQuery } from '@tanstack/react-query'
import api from '../lib/api'
import PageHeader from '../components/ui/PageHeader'
import Card, { CardGrid } from '../components/ui/Card'
import Kpi from '../components/ui/Kpi'
import AssetClassBadge from '../components/ui/AssetClassBadge'
import { LoadingSpinner } from '../components/QueryWrapper'
import { blindBadge, rowBlindLabel } from '../lib/instanceBlindNotice'

interface InstanceItem {
  id: number
  name: string
  broker_type: string
  asset_class: string
  is_mock: boolean
  user_id?: number
  username?: string
  is_running?: boolean
  status?: string
  // 2026-09-10 — 서버 판정. 「가동」인데 붙을 어댑터가 없어 주문이 못 나가는 계좌.
  trading_blind?: boolean
  broker_adapter_missing?: boolean | null
  created_at?: string | null
}

// is_running 이 없는 구버전 백엔드 응답은 status==='running' 으로 폴백 판정 (신구 호환)
const isRunning = (i: InstanceItem) => i.is_running ?? i.status === 'running'

interface AdminInstancesResponse {
  total?: number
  instances?: InstanceItem[]
  by_asset_class?: Record<string, number>
  // 자산군별 «가동인데 매매 안 됨» 수. 옛 백엔드는 안 준다 — 그때는 아무 말도 안 한다.
  blind_by_asset_class?: Record<string, number>
}

const ASSET_CLASSES = ['stock', 'us_stock', 'crypto', 'spot', 'futures'] as const

const ASSET_DESCRIPTION: Record<string, string> = {
  stock: '키움 / 한투 / 이베스트 / 대신 / NH / 삼성 / 미래 / 토스 / DB',
  us_stock: 'Alpaca / Interactive Brokers / TD Ameritrade / Schwab',
  crypto: '업비트 / 빗썸 / 코인원 (KRW)',
  spot: 'Binance Spot / Coinbase / Kraken / Bybit Spot / KuCoin',
  futures: 'Binance / Bybit / OKX / 탭비트 (Futures)',
}

export default function AssetClassOverview() {
  const { data, isLoading } = useQuery<AdminInstancesResponse>({
    queryKey: ['admin', 'instances', 'all'],
    queryFn: () => api.get('/api/admin/instances/all'),
    refetchInterval: 10_000,
  })

  const insts = data?.instances ?? []

  const byClass = useMemo(() => {
    const acc: Record<string, { total: number; running: number; users: Set<number> }> = {}
    for (const c of ASSET_CLASSES) acc[c] = { total: 0, running: 0, users: new Set() }
    for (const i of insts) {
      const c = i.asset_class || 'stock'
      if (!acc[c]) acc[c] = { total: 0, running: 0, users: new Set() }
      acc[c].total += 1
      if (isRunning(i)) acc[c].running += 1
      if (i.user_id) acc[c].users.add(i.user_id)
    }
    return acc
  }, [insts])

  return (
    <div>
      <PageHeader
        icon="🌐"
        title="자산군 통합 모니터"
        subtitle="국내주식 · 해외주식 · 코인 KR · 코인 현물 · 코인 선물 — 5개 자산군 통합 운영 현황"
      />

      {isLoading ? (
        <LoadingSpinner />
      ) : (
        <>
          {/* 5개 자산군 KPI 카드 */}
          <CardGrid cols={5} className="mb-6">
            {ASSET_CLASSES.map((c) => {
              const m = byClass[c]
              return (
                <Kpi
                  key={c}
                  label={<AssetClassBadge assetClass={c} />}
                  value={`${m.total}개`}
                  sub={
                    // ★「가동」의 뜻은 안 바꾼다★ 분모·분자는 그대로 두고, 그 중
                    //   주문이 못 나가는 수만 뒤에 덧붙인다(서버 판정).
                    `가동 ${m.running} · 사용자 ${m.users.size}` +
                    (blindBadge(data?.blind_by_asset_class?.[c]) ? ` · ${blindBadge(data?.blind_by_asset_class?.[c])}` : '')
                  }
                />
              )
            })}
          </CardGrid>

          {/* 자산군별 카드 */}
          <CardGrid cols={2}>
            {ASSET_CLASSES.map((c) => (
              <Card
                key={c}
                title={
                  <div className="flex items-center gap-2">
                    <AssetClassBadge assetClass={c} size="md" />
                    <span>{byClass[c].total}개 인스턴스</span>
                  </div>
                }
                subtitle={ASSET_DESCRIPTION[c]}
                padding="md"
              >
                <div className="space-y-1.5">
                  {insts
                    .filter((i) => (i.asset_class || 'stock') === c)
                    .slice(0, 6)
                    .map((i) => (
                      <div
                        key={i.id}
                        className="flex items-center justify-between text-xs px-2 py-1.5 rounded bg-navy-900/60"
                      >
                        <div className="flex items-center gap-2 min-w-0">
                          {/* ★초록불을 끈다★ 서버가 «가동인데 주문이 못 나간다» 고 한
                              계좌를 초록 점으로 그리면 운영자가 정상으로 읽고 지나친다. */}
                          <span
                            className={
                              rowBlindLabel(i)
                                ? 'w-1.5 h-1.5 rounded-full bg-loss'
                                : isRunning(i)
                                  ? 'w-1.5 h-1.5 rounded-full bg-profit'
                                  : 'w-1.5 h-1.5 rounded-full bg-gray-600'
                            }
                          />
                          <span className="truncate text-gray-200">{i.name}</span>
                          <span className="text-gray-500">{i.broker_type}</span>
                          {rowBlindLabel(i) && (
                            <span className="text-loss font-bold shrink-0">⛔ {rowBlindLabel(i)}</span>
                          )}
                        </div>
                        <span className="text-gray-500 font-mono shrink-0">
                          #{i.user_id ?? '-'}
                        </span>
                      </div>
                    ))}
                  {byClass[c].total === 0 && (
                    <p className="text-center text-gray-600 text-xs py-6">
                      아직 등록된 인스턴스가 없습니다
                    </p>
                  )}
                </div>
              </Card>
            ))}
          </CardGrid>

          {/* 안내 */}
          <Card padding="md" className="mt-6">
            <p className="text-xs text-gray-400 leading-relaxed">
              ✅ <span className="text-white font-medium">v10.2 신규 자산군</span> — 해외주식
              (Alpaca) · 코인 현물 (Binance Spot 등) 추가. 사용자는 모바일/데스크톱에서 자산군을
              선택하여 인스턴스 추가 후, 사전 동의 기반 시스템트레이딩 매매를 등록할 수 있습니다.
              <br />
              ⚖️ 모든 시스템 트레이딩은 한국 자본시장법 §6 합법 — 사용자 사전 동의(서명 + IP + 시각)
              기반 ScheduledStrategy 만 실행됩니다.
            </p>
          </Card>
        </>
      )}
    </div>
  )
}
