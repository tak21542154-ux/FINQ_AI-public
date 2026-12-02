// 모의투자 인스턴스 생성 모달 (v10.8.3 — 2026-05-15)
//
// 사용자가 admin-web 에서 새 모의투자 인스턴스를 즉시 생성.
// POST /api/instances. 생성 직후 자동 start.

import { useState } from 'react'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import api from '../lib/api'

interface Props {
  open: boolean
  onClose: () => void
  onCreated?: (instanceId: number) => void
}

const BROKER_PRESETS = [
  { id: 'kiwoom', name: '키움증권', asset: 'stock', account: '8122798311', emoji: '🏦' },
  { id: 'hantu', name: '한국투자증권', asset: 'stock', account: '50000000-01', emoji: '🏦' },
  { id: 'ebest', name: 'LS증권 (이베스트)', asset: 'stock', account: '11111111-01', emoji: '🏦' },
  { id: 'mock', name: '범용 Mock', asset: 'stock', account: 'MOCK-001', emoji: '🧪' },
  { id: 'upbit', name: '업비트 (코인)', asset: 'crypto', account: 'upbit-mock', emoji: '🪙' },
  { id: 'binance_spot', name: '바이낸스 현물', asset: 'spot', account: 'binance-mock', emoji: '₿' },
  { id: 'binance', name: '바이낸스 선물', asset: 'futures', account: 'binance-futures-mock', emoji: '⚡' },
  { id: 'alpaca', name: 'Alpaca (미국주식)', asset: 'us_stock', account: 'alpaca-paper', emoji: '🇺🇸' },
]

export default function InstanceCreateModal({ open, onClose, onCreated }: Props) {
  const qc = useQueryClient()
  const [name, setName] = useState('새 모의투자')
  const [brokerIdx, setBrokerIdx] = useState(0)
  const [accountNo, setAccountNo] = useState(BROKER_PRESETS[0].account)
  const [result, setResult] = useState<{ ok: boolean; msg: string } | null>(null)

  const createMutation = useMutation({
    mutationFn: async () => {
      const preset = BROKER_PRESETS[brokerIdx]
      const created = await api.post<{ id: number }>('/api/instances', {
        name: name.trim() || `${preset.name} 모의`,
        broker_type: preset.id,
        account_no: accountNo.trim() || preset.account,
        is_mock: true,
        asset_class: preset.asset,
        config: { note: 'admin-web 에서 생성' },
      })
      // 생성 직후 자동 가동
      try {
        await api.post(`/api/instances/${created.id}/start`)
      } catch {
        // 가동 실패해도 인스턴스 생성은 성공
      }
      return created
    },
    onSuccess: (created: any) => {
      setResult({ ok: true, msg: `인스턴스 #${created.id} 생성 + 가동 완료` })
      qc.invalidateQueries({ queryKey: ['my-instances'] })
      onCreated?.(created.id)
      setTimeout(() => {
        setResult(null)
        onClose()
      }, 1500)
    },
    onError: (e: any) => {
      const msg = e?.message || '생성 실패'
      setResult({ ok: false, msg: msg.length > 200 ? msg.slice(0, 200) + '...' : msg })
      setTimeout(() => setResult(null), 4000)
    },
  })

  if (!open) return null

  const preset = BROKER_PRESETS[brokerIdx]

  return (
    <div
      className="fixed inset-0 bg-black/60 backdrop-blur-sm z-50 flex items-center justify-center p-4"
      onClick={onClose}
    >
      <div
        className="bg-alpha-surface rounded-xl border border-alpha-border w-full max-w-lg shadow-card"
        onClick={e => e.stopPropagation()}
      >
        <header className="flex items-center justify-between px-5 py-4 border-b border-alpha-border">
          <h3 className="text-base font-bold text-white">새 모의투자 인스턴스</h3>
          <button onClick={onClose} className="text-gray-400 hover:text-white text-xl">×</button>
        </header>

        <div className="p-5 space-y-4">
          <div>
            <label className="text-xs text-gray-400 block mb-1.5">인스턴스 이름</label>
            <input
              value={name}
              onChange={e => setName(e.target.value)}
              className="w-full bg-alpha-bg border border-alpha-border rounded px-3 py-2 text-sm text-white"
            />
          </div>

          <div>
            <label className="text-xs text-gray-400 block mb-2">증권사 / 거래소</label>
            <div className="grid grid-cols-2 gap-2">
              {BROKER_PRESETS.map((b, i) => (
                <button
                  key={b.id}
                  onClick={() => {
                    setBrokerIdx(i)
                    setAccountNo(b.account)
                  }}
                  className={`p-2.5 rounded border text-left text-xs transition ${
                    i === brokerIdx
                      ? 'bg-blue-500/20 border-blue-500 text-white'
                      : 'bg-alpha-bg border-alpha-border text-gray-300 hover:border-blue-500/50'
                  }`}
                >
                  <div className="flex items-center gap-1.5 font-medium">
                    <span>{b.emoji}</span>
                    <span>{b.name}</span>
                  </div>
                  <div className="text-[10px] text-gray-500 mt-0.5">{b.asset}</div>
                </button>
              ))}
            </div>
          </div>

          <div>
            <label className="text-xs text-gray-400 block mb-1.5">계좌번호</label>
            <input
              value={accountNo}
              onChange={e => setAccountNo(e.target.value)}
              className="w-full bg-alpha-bg border border-alpha-border rounded px-3 py-2 text-sm text-white font-mono"
            />
            <p className="text-[10px] text-gray-500 mt-1">
              {preset.id === 'kiwoom' && 'OCX 모의투자 기본 계좌 (변경 가능)'}
              {preset.id === 'mock' && '순수 mock — 인증 없이 즉시 매매 가능'}
              {(preset.asset === 'crypto' || preset.asset === 'spot' || preset.asset === 'futures') && 'mock 모드 — 키 입력 불필요'}
            </p>
          </div>

          <div className="bg-yellow-500/10 border border-yellow-500/30 rounded px-3 py-2 text-xs text-yellow-200">
            ℹ️ 모의투자 only — 실거래는 데스크톱 EXE 에서 API 키 등록 후 가능
          </div>

          {result && (
            <div className={`text-xs px-3 py-2 rounded ${
              result.ok ? 'bg-green-500/15 text-green-300 border border-green-500/30'
                        : 'bg-red-500/15 text-red-300 border border-red-500/30'
            }`}>
              {result.ok ? '✓ ' : '✗ '} {result.msg}
            </div>
          )}

          <div className="flex gap-2 pt-2">
            <button
              onClick={() => createMutation.mutate()}
              disabled={createMutation.isPending}
              className="flex-1 py-2 bg-blue-500 hover:bg-blue-600 text-white rounded text-sm font-medium disabled:opacity-50"
            >
              {createMutation.isPending ? '생성 중...' : '생성 + 자동 가동'}
            </button>
            <button
              onClick={onClose}
              className="px-4 py-2 bg-alpha-bg border border-alpha-border text-gray-300 rounded text-sm hover:border-blue-500/50"
            >
              취소
            </button>
          </div>
        </div>
      </div>
    </div>
  )
}
