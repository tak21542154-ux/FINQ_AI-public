/**
 * PaperPortfolioTabs — `PortfolioPanel`이 모의투자 모드일 때 보여주는 5개 탭.
 *
 * ★왜 따로 뺐나★ `PortfolioPanel.tsx`(1880줄)의 기존 6탭 블록은 전부 **키움
 * 브리지 장부**(`positions`·`orders`) 전용이다 — 모의계좌는 그 장부에 한 글자도
 * 안 들어간다(별도 `/api/paper-trading/*`). 그 블록 안에 모의투자 분기를 섞으면
 * 실계좌 표를 읽는 수십 군데의 조건을 건드릴 위험이 커진다. 그래서 호출부
 * (`PortfolioPanel.tsx`)에서 탭 콘텐츠 전체를 이 컴포넌트로 **갈아끼우고**,
 * 기존 블록은 1바이트도 안 건드린다.
 *
 * ★관심(watchlist)·수익추이(trend)는 여기 없다★ 관심종목 저장소(`lib/watchlist`)는
 * 로컬저장소 기반이라 모드와 무관하게 이미 동작한다 — 호출부가 그 두 탭일 때는
 * 이 컴포넌트를 쓰지 않고 기존 블록을 그대로 쓴다(수익추이는 `/api/account/profit`
 * 실계좌 전용이라 모의투자에 맞지 않는다 — 범위 밖, `PortfolioPanel.tsx`의 그
 * 탭도 손대지 않았다).
 *
 * 데이터는 `PaperTradingPanel.tsx`가 쓰는 그 API 그대로다(`fetchPaperPortfolio`·
 * `fetchPaperTrades`·`fetchPaperPerformance`·`fetchPaperStrategies`). 새 백엔드
 * 라우트는 0개 추가했다(Phase 1이 이미 다 만들어 뒀다).
 */
import { useCallback, useEffect, useState } from 'react'
import { useAppStore } from '../../store/useAppStore'
import {
  cancelPaperOrder, cancelPaperStrategy, fetchPaperPortfolio, fetchPaperPerformance,
  fetchPaperStrategies, fetchPaperTrades, paperMoney, scheduledPriceText,
  PAPER_MARKETS, type PaperPendingOrder, type PaperPerformance, type PaperPortfolio,
  type PaperStrategyOut, type PaperTrade,
} from '../../api/backend'
import { apiErrorText } from '../../lib/apiErrorText'
import { PAPER_RELOAD_ACTION_LABEL, paperAccountFailLines } from '../../lib/paperAccountLoadNote'
import { setVisibleInterval } from '../../lib/visibleInterval'
import { toastError, toastSuccess } from '../Toast'
import PaperStrategyWatchOrders from './PaperStrategyWatchOrders'
import StrategyRunList from './StrategyRunList'

/** 등락·손익 색 — `PaperTradingPanel.tsx`와 같은 2줄 규칙(새 공유 모듈을 짓기엔
 *  너무 작아 그대로 복제한다 — 서식 뿐이고 판단 로직이 아니다). */
const pnlColor = (n: number | null | undefined) =>
  n === null || n === undefined ? 'text-slate-400' : n > 0 ? 'text-profit' : n < 0 ? 'text-loss' : 'text-slate-300'
const pct = (n: number | null | undefined) =>
  n === null || n === undefined ? '—' : `${n > 0 ? '+' : ''}${n.toFixed(2)}%`

/**
 * ★호출부의 전체 탭 타입을 그대로 받는다★ `useAppStore` 의 `portfolioTab` 은
 * 'watchlist'·'trend' 도 포함하는데, 호출부(`PortfolioPanel.tsx`)는 그 둘일
 * 때는 이 컴포넌트를 쓰지 않는다(기존 블록을 그대로 탄다). 여기서 좁은 타입을
 * 따로 선언하면 `tab={portfolioTab}` 에 캐스팅이 필요해져 호출부가 복잡해진다
 * — 대신 이 컴포넌트가 두 탭을 "안 그린다"로 방어하고 호출부는 캐스팅 없이 넘긴다.
 */
type PortfolioTabId = 'balance' | 'filled' | 'pending' | 'strategy' | 'watchlist' | 'profit' | 'trend'

