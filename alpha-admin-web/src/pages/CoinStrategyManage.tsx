/**
 * CoinStrategyManage.tsx — 코인 시스템 트레이딩 전략 관리 페이지
 * StrategyConfigModal 코인 탭 + 전략 목록 + 실시간 호가 + API KEY 관리
 */
import { useState, useMemo } from 'react'
import {
  useCoinStrategies, useCreateCoinStrategy, useDeleteCoinStrategy,
  useStartCoinStrategy, useStopCoinStrategy, useUpdateCoinStrategy,
  useCoinTickers,
  useExchangeKeys, useSaveExchangeKey, useDeleteExchangeKey,
  type CoinStrategy, type CoinTicker,
} from '../hooks/useCoinStrategies'
import { useCoinWebSocket, type CoinTickerWS, type CoinOrderbookWS } from '../hooks/useCoinWebSocket'
import { useCoinPortfolioSummary, useCoinHoldings, useCoinPerformance } from '../hooks/useCoinPortfolio'
import { LoadingSpinner, ErrorMessage } from '../components/QueryWrapper'

// ── 상수 ──────────────────────────────────────────────────

const STRATEGY_TYPES = [
  { value: 'grid', label: '📊 그리드 트레이딩', desc: '횡보장 — 가격 범위 분할 매수/매도' },
  { value: 'dca', label: '💰 DCA (적립식)', desc: '장기 — 매일/매주 정해진 금액 자동매수' },
  { value: 'volatility_breakout', label: '🔥 변동성 돌파', desc: '추세 — 래리 윌리엄스 전략' },
  { value: 'momentum_coin', label: '📈 모멘텀 (RSI+MACD)', desc: '기술적 — 과매수/과매도 시그널' },
]

const EXCHANGES = [
  { value: 'upbit', label: '🟧 업비트' },
  { value: 'bithumb', label: '🟦 빗썸' },
]

const COINS = [
  'BTC', 'ETH', 'XRP', 'SOL', 'DOGE', 'ADA', 'AVAX', 'DOT', 'MATIC', 'LINK',
  'TRX', 'ATOM', 'LTC', 'BCH', 'ETC',
]

// ── 메인 컴포넌트 ─────────────────────────────────────────

