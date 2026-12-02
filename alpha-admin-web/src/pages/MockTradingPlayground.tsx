// 모의투자 매매 화면 (v10.8 — 2026-05-15)
//
// 키움 모의투자 인스턴스의 매매를 어드민 웹에서 직접 실행.
// 백엔드 /api/instances/{id}/order 호출. Bridge 미연결 환경에서도 동작.
//
// 핵심:
// - 인스턴스 선택 (running 인 키움 모의투자 인스턴스 자동 표시)
// - QUICK_STOCKS 6종 빠른 매매(시세는 실데이터 조회) (삼성/SK하이닉스/NAVER/카카오/LGES/삼바)
// - 보유 종목 + 체결 내역 실시간 갱신 (3초)

import { useMemo, useState } from 'react'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import api from '../lib/api'
import PageHeader from '../components/ui/PageHeader'
import Card from '../components/ui/Card'
import Kpi from '../components/ui/Kpi'
import InstanceCreateModal from '../components/InstanceCreateModal'

interface Instance {
  id: number
  name: string
  broker_type: string
  asset_class: string
  is_mock: boolean
  status: string
  account_no: string
}

interface DashboardData {
  total_asset: number
  total_pnl: number
  total_pnl_rate: number
  instances: Array<Instance & { asset: number; pnl: number; pnl_rate: number }>
}

interface Holding {
  stock_code: string
  stock_name: string
  quantity: number
  avg_price: number
  current_price: number
  eval_amount: number
  profit: number
  profit_rate: number
}

interface Executed {
  order_number: string
  stock_code: string
  stock_name: string
  order_type: string
  executed_price: number | null
  executed_quantity: number
  status: string
}

interface Snapshot {
  ts: string
  total_asset: number
  balance: number
  stock_value: number
  pnl: number
}

function AssetTrendChart({ snapshots }: { snapshots: Snapshot[] }) {
  if (!snapshots || snapshots.length < 2) {
    return (
      <div className="text-center text-gray-500 py-12 text-sm">
        매매 2건 이상 누적되면 자산 추이가 표시됩니다 (현재 {snapshots?.length ?? 0}건)
      </div>
    )
  }
  const W = 700, H = 200, P = 24
  const totals = snapshots.map(s => s.total_asset)
  const lo = Math.min(...totals)
  const hi = Math.max(...totals)
  const range = hi - lo || 1
  const xStep = (W - 2 * P) / (snapshots.length - 1)
  const points = snapshots.map((s, i) => ({
    x: P + i * xStep,
    y: P + (H - 2 * P) * (1 - (s.total_asset - lo) / range),
    s,
  }))
  const path = points.map((p, i) => `${i === 0 ? 'M' : 'L'} ${p.x.toFixed(1)} ${p.y.toFixed(1)}`).join(' ')
  const lastP = points[points.length - 1]
  const first = snapshots[0].total_asset
  const last = snapshots[snapshots.length - 1].total_asset
  const change = last - first
  const changePct = (change / first) * 100

  return (
    <div>
      <div className="flex justify-between items-end mb-2">
        <div>
          <div className="text-xs text-gray-500">현재 자산</div>
          <div className="text-lg font-bold text-white">{last.toLocaleString()}원</div>
        </div>
        <div className="text-right">
          <div className="text-xs text-gray-500">시작 대비</div>
          <div className={`text-sm font-medium ${change >= 0 ? 'text-red-400' : 'text-blue-400'}`}>
            {change >= 0 ? '+' : ''}{Math.round(change).toLocaleString()}원 ({changePct.toFixed(2)}%)
          </div>
        </div>
      </div>
      <svg viewBox={`0 0 ${W} ${H}`} className="w-full h-48 bg-alpha-bg rounded">
        {/* 베이스라인 (10,000,000) */}
        {lo <= 10_000_000 && hi >= 10_000_000 && (
          <line
            x1={P}
            x2={W - P}
            y1={P + (H - 2 * P) * (1 - (10_000_000 - lo) / range)}
            y2={P + (H - 2 * P) * (1 - (10_000_000 - lo) / range)}
            stroke="#64748b"
            strokeWidth={0.5}
            strokeDasharray="4 4"
          />
        )}
        <path d={path} fill="none" stroke={change >= 0 ? '#ef4444' : '#3b82f6'} strokeWidth={1.5} />
        <circle cx={lastP.x} cy={lastP.y} r={3.5} fill={change >= 0 ? '#ef4444' : '#3b82f6'} />
        <text x={W - P} y={P + 10} fontSize={9} fill="#64748b" textAnchor="end">{hi.toLocaleString()}</text>
        <text x={W - P} y={H - P + 4} fontSize={9} fill="#64748b" textAnchor="end">{lo.toLocaleString()}</text>
        <text x={P} y={P + 10} fontSize={9} fill="#64748b">매매 #{snapshots.length}</text>
      </svg>
    </div>
  )
}

