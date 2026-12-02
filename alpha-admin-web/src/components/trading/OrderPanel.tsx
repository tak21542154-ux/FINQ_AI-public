/**
 * OrderPanel — 매수/매도 주문 + 잔고 표시
 * POST /order/buy, /order/sell
 * GET /balance
 */
import { useState, useEffect } from 'react'
import type { BalanceData } from '../../hooks/useLiveData'

interface Props {
  currentCode: string
  currentPrice: number | null
  selectedPrice: number | null  // 호가 클릭에서 전달
  balance: BalanceData | null
  connected: boolean
  onOrder: (side: 'buy' | 'sell', code: string, qty: number, price: number) => Promise<{ success: boolean; message?: string }>
  onRefreshBalance: () => void
}

export default function OrderPanel({
  currentCode, currentPrice, selectedPrice,
  balance, connected, onOrder, onRefreshBalance,
}: Props) {
  const [tab, setTab] = useState<'buy' | 'sell'>('buy')
  const [price, setPrice] = useState<string>('')
  const [qty, setQty] = useState<string>('')
  const [loading, setLoading] = useState(false)
  const [result, setResult] = useState<{ ok: boolean; msg: string } | null>(null)

  // 호가 클릭 → 주문가 자동 입력
  useEffect(() => {
    if (selectedPrice !== null && selectedPrice > 0) {
      setPrice(String(selectedPrice))
    }
  }, [selectedPrice])

  const totalAmount = (Number(price) || 0) * (Number(qty) || 0)

  const handleOrder = async () => {
    const p = Number(price)
    const q = Number(qty)
    if (!p || !q || !currentCode) return

    setLoading(true)
    setResult(null)
    try {
      const res = await onOrder(tab, currentCode, q, p)
      setResult({ ok: res.success, msg: res.message || (res.success ? '주문 완료' : '주문 실패') })
      if (res.success) {
        setQty('')
        onRefreshBalance()
      }
    } catch (e: any) {
      setResult({ ok: false, msg: e.message || '오류 발생' })
    } finally {
      setLoading(false)
      setTimeout(() => setResult(null), 3000)
    }
  }

  if (!connected) {
    return (
      <div className="bg-alpha-surface rounded-xl border border-alpha-border p-4 flex items-center justify-center h-full">
        <div className="text-center text-gray-500">
          <div className="text-2xl mb-1">📡</div>
          <div className="text-sm">Bridge 연결 필요</div>
        </div>
      </div>
    )
  }

  return (
    <div className="bg-alpha-surface rounded-xl border border-alpha-border p-4 flex flex-col gap-3">
      {/* Buy / Sell tabs */}
      <div className="flex gap-1 bg-alpha-border/50 rounded-lg p-0.5">
        <button
          onClick={() => setTab('buy')}
          className={`flex-1 py-2 rounded-md text-sm font-bold transition-colors ${
            tab === 'buy' ? 'bg-red-500 text-white' : 'text-gray-400 hover:text-white'
          }`}
        >
          매수
        </button>
        <button
          onClick={() => setTab('sell')}
          className={`flex-1 py-2 rounded-md text-sm font-bold transition-colors ${
            tab === 'sell' ? 'bg-blue-500 text-white' : 'text-gray-400 hover:text-white'
          }`}
        >
          매도
        </button>
      </div>

      {/* Price input */}
      <div>
        <label className="text-xs text-gray-500 mb-1 block">주문가격</label>
        <div className="flex gap-1">
          <input
            type="number"
            value={price}
            onChange={e => setPrice(e.target.value)}
            placeholder="가격 입력"
            className="flex-1 bg-alpha-bg border border-alpha-border rounded-lg px-3 py-2 text-sm text-white placeholder-gray-600 focus:border-alpha-red focus:outline-none"
          />
          {currentPrice && (
            <button
              onClick={() => setPrice(String(currentPrice))}
              className="px-2 text-xs bg-alpha-border rounded-lg text-gray-400 hover:text-white"
              title="현재가"
            >
              현재가
            </button>
          )}
        </div>
      </div>

      {/* Quantity input */}
      <div>
        <label className="text-xs text-gray-500 mb-1 block">수량</label>
        <input
          type="number"
          value={qty}
          onChange={e => setQty(e.target.value)}
          placeholder="수량 입력"
          className="w-full bg-alpha-bg border border-alpha-border rounded-lg px-3 py-2 text-sm text-white placeholder-gray-600 focus:border-alpha-red focus:outline-none"
        />
        {/* Quick qty buttons */}
        <div className="flex gap-1 mt-1">
          {[1, 5, 10, 50, 100].map(n => (
            <button key={n} onClick={() => setQty(String(n))}
              className="flex-1 py-1 text-xs bg-alpha-border/50 rounded text-gray-400 hover:text-white hover:bg-alpha-border">
              {n}
            </button>
          ))}
        </div>
      </div>

      {/* Total */}
      <div className="flex justify-between text-sm border-t border-alpha-border pt-2">
        <span className="text-gray-500">주문총액</span>
        <span className="font-bold text-white">
          {totalAmount > 0 ? `${totalAmount.toLocaleString()}원` : '—'}
        </span>
      </div>

      {/* Order button */}
      <button
        onClick={handleOrder}
        disabled={loading || !price || !qty || !currentCode}
        className={`w-full py-3 rounded-lg font-bold text-sm transition-colors disabled:opacity-40 disabled:cursor-not-allowed ${
          tab === 'buy'
            ? 'bg-red-500 hover:bg-red-600 text-white'
            : 'bg-blue-500 hover:bg-blue-600 text-white'
        }`}
      >
        {loading ? '주문 중...' : tab === 'buy' ? `매수 주문` : `매도 주문`}
      </button>

      {/* Result message */}
      {result && (
        <div className={`text-xs text-center py-1 rounded ${
          result.ok ? 'bg-green-500/20 text-green-400' : 'bg-red-500/20 text-red-400'
        }`}>
          {result.msg}
        </div>
      )}

      {/* Balance section */}
      <div className="border-t border-alpha-border pt-3 mt-1">
        <div className="flex items-center justify-between mb-2">
          <span className="text-sm font-medium text-gray-400">💰 잔고</span>
          <button onClick={onRefreshBalance}
            className="text-xs text-gray-500 hover:text-white">
            🔄 새로고침
          </button>
        </div>

        {balance ? (
          <div className="space-y-2">
            <div className="flex justify-between text-xs">
              <span className="text-gray-500">예수금</span>
              <span className="text-white">{(balance.cash || 0).toLocaleString()}원</span>
            </div>
            <div className="flex justify-between text-xs">
              <span className="text-gray-500">총자산</span>
              <span className="text-white font-bold">{(balance.totalAsset || 0).toLocaleString()}원</span>
            </div>

            {balance.items && balance.items.length > 0 && (
              <div className="mt-2 space-y-1">
                <div className="text-xs text-gray-500">보유종목</div>
                {balance.items.map((item, i) => (
                  <div key={i} className="flex items-center justify-between text-xs bg-alpha-bg/50 rounded px-2 py-1.5">
                    <div>
                      <span className="text-white">{item.name}</span>
                      <span className="text-gray-600 ml-1">{item.qty}주</span>
                    </div>
                    <span className={item.profitRate >= 0 ? 'text-red-400' : 'text-blue-400'}>
                      {item.profitRate >= 0 ? '+' : ''}{item.profitRate.toFixed(2)}%
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        ) : (
          <div className="text-xs text-gray-600 text-center py-2">잔고 로딩 중...</div>
        )}
      </div>
    </div>
  )
}