export default function CoinStrategyManage() {
  const { data: strategies, isLoading, isError } = useCoinStrategies()
  const { data: tickers } = useCoinTickers()
  const { data: keysData } = useExchangeKeys()
  const createMut = useCreateCoinStrategy()
  const deleteMut = useDeleteCoinStrategy()
  const startMut = useStartCoinStrategy()
  const stopMut = useStopCoinStrategy()
  const updateMut = useUpdateCoinStrategy()
  const saveKeyMut = useSaveExchangeKey()
  const deleteKeyMut = useDeleteExchangeKey()

  const { data: portfolio } = useCoinPortfolioSummary()
  const { data: holdingsData } = useCoinHoldings()
  const { data: performances } = useCoinPerformance()

  const [showModal, setShowModal] = useState(false)
  const [showKeyModal, setShowKeyModal] = useState(false)
  const [selectedStrategy, setSelectedStrategy] = useState<CoinStrategy | null>(null)

  // 실시간 WS — 주요 코인 자동 구독
  const { connected, tickers: wsTickers, orderbooks } = useCoinWebSocket([
    'KRW-BTC', 'KRW-ETH', 'KRW-XRP',
  ])

  const tickerMap = useMemo(() => {
    const map: Record<string, { price: number; change: number }> = {}
    // REST 시세 기본값
    if (Array.isArray(tickers)) {
      tickers.forEach(t => { map[t.symbol] = { price: t.price, change: t.change24h } })
    }
    // WS 실시간 덮어쓰기
    Object.values(wsTickers).forEach(t => {
      const sym = t.market.replace('KRW-', '')
      map[sym] = { price: t.price, change: t.change_rate * 100 }
    })
    return map
  }, [tickers, wsTickers])

  if (isLoading) return <LoadingSpinner />
  if (isError) return <ErrorMessage />

  const exchangeKeys = keysData?.keys || []

  return (
    <div>
      {/* 헤더 */}
      <div className="flex justify-between items-center mb-6">
        <div>
          <h2 className="text-2xl font-bold">🪙 코인 시스템 트레이딩</h2>
          <p className="text-sm text-gray-400 mt-1">
            업비트 · 빗썸 | 그리드 · DCA · 변동성돌파 · 모멘텀
            <span className={`ml-3 text-xs ${connected ? 'text-green-400' : 'text-red-400'}`}>
              {connected ? '● 실시간 연결됨' : '○ 연결 대기'}
            </span>
          </p>
        </div>
        <div className="flex gap-2">
          <button onClick={() => setShowKeyModal(true)}
            className="px-4 py-2 bg-alpha-border text-sm rounded-lg hover:bg-alpha-border/70">
            🔑 API KEY 관리
          </button>
          <button onClick={() => setShowModal(true)}
            className="px-4 py-2 bg-alpha-primary text-black text-sm font-bold rounded-lg hover:opacity-90">
            + 전략 추가
          </button>
        </div>
      </div>

      {/* 포트폴리오 KPI 카드 */}
      {portfolio && (
        <div className="grid grid-cols-2 md:grid-cols-4 gap-3 mb-6">
          <KpiCard icon="💰" label="총 수익" value={`${portfolio.total_pnl_krw >= 0 ? '+' : ''}${portfolio.total_pnl_krw.toLocaleString()}원`}
            color={portfolio.total_pnl_krw >= 0 ? 'text-red-400' : 'text-blue-400'} />
          <KpiCard icon="🎯" label="활성 전략" value={`${portfolio.active_strategies} / ${portfolio.total_strategies}`} />
          <KpiCard icon="📈" label="총 거래" value={`${portfolio.total_trades.toLocaleString()}회`} />
          <KpiCard icon="🏆" label="최고 전략" value={portfolio.best_strategy || '—'}
            sub={portfolio.best_strategy_pnl ? `+${portfolio.best_strategy_pnl.toLocaleString()}원` : ''} />
        </div>
      )}

      {/* 보유 코인 */}
      {holdingsData && (holdingsData.holdings.length > 0 || holdingsData.reason) && (
        <div className="bg-alpha-surface rounded-xl border border-alpha-border p-4 mb-6">
          <h3 className="text-sm font-bold mb-3">💎 보유 코인</h3>
          {/* ★§178★ 불러오지 못한 것을 '보유 없음' 으로 그리지 않는다 — 사유를 그대로 보여준다. */}
          {holdingsData.holdings.length === 0 ? (
            <p className="text-xs text-gray-400">{holdingsData.reason}</p>
          ) : (
          <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
            {holdingsData.holdings.map(h => (
              <div key={h.symbol} className="bg-alpha-bg rounded-lg p-3 border border-alpha-border">
                <div className="flex justify-between items-center">
                  <span className="font-mono font-bold text-sm">{h.symbol}</span>
                  <span className={`text-xs ${h.pnl_pct >= 0 ? 'text-red-400' : 'text-blue-400'}`}>
                    {h.pnl_pct >= 0 ? '+' : ''}{h.pnl_pct.toFixed(2)}%
                  </span>
                </div>
                <div className="text-xs text-gray-400 mt-1">{h.name}</div>
                <div className="text-sm font-mono mt-1">₩{h.eval_krw.toLocaleString()}</div>
                <div className="text-xs text-gray-500">{h.amount.toFixed(6)} {h.symbol} @ ₩{h.avg_price.toLocaleString()}</div>
              </div>
            ))}
          </div>
          )}
        </div>
      )}

      {/* 실시간 시세 요약 */}
      <div className="grid grid-cols-2 md:grid-cols-4 lg:grid-cols-6 gap-3 mb-6">
        {['BTC', 'ETH', 'XRP', 'SOL', 'DOGE', 'ADA'].map(sym => {
          const t = tickerMap[sym]
          return (
            <div key={sym} className="bg-alpha-surface rounded-xl border border-alpha-border p-3">
              <div className="text-xs text-gray-400">{sym}</div>
              <div className="text-lg font-bold mt-1">
                {t ? `₩${t.price.toLocaleString()}` : '—'}
              </div>
              {t && (
                <div className={`text-xs mt-1 ${t.change >= 0 ? 'text-red-400' : 'text-blue-400'}`}>
                  {t.change >= 0 ? '▲' : '▼'} {Math.abs(t.change).toFixed(2)}%
                </div>
              )}
            </div>
          )
        })}
      </div>

      {/* 등록된 API KEY */}
      {exchangeKeys.length > 0 && (
        <div className="mb-6 flex gap-2">
          {exchangeKeys.map((k: any) => (
            <span key={k.exchange} className="text-xs bg-green-900/40 text-green-300 px-3 py-1 rounded-full">
              ✅ {k.exchange} ({k.access_key_hint})
            </span>
          ))}
        </div>
      )}

      {/* 전략 목록 */}
      <div className="bg-alpha-surface rounded-xl border border-alpha-border overflow-hidden">
        <table className="w-full">
          <thead>
            <tr className="border-b border-alpha-border text-left text-xs text-gray-400">
              <th className="p-3">ID</th>
              <th className="p-3">전략명</th>
              <th className="p-3">유형</th>
              <th className="p-3">거래소</th>
              <th className="p-3">코인</th>
              <th className="p-3">현재가</th>
              <th className="p-3">PnL</th>
              <th className="p-3">거래수</th>
              <th className="p-3">상태</th>
              <th className="p-3 w-40">작업</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-alpha-border">
            {(!strategies || strategies.length === 0) ? (
              <tr>
                <td colSpan={10} className="p-8 text-center text-gray-500">
                  등록된 코인 전략이 없습니다. [+ 전략 추가] 를 눌러주세요.
                </td>
              </tr>
            ) : (
              strategies.map(s => {
                const t = tickerMap[s.symbol]
                const isRunning = s.status === 'running'
                return (
                  <tr key={s.id} className="hover:bg-alpha-border/30 text-sm">
                    <td className="p-3 text-gray-500">{s.id}</td>
                    <td className="p-3 font-medium">{s.name}</td>
                    <td className="p-3">
                      <span className="text-xs bg-alpha-border px-2 py-0.5 rounded">
                        {STRATEGY_TYPES.find(st => st.value === s.type)?.label || s.type}
                      </span>
                    </td>
                    <td className="p-3 text-xs">{s.exchange === 'upbit' ? '🟧 업비트' : '🟦 빗썸'}</td>
                    <td className="p-3 font-mono">{s.symbol}</td>
                    <td className="p-3 font-mono text-xs">
                      {t ? `₩${t.price.toLocaleString()}` : '—'}
                    </td>
                    <td className={`p-3 font-mono ${s.pnl >= 0 ? 'text-red-400' : 'text-blue-400'}`}>
                      {s.pnl >= 0 ? '+' : ''}{s.pnl.toLocaleString()}원
                    </td>
                    <td className="p-3 text-center">{s.trade_count}</td>
                    <td className="p-3">
                      <span className={`text-xs px-2 py-0.5 rounded-full ${
                        isRunning ? 'bg-green-900/50 text-green-300' :
                        s.status === 'error' ? 'bg-red-900/50 text-red-300' :
                        'bg-gray-700 text-gray-300'
                      }`}>
                        {isRunning ? '● 실행중' : s.status === 'error' ? '⚠ 오류' : '○ 대기'}
                      </span>
                    </td>
                    <td className="p-3 flex gap-1">
                      {isRunning ? (
                        <button onClick={() => stopMut.mutate(s.id)}
                          className="px-2 py-1 text-xs bg-red-600/80 rounded hover:bg-red-600">
                          ■ 중지
                        </button>
                      ) : (
                        <button onClick={() => startMut.mutate(s.id)}
                          className="px-2 py-1 text-xs bg-green-600/80 rounded hover:bg-green-600">
                          ▶ 시작
                        </button>
                      )}
                      <button onClick={() => { setSelectedStrategy(s); setShowModal(true) }}
                        className="px-2 py-1 text-xs bg-alpha-border rounded hover:bg-alpha-border/70">
                        ✏️
                      </button>
                      <button onClick={() => { if (confirm('삭제?')) deleteMut.mutate(s.id) }}
                        className="px-2 py-1 text-xs bg-red-900/50 text-red-300 rounded hover:bg-red-900/80">
                        🗑️
                      </button>
                    </td>
                  </tr>
                )
              })
            )}
          </tbody>
        </table>
      </div>

      {/* 실시간 호가 미리보기 (BTC) */}
      {orderbooks['KRW-BTC'] && (
        <div className="mt-6">
          <h3 className="text-lg font-bold mb-3">📊 BTC 실시간 호가</h3>
          <OrderbookPreview data={orderbooks['KRW-BTC']} />
        </div>
      )}

      {/* 전략 생성/수정 모달 */}
      {showModal && (
        <StrategyConfigModal
          strategy={selectedStrategy}
          onClose={() => { setShowModal(false); setSelectedStrategy(null) }}
          onSave={(data) => {
            if (selectedStrategy) {
              // 수정: ID와 name, settings만 전송
              updateMut.mutate({
                id: selectedStrategy.id,
                name: data.name,
                settings: data.settings
              }, { onSuccess: () => { setShowModal(false); setSelectedStrategy(null) } })
            } else {
              createMut.mutate(data, { onSuccess: () => { setShowModal(false); setSelectedStrategy(null) } })
            }
          }}
        />
      )}

      {/* API KEY 모달 */}
      {showKeyModal && (
        <ExchangeKeyModal
          keys={exchangeKeys}
          onClose={() => setShowKeyModal(false)}
          onSave={(data) => saveKeyMut.mutate(data, { onSuccess: () => {} })}
          onDelete={(ex) => deleteKeyMut.mutate(ex)}
        />
      )}
    </div>
  )
}


