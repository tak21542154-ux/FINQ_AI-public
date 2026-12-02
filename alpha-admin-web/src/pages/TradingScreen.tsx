/**
 * TradingScreen — 트레이딩 화면 (전면 재개발)
 * Bridge 실데이터 연동: REST(5000) + WS(5001)
 * Mock 데이터 없음 — bridge 미연결 시 "연결 필요" 표시
 */
import { useState } from 'react'
import { useLiveData } from '../hooks/useLiveData'
import StockSearch from '../components/trading/StockSearch'
import CandleChart from '../components/trading/CandleChart'
import OrderBook from '../components/trading/OrderBook'
import OrderPanel from '../components/trading/OrderPanel'

export default function TradingScreen() {
  const {
    currentCode, quote, orderbook, balance,
    executions, connected, restStatus, wsStatus,
    switchStock, placeOrder, cancelOrder, fetchBalance,
  } = useLiveData()

  // 호가 클릭 → 주문 패널 가격 자동입력
  const [selectedPrice, setSelectedPrice] = useState<number | null>(null)

  return (
    <div className="p-4 space-y-4">
      {/* ── Header: 종목 검색 + 연결 상태 ── */}
      <div className="flex items-center justify-between gap-4">
        <div className="flex-1">
          <StockSearch currentCode={currentCode} onSwitch={switchStock} />
        </div>

        {/* Connection status */}
        <div className="flex items-center gap-3 text-xs shrink-0">
          <div className="flex items-center gap-1.5">
            <span className={`w-2 h-2 rounded-full ${
              restStatus === 'connected' ? 'bg-green-400' : 'bg-red-500'
            }`} />
            <span className="text-gray-500">REST</span>
          </div>
          <div className="flex items-center gap-1.5">
            <span className={`w-2 h-2 rounded-full ${
              wsStatus === 'connected' ? 'bg-green-400' :
              wsStatus === 'connecting' ? 'bg-yellow-400 animate-pulse' : 'bg-red-500'
            }`} />
            <span className="text-gray-500">WS</span>
          </div>
        </div>
      </div>

      {/* ── Quote summary bar ── */}
      {quote && (
        <div className="bg-alpha-surface rounded-xl border border-alpha-border p-4 flex items-center gap-6 flex-wrap">
          <div>
            <div className="text-2xl font-bold text-white">
              {quote.price?.toLocaleString()}
              <span className="text-sm text-gray-500 ml-1">원</span>
            </div>
          </div>
          {quote.change !== undefined && (
            <div className={`text-sm font-bold ${(quote.change || 0) >= 0 ? 'text-red-400' : 'text-blue-400'}`}>
              {(quote.change || 0) >= 0 ? '▲' : '▼'} {Math.abs(quote.change || 0).toLocaleString()}
              {quote.changeRate !== undefined && (
                <span className="ml-1">
                  ({(quote.changeRate || 0) >= 0 ? '+' : ''}{quote.changeRate?.toFixed(2)}%)
                </span>
              )}
            </div>
          )}
          <div className="flex gap-4 text-xs text-gray-500">
            {quote.high != null && <span>고가 <b className="text-red-400">{quote.high.toLocaleString()}</b></span>}
            {quote.low != null && <span>저가 <b className="text-blue-400">{quote.low.toLocaleString()}</b></span>}
            {quote.open != null && <span>시가 {quote.open.toLocaleString()}</span>}
            {quote.volume != null && <span>거래량 {quote.volume.toLocaleString()}</span>}
          </div>
        </div>
      )}

      {/* ── Not connected warning ── */}
      {!connected && (
        <div className="bg-yellow-500/10 border border-yellow-500/30 rounded-xl p-4 flex items-center gap-3">
          <span className="text-2xl">⚠️</span>
          <div>
            <div className="text-sm font-bold text-yellow-400">Bridge 연결 안 됨</div>
            <div className="text-xs text-yellow-500/80">
              키움 OCX 브리지(REST/WS) 연결을 확인하세요.
              브리지가 실행 중이어야 실데이터가 표시됩니다.
            </div>
          </div>
        </div>
      )}

      {/* ── Main 3-column layout ── */}
      <div className="grid grid-cols-12 gap-4" style={{ minHeight: '500px' }}>
        {/* Left: Chart */}
        <div className="col-span-12 lg:col-span-7">
          <CandleChart quote={quote} connected={connected} />

          {/* Execution log */}
          {executions.length > 0 && (
            <div className="mt-4 bg-alpha-surface rounded-xl border border-alpha-border p-3">
              <div className="text-sm font-medium text-gray-400 mb-2">⚡ 체결 내역</div>
              <div className="space-y-1 max-h-40 overflow-auto">
                {executions.slice(0, 10).map((ex, i) => (
                  <div key={i} className="flex items-center justify-between text-xs bg-alpha-bg/50 rounded px-2 py-1.5">
                    <div className="flex items-center gap-2">
                      <span className={ex.side === 'buy' ? 'text-red-400' : 'text-blue-400'}>
                        {ex.side === 'buy' ? '매수' : '매도'}
                      </span>
                      <span className="text-gray-400">{ex.name || ex.code}</span>
                    </div>
                    <div className="flex items-center gap-3">
                      <span className="text-white">{ex.price.toLocaleString()}원</span>
                      <span className="text-gray-500">{ex.qty}주</span>
                      <span className="text-gray-600">{ex.time}</span>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>

        {/* Middle: OrderBook */}
        <div className="col-span-6 lg:col-span-2">
          <OrderBook
            orderbook={orderbook}
            connected={connected}
            currentPrice={quote?.price}
            onPriceClick={setSelectedPrice}
          />
        </div>

        {/* Right: Order Panel */}
        <div className="col-span-6 lg:col-span-3">
          <OrderPanel
            currentCode={currentCode}
            currentPrice={quote?.price || null}
            selectedPrice={selectedPrice}
            balance={balance}
            connected={connected}
            onOrder={placeOrder}
            onRefreshBalance={fetchBalance}
          />
        </div>
      </div>
    </div>
  )
}