/**
 * 빠른 선택 종목 — **코드와 이름만** 담는다(둘 다 변하지 않는 사실).
 *
 * ★§178★ 예전에는 `base: 74800` 같은 기준가가 함께 박혀 있었고, 그 값을
 *   종목 카드에 "74,800원" 으로 띄우고 주문 기본가로도 넣었다. 갱신되지 않는
 *   숫자라 시간이 갈수록 실제와 벌어지는데도 화면에는 현재가처럼 보였다.
 *   지금은 `/api/paper-trading/quote/{code}` 로 실시세를 가져오고, 못 가져온
 *   종목은 값을 비운 채 "시세 없음" 이라고 말한다.
 */
const QUICK_STOCKS = [
  { code: '005930', name: '삼성전자' },
  { code: '000660', name: 'SK하이닉스' },
  { code: '035420', name: 'NAVER' },
  { code: '035720', name: '카카오' },
  { code: '373220', name: 'LG에너지솔루션' },
  { code: '207940', name: '삼성바이오로직스' },
]

interface PaperQuoteResp {
  code: string
  available: boolean
  price?: number
  reason?: string
}

export default function MockTradingPlayground() {
  const qc = useQueryClient()
  const [instanceId, setInstanceId] = useState<number | null>(null)
  const [selectedCode, setSelectedCode] = useState('005930')
  const [qty, setQty] = useState('1')
  // 실시세를 받기 전에는 어떤 숫자도 띄우지 않는다(§178).
  const [price, setPrice] = useState('')
  const [side, setSide] = useState<'buy' | 'sell'>('buy')
  const [flash, setFlash] = useState<{ ok: boolean; msg: string } | null>(null)
  const [createOpen, setCreateOpen] = useState(false)

  /**
   * 빠른 선택 종목의 **실시세**. 조회에 실패한 종목은 키 자체가 없다 —
   * 화면은 그 종목을 "시세 없음" 으로 표시한다(추정치로 메우지 않음, §178).
   */
  const { data: quoteRows } = useQuery<PaperQuoteResp[]>({
    queryKey: ['paper-quotes'],
    queryFn: () =>
      Promise.all(
        QUICK_STOCKS.map((s) =>
          api
            .get<PaperQuoteResp>(`/api/paper-trading/quote/${s.code}`)
            .catch(() => ({ code: s.code, available: false }) as PaperQuoteResp),
        ),
      ),
    refetchInterval: 30_000,
  })

  const quotes = useMemo(() => {
    const m: Record<string, number> = {}
    for (const r of quoteRows || []) {
      if (r.available && r.price) m[r.code] = r.price
    }
    return m
  }, [quoteRows])

  const { data: instances } = useQuery<Instance[]>({
    queryKey: ['my-instances'],
    queryFn: () => api.get('/api/instances'),
    refetchInterval: 5000,
  })

  const mockInstances = useMemo(
    () => (instances || []).filter(i => i.is_mock && i.asset_class === 'stock'),
    [instances]
  )

  if (instanceId === null && mockInstances.length > 0) {
    setInstanceId(mockInstances[0].id)
  }

  const { data: dashboard } = useQuery<DashboardData>({
    queryKey: ['mock-dashboard', instanceId],
    queryFn: () => api.get('/api/instances/dashboard'),
    refetchInterval: 3000,
    enabled: instanceId !== null,
  })

  const { data: holdings } = useQuery<Holding[]>({
    queryKey: ['mock-holdings', instanceId],
    queryFn: () => api.get('/api/account/holdings'),
    refetchInterval: 3000,
    enabled: instanceId !== null,
  })

  const { data: executed } = useQuery<Executed[]>({
    queryKey: ['mock-executed', instanceId],
    queryFn: () => api.get('/api/account/executed'),
    refetchInterval: 3000,
    enabled: instanceId !== null,
  })

  const { data: snapData } = useQuery<{ snapshots: Snapshot[] }>({
    queryKey: ['mock-snapshots', instanceId],
    queryFn: () => api.get(`/api/instances/${instanceId}/mock-snapshots`),
    refetchInterval: 3000,
    enabled: instanceId !== null,
  })

  const orderMutation = useMutation({
    mutationFn: (body: { side: string; symbol: string; quantity: number; price: number; order_type: string }) =>
      api.post(`/api/instances/${instanceId}/order`, body),
    onSuccess: (res: any) => {
      const ok = res?.ok !== false
      setFlash({ ok, msg: ok ? '주문 체결됨' : (res?.message || '주문 실패') })
      qc.invalidateQueries({ queryKey: ['mock-dashboard'] })
      qc.invalidateQueries({ queryKey: ['mock-holdings'] })
      qc.invalidateQueries({ queryKey: ['mock-executed'] })
      qc.invalidateQueries({ queryKey: ['mock-snapshots'] })
      setTimeout(() => setFlash(null), 2500)
    },
    onError: (e: any) => {
      setFlash({ ok: false, msg: e?.message || '오류' })
      setTimeout(() => setFlash(null), 3000)
    },
  })

  const startMutation = useMutation({
    mutationFn: () => api.post(`/api/instances/${instanceId}/start`),
    onSuccess: () => {
      setFlash({ ok: true, msg: '인스턴스 가동 완료' })
      qc.invalidateQueries({ queryKey: ['my-instances'] })
      setTimeout(() => setFlash(null), 2500)
    },
  })

  const resetMutation = useMutation({
    mutationFn: () => api.post(`/api/instances/${instanceId}/reset-mock`),
    onSuccess: () => {
      setFlash({ ok: true, msg: '모의투자 state 리셋 완료 — 잔고 10,000,000원' })
      qc.invalidateQueries({ queryKey: ['mock-dashboard'] })
      qc.invalidateQueries({ queryKey: ['mock-holdings'] })
      qc.invalidateQueries({ queryKey: ['mock-executed'] })
      setTimeout(() => setFlash(null), 2500)
    },
    onError: (e: any) => {
      setFlash({ ok: false, msg: e?.message || '리셋 실패' })
      setTimeout(() => setFlash(null), 3000)
    },
  })

  const deleteMutation = useMutation({
    mutationFn: () => api.del(`/api/instances/${instanceId}`),
    onSuccess: () => {
      setFlash({ ok: true, msg: '인스턴스 삭제됨' })
      setInstanceId(null)
      qc.invalidateQueries({ queryKey: ['my-instances'] })
      qc.invalidateQueries({ queryKey: ['mock-dashboard'] })
      setTimeout(() => setFlash(null), 2500)
    },
    onError: (e: any) => {
      setFlash({ ok: false, msg: e?.message || '삭제 실패' })
      setTimeout(() => setFlash(null), 3000)
    },
  })

  const myInstance = dashboard?.instances.find(i => i.id === instanceId)

  const submit = () => {
    if (!instanceId) return
    const q = Number(qty)
    const p = Number(price)
    if (!q || q <= 0 || !p || p <= 0 || !selectedCode) return
    orderMutation.mutate({
      side,
      symbol: selectedCode,
      quantity: q,
      price: p,
      order_type: 'limit',
    })
  }

  return (
    <div className="p-4 space-y-4">
      <PageHeader
        icon="📈"
        title="모의투자 매매 (키움)"
        subtitle="키움증권 모의투자 인스턴스로 즉시 매매 — Bridge 미연결 환경에서도 동작"
        actions={
          <button
            onClick={() => setCreateOpen(true)}
            className="px-3 py-2 text-sm bg-blue-500 hover:bg-blue-600 text-white rounded"
          >
            + 새 인스턴스
          </button>
        }
      />

      <InstanceCreateModal
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        onCreated={(id) => {
          setInstanceId(id)
          qc.invalidateQueries({ queryKey: ['my-instances'] })
        }}
      />

      {flash && (
        <div
          className={`px-4 py-2 rounded-lg text-sm font-medium ${
            flash.ok ? 'bg-green-500/15 text-green-300 border border-green-500/30'
                     : 'bg-red-500/15 text-red-300 border border-red-500/30'
          }`}
        >
          {flash.ok ? '✓ ' : '✗ '} {flash.msg}
        </div>
      )}

      <Card>
        <div className="flex items-center gap-3 flex-wrap">
          <label className="text-sm text-gray-400">인스턴스</label>
          <select
            value={instanceId ?? ''}
            onChange={(e) => setInstanceId(Number(e.target.value))}
            className="bg-alpha-bg border border-alpha-border rounded px-3 py-2 text-sm text-white"
          >
            {mockInstances.length === 0 && <option value="">(모의투자 인스턴스 없음)</option>}
            {mockInstances.map(i => (
              <option key={i.id} value={i.id}>
                #{i.id} {i.name} [{i.broker_type}] {i.status}
              </option>
            ))}
          </select>
          {myInstance?.status !== 'running' && instanceId !== null && (
            <button
              onClick={() => startMutation.mutate()}
              className="px-3 py-2 text-sm bg-blue-500 hover:bg-blue-600 text-white rounded"
            >
              가동
            </button>
          )}
          {instanceId !== null && (
            <>
              <button
                onClick={() => {
                  if (window.confirm('모의투자 잔고/보유종목/체결내역을 초기화합니다. 계속하시겠습니까?')) {
                    resetMutation.mutate()
                  }
                }}
                disabled={resetMutation.isPending}
                className="ml-auto px-3 py-2 text-sm bg-alpha-bg border border-yellow-500/40 text-yellow-300 hover:bg-yellow-500/10 rounded disabled:opacity-50"
              >
                ♻️ 리셋
              </button>
              <button
                onClick={() => {
                  const inst = mockInstances.find(i => i.id === instanceId)
                  if (window.confirm(`인스턴스 "${inst?.name || `#${instanceId}`}" 를 삭제합니다. 매매 내역도 함께 사라집니다. 계속?`)) {
                    deleteMutation.mutate()
                  }
                }}
                disabled={deleteMutation.isPending}
                className="px-3 py-2 text-sm bg-alpha-bg border border-red-500/40 text-red-300 hover:bg-red-500/10 rounded disabled:opacity-50"
              >
                🗑 삭제
              </button>
            </>
          )}
        </div>
      </Card>

      {dashboard && myInstance && (
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <Kpi label="총자산" value={`${Math.round(myInstance.asset).toLocaleString()}원`} color="info" />
          <Kpi
            label="손익"
            value={`${myInstance.pnl >= 0 ? '+' : ''}${Math.round(myInstance.pnl).toLocaleString()}원`}
            color={myInstance.pnl >= 0 ? 'profit' : 'loss'}
            sub={`${myInstance.pnl_rate.toFixed(2)}%`}
          />
          <Kpi label="상태" value={myInstance.status} color={myInstance.status === 'running' ? 'profit' : 'warn'} />
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <Card title="빠른 매매 — 종목 선택">
          <div className="grid grid-cols-3 gap-2 mb-3">
            {QUICK_STOCKS.map(s => (
              <button
                key={s.code}
                onClick={() => {
                  setSelectedCode(s.code)
                  setPrice(quotes[s.code] ? String(Math.round(quotes[s.code])) : '')
                }}
                className={`p-2 rounded text-xs text-left border transition ${
                  selectedCode === s.code
                    ? 'bg-blue-500/20 border-blue-500 text-white'
                    : 'bg-alpha-bg border-alpha-border text-gray-300 hover:border-blue-500/50'
                }`}
              >
                <div className="font-medium">{s.name}</div>
                <div className="text-gray-500">
                  {s.code} · {quotes[s.code] ? `${Math.round(quotes[s.code]).toLocaleString()}원` : '시세 없음'}
                </div>
              </button>
            ))}
          </div>

          <div className="mb-4">
            <label className="text-xs text-gray-500 block mb-1">또는 직접 입력 (6자리 종목코드)</label>
            <input
              value={selectedCode}
              onChange={e => setSelectedCode(e.target.value.trim().toUpperCase())}
              placeholder="예: 005380 (현대차)"
              className="w-full bg-alpha-bg border border-alpha-border rounded px-3 py-2 text-sm text-white font-mono"
            />
          </div>

          <div className="flex gap-1 mb-3 bg-alpha-border/40 rounded p-0.5">
            <button
              onClick={() => setSide('buy')}
              className={`flex-1 py-1.5 text-sm rounded font-medium ${
                side === 'buy' ? 'bg-red-500 text-white' : 'text-gray-400'
              }`}
            >
              매수
            </button>
            <button
              onClick={() => setSide('sell')}
              className={`flex-1 py-1.5 text-sm rounded font-medium ${
                side === 'sell' ? 'bg-blue-500 text-white' : 'text-gray-400'
              }`}
            >
              매도
            </button>
          </div>

          <div className="space-y-2 mb-3">
            <div>
              <label className="text-xs text-gray-500">가격 (원)</label>
              <input
                type="number"
                value={price}
                onChange={e => setPrice(e.target.value)}
                className="w-full bg-alpha-bg border border-alpha-border rounded px-3 py-2 text-sm text-white"
              />
            </div>
            <div>
              <label className="text-xs text-gray-500">수량 (주)</label>
              <input
                type="number"
                value={qty}
                onChange={e => setQty(e.target.value)}
                className="w-full bg-alpha-bg border border-alpha-border rounded px-3 py-2 text-sm text-white"
              />
            </div>
            <div className="flex justify-between text-xs text-gray-400 pt-1">
              <span>주문금액</span>
              <span className="text-white font-medium">
                {(Number(price) * Number(qty) || 0).toLocaleString()}원
              </span>
            </div>
          </div>

          <button
            onClick={submit}
            disabled={orderMutation.isPending || !instanceId}
            className={`w-full py-2.5 rounded text-sm font-medium text-white ${
              side === 'buy' ? 'bg-red-500 hover:bg-red-600' : 'bg-blue-500 hover:bg-blue-600'
            } disabled:opacity-50`}
          >
            {orderMutation.isPending ? '주문 중...' : `${side === 'buy' ? '매수' : '매도'} 주문 실행`}
          </button>
        </Card>

        <Card title={`보유 종목 (${holdings?.length ?? 0})`}>
          <div className="overflow-auto max-h-[420px]">
            {!holdings || holdings.length === 0 ? (
              <div className="text-center text-gray-500 py-8 text-sm">보유 종목 없음</div>
            ) : (
              <table className="w-full text-xs">
                <thead className="text-gray-500 border-b border-alpha-border">
                  <tr>
                    <th className="text-left py-2">종목</th>
                    <th className="text-right">수량</th>
                    <th className="text-right">평단</th>
                    <th className="text-right">현재가</th>
                    <th className="text-right">손익</th>
                  </tr>
                </thead>
                <tbody>
                  {holdings.map((h, idx) => (
                    <tr key={`${h.stock_code}-${idx}`} className="border-b border-alpha-border/40">
                      <td className="py-2 text-white">
                        <div className="font-medium">{h.stock_name}</div>
                        <div className="text-gray-500 text-[10px]">{h.stock_code}</div>
                      </td>
                      <td className="text-right text-white">{h.quantity}</td>
                      <td className="text-right text-gray-300">{Math.round(h.avg_price).toLocaleString()}</td>
                      <td className="text-right text-gray-300">{Math.round(h.current_price).toLocaleString()}</td>
                      <td className={`text-right font-medium ${h.profit >= 0 ? 'text-red-400' : 'text-blue-400'}`}>
                        {h.profit >= 0 ? '+' : ''}{Math.round(h.profit).toLocaleString()}
                        <div className="text-[10px]">{h.profit_rate.toFixed(2)}%</div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        </Card>
      </div>

      <Card title="📈 자산 추이 (매매 시점별)">
        <AssetTrendChart snapshots={snapData?.snapshots || []} />
      </Card>

      <Card
        title={`체결 내역 (${executed?.length ?? 0})`}
        action={
          executed && executed.length > 0 ? (
            <button
              onClick={() => {
                const rows = [
                  ['주문번호', '구분', '종목코드', '종목명', '수량', '체결가', '금액', '상태'],
                  ...executed.map(o => [
                    o.order_number,
                    o.order_type,
                    o.stock_code,
                    o.stock_name,
                    String(o.executed_quantity),
                    String(o.executed_price ?? ''),
                    String(Math.round((o.executed_price || 0) * o.executed_quantity)),
                    o.status,
                  ]),
                ]
                const csv = '﻿' + rows.map(r => r.map(c => `"${String(c).replace(/"/g, '""')}"`).join(',')).join('\n')
                const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' })
                const url = URL.createObjectURL(blob)
                const a = document.createElement('a')
                a.href = url
                a.download = `mock-trades-${instanceId}-${new Date().toISOString().slice(0, 10)}.csv`
                a.click()
                URL.revokeObjectURL(url)
              }}
              className="text-xs px-2.5 py-1 bg-alpha-bg border border-alpha-border rounded hover:border-blue-500/50 text-gray-300"
            >
              ⬇ CSV
            </button>
          ) : undefined
        }
      >
        <div className="overflow-auto max-h-[300px]">
          {!executed || executed.length === 0 ? (
            <div className="text-center text-gray-500 py-8 text-sm">체결 내역 없음</div>
          ) : (
            <table className="w-full text-xs">
              <thead className="text-gray-500 border-b border-alpha-border sticky top-0 bg-alpha-surface">
                <tr>
                  <th className="text-left py-2">구분</th>
                  <th className="text-left">종목</th>
                  <th className="text-right">수량</th>
                  <th className="text-right">체결가</th>
                  <th className="text-right">금액</th>
                  <th className="text-right">상태</th>
                </tr>
              </thead>
              <tbody>
                {executed.map((o, idx) => (
                  <tr key={`${o.order_number}-${idx}`} className="border-b border-alpha-border/40">
                    <td className={`py-2 font-medium ${o.order_type === '매수' ? 'text-red-400' : 'text-blue-400'}`}>
                      {o.order_type}
                    </td>
                    <td>
                      <span className="text-white">{o.stock_name}</span>
                      <span className="text-gray-500 ml-1 text-[10px]">{o.stock_code}</span>
                    </td>
                    <td className="text-right text-white">{o.executed_quantity}</td>
                    <td className="text-right text-gray-300">{Math.round(o.executed_price || 0).toLocaleString()}</td>
                    <td className="text-right text-gray-300">
                      {Math.round((o.executed_price || 0) * o.executed_quantity).toLocaleString()}
                    </td>
                    <td className="text-right text-green-400">{o.status}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      </Card>
    </div>
  )
}