// ── 전략 설정 모달 (StrategyConfigModal — 코인 탭) ────────

interface StrategyConfigModalProps {
  strategy: CoinStrategy | null
  onClose: () => void
  onSave: (data: any) => void
}

function StrategyConfigModal({ strategy, onClose, onSave }: StrategyConfigModalProps) {
  const isEdit = !!strategy
  const [tab, setTab] = useState<'basic' | 'params' | 'risk'>('basic')
  const [name, setName] = useState(strategy?.name || '')
  const [strategyType, setStrategyType] = useState(strategy?.type || 'grid')
  const [exchange, setExchange] = useState(strategy?.exchange || 'upbit')
  const [coin, setCoin] = useState(strategy?.symbol || 'BTC')

  // 전략별 파라미터
  const [gridCount, setGridCount] = useState(strategy?.config.grid_count || 10)
  const [gridInterval, setGridInterval] = useState(strategy?.config.grid_interval_pct || 1.0)
  const [gridAmount, setGridAmount] = useState(strategy?.config.grid_per_amount_krw || 100000)
  const [dcaInterval, setDcaInterval] = useState(strategy?.config.dca_interval || 'daily')
  const [dcaAmount, setDcaAmount] = useState(strategy?.config.dca_amount_krw || 50000)
  const [dcaTime, setDcaTime] = useState(strategy?.config.dca_buy_time || '09:00')
  const [vbK, setVbK] = useState(strategy?.config.vb_k_value || 0.5)
  const [vbInvest, setVbInvest] = useState(strategy?.config.vb_invest_ratio || 0.3)
  const [vbTakeProfit, setVbTakeProfit] = useState(strategy?.config.vb_take_profit || 3.0)
  const [vbStopLoss, setVbStopLoss] = useState(strategy?.config.vb_stop_loss || 2.0)
  const [rsiPeriod, setRsiPeriod] = useState(strategy?.config.coin_rsi_period || 14)
  const [rsiOversold, setRsiOversold] = useState(strategy?.config.coin_rsi_oversold || 30)
  const [rsiOverbought, setRsiOverbought] = useState(strategy?.config.coin_rsi_overbought || 70)
  const [investRatio, setInvestRatio] = useState(strategy?.config.coin_invest_ratio || 0.2)

  const handleSubmit = () => {
    let settings: Record<string, any> = {}

    if (strategyType === 'grid') {
      settings = { grid_count: gridCount, grid_interval_pct: gridInterval, grid_per_amount_krw: gridAmount }
    } else if (strategyType === 'dca') {
      settings = { dca_interval: dcaInterval, dca_amount_krw: dcaAmount, dca_buy_time: dcaTime }
    } else if (strategyType === 'volatility_breakout') {
      settings = { vb_k_value: vbK, vb_invest_ratio: vbInvest, vb_take_profit: vbTakeProfit, vb_stop_loss: vbStopLoss }
    } else if (strategyType === 'momentum_coin') {
      settings = { coin_rsi_period: rsiPeriod, coin_rsi_oversold: rsiOversold, coin_rsi_overbought: rsiOverbought, coin_invest_ratio: investRatio }
    }

    onSave({
      name: name || `${coin} ${strategyType}`,
      strategy_type: strategyType,
      exchange,
      market: `KRW-${coin}`,
      settings,
    })
  }

  const tabs = [
    { key: 'basic' as const, label: '기본설정' },
    { key: 'params' as const, label: '전략 파라미터' },
    { key: 'risk' as const, label: '리스크 관리' },
  ]

  return (
    <div className="fixed inset-0 bg-black/60 flex items-center justify-center z-50" onClick={onClose}>
      <div className="bg-alpha-bg border border-alpha-border rounded-2xl w-full max-w-2xl max-h-[85vh] overflow-auto"
        onClick={e => e.stopPropagation()}>
        {/* 헤더 */}
        <div className="flex justify-between items-center p-5 border-b border-alpha-border">
          <h3 className="text-xl font-bold">🪙 코인 전략 설정</h3>
          <button onClick={onClose} className="text-gray-400 hover:text-white text-xl">✕</button>
        </div>

        {/* 탭 */}
        <div className="flex border-b border-alpha-border">
          {tabs.map(t => (
            <button key={t.key} onClick={() => setTab(t.key)}
              className={`flex-1 py-3 text-sm font-medium transition-colors ${
                tab === t.key ? 'text-alpha-primary border-b-2 border-alpha-primary' : 'text-gray-400 hover:text-white'
              }`}>
              {t.label}
            </button>
          ))}
        </div>

        <div className="p-5 space-y-4">
          {/* 기본설정 탭 */}
          {tab === 'basic' && (
            <>
              <InputField label="전략 이름" value={name} onChange={setName} placeholder="예: BTC 그리드 1%" />

              <div>
                <label className="block text-xs text-gray-400 mb-1">전략 유형</label>
                {isEdit ? (
                  <div className="p-3 bg-alpha-border rounded-lg text-sm">
                    {STRATEGY_TYPES.find(st => st.value === strategyType)?.label || strategyType}
                  </div>
                ) : (
                  <div className="grid grid-cols-2 gap-2">
                    {STRATEGY_TYPES.map(st => (
                      <button key={st.value} onClick={() => setStrategyType(st.value)}
                        className={`p-3 rounded-lg border text-left text-sm transition-colors ${
                          strategyType === st.value
                            ? 'border-alpha-primary bg-alpha-primary/10 text-alpha-primary'
                            : 'border-alpha-border hover:border-gray-500'
                        }`}>
                        <div className="font-medium">{st.label}</div>
                        <div className="text-xs text-gray-400 mt-1">{st.desc}</div>
                      </button>
                    ))}
                  </div>
                )}
              </div>

              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs text-gray-400 mb-1">거래소</label>
                  <select value={exchange} onChange={e => setExchange(e.target.value)}
                    disabled={isEdit}
                    className={`w-full bg-alpha-surface border border-alpha-border rounded-lg px-3 py-2 text-sm ${isEdit ? 'opacity-50 cursor-not-allowed' : ''}`}>
                    {EXCHANGES.map(ex => <option key={ex.value} value={ex.value}>{ex.label}</option>)}
                  </select>
                </div>
                <div>
                  <label className="block text-xs text-gray-400 mb-1">코인</label>
                  <select value={coin} onChange={e => setCoin(e.target.value)}
                    disabled={isEdit}
                    className={`w-full bg-alpha-surface border border-alpha-border rounded-lg px-3 py-2 text-sm ${isEdit ? 'opacity-50 cursor-not-allowed' : ''}`}>
                    {COINS.map(c => <option key={c} value={c}>{c}</option>)}
                  </select>
                </div>
              </div>
            </>
          )}

          {/* 전략 파라미터 탭 */}
          {tab === 'params' && (
            <>
              {strategyType === 'grid' && (
                <>
                  <InputField label="그리드 수" value={gridCount} onChange={v => setGridCount(Number(v))} type="number" />
                  <InputField label="간격 (%)" value={gridInterval} onChange={v => setGridInterval(Number(v))} type="number" step="0.1" />
                  <InputField label="그리드당 금액 (원)" value={gridAmount} onChange={v => setGridAmount(Number(v))} type="number" step="10000" />
                </>
              )}
              {strategyType === 'dca' && (
                <>
                  <div>
                    <label className="block text-xs text-gray-400 mb-1">매수 주기</label>
                    <select value={dcaInterval} onChange={e => setDcaInterval(e.target.value)}
                      className="w-full bg-alpha-surface border border-alpha-border rounded-lg px-3 py-2 text-sm">
                      <option value="daily">매일</option>
                      <option value="weekly">매주</option>
                      <option value="monthly">매월</option>
                    </select>
                  </div>
                  <InputField label="매수 시간" value={dcaTime} onChange={setDcaTime} type="time" />
                  <InputField label="매수 금액 (원)" value={dcaAmount} onChange={v => setDcaAmount(Number(v))} type="number" step="10000" />
                </>
              )}
              {strategyType === 'volatility_breakout' && (
                <>
                  <InputField label="K 값 (기본 0.5)" value={vbK} onChange={v => setVbK(Number(v))} type="number" step="0.05" />
                  <InputField label="투자 비율 (0~1)" value={vbInvest} onChange={v => setVbInvest(Number(v))} type="number" step="0.05" />
                </>
              )}
              {strategyType === 'momentum_coin' && (
                <>
                  <InputField label="RSI 기간" value={rsiPeriod} onChange={v => setRsiPeriod(Number(v))} type="number" />
                  <div className="grid grid-cols-2 gap-4">
                    <InputField label="RSI 과매도" value={rsiOversold} onChange={v => setRsiOversold(Number(v))} type="number" />
                    <InputField label="RSI 과매수" value={rsiOverbought} onChange={v => setRsiOverbought(Number(v))} type="number" />
                  </div>
                  <InputField label="투자 비율 (0~1)" value={investRatio} onChange={v => setInvestRatio(Number(v))} type="number" step="0.05" />
                </>
              )}
              {strategyType === '' && (
                <p className="text-gray-500 text-sm text-center py-8">← 기본설정 탭에서 전략 유형을 선택하세요</p>
              )}
            </>
          )}

          {/* 리스크 관리 탭 */}
          {tab === 'risk' && (
            <>
              {(strategyType === 'volatility_breakout') && (
                <>
                  <InputField label="익절 (%)" value={vbTakeProfit} onChange={v => setVbTakeProfit(Number(v))} type="number" step="0.5" />
                  <InputField label="손절 (%)" value={vbStopLoss} onChange={v => setVbStopLoss(Number(v))} type="number" step="0.5" />
                </>
              )}
              <div className="bg-yellow-900/20 border border-yellow-700/40 rounded-lg p-4 text-sm">
                <p className="text-yellow-300 font-medium mb-2">⚠️ 리스크 안내</p>
                <ul className="text-gray-300 space-y-1 text-xs">
                  <li>• 코인 시스템 트레이딩는 24시간 운영됩니다 (서버 기반)</li>
                  <li>• 실제 거래소 API KEY 등록 필요 — 출금 권한은 비활성 권장</li>
                  <li>• 전략 실행 중 네트워크 오류 시 자동 재연결합니다</li>
                  <li>• 투자 원금 손실 가능성이 있습니다</li>
                </ul>
              </div>
            </>
          )}
        </div>

        {/* 푸터 */}
        <div className="flex justify-end gap-3 p-5 border-t border-alpha-border">
          <button onClick={onClose} className="px-5 py-2 text-sm text-gray-400 hover:text-white">취소</button>
          <button onClick={handleSubmit}
            className="px-5 py-2 text-sm bg-alpha-primary text-black font-bold rounded-lg hover:opacity-90">
            {strategy ? '수정' : '전략 생성'}
          </button>
        </div>
      </div>
    </div>
  )
}


