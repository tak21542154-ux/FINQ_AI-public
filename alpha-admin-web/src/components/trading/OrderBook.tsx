/**
 * OrderBook — /orderbook 실데이터 10단계 호가
 * 호가 클릭 → 주문가 자동 입력 (onPriceClick)
 */
import type { OrderBookData } from '../../hooks/useLiveData'

interface Props {
  orderbook: OrderBookData | null
  connected: boolean
  currentPrice?: number
  onPriceClick: (price: number) => void
}

export default function OrderBook({ orderbook, connected, currentPrice, onPriceClick }: Props) {
  if (!connected) {
    return (
      <div className="bg-alpha-surface rounded-xl border border-alpha-border p-4 h-full flex items-center justify-center">
        <div className="text-center text-gray-500">
          <div className="text-2xl mb-1">📡</div>
          <div className="text-sm">Bridge 연결 필요</div>
        </div>
      </div>
    )
  }

  if (!orderbook) {
    return (
      <div className="bg-alpha-surface rounded-xl border border-alpha-border p-4 h-full flex items-center justify-center">
        <div className="text-center text-gray-500">
          <div className="text-2xl mb-1">⏳</div>
          <div className="text-sm">호가 데이터 대기 중...</div>
        </div>
      </div>
    )
  }

  const asks = (orderbook.asks || []).slice(0, 10)
  const bids = (orderbook.bids || []).slice(0, 10)

  // Max quantity for bar width calculation
  const allQty = [...asks.map(a => a.quantity), ...bids.map(b => b.quantity)]
  const maxQty = Math.max(...allQty, 1)

  return (
    <div className="bg-alpha-surface rounded-xl border border-alpha-border p-3 h-full flex flex-col">
      <div className="text-sm font-medium text-gray-400 mb-2">📋 호가창</div>

      {/* Header */}
      <div className="flex text-xs text-gray-500 mb-1 px-1">
        <span className="flex-1">잔량</span>
        <span className="w-24 text-center">매도호가</span>
      </div>

      {/* Asks (매도) — reversed so lowest ask is at bottom */}
      <div className="flex-1 flex flex-col justify-end">
        {[...asks].reverse().map((ask, i) => {
          const pct = (ask.quantity / maxQty) * 100
          return (
            <button
              key={`ask-${i}`}
              onClick={() => onPriceClick(ask.price)}
              className="flex items-center text-xs py-1 px-1 hover:bg-blue-500/10 rounded transition-colors relative group"
            >
              {/* Quantity bar */}
              <div className="absolute inset-y-0 left-0 bg-blue-500/10 rounded"
                style={{ width: `${pct}%` }} />
              <span className="flex-1 text-gray-400 relative z-10">
                {ask.quantity.toLocaleString()}
              </span>
              <span className="w-24 text-right text-blue-400 font-medium relative z-10 group-hover:underline">
                {ask.price.toLocaleString()}
              </span>
            </button>
          )
        })}
      </div>

      {/* Current price divider */}
      <div className="border-y border-alpha-border py-1.5 my-1 flex items-center justify-center gap-2">
        {currentPrice ? (
          <>
            <span className="text-lg font-bold text-white">{currentPrice.toLocaleString()}</span>
            <span className="text-xs text-gray-500">현재가</span>
          </>
        ) : (
          <span className="text-sm text-gray-500">—</span>
        )}
      </div>

      {/* Header for bids */}
      <div className="flex text-xs text-gray-500 mb-1 px-1">
        <span className="w-24">매수호가</span>
        <span className="flex-1 text-right">잔량</span>
      </div>

      {/* Bids (매수) */}
      <div className="flex-1 flex flex-col">
        {bids.map((bid, i) => {
          const pct = (bid.quantity / maxQty) * 100
          return (
            <button
              key={`bid-${i}`}
              onClick={() => onPriceClick(bid.price)}
              className="flex items-center text-xs py-1 px-1 hover:bg-red-500/10 rounded transition-colors relative group"
            >
              {/* Quantity bar */}
              <div className="absolute inset-y-0 right-0 bg-red-500/10 rounded"
                style={{ width: `${pct}%` }} />
              <span className="w-24 text-left text-red-400 font-medium relative z-10 group-hover:underline">
                {bid.price.toLocaleString()}
              </span>
              <span className="flex-1 text-right text-gray-400 relative z-10">
                {bid.quantity.toLocaleString()}
              </span>
            </button>
          )
        })}
      </div>
    </div>
  )
}