export default function PaperPortfolioTabs({ tab }: { tab: PortfolioTabId }) {
  const market = useAppStore((s) => s.paperMarket)
  const meta = PAPER_MARKETS[market]
  const priceText = (v: number | null | undefined) => scheduledPriceText(v, market)
  const qtyText = (q: number) =>
    meta.integerQty ? `${q.toLocaleString()}주` : `${q.toLocaleString(undefined, { maximumFractionDigits: 8 })}개`

  // ── 잔고/체결/미체결/수익현황 — 같은 세 조회를 공유한다(PaperTradingPanel.reload 와 같은 꼴) ──
  const [portfolio, setPortfolio] = useState<PaperPortfolio | null>(null)
  const [trades, setTrades] = useState<PaperTrade[]>([])
  const [perf, setPerf] = useState<PaperPerformance | null>(null)
  const [loadFails, setLoadFails] = useState<string[]>([])

  const reloadAccount = useCallback(async () => {
    const [p, t, pf] = await Promise.allSettled([
      fetchPaperPortfolio(market), fetchPaperTrades(50, market), fetchPaperPerformance(market),
    ])
    setPortfolio(p.status === 'fulfilled' ? p.value : null)
    setPerf(pf.status === 'fulfilled' ? pf.value : null)
    setTrades(t.status === 'fulfilled' ? t.value.trades : [])
    setLoadFails(paperAccountFailLines([
      { section: 'portfolio', result: p },
      { section: 'performance', result: pf },
      { section: 'trades', result: t },
    ]))
  }, [market])

  const accountTabActive = tab === 'balance' || tab === 'filled' || tab === 'pending' || tab === 'profit'
  useEffect(() => {
    if (!accountTabActive) return
    void reloadAccount()
    // 저사양 PC 규칙 — 이 탭을 보고 있을 때만 돌고, 창이 가려지면 멎는다
    // (`PortfolioPanel.tsx`의 체결·미체결 보조 칸과 같은 주기 15초).
    const stop = setVisibleInterval(() => { void reloadAccount() }, 15_000)
    return stop
  }, [accountTabActive, reloadAccount])

  // ── 전략 ──────────────────────────────────────────────────────────────
  const [strategies, setStrategies] = useState<PaperStrategyOut[] | null>(null)
  const [strategiesError, setStrategiesError] = useState('')
  const reloadStrategies = useCallback(async () => {
    try {
      const r = await fetchPaperStrategies(market)
      setStrategies(r.strategies)
      setStrategiesError('')
    } catch (e) {
      // 못 읽은 것을 '전략이 없다'로 보여주지 않는다 — 사유를 그대로 쥔다(§178).
      setStrategies(null)
      setStrategiesError(apiErrorText(e, '전략 목록을 불러오지 못했습니다.'))
    }
  }, [market])
  useEffect(() => {
    if (tab !== 'strategy') return
    void reloadStrategies()
    const stop = setVisibleInterval(() => { void reloadStrategies() }, 15_000)
    return stop
  }, [tab, reloadStrategies])

  const [cancellingId, setCancellingId] = useState<number | null>(null)
  const cancelStrategy = async (id: number) => {
    setCancellingId(id)
    try {
      await cancelPaperStrategy(id)
      toastSuccess('전략을 취소했습니다 — 보유 중인 포지션은 그대로 남아 있습니다.')
      await reloadStrategies()
    } catch (e) {
      toastError(apiErrorText(e, '전략을 취소하지 못했습니다.'))
    } finally {
      setCancellingId(null)
    }
  }

  const [cancellingOrder, setCancellingOrder] = useState<string | null>(null)
  const cancelOrder = async (orderNo: string) => {
    setCancellingOrder(orderNo)
    try {
      const out = await cancelPaperOrder(orderNo, market)
      if (!out.ok) { toastError(`주문 취소 실패: ${out.message}`); return }
      await reloadAccount()
    } catch (e) {
      toastError(`주문 취소 실패: ${apiErrorText(e, '잠시 후 다시 시도해주세요')}`)
    } finally {
      setCancellingOrder(null)
    }
  }

  const failBanner = loadFails.length > 0 && (
    <div role="alert" className="mx-2 mt-2 rounded-lg border border-loss/40 bg-loss/10 px-3 py-2 text-xxs text-loss space-y-1">
      {loadFails.map((line) => <div key={line}>{line}</div>)}
      <button
        type="button" onClick={() => void reloadAccount()}
        className="px-2 py-0.5 rounded border border-loss/40 bg-navy-800 text-slate-300 hover:text-slate-100 hover:bg-navy-700"
      >
        {PAPER_RELOAD_ACTION_LABEL}
      </button>
    </div>
  )

  // 호출부(`PortfolioPanel.tsx`)는 이 두 탭일 때 이 컴포넌트를 쓰지 않는다 —
  // 방어적으로만 둔다(훅은 전부 위에서 이미 끝났으므로 Rules of Hooks 위반이 아니다).
  if (tab === 'watchlist' || tab === 'trend') return null

  if (tab === 'balance') {
    const holdings = portfolio?.holdings ?? []
    return (
      <div>
        {failBanner}
        {portfolio && (
          <div className="grid grid-cols-3 gap-1 p-2">
            <div className="bg-navy-800 rounded p-2 text-center">
              <div className="text-xxs text-slate-500">평가손익</div>
              <div className={`text-xs font-mono font-bold ${pnlColor(portfolio.unrealized_pnl)}`}>
                {paperMoney(portfolio.unrealized_pnl, market)}
              </div>
            </div>
            <div className="bg-navy-800 rounded p-2 text-center">
              <div className="text-xxs text-slate-500">수익률</div>
              <div className={`text-xs font-mono font-bold ${pnlColor(portfolio.unrealized_pnl_rate)}`}>
                {pct(portfolio.unrealized_pnl_rate)}
              </div>
            </div>
            <div className="bg-navy-800 rounded p-2 text-center">
              <div className="text-xxs text-slate-500">보유종목</div>
              <div className="text-xs font-mono font-bold text-slate-200">{holdings.length}종목</div>
            </div>
          </div>
        )}
        <table className="w-full">
          <thead>
            <tr className="bg-navy-800 text-xxs text-slate-500">
              <th className="text-left px-2 py-1">종목</th>
              <th className="text-right px-2 py-1">수량</th>
              <th className="text-right px-2 py-1">평균가</th>
              <th className="text-right px-2 py-1">손익 / 수익률</th>
            </tr>
          </thead>
          <tbody>
            {!portfolio && loadFails.length === 0 && (
              <tr><td colSpan={4} className="px-2 py-6 text-center text-xs text-slate-500">조회 중…</td></tr>
            )}
            {portfolio && holdings.length === 0 && (
              <tr><td colSpan={4} className="px-2 py-6 text-center text-xs text-slate-500">
                {meta.label} 모의계좌에 보유 종목이 없습니다.
              </td></tr>
            )}
            {holdings.map((h) => (
              <tr key={h.code} className="border-b border-navy-800 hover:bg-navy-800 transition-colors">
                <td className="px-2 py-1.5">
                  <div className="text-xs text-slate-200 font-mono">{h.code}</div>
                </td>
                <td className="text-right px-2 py-1.5 text-xs font-mono text-slate-300">{qtyText(h.qty)}</td>
                <td className="text-right px-2 py-1.5 text-xs font-mono text-slate-300">{priceText(h.avg_price)}</td>
                <td className="text-right px-2 py-1.5">
                  {h.valuation_available ? (
                    <>
                      <div className={`text-xs font-mono ${pnlColor(h.pnl)}`}>{paperMoney(h.pnl, market)}</div>
                      <div className={`text-xxs font-mono ${pnlColor(h.pnl_rate)}`}>{pct(h.pnl_rate)}</div>
                    </>
                  ) : (
                    <div className="text-xxs text-amber-400" title={h.reason}>현재가 조회 실패</div>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        <p className="px-2 py-1.5 text-xxs text-slate-600">{meta.label} 모의계좌 — 실제 증권사 계좌가 아닙니다.</p>
      </div>
    )
  }

  if (tab === 'filled') {
    return (
      <div>
        {failBanner}
        {!portfolio && loadFails.length === 0 && (
          <p className="px-2 py-6 text-center text-xs text-slate-500">조회 중…</p>
        )}
        {trades.length === 0 && (portfolio || loadFails.length > 0) && (
          <p className="px-2 py-6 text-center text-xs text-slate-500">체결 내역이 없습니다.</p>
        )}
        <div className="space-y-0.5 p-2">
          {trades.map((t) => (
            <div key={t.order_no} className="flex flex-wrap items-baseline gap-x-2 text-xxs font-mono text-slate-400 py-1 border-b border-navy-800">
              <span className="shrink-0 whitespace-nowrap">
                <span className={t.side === 'buy' ? 'text-profit' : 'text-loss'}>{t.side === 'buy' ? '매수' : '매도'}</span>{' '}
                {t.code}
              </span>
              <span className="ml-auto whitespace-nowrap text-right tabular-nums">
                {qtyText(t.qty)} @ {priceText(t.price)}
              </span>
            </div>
          ))}
        </div>
        <p className="px-2 py-1.5 text-xxs text-slate-600">{meta.label} 모의계좌 체결 — 실제 주문은 나가지 않았습니다.</p>
      </div>
    )
  }

  if (tab === 'pending') {
    const pending: PaperPendingOrder[] = portfolio?.pending_orders ?? []
    return (
      <div>
        {failBanner}
        {/* 모의 인스턴스 전략이 조건을 기다리는 감시 주문(2026-11-14) — 지정가 대기와 따로 센다 */}
        <PaperStrategyWatchOrders />
        {!portfolio && loadFails.length === 0 && (
          <p className="px-2 py-6 text-center text-xs text-slate-500">조회 중…</p>
        )}
        {portfolio && pending.length === 0 && (
          <p className="px-2 py-6 text-center text-xs text-slate-500">미체결 주문이 없습니다.</p>
        )}
        <div className="space-y-1 p-2">
          {pending.map((o) => (
            <div key={o.order_no} className="rounded-lg bg-navy-800 px-3 py-2 flex items-center justify-between">
              <div className="min-w-0">
                <div className="text-xxs">
                  <span className={o.side === 'buy' ? 'text-profit' : 'text-loss'}>{o.side === 'buy' ? '매수' : '매도'}</span>{' '}
                  <span className="font-mono text-slate-200">{o.code}</span>
                </div>
                <div className="text-xxs text-slate-500 font-mono">{qtyText(o.qty)} @ {priceText(o.limit_price)}</div>
                {o.hold_reason && (
                  <div className="mt-1 text-[0.625rem] text-amber-300 whitespace-normal break-keep">{o.hold_reason}</div>
                )}
              </div>
              <button
                type="button" disabled={cancellingOrder === o.order_no}
                onClick={() => void cancelOrder(o.order_no)}
                className="px-2 py-1 rounded-md text-xxs text-slate-400 hover:text-loss hover:bg-navy-700 transition-colors shrink-0 disabled:opacity-40"
              >
                {cancellingOrder === o.order_no ? '취소 중…' : '취소'}
              </button>
            </div>
          ))}
        </div>
      </div>
    )
  }

  if (tab === 'profit') {
    return (
      <div>
        {failBanner}
        {!perf && loadFails.length === 0 && (
          <p className="px-2 py-6 text-center text-xs text-slate-500">조회 중…</p>
        )}
        {perf && perf.closed_trades === 0 && (
          <p className="px-2 py-6 text-center text-xs text-slate-500">아직 청산한 매매가 없습니다.</p>
        )}
        {perf && perf.closed_trades > 0 && (
          <div className="p-2 space-y-1.5">
            <div className="flex flex-wrap items-baseline gap-x-2 text-xxs">
              <span className="text-slate-500 shrink-0">청산 매매</span>
              <span className="ml-auto whitespace-nowrap text-right tabular-nums font-mono text-slate-200">
                {perf.closed_trades}건 ({perf.wins}승 {perf.losses}패)
              </span>
            </div>
            <div className="flex flex-wrap items-baseline gap-x-2 text-xxs">
              <span className="text-slate-500 shrink-0">승률</span>
              <span className="ml-auto whitespace-nowrap text-right tabular-nums font-mono text-slate-200">
                {perf.win_rate === null ? '—' : `${perf.win_rate.toFixed(1)}%`}
              </span>
            </div>
            <div className="flex flex-wrap items-baseline gap-x-2 text-xxs">
              <span className="text-slate-500 shrink-0">실현손익</span>
              <span className={`ml-auto whitespace-nowrap text-right tabular-nums font-mono ${pnlColor(perf.realized_pnl)}`}>
                {paperMoney(perf.realized_pnl, market)}
              </span>
            </div>
            {perf.realized_pnl_rate !== null && (
              <div className="flex flex-wrap items-baseline gap-x-2 text-xxs">
                <span className="text-slate-500 shrink-0">실현 수익률</span>
                <span className={`ml-auto whitespace-nowrap text-right tabular-nums font-mono ${pnlColor(perf.realized_pnl_rate)}`}>
                  {pct(perf.realized_pnl_rate)}
                </span>
              </div>
            )}
            {!perf.reliable && (
              <p role="status" className="text-xxs text-amber-400 border-t border-navy-600 pt-1.5">⚠ {perf.notice}</p>
            )}
            <p className="text-xxs text-slate-600">{perf.notice_open}</p>
          </div>
        )}
      </div>
    )
  }

  // tab === 'strategy'
  return (
    <div>
      {strategiesError && (
        <div role="alert" className="mx-2 mt-2 rounded-lg border border-loss/40 bg-loss/10 px-3 py-2 text-xxs text-loss space-y-1">
          <div>{strategiesError}</div>
          <button
            type="button" onClick={() => void reloadStrategies()}
            className="px-2 py-0.5 rounded border border-loss/40 bg-navy-800 text-slate-300 hover:text-slate-100 hover:bg-navy-700"
          >
            {PAPER_RELOAD_ACTION_LABEL}
          </button>
        </div>
      )}
      {strategies === null && !strategiesError && (
        <p className="px-2 py-6 text-center text-xs text-slate-500">조회 중…</p>
      )}
      {strategies !== null && strategies.length === 0 && (
        <p className="px-2 pt-2 text-xxs text-slate-500">
          주문 패널 [전략매매] 탭으로 등록한 모의 전략은 없습니다.
        </p>
      )}
      <div className="space-y-1 p-2">
        {(strategies ?? []).map((s) => (
          <div key={s.id} className="rounded-lg bg-navy-800 px-3 py-2">
            <div className="flex items-center justify-between text-xxs">
              <span className="font-mono text-slate-200">{s.symbol_name || s.symbol}</span>
              <span className="text-slate-400">{s.status_label}</span>
            </div>
            <div className="text-xxs text-slate-500 mt-0.5">
              목표 {s.take_profit_pct}% · 손절 {s.stop_loss_pct}%
              {s.dca_max_tiers > 1 ? ` · 물타기 ${s.dca_max_tiers}차` : ''}
              {s.recursive ? ' · 반복매매' : ''}
            </div>
            {s.last_check_note && (
              <div className="text-[0.625rem] text-slate-600 mt-0.5">{s.last_check_note}</div>
            )}
            {s.status === 'pending_entry' || s.status === 'entered' ? (
              <button
                type="button" disabled={cancellingId === s.id}
                onClick={() => void cancelStrategy(s.id)}
                className="mt-1 px-2 py-0.5 rounded-md text-xxs text-slate-400 hover:text-loss hover:bg-navy-700 transition-colors disabled:opacity-40"
              >
                {cancellingId === s.id ? '취소 중…' : '전략 취소'}
              </button>
            ) : null}
          </div>
        ))}
      </div>
      {/* ★계좌(인스턴스)에 등록한 전략 — AI 포착·전략 폼·조건검색 경로★ (2026-11-14)
          그 경로들은 `/api/strategies/scheduled` 에 등록하는데 이 탭은 위 목록
          (`/api/paper-trading/strategy`)만 읽어, 모의 계좌로 등록한 전략이 «진행 중»
          으로 한 줄도 안 보였다. 실전 모드의 전략 탭과 같은 목록을 그대로 단다. */}
      <div className="border-t border-navy-700 mt-1">
        <StrategyRunList />
      </div>
    </div>
  )
}