// ── 거래소 API KEY 관리 모달 ──────────────────────────────

interface ExchangeKeyModalProps {
  keys: any[]
  onClose: () => void
  onSave: (data: { exchange: string; access_key: string; secret_key: string }) => void
  onDelete: (exchange: string) => void
}

function ExchangeKeyModal({ keys, onClose, onSave, onDelete }: ExchangeKeyModalProps) {
  const [exchange, setExchange] = useState('upbit')
  const [accessKey, setAccessKey] = useState('')
  const [secretKey, setSecretKey] = useState('')

  return (
    <div className="fixed inset-0 bg-black/60 flex items-center justify-center z-50" onClick={onClose}>
      <div className="bg-alpha-bg border border-alpha-border rounded-2xl w-full max-w-md" onClick={e => e.stopPropagation()}>
        <div className="flex justify-between items-center p-5 border-b border-alpha-border">
          <h3 className="text-lg font-bold">🔑 거래소 API KEY 관리</h3>
          <button onClick={onClose} className="text-gray-400 hover:text-white text-xl">✕</button>
        </div>

        <div className="p-5 space-y-4">
          {/* 등록된 키 목록 */}
          {keys.length > 0 && (
            <div className="space-y-2">
              <label className="text-xs text-gray-400">등록된 키</label>
              {keys.map((k: any) => (
                <div key={k.exchange} className="flex items-center justify-between bg-alpha-surface rounded-lg p-3">
                  <div>
                    <span className="font-medium text-sm">{k.exchange === 'upbit' ? '🟧 업비트' : '🟦 빗썸'}</span>
                    <span className="text-xs text-gray-400 ml-2">{k.access_key_hint}</span>
                  </div>
                  <button onClick={() => onDelete(k.exchange)}
                    className="text-xs text-red-400 hover:text-red-300">삭제</button>
                </div>
              ))}
            </div>
          )}

          <hr className="border-alpha-border" />

          {/* 새 키 등록 */}
          <div>
            <label className="block text-xs text-gray-400 mb-1">거래소</label>
            <select value={exchange} onChange={e => setExchange(e.target.value)}
              className="w-full bg-alpha-surface border border-alpha-border rounded-lg px-3 py-2 text-sm">
              {EXCHANGES.map(ex => <option key={ex.value} value={ex.value}>{ex.label}</option>)}
            </select>
          </div>
          <InputField label="Access Key" value={accessKey} onChange={setAccessKey} placeholder="거래소에서 발급받은 Access Key" />
          <InputField label="Secret Key" value={secretKey} onChange={setSecretKey} placeholder="거래소에서 발급받은 Secret Key" type="password" />

          <div className="bg-blue-900/20 border border-blue-700/40 rounded-lg p-3 text-xs text-gray-300">
            🔐 AES-256 암호화 후 저장됩니다. 출금 권한 없는 키 사용을 권장합니다.
          </div>
        </div>

        <div className="flex justify-end gap-3 p-5 border-t border-alpha-border">
          <button onClick={onClose} className="px-5 py-2 text-sm text-gray-400 hover:text-white">닫기</button>
          <button onClick={() => {
            if (accessKey && secretKey) {
              onSave({ exchange, access_key: accessKey, secret_key: secretKey })
              setAccessKey(''); setSecretKey('')
            }
          }}
            className="px-5 py-2 text-sm bg-alpha-primary text-black font-bold rounded-lg hover:opacity-90">
            저장
          </button>
        </div>
      </div>
    </div>
  )
}


// ── 호가창 미리보기 ───────────────────────────────────────

function OrderbookPreview({ data }: { data: CoinOrderbookWS }) {
  const maxSize = Math.max(
    ...data.asks.map(a => a.size),
    ...data.bids.map(b => b.size),
    0.001,
  )

  return (
    <div className="grid grid-cols-2 gap-4">
      {/* 매도(ASK) */}
      <div className="bg-alpha-surface rounded-xl border border-alpha-border p-3">
        <div className="text-xs text-red-400 font-medium mb-2">매도 (ASK)</div>
        {data.asks.slice(0, 8).reverse().map((a, i) => (
          <div key={i} className="flex items-center text-xs py-0.5 relative">
            <div className="absolute right-0 top-0 bottom-0 bg-red-900/20 rounded"
              style={{ width: `${(a.size / maxSize) * 100}%` }} />
            <span className="w-28 text-right text-red-300 font-mono relative z-10">
              ₩{a.price.toLocaleString()}
            </span>
            <span className="flex-1 text-right text-gray-400 font-mono relative z-10">
              {a.size.toFixed(4)}
            </span>
          </div>
        ))}
      </div>

      {/* 매수(BID) */}
      <div className="bg-alpha-surface rounded-xl border border-alpha-border p-3">
        <div className="text-xs text-blue-400 font-medium mb-2">매수 (BID)</div>
        {data.bids.slice(0, 8).map((b, i) => (
          <div key={i} className="flex items-center text-xs py-0.5 relative">
            <div className="absolute left-0 top-0 bottom-0 bg-blue-900/20 rounded"
              style={{ width: `${(b.size / maxSize) * 100}%` }} />
            <span className="w-28 text-blue-300 font-mono relative z-10">
              ₩{b.price.toLocaleString()}
            </span>
            <span className="flex-1 text-right text-gray-400 font-mono relative z-10">
              {b.size.toFixed(4)}
            </span>
          </div>
        ))}
      </div>
    </div>
  )
}


// ── KPI 카드 ──────────────────────────────────────────────

function KpiCard({ icon, label, value, color, sub }: {
  icon: string; label: string; value: string; color?: string; sub?: string
}) {
  return (
    <div className="bg-alpha-surface rounded-xl border border-alpha-border p-4">
      <div className="text-xs text-gray-400 mb-1">{icon} {label}</div>
      <div className={`text-xl font-bold ${color || 'text-white'}`}>{value}</div>
      {sub && <div className="text-xs text-gray-500 mt-1">{sub}</div>}
    </div>
  )
}


// ── 공용 입력 컴포넌트 ────────────────────────────────────

function InputField({ label, value, onChange, type = 'text', placeholder, step }: {
  label: string; value: any; onChange: (v: any) => void; type?: string; placeholder?: string; step?: string
}) {
  return (
    <div>
      <label className="block text-xs text-gray-400 mb-1">{label}</label>
      <input type={type} value={value} onChange={e => onChange(e.target.value)}
        placeholder={placeholder} step={step}
        className="w-full bg-alpha-surface border border-alpha-border rounded-lg px-3 py-2 text-sm text-white placeholder-gray-500 focus:border-alpha-primary focus:outline-none" />
    </div>
  )
}
