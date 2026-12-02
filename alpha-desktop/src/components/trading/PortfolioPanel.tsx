import { Fragment, useState, useEffect, useRef } from 'react'
import { useAppStore } from '../../store/useAppStore'
import { useLayoutStore } from '../../store/useLayoutStore'
import PaperPortfolioTabs from './PaperPortfolioTabs'
import { orderCancel, orderModify } from '../../api/bridge'
import { manualOrderFailText } from '../../lib/manualOrderFailText'
import { apiErrorText } from '../../lib/apiErrorText'
import { toastSuccess, toastError } from '../Toast'
// ★조각 ⓐ-3ᵖ³⁸ᵈ³ˣ¹ᶜ⁵ᵉ⁗★ 정정·취소 실패는 「접수됐는지 모른다」 갈래를 갖는다 —
// 그 한 줄을 본문에 섞지 않고 토스트 안에서 갈라 강조한다.
import { toastOrderFail } from '../../lib/orderFailToast'
// WO-D1: 정정/취소(orderModify/orderCancel)는 키움 브리지 장부 전용이다 - OCX 인스턴스에서만 보낸다.
import { pickOrderRoute, SERVER_ROUTE_NO_CANCEL_TEXT } from '../../lib/orderRoute'
import ProfitTrendChart from './ProfitTrendChart'
import StrategyRunList from './StrategyRunList'
import { CODE_TO_NAME } from '../../data/stocks'
// 관심종목 저장소는 공용(`lib/watchlist`) — 조건검색이 같은 목록을 훑는다.
import {
  loadWatchlistResult, saveWatchlist,
  loadWatchlistNames, rememberWatchlistName, watchlistAssetOf,
} from '../../lib/watchlist'
import {
  searchPaperStocks, PAPER_SEARCH_PLACEHOLDER, fetchProfitHistory, type ProfitRecord,
  fetchMarketSession, type MarketSessionResponse,
  getInstanceOpenOrders, getAuthToken,
  fetchRecentFills,
} from '../../api/backend'
// ★조각 ᶜᵖⁿ-b⁶ᵃ⁴ʸ²ᵈ³³ᶜ★ 「체결」 표도 브리지 당일 국내주식 장부뿐이라 예약매매가
// 코인·해외주식에서 낸 체결이 한 줄도 안 담겼다. 판정·문구는 한 벌이고
// (`lib/instanceFills`), 단위·계좌 배지는 체결 토스트가 쓰는 그 한 벌 그대로다.
import {
  INSTANCE_FILLS_EMPTY, INSTANCE_FILLS_SCOPE_NOTE, INSTANCE_FILLS_TITLE,
  instanceFillSideLabel, instanceFillTimeText, instanceFillsAskable,
  instanceFillsState, instanceFillsThrownNote, type InstanceFillsState,
} from '../../lib/instanceFills'
import { fillAssetClass } from '../../lib/fillAssetClass'
import { fillQtyText, fillPriceText } from '../../lib/fillAmountText'
import { fillAccountTag, resolveFillIsMock } from '../../lib/fillAccountTag'
// ★조각 ᶜᵖⁿ-b⁶ᵃ⁴ʸ²ᵈ³³★ 이 표의 꼬리는 「해외주식·코인·파생 주문은 여기에 표시되지
// 않습니다」로 끝나는 막다른 골목이었다 — 판정·문구는 주문 패널과 **같은 한 벌**을
// 쓴다(`lib/coinOpenOrders`). 두 곳에서 따로 적으면 같은 사실이 갈린 말로 나온다.
import {
  coinOpenOrdersState, instanceOpenOrdersAskable, openOrderPriceText, openOrderQtyText,
  openOrderSideLabel, openOrdersEmptyText, openOrdersReadonlyNote, openOrdersThrownNote,
  openOrdersTitle, type CoinOpenOrdersState,
} from '../../lib/coinOpenOrders'
import { activeAssetClassOf } from '../../types'
import {
  realizedProfitSummary, kstDateKey, daysToCoverMonth,
  REALIZED_SCOPE_NOTE, realizedAmountText, realizedUnloadedNote,
} from '../../lib/realizedProfitSummary'
import { balanceSummaryState, balanceFreshnessState, ordersFreshnessState } from '../../lib/balanceSummaryState'
import { profitSummaryState } from '../../lib/profitSummaryState'
import { executionSummary } from '../../lib/executionSummary'
import {
  orderListState, orderListRowsScopeNote, ORDER_LIST_TAB_LABEL,
  orderListScopePanelFor, orderListScopeText, orderListFilledScopeText,
} from '../../lib/orderListState'
import { WATCHLIST_TAB_LABEL } from '../../lib/watchlistTabGuide'
import {
  pendingOrderRowView, pendingCancelConfirmText, pendingCancelFreshness,
  pendingPartialFillNote,
  type PendingOrderRowView,
} from '../../lib/pendingOrderRow'
import {
  pendingModifyPlan, pendingModifyPromptText, parseModifyPrice, pendingModifyConfirmText,
  pendingModifyFreshness,
  type PendingModifyPlan,
} from '../../lib/pendingModifyPlan'
import { stepKrxPrice, krxTickHintText, krxOffTickWarningText } from '../../lib/krxTick'
import { executedMoreNote } from '../../lib/executedMore'
import { bridgeServerKindNote, bridgeLinkLost } from '../../lib/bridgeServerKindNote'
import { bridgeOrderSendWarning } from '../../lib/orderAccountLine'
import { bridgeAccountScopeNote, bridgeOrderAccountScopeNote } from '../../lib/bridgeAccountScopeNote'
import { type FreshnessState, freshnessState } from '../../lib/dataFreshness'
import { profitFetchedAtNote } from '../../lib/profitFetchedAt'
import { setVisibleInterval } from '../../lib/visibleInterval'
import { accountProfit, ACCOUNT_RATE_UNAVAILABLE_NOTE } from '../../lib/bridgeBalance'
// ★조각 Q-180 잔여(2026-10-28)★ 서버 경로(KIS·모의 등 OpenAPI) 계좌의 잔고 탭은
// 키움 브리지(`positions`·`balanceUnloadedReason`)가 아니라 **그 계좌**에게 직접 묻는다.
// 브리지는 한 번에 키움 한 계좌에만 로그인하므로, 서버 계좌를 골라 놓고 브리지 잔고를
// 그리면 **다른 계좌**의 재산을 보여 주는 것이고, 브리지가 안 떠 있으면 「키움 브리지
// 연결을 확인해주세요」라는 **거짓 안내**가 나간다(§178).
import { useServerPortfolio } from '../../hooks/useServerPortfolio'
import {
  serverBalanceSummaryState, serverBalanceAccountNote,
  SERVER_ACCOUNT_RATE_UNAVAILABLE_NOTE,
} from '../../lib/serverStockBalance'
// ★조각 ᵒᵐᶜ-b¹★ 옆 칸(`OrderPanel`)이 「장 마감 … 거절됩니다」라고 적는 동안
// 이 표의 [정정]·[취소] 옆은 비어 있었다 — 고객이 그 말을 화면 전체의 말로 읽고
// 취소를 접으면 주문은 다음 개장에 그대로 나간다. 판정·문구는 그 한 벌에 둔다.
import { pendingActionsClosedNotice } from '../../lib/orderPanelClosed'

/**
 * 관심종목 추가 방식 — 국내주식은 코드 직접 입력, 코인·해외주식은 검색.
 *
 * ★해외주식을 넣은 이유★ 조건검색 결과·차트는 이미 해외주식을 읽는데
 * (`cd8f4055`) 관심 탭이 국내주식·코인만 받아서 PC 고객은 **AAPL 을 담을 길이
 * 없었다.** 담지 못하면 '내 관심종목' 스캔에도 영원히 들어가지 못한다.
 * 백엔드는 이미 열려 있다 — 검색(`b8026d71`)도, 관심종목 스캔의 자산군 판정
 * (`condition_engine.classify_symbol`)도 티커를 그대로 받는다.
 */
type WatchAddMode = 'kr_stock' | 'us_stock' | 'crypto'

/** 담긴 종목에 붙는 시장 뱃지. 모르는 코드에는 붙이지 않는다 — 지어내지 않는다. */
const WATCH_BADGE: Record<string, { label: string; cls: string }> = {
  coin: { label: '코인', cls: 'bg-amber-500/15 border-amber-500/30 text-amber-300' },
  us_stock: { label: '해외주식', cls: 'bg-emerald-500/15 border-emerald-500/30 text-emerald-300' },
}

/**
 * 화면의 값이 **언제 기준인지** 한 줄. 읽은 적이 없으면 아무것도 그리지 않는다
 * (그 화면은 이미 '못 읽었습니다' 를 말하고 있다 - 두 번 말하지 않는다).
 *
 * 좁은 열에서 잘리지 않는다: 이 패널은 호가열(기본 200px · 드래그 최소 140px)에
 * 들어간다. `truncate` 로 덮지 않고 줄을 접는다 - 잘린 경고는 없는 것과 같다.
 *
 * ★㋿⁴⁷ — 크기를 rem 으로 둔다(큰글씨 배율이 걸린다)★ 위 그대로 `<p>` 한 블록이고
 * 줄 형제가 0개이며 `truncate`·`whitespace-nowrap` 이 없어, 글자가 커지면 줄이 접히며
 * **세로로만** 자란다. 가로로 밀 것이 없어 재지 않았다.
 */
function FreshnessLine({ state }: { state: FreshnessState }) {
  if (!state.label) return null
  return (
    <p
      className={`px-2 py-1 text-[0.625rem] leading-relaxed ${
        state.kind === 'stale' ? 'text-warn' : 'text-slate-500'
      }`}
    >
      {state.label}{state.note ? `. ${state.note}` : ''}
    </p>
  )
}

export default function PortfolioPanel() {
  // ★선택자로 읽는다 — 통째로 읽으면 호가 한 틱마다 이 표가 통째로 다시 그려진다★
  //   (2026-09-05 조각 ㋿¹⁹⁵ᶠ′³ᶜ¹⁗⁶‴ˣ¹⁗⁗⁗′) `useAppStore()` 는 선택자가 없어
  //   스토어의 **아무 값이나** 바뀌면 깨어난다. 실시간 호가는 `setOrderBook`
  //   (`useBridgeWS.ts:125`)으로 매 푸시마다 들어오는데, 이 패널은 `orderBook` 도
  //   `selectedStock` 도 안 쓴다 — 즉 그 깨움은 전부 헛것이었다. 실측: 호가 100 틱에
  //   통째 읽기 **100 회** → 선택자 **0 회**.
  //   ★1초 폴링(`setPositions`·`setOrders`)의 깨움은 그대로다★ 그쪽은 값 자체가
  //   매번 새 배열이라 선택자로도 못 줄인다 — 줄었다고 말하지 않는다(§178).
  const portfolioTab          = useAppStore((s) => s.portfolioTab)
  const setPortfolioTab       = useAppStore((s) => s.setPortfolioTab)
  /**
   * ★모의투자 모드(2026-11-02 Phase 2)★ `panels.paperTrading` 는 주문열에서
   * `PaperTradingPanel`/`OrderPanelRouter` 를 가르는 그 스위치다
   * (`TradingScreen.tsx:317`). 켜져 있으면 이 패널의 잔고/체결/미체결/전략/
   * 수익현황은 **키움 브리지 장부가 아니라 모의계좌**(`/api/paper-trading/*`)를
   * 보여줘야 한다 — 아래에서 탭 콘텐츠 전체를 `PaperPortfolioTabs` 로 갈아끼운다.
   * ★관심(watchlist)·수익추이(trend)는 제외한다★ 관심종목은 로컬저장소 기반이라
   * 모드와 무관하게 이미 동작하고(아래 분기에서 그대로 기존 블록을 탄다),
   * 수익추이는 실계좌 전용 API(`/api/account/profit`)라 범위 밖이다.
   */
  const panels                = useLayoutStore((s) => s.panels)
  const paperMode = panels.paperTrading && portfolioTab !== 'watchlist' && portfolioTab !== 'trend'
  const positions             = useAppStore((s) => s.positions)
  const positionsLoaded       = useAppStore((s) => s.positionsLoaded)
  const balanceUnloadedReason = useAppStore((s) => s.balanceUnloadedReason)
  // ★체결내역 쪽 사정은 **따로** 쥔다(조각 `ᵈʳᵛ-ᵉˣᵉᶜʳˢⁿ`)★ `/executions` 는 `/balance`
  //   와 다른 TR 이라, 잔고는 보이는데 체결내역만 못 온 회에 잔고의 사정을 적으면
  //   그것이 거짓이다 — 웹 호가창이 하루 전에 피한 그 ⟪남의 사유⟫ 와 같은 꼴이다.
  const executionsUnloadedReason = useAppStore((s) => s.executionsUnloadedReason)
  const positionsUpdatedAt    = useAppStore((s) => s.positionsUpdatedAt)
  const bridgeMarketClosed    = useAppStore((s) => s.bridgeMarketClosed)
  const bridgeMarketSession   = useAppStore((s) => s.bridgeMarketSession)
  const balanceTotals         = useAppStore((s) => s.balanceTotals)
  const orders                = useAppStore((s) => s.orders)
  const ordersLoaded          = useAppStore((s) => s.ordersLoaded)
  const ordersUpdatedAt       = useAppStore((s) => s.ordersUpdatedAt)
  const ordersHasMore         = useAppStore((s) => s.ordersHasMore)
  const bridgeServerKind      = useAppStore((s) => s.bridgeServerKind)
  const bridgeAccounts        = useAppStore((s) => s.bridgeAccounts)
  const bridgeAccountNo       = useAppStore((s) => s.bridgeAccountNo)
  const setSelectedStock      = useAppStore((s) => s.setSelectedStock)
  // ── 「미체결」 표가 못 담는 주문을 그 자리에서 보여 준다 (조각 ᶜᵖⁿ-b⁶ᵃ⁴ʸ²ᵈ³³) ──
  //
  // ★왜 여기인가(2026-09-18 · 소스로 셌다)★ 이 표를 채우는 `setOrders` 호출부는 두
  //   곳이고 **둘 다 키움 OCX 브리지**다(`orderListState.ts` 주석이 센 그대로). 그래서
  //   고객이 이 프로그램에서 낸 코인·해외주식·앱키 국내주식 주문은 **구조적으로 한
  //   줄도** 이 표에 안 담긴다. 표는 그 사실을 꼬리에 정직하게 적어 두었지만
  //   (`ORDER_LIST_SCOPE_NOTE`) 「어디서 보라」는 말이 없는 막다른 골목이었다.
  // ★주문 패널이 이미 그리는데 왜 또★ **그 패널이 없는 화면이 있다.** 전략매매 탭은
  //   `PortfolioPanel` + `StrategyPanel` 둘뿐이고(`TradingScreen`), 매매 탭의 주문열도
  //   고객이 끌 수 있는 칸이다(`panels.orderPanel`). 코인·해외주식 전략을 돌리는
  //   고객에게는 이 표가 **유일한 창인 화면**이 실재한다.
  // ★새 문구·새 판정을 짓지 않았다★ 물을 계좌인가도(`instanceOpenOrdersAskable` →
  //   주식 갈래는 주문 패널과 같은 함수), 「없다」와 「못 물어봤다」를 가르는 것도,
  //   곳 이름(거래소/증권사)도 전부 `lib/coinOpenOrders` 한 벌이다.
  // ★버튼을 달지 않는다★ 이 칸은 읽기 전용이다 — 취소·정정은 거래소·증권사 앱이고
  //   꼬리말이 그렇게 말한다. 위 표의 [정정]·[취소] 는 브리지 주문 전용이라 이 줄에는
  //   붙일 수 없다(그 버튼은 `order_number` 를 전제한다).
  const instances             = useAppStore((s) => s.instances)
  const activeInstanceId      = useAppStore((s) => s.activeInstanceId)
  const activeInstance = instances.find((i) => i.id === activeInstanceId)
  const openOrdersAssetClass = activeAssetClassOf(activeInstance)
  const openOrdersBackendId = activeInstance?.backendId
  // WO-D1: 서버 경로 계좌(KIS 등)의 미체결은 브리지 장부에 없고 서버에는 정정/취소 길이 아직 없다.
  // 그 계좌에서 브리지 정정/취소를 보내면 «다른 계좌» 주문을 건드릴 수 있어 막고, 성공을 위장하지 않는다(§178).
  const serverRouteNoCancel = pickOrderRoute(activeInstance) !== 'bridge'
  // ── 잔고 탭의 재료 — 서버 경로 계좌면 **그 계좌**에게 묻는다(Q-180 잔여) ────────
  // 주문이 나가는 길과 같은 판정(`pickOrderRoute`)을 쓴다. 연결 방식을 모르는 옛 응답도
  // 주문 패널과 같은 쪽으로 갈린다 — 두 패널이 한 화면에서 서로 다른 계좌를 말하지 않는다.
  // ★`status === 'running'` 을 요구하지 않는다★ 멈춘 계좌는 서버가 `not_running` 이라는
  // **정직한 사유**를 주므로, 그 사유를 그리는 편이 브리지 안내를 띄우는 것보다 낫다.
  const serverBalanceEligible =
    openOrdersAssetClass === 'stock'
    && pickOrderRoute(activeInstance) === 'server'
    && !!activeInstance?.backendId
  const serverPortfolio = useServerPortfolio(activeInstance?.backendId, serverBalanceEligible)
  const openOrdersAskable = instanceOpenOrdersAskable(
    openOrdersAssetClass, activeInstance?.brokerType, activeInstance?.connectionType,
  )
  const [openOrders, setOpenOrders] = useState<CoinOpenOrdersState>({ kind: 'idle' })
  useEffect(() => {
    if (!openOrdersAskable || !openOrdersBackendId || !getAuthToken()) {
      setOpenOrders({ kind: 'idle' }); return
    }
    let cancelled = false
    setOpenOrders({ kind: 'loading' })
    const load = async () => {
      try {
        const r = await getInstanceOpenOrders(openOrdersBackendId)
        if (!cancelled) setOpenOrders(coinOpenOrdersState(r))
      } catch (err) {
        // 던져진 예외(401·404·5xx·타임아웃)도 「없다」가 아니다 — 사유를 문장으로 쥔다.
        if (!cancelled) {
          setOpenOrders({ kind: 'unknown', note: openOrdersThrownNote(err) })
        }
      }
    }
    load()
    // 저사양 PC 대응 — 창이 가려진 동안에는 폴링을 멈춘다(주문 패널과 같은 규칙).
    const stop = setVisibleInterval(load, 15_000)
    return () => { cancelled = true; stop() }
  }, [openOrdersAskable, openOrdersAssetClass, openOrdersBackendId])

  /**
   * 「미체결」 탭 꼬리의 읽기 전용 칸. `idle`(물어볼 계좌가 아니다 · 로그인 전)이면
   * **0픽셀**이다 — 키움 브리지 계좌 화면은 한 글자도 달라지지 않는다.
   */
  const renderInstanceOpenOrders = () => {
    if (openOrders.kind === 'idle') return null
    return (
      <div className="mx-2 my-2 px-2.5 py-2 rounded-lg bg-navy-800 border border-navy-600">
        <div className="flex items-baseline gap-x-2">
          <span className="text-xxs text-slate-400 shrink-0">{openOrdersTitle(openOrdersAssetClass)}</span>
          {openOrders.kind === 'list' && (
            <span className="ml-auto text-xxs font-mono tabular-nums text-slate-300">
              {openOrders.rows.length}건
            </span>
          )}
        </div>
        {openOrders.kind === 'loading' && (
          <p className="mt-1.5 text-xxs text-slate-400">조회 중…</p>
        )}
        {openOrders.kind === 'unknown' && (
          <p className="mt-1.5 text-xxs text-amber-400 leading-snug">{openOrders.note}</p>
        )}
        {openOrders.kind === 'list' && openOrders.rows.length === 0 && (
          <p className="mt-1.5 text-xxs text-slate-500 leading-snug">{openOrdersEmptyText(openOrdersAssetClass)}</p>
        )}
        {openOrders.kind === 'list' && openOrders.rows.length > 0 && (
          <>
            <ul className="mt-1.5 space-y-1">
              {openOrders.rows.map((row) => (
                <li key={row.order_id || `${row.symbol}-${row.created_at}`}
                    className="flex flex-wrap items-baseline gap-x-2 text-xxs">
                  <span className={openOrderSideLabel(row.side) === '매도' ? 'text-loss shrink-0' : 'text-profit shrink-0'}>
                    {openOrderSideLabel(row.side) || '—'}
                  </span>
                  <span className="text-slate-200 shrink-0">{row.symbol}</span>
                  <span className="ml-auto whitespace-nowrap text-right font-mono tabular-nums text-slate-300">
                    {openOrderQtyText(row)} @ {openOrderPriceText(row)}
                  </span>
                </li>
              ))}
            </ul>
            <p className="mt-1.5 text-xxs text-slate-500 leading-snug">{openOrdersReadonlyNote(openOrdersAssetClass)}</p>
          </>
        )}
      </div>
    )
  }
  // ── 「체결」 표가 못 담는 체결을 그 자리에서 보여 준다 (조각 ᶜᵖⁿ-b⁶ᵃ⁴ʸ²ᵈ³³ᶜ) ──
  //
  // ★형제 탭과 같은 골목이었다★ 「체결」 표도 브리지 **당일 국내주식** 장부 한 벌이라
  //   코인·해외주식·파생 체결이 구조적으로 안 담긴다. 표는 그 사실을 꼬리에 적어
  //   두었을 뿐(`filledScope`) 「어디서 보라」는 말이 없었다.
  // ★백엔드 0줄로 된다★ BACKLOG 는 「인스턴스 체결내역을 주는 라우트가 서버에 0개」
  //   라 적었는데, 그 세기는 `/{instance_id}` 아래만 봤다. 체결을 주는 라우트는
  //   `GET /api/instances/fills/recent` 에 있고 **체결 토스트가 이미 쓰고 있다**.
  // ★무엇이 없는지 먼저 말한다(§178)★ 그 라우트는 `ScheduledStrategy` 의 진입·청산
  //   체결만 읽는다 — 손으로 낸 주문과 코인 봇 청산은 거기에 없다. 제목·꼬리말이
  //   「예약매매」 라고 못박는 이유다(`lib/instanceFills` 한 벌).
  const [instanceFills, setInstanceFills] = useState<InstanceFillsState>({ kind: 'idle' })
  const fillsAskable = instanceFillsAskable(openOrdersBackendId, !!getAuthToken())
  // 저사양 PC 규칙 — 「체결」 탭을 보고 있을 때만 묻고, 창이 가려지면 멎는다.
  const fillsActive = fillsAskable && portfolioTab === 'filled'
  useEffect(() => {
    if (!fillsActive) { setInstanceFills({ kind: 'idle' }); return }
    let cancelled = false
    setInstanceFills({ kind: 'loading' })
    const load = async () => {
      try {
        // ★이 칸만 봇 청산을 함께 받는다(조각 ᶜᵖⁿ-b⁶ᵃ⁴ʸ²ᵈ³³ᶜ²)★ 체결 토스트는
        //   종전 그대로다 — 봇이 청산할 때마다 토스트가 뜨는 것은 다른 결정이다.
        const r = await fetchRecentFills(undefined, { includeBot: true })
        if (!cancelled) setInstanceFills(instanceFillsState(r, openOrdersBackendId))
      } catch (err) {
        // 던져진 예외(401·5xx·타임아웃)는 「체결이 없다」가 아니다 — 사유를 쥔다.
        if (!cancelled) {
          setInstanceFills({ kind: 'unknown', note: instanceFillsThrownNote(err) })
        }
      }
    }
    load()
    const stop = setVisibleInterval(load, 15_000)
    return () => { cancelled = true; stop() }
  }, [fillsActive, openOrdersBackendId])

  /** 「체결」 탭 꼬리의 읽기 전용 칸. `idle`(로그인 전 · 로컬 계좌)이면 **0픽셀**이다. */
  const renderInstanceFills = () => {
    if (instanceFills.kind === 'idle') return null
    return (
      <div className="mx-2 my-2 px-2.5 py-2 rounded-lg bg-navy-800 border border-navy-600">
        <div className="flex items-baseline gap-x-2">
          <span className="text-xxs text-slate-400 shrink-0">{INSTANCE_FILLS_TITLE}</span>
          {instanceFills.kind === 'list' && (
            <span className="ml-auto text-xxs font-mono tabular-nums text-slate-300">
              {instanceFills.rows.length}건
            </span>
          )}
        </div>
        {instanceFills.kind === 'loading' && (
          <p className="mt-1.5 text-xxs text-slate-400">조회 중…</p>
        )}
        {instanceFills.kind === 'unknown' && (
          <p className="mt-1.5 text-xxs text-amber-400 leading-snug">{instanceFills.note}</p>
        )}
        {instanceFills.kind === 'list' && instanceFills.rows.length === 0 && (
          <p className="mt-1.5 text-xxs text-slate-500 leading-snug">{INSTANCE_FILLS_EMPTY}</p>
        )}
        {instanceFills.kind === 'list' && instanceFills.rows.length > 0 && (
          <ul className="mt-1.5 space-y-1">
            {instanceFills.rows.map((row) => {
              // 단위·통화는 예약매매 패널과 **같은 한 벌**이다(`scheduledQtyText`·
              // `scheduledPriceText`) — 다만 그 두 함수는 자산군을 모르면 「개」·「원」
              // 을 **기본값으로 붙인다**(예약매매엔 자산군이 늘 있어서다). 체결은
              // 모르는 줄이 실제로 온다(`Order` 갈래엔 `asset_class` 컬럼이 없다)라
              // 여기서는 `fillQtyText`·`fillPriceText` 로 가른다 — 모르면 수만 적는다.
              const ac = fillAssetClass(row.asset_class, row.symbol)
              const side = instanceFillSideLabel(row.side)
              // 「돈이 실제로 나갔는가」 — 모르면 배지를 안 단다(`fillAccountTag`).
              const tag = fillAccountTag(resolveFillIsMock(row.is_mock, row.instance_id, instances))
              return (
                <li key={row.fill_id} className="flex flex-wrap items-baseline gap-x-2 text-xxs">
                  <span className={side === '매도' ? 'text-loss shrink-0' : 'text-profit shrink-0'}>{side}</span>
                  <span className="text-slate-200 shrink-0">{row.symbol_name || row.symbol}</span>
                  {tag.label && (
                    <span title={tag.title || undefined}
                          className={`shrink-0 px-1 rounded ${tag.live ? 'bg-warn/20 text-warn' : 'bg-slate-700 text-slate-400'}`}>
                      {tag.label}
                    </span>
                  )}
                  <span className="font-mono text-slate-500 shrink-0">{instanceFillTimeText(row.ts)}</span>
                  <span className="ml-auto whitespace-nowrap text-right font-mono tabular-nums text-slate-300">
                    {fillQtyText(row.qty, ac)} @ {fillPriceText(row.price, ac)}
                  </span>
                </li>
              )
            })}
          </ul>
        )}
        {/* 0건이든 아니든 늘 선다 — 없는 줄을 「안 나갔다」로 읽는 것을 막는 문장이다. */}
        {instanceFills.kind === 'list' && (
          <p className="mt-1.5 text-xxs text-slate-500 leading-snug">{INSTANCE_FILLS_SCOPE_NOTE}</p>
        )}
      </div>
    )
  }
  // ★못 읽은 회에는 그 위에 «아예 쓰지 않는다»★ 아래 useEffect 가 이 상태를 곧바로
  // 다시 저장하므로, 저장소를 못 읽어 빈 목록을 씨앗으로 쥐면 고객이 손도 대지 않았는데
  // 담아 둔 관심종목이 통째로 지워진다(그리고 돌아오지 않는다). 가름은 `lib/watchlist`.
  const [watchlistRead] = useState(loadWatchlistResult)
  const [watchlist, setWatchlist] = useState<string[]>(watchlistRead.codes)
  const [watchInput, setWatchInput] = useState('')
  const [watchNames, setWatchNames] = useState<Record<string, string>>(loadWatchlistNames)
  const [addMode, setAddMode] = useState<WatchAddMode>('kr_stock')
  // 검색으로 담는 자산군(코인·해외주식)이 **한 벌의 상태를 공유**한다.
  // 자산군마다 따로 두면 새 자산군을 열 때마다 같은 코드가 복제된다.
  const [searchQuery, setSearchQuery] = useState('')
  const [searchHits, setSearchHits] = useState<{ code: string; name: string }[]>([])
  const [searchReason, setSearchReason] = useState('')
  const [searching, setSearching] = useState(false)

  useEffect(() => {
    if (!watchlistRead.ok) return
    saveWatchlist(watchlist)
  }, [watchlist, watchlistRead.ok])

  // ── 미체결 주문 «정정» 입력창 ───────────────────────────────────────────
  // ★왜 컴포넌트가 직접 창을 그리나 — `window.prompt` 는 Electron 에서 «던진다»★
  //  2026-09-07 실측(추측 0건): Electron 31 이 렌더러에 심는 `window-setup` 이
  //    window.prompt = function () { throw new Error("prompt() is and will not be supported.") }
  //  를 **무조건** 넣고, contextIsolation 이 켜져 있으면
  //  `overrideGlobalValueFromIsolatedWorld(["prompt"], …)` 로 우리 React 가 도는
  //  격리 월드에도 같은 것을 덮어쓴다(`node_modules/electron/dist/electron.exe`
  //  안의 `./lib/renderer/window-setup.ts` 번들에서 그대로 읽었다. 이 앱은
  //  `electron/main.ts:332` 가 `contextIsolation: true`).
  //  → 그래서 [정정] 을 누르면 입력창이 뜨는 대신 예외가 났다. onClick 이 async 라
  //    그 예외는 처리되지 않은 거부로 삼켜지고 **화면에는 아무 일도 일어나지 않았다** —
  //    토스트조차 안 떴다. 브라우저(vitest·jsdom)에서는 prompt 가 있으므로 테스트는
  //    통과했다. 그 차이가 이 결함을 배포까지 태웠다.
  //  ★confirm 은 그때 그대로 뒀다★ Electron 은 alert·confirm 은 지원한다 — 그
  //    조각이 고친 것은 prompt 하나였다. (그 뒤 [취소] 의 `confirm` 은 조각
  //    ⓡ-1ᵃ′ᶜ 가, [정정] 의 마지막 확인창은 조각 ⓡ-1ᵃ′ᶜ² 가 앱이 그리는 창으로
  //    바꿨다. 던져서가 아니라 **렌더러를 막아 잔량이 낡기 때문**이다 —
  //    아래 `cancelTarget`·`modifyConfirm` 주석. 이제 이 파일에 네이티브
  //    confirm 은 0건이고 `noBlockingOrderConfirm.test.ts` 가 그것을 못박는다.)
  const [modifyTarget, setModifyTarget] = useState<{
    id: string; code: string; name: string; type: 'buy' | 'sell'
    filledQty?: number; plan: PendingModifyPlan; promptText: string
  } | null>(null)
  const [modifyPriceInput, setModifyPriceInput] = useState('')
  const [modifySending, setModifySending] = useState(false)

  // ★조각 ⓡ-1ᵃ′ᶜ² — 마지막 확인창까지 앱이 그린다★ 종전에는 freshness 를 본 **뒤**
  //  네이티브 `confirm(confirmText)` 를 띄웠다. 그 창은 렌더러를 막으므로 떠 있는
  //  동안 1초 폴링이 멈추고, 고객이 「보낼까 말까」 머뭇거린 만큼 잔량이 낡는다.
  //  [확인] 을 누른 뒤에는 다시 잴 기회조차 없이 **언 수량**이 그대로 실계좌로
  //  나갔다 — [취소] 가 조각 ⓡ-1ᵃ′ᶜ 에서 겪은 그것과 같은 결함이다.
  //  → 확인 단계를 이 창의 **두 번째 화면**으로 올린다. 그 사이에도 미체결 표는
  //    계속 새로 오므로, 일부가 체결되면 그 자리에서 막고 무엇이 달라졌는지 적는다.
  //  ★문구는 한 글자도 새로 만들지 않았다★ `pendingModifyConfirmText` 가 만들어
  //    주던 그 말을 그대로 그린다(종전 `confirm` 이 띄우던 문구와 같다).
  //  ★보내는 값은 고객이 확인창에서 본 그 값이다★ 확정된 가격을 함께 얼려 들고
  //    보낼 때 그것을 쓴다. 뒤로 가서 가격을 고치면 이 확인은 버린다(§178).
  const [modifyConfirm, setModifyConfirm] = useState<{ price: number; text: string } | null>(null)
  const closeModify = () => { setModifyConfirm(null); setModifyTarget(null) }
  // 확인 화면으로 넘어가면 입력칸이 숨는다 — 그대로 두면 포커스가 창 밖으로 빠져
  // Esc 도 Enter 도 안 먹는다. [취소] 확인창이 `autoFocus` 로 하는 일을 여기서 한다.
  const modifyConfirmBtnRef = useRef<HTMLButtonElement | null>(null)
  useEffect(() => { if (modifyConfirm) modifyConfirmBtnRef.current?.focus() }, [modifyConfirm])

  // ★조각 ⓡ-1ᵇ¹ — 호가 단위 안내와 [-]/[+] 한 칸★ 이 칸은 고객이 실계좌 지정가를
  //  맨손으로 타이핑하는 자리인데, 호가 단위가 얼마인지 화면 어디에도 없었다.
  //  호가에 안 맞는 지정가는 증권사가 반려한다(`hantu_broker.py:341` 이 2026-07
  //  실주문 테스트에서 겪은 그것). 키움 브리지에는 그 정렬이 없어 넣은 값이
  //  그대로 나간다(`bridge_server.py:942`).
  //  ★몰래 고쳐 보내지 않는다★ 아래 값은 «보여 주기만» 한다 — 실제 전송 가격은
  //  `submitModify` 의 `parseModifyPrice` 결과 그대로다(0줄 안 바꿨다).
  const modifyPriceNum = (() => {
    const raw = modifyPriceInput.replace(/[,\s]/g, '')
    if (!/^\d+$/.test(raw)) return null
    const n = Number(raw)
    return Number.isFinite(n) && n > 0 ? n : null
  })()
  // 아직 못 읽은 값이면 «지금 주문가» 의 대역으로 안내한다(그 자리에서 고칠 값이니까).
  const modifyTickBasis = modifyPriceNum ?? modifyTarget?.plan.currentPrice ?? null
  const modifyTickHint = modifyTickBasis === null ? null : krxTickHintText(modifyTickBasis)
  const modifyOffTickWarning = modifyPriceNum === null ? null : krxOffTickWarningText(modifyPriceNum)
  const bumpModifyPrice = (dir: 1 | -1) => {
    const base = modifyPriceNum ?? modifyTarget?.plan.currentPrice ?? null
    if (base === null) return
    setModifyPriceInput(String(stepKrxPrice(base, dir)))
  }

  // ★조각 ⓡ-1ᵃ′ — 창을 열어 둔 사이에 그 주문이 바뀌었는지 본다★
  //  창은 누른 순간의 `plan` 을 얼려 들고 있고, 확인창 문구도 실제로 나가는 수량도
  //  그 언 값을 쓴다. 미체결 표는 1초 폴링으로 계속 새로 오므로, 가격을 고민하는
  //  동안 일부가 체결되면 **틀린 수량**이 실계좌로 나간다(`lib/pendingModifyPlan`).
  //  ★보내는 중에는 아무 말도 하지 않는다(§178)★ 우리 정정이 접수돼 그 줄이 사라진
  //  것을 「체결됐거나 취소된 것으로 보입니다」라고 말하면 그것이 지어낸 말이 된다.
  const modifyLiveRow = modifyTarget
    ? orders.find((o) => o.id === modifyTarget.id && o.status === 'pending') ?? null
    : null
  const modifyFresh = modifyTarget && !modifySending
    ? pendingModifyFreshness({ plan: modifyTarget.plan, live: modifyLiveRow, listKnown: ordersLoaded })
    : { fresh: true, note: null }

  // ★조각 ᵈʳᵛ-h⁴ᵐ⁶¹ᵐⁱˢ⑷ᶜᵏ — 「이 정정·취소가 **나가기는 하는가**」(2026-09-26)★
  //  이 표는 브리지에 못 닿아도 **마지막으로 본 줄을 그대로** 띄운다(일부러다 — 위
  //  `pendingServerKindNote`·`bridgeLinkLost` 가 표 위에 사정을 적는다). 그래서 고객은
  //  살아 있는 줄로 읽고 [정정]·[취소] 를 누르는데, `orderModify`/`orderCancel` 은
  //  잔고를 못 읽게 만든 **그 브리지 주소**로 나간다(`api/bridge.ts` — 같은 `BRIDGE_BASE`).
  //  옆 패널의 매수·매도 확인창은 이 말을 이미 한다(`orderAccountLines` → 같은 함수).
  //  이 두 창만 침묵하고 있었다. ★막지는 않는다★ 근거는 마지막 폴링 회라 그 사이
  //  브리지가 다시 떴을 수 있다 — 「나가지 않습니다」가 아니라 「나가지 않을 수 있습니다」다.
  //  문구·판정은 새로 짓지 않고 `bridgeOrderSendWarning` 한 벌을 갈래만 달리 부른다.
  const modifySendReach = bridgeOrderSendWarning(balanceUnloadedReason, 'modify')
  const cancelSendReach = bridgeOrderSendWarning(balanceUnloadedReason, 'cancel')

  // ── 1단계: 값을 확정하고 «확인» 화면을 연다(아직 아무것도 안 보낸다) ──────
  const reviewModify = () => {
    const t = modifyTarget
    if (serverRouteNoCancel) { toastError(SERVER_ROUTE_NO_CANCEL_TEXT); return }
    // 판정이 막았으면 여기서 요청을 만들지 않는다(모르는 값으로 실계좌 정정 금지).
    if (!t || modifySending || modifyConfirm) return
    if (!t.plan.canModify || t.plan.qty === null || t.plan.currentPrice === null) return
    // ★창을 연 뒤 그 주문이 바뀌었으면 다음 칸으로 넘기지 않는다★ 버튼도 막혀 있지만,
    //  Enter 키와 폴링이 엇갈리는 회가 있다.
    if (!modifyFresh.fresh) {
      if (modifyFresh.note) toastError(modifyFresh.note)
      return
    }
    const parsed = parseModifyPrice(modifyPriceInput, t.plan.currentPrice)
    if (!parsed.ok || parsed.price === null) {
      // 값을 안 넣은 것에는 아무 말도 하지 않는다 — 잘못한 게 없는데 오류를 띄우면
      // 고객은 무언가 어긋난 줄 안다(`parseModifyPrice` 가 reason=null 로 가른다).
      if (parsed.reason) toastError(parsed.reason)
      return
    }
    const confirmText = pendingModifyConfirmText({
      name: t.name, side: t.type, plan: t.plan,
      newPrice: parsed.price, filledQty: t.filledQty,
    })
    if (confirmText === null) return
    setModifyConfirm({ price: parsed.price, text: confirmText })
  }

  // ── 2단계: 확인창에서 [정정 보내기] ─────────────────────────────────────
  const submitModify = async () => {
    const t = modifyTarget
    const c = modifyConfirm
    // 확인 단계를 거치지 않은 전송은 없다 — 고객이 못 본 값이 실계좌로 나가면 안 된다.
    if (!t || !c || modifySending) return
    if (serverRouteNoCancel) { toastError(SERVER_ROUTE_NO_CANCEL_TEXT); return }
    if (!t.plan.canModify || t.plan.qty === null) return
    // ★확인창이 떠 있는 사이에 그 주문이 바뀌었으면 보내지 않는다★ 이 창은 앱이
    //  그리므로 그동안에도 표가 새로 온다. 새 잔량으로 대신 고쳐 보내지 않는다 —
    //  고객이 확인창에서 본 것과 다른 주문이 실계좌로 나가면 안 된다(§178).
    if (!modifyFresh.fresh) {
      if (modifyFresh.note) toastError(modifyFresh.note)
      return
    }
    setModifySending(true)
    try {
      // 남은 수량 그대로 · 지정가(`00`) 로 보낸다. 브리지 라우트가 요구하는 칸은
      // `orig_order_no`·`code`·`qty` 셋이다(`bridge_server.py:1173`).
      const r = await orderModify({
        orig_order_no: t.id, code: t.code, qty: t.plan.qty,
        price: c.price, order_type: '00',
      })
      if (r.ok) { toastSuccess('주문 정정 전송됨'); closeModify() }
      else toastOrderFail(manualOrderFailText({ kind: 'modify', result: r }))
    } catch (e) {
      // 타임아웃이면 **정정이 접수됐을 수도 있다** — 「실패」라고 말하면 고객이 한 번
      // 더 눌러 두 번 정정된다(§178). 그래서 창도 닫지 않는다(닫으면 «끝났다»로 읽는다).
      toastOrderFail(manualOrderFailText({ kind: 'modify', result: null, error: e }))
    } finally {
      setModifySending(false)
    }
  }


  // ★조각 ⓡ-1ᵃ′ᶜ — [취소] 도 같은 결함이었다★ 종전에는 누른 순간의
  //  `view.cancelQty` 를 든 채 네이티브 `confirm` 을 띄웠다. 그 창은 렌더러 스레드를
  //  **막으므로** 떠 있는 동안 1초 폴링이 멈추고, 고객이 머뭇거린 만큼 그 수는 낡는다.
  //  [확인] 뒤에는 다시 잴 기회도 없이 언 값이 그대로 실계좌로 나갔다.
  //  → 정정 창과 같이 **앱이 직접 그리는 창**으로 바꾼다. 창이 떠 있는 동안에도
  //    표는 계속 새로 오므로, 달라졌으면 그 자리에서 막고 무엇이 달라졌는지 적는다.
  //  ★문구는 한 글자도 새로 만들지 않았다★ `pendingCancelConfirmText` 가 만들어
  //    주던 그 말을 그대로 그린다(종전 `confirm` 이 띄우던 문구와 같다).
  const [cancelTarget, setCancelTarget] = useState<{
    id: string; code: string; name: string; type: 'buy' | 'sell'
    view: PendingOrderRowView; confirmText: string
  } | null>(null)
  const [cancelSending, setCancelSending] = useState(false)

  // ★보내는 중에는 아무 말도 하지 않는다(§178)★ 우리 취소가 접수돼 그 줄이 사라진
  //  것을 「체결됐거나 취소된 것으로 보입니다」라고 말하면 그것이 지어낸 말이 된다.
  const cancelLiveRow = cancelTarget
    ? orders.find((o) => o.id === cancelTarget.id && o.status === 'pending') ?? null
    : null
  const cancelFresh = cancelTarget && !cancelSending
    ? pendingCancelFreshness({ view: cancelTarget.view, live: cancelLiveRow, listKnown: ordersLoaded })
    : { fresh: true, note: null }

  const submitCancel = async () => {
    const t = cancelTarget
    // ★모르는 수량으로 실계좌 취소를 내보내지 않는다★ 판정이 막았으면 요청을 만들지 않는다.
    if (!t || cancelSending || !t.view.canCancel || t.view.cancelQty === null) return
    if (serverRouteNoCancel) { toastError(SERVER_ROUTE_NO_CANCEL_TEXT); return }
    // ★창을 연 뒤 그 주문이 바뀌었으면 보내지 않는다★ 버튼도 막혀 있지만, Enter 키와
    //  폴링이 엇갈리는 회가 있다. 새 잔량으로 대신 고쳐 보내지 않는다 — 고객이 확인창에서
    //  본 것과 다른 수량이 실계좌로 나가면 안 된다(§178).
    if (!cancelFresh.fresh) {
      if (cancelFresh.note) toastError(cancelFresh.note)
      return
    }
    setCancelSending(true)
    try {
      const r = await orderCancel({ orig_order_no: t.id, code: t.code, qty: t.view.cancelQty })
      if (r.ok) { toastSuccess('주문 취소 전송됨'); setCancelTarget(null) }
      // ★조각 ㋔²³★ 종전에는 `r.error || '취소 실패'` 였다 — 키움 OCX 가 거절한 갈래는
      // `error` 가 없고 `result` 가 음수라, 사유를 통째로 버리고 「취소 실패」만 띄웠다.
      // 판정은 `manualOrderFailText` 한 벌.
      else toastOrderFail(manualOrderFailText({ kind: 'cancel', result: r }))
    } catch (e) {
      // 타임아웃이면 **취소가 접수됐을 수도 있다** — 「실패」라고 말하면 고객은 취소 안
      // 된 줄 알고 그대로 둔다(§178). 그래서 창도 닫지 않는다(닫으면 «끝났다»로 읽는다).
      toastOrderFail(manualOrderFailText({ kind: 'cancel', result: null, error: e }))
    } finally {
      setCancelSending(false)
    }
  }

  // ★브리지가 끊기면 스토어가 더 이상 안 바뀐다 = 리렌더가 없다★ 그래서 '멈췄다'는
  // 판정을 화면이 스스로 다시 해야 한다. 표시용 시계일 뿐이라 10초면 충분하고,
  // 창이 가려지면 멈춘다(저사양 PC — `setVisibleInterval`).
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => setVisibleInterval(() => setNow(Date.now()), 10_000), [])

  // ── 장 상태 — 미체결 표의 [정정]·[취소] 옆에 말하기 위한 것이다(조각 ᵒᵐᶜ-b¹) ──
  // ★옆 칸과 «같은 진실원본»을 쓴다★ 백엔드 `GET /api/market/session` 하나다
  // (`OrderPanel:92` 와 같은 함수). 요일·시각으로 다시 계산하면 두 패널이 한 화면에서
  // 서로 다른 장 상태를 말하게 되고, 그건 지금 고치려는 것보다 나쁘다.
  // ★묻는 시장은 `kr_stock` 하나다★ 이 표는 키움 브리지 장부뿐이라 코인·해외주식
  // 주문은 애초에 여기 없다(바로 위 `pendingAccountScope`·`orderListRowsScopeNote` 가
  // 그 사정을 적는 자리다). 없는 것에 대해 장 상태를 말하지 않는다.
  // 못 받으면 `null` 이고 그때는 한 글자도 안 바뀐다(§178).
  const [marketSession, setMarketSession] = useState<MarketSessionResponse | null>(null)
  useEffect(() => {
    let cancelled = false
    const load = async () => {
      const data = await fetchMarketSession('kr_stock')
      if (!cancelled) setMarketSession(data)
    }
    load()
    // 1분이면 09:00 개장·15:30 마감 경계를 놓치지 않는다. 창이 가려지면 멈춘다.
    const stop = setVisibleInterval(load, 60_000)
    return () => { cancelled = true; stop() }
  }, [])

  // 검색은 타자마다 때리지 않는다 — 저사양 PC 에서 상시 요청은 그대로 비용이다.
  useEffect(() => {
    if (portfolioTab !== 'watchlist' || addMode === 'kr_stock') return
    const q = searchQuery.trim()
    if (q.length < 1) { setSearchHits([]); setSearchReason(''); return }
    let cancelled = false
    setSearching(true)
    const t = window.setTimeout(async () => {
      try {
        const res = await searchPaperStocks(q, 12, addMode)
        if (cancelled) return
        setSearchHits(res.items.map((it) => ({ code: it.code, name: it.name })))
        setSearchReason(res.available ? (res.items.length === 0 ? res.reason : '') : res.reason)
      } catch (e) {
        if (cancelled) return
        // 없는 목록을 지어내지 않는다 — 실패는 실패라고 적는다(§178).
        setSearchHits([])
        setSearchReason(apiErrorText(e, '종목 목록을 불러오지 못했습니다.'))
      } finally {
        if (!cancelled) setSearching(false)
      }
    }, 300)
    return () => { cancelled = true; window.clearTimeout(t) }
  }, [searchQuery, addMode, portfolioTab])

  const addWatch = (code: string, name?: string) => {
    const c = code.trim()
    if (!c) return
    if (name) {
      rememberWatchlistName(c, name)
      setWatchNames((m) => ({ ...m, [c]: name }))
    }
    if (!watchlist.includes(c)) setWatchlist([...watchlist, c])
  }

  // 수익현황 — 당일 체결내역으로 **낼 수 있는 것만** 낸다.
  // 옛 자리에서 오늘/이번달 실현손익(항상 +0)·승률(항상 100.0%)·총 실현손익(실은
  // 매도대금)을 만들어 내던 계산을 걷어냈다. 왜 낼 수 없는지는 `executionSummary.ts`.
  const execSummary = executionSummary(orders)

  // ★실현손익은 **다른 재료**로 낸다★ 위 타일의 재료(브리지 `/executions`)에는 매입
  // 평균단가가 없어 손익을 낼 수 없다. 백엔드 청산 집계(`GET /api/account/profit`)는
  // KST 날짜로 자른 일별 실현손익을 준다 — 그걸 쓴다.
  // ★폴링을 늘리지 않는다★ 수익현황 탭을 **열 때 한 번만** 받는다(저사양 PC 원칙).
  const [realizedRows, setRealizedRows] = useState<ProfitRecord[] | null>(null)
  const [realizedLoading, setRealizedLoading] = useState(false)
  // ★이 숫자를 언제 받았는지★ 위 게이트가 '탭을 열 때 한 번' 이라, 탭을 열어 둔 채
  // 매매하면 그 사이 청산된 것이 여기 안 들어온다. `ProfitTrendChart` 와 **같은 한 벌**
  // (`profitFetchedAt`)을 쓴다 — 두 벌로 두면 같은 화면에서 두 문구가 갈린다.
  // ★위 `ordersFresh` 줄과 섞지 않는다★ 저건 브리지 체결내역의 신선도이고 이건
  // 백엔드 청산 집계의 것이다. 재료가 다르므로 줄도 각자 자기 구역 안에 둔다.
  const [realizedFetchedAt, setRealizedFetchedAt] = useState<number | null>(null)
  const [realizedReloadTick, setRealizedReloadTick] = useState(0)
  const [realizedReloadFailed, setRealizedReloadFailed] = useState(false)
  // ★못 불러온 «까닭»★ `fetchProfitHistory` 가 들고 온 한 문장을 그대로 담는다.
  // 모르는 회에는 `null` 이고, 그때만 원인을 고르지 않는 한 벌이 뜬다(§178).
  const [realizedFailReason, setRealizedFailReason] = useState<string | null>(null)
  // 한 번이라도 받았으면 새로고침 실패로 화면을 비우지 않는다 — 낡은 값이라도
  // 기준 시각을 달고 보여 주는 편이 빈 화면보다 정직하다.
  const realizedLoadedOnceRef = useRef(false)
  useEffect(() => {
    if (portfolioTab !== 'profit') return
    let alive = true
    setRealizedLoading(true)
    // ★창 길이를 '이번달 1일 ~ 오늘' 로 맞춰 요청한다★ 30 고정이던 동안은 31일인 달의
    // 말일에 그 달 1일이 창 밖으로 밀려 '이번달 실현손익' 을 아예 낼 수 없었다.
    // 최소 30 은 지키므로 옆 칸('최근 N일')이 좁아지지 않는다.
    fetchProfitHistory(daysToCoverMonth(kstDateKey(new Date()))).then(({ rows: data, reason }) => {
      if (!alive) return
      if (data) {
        setRealizedRows(data)
        setRealizedFetchedAt(Date.now())
        setNow(Date.now())
        setRealizedReloadFailed(false)
        setRealizedFailReason(null)
        realizedLoadedOnceRef.current = true
      } else if (realizedLoadedOnceRef.current) {
        // 새로고침만 실패했다 — 이미 받아 둔 값과 그 기준 시각은 그대로 둔다.
        setRealizedReloadFailed(true)
      } else {
        setRealizedFailReason(reason)
        setRealizedRows(null)
      }
      setRealizedLoading(false)
    })
    return () => { alive = false }
  }, [portfolioTab, realizedReloadTick])
  // ★기준 시각 줄★ 못 받았으면(`null`) 줄 자체가 없다 — 없는 시각을 지어내지 않는다.
  const realizedFetchedNote = profitFetchedAtNote(realizedFetchedAt, now)
  const realized = realizedProfitSummary(realizedRows, kstDateKey(new Date(now)))

  const tabs = [
    { id: 'balance', label: '잔고' },
    // ★탭 이름을 여기서만 짓지 않는다(2026-09-19 · 조각 ᶜᵖⁿ-b⁶ᵃ⁴ʸ³ᵃ¹)★ 주문 결과
    //   문구(`bridgeOrderAcceptedText`)가 이 두 표를 글자로 가리키게 됐다 — 두 곳이
    //   따로 글자를 가지면 탭 이름을 고친 날 문구만 옛 이름을 가리킨다.
    { id: 'filled', label: ORDER_LIST_TAB_LABEL.filled },
    { id: 'pending', label: ORDER_LIST_TAB_LABEL.pending },
    { id: 'strategy', label: '전략' },
    // ★탭 이름을 여기서만 짓지 않는다(2026-09-23 · 조각 ᵈʳᵛ-o¹ᵇ)★ 조건검색의
    //   「관심종목이 없습니다」 안내가 이 탭을 글자로 가리킨다 — 두 곳이 따로 글자를
    //   가지면 탭 이름을 고친 날 안내만 옛 이름을 가리킨다(위 두 줄과 같은 이유).
    { id: 'watchlist', label: WATCHLIST_TAB_LABEL },
    { id: 'profit', label: '수익현황' },
    { id: 'trend', label: '수익추이' },
  ] as const

  // ★단순평균을 걷어냈다★ 예전엔 `Σ profitRate / n` 이라 10만원어치 +50% 와
  // 1,000만원어치 −10% 가 같은 무게로 들어가, 실제 −950,000원인 계좌에 **+20.00%**
  // 를 초록으로 찍고 바로 옆 총평가손익과 한 화면 안에서 모순됐다.
  // 이제 증권사가 준 총수익률 → 매입금액 가중 → (둘 다 없으면) 표기 안 함 순이다.
  // ★서버 경로는 증권사 «합계» 칸을 받지 않는다★ `/stock-balance` 는 보유 줄만 주므로
  // 합계를 `null` 로 두고 보유에서 가중 계산한다(`accountProfit` 의 ② 갈래).
  const serverPositions = serverPortfolio.positions ?? []
  const balanceRows = serverBalanceEligible ? serverPositions : positions
  const account = serverBalanceEligible
    ? accountProfit({ totals: null, positions: serverPositions })
    : accountProfit({ totals: balanceTotals, positions })
  const totalProfit = account.profit
  const totalProfitRate = account.rate
  // 잔고를 못 읽은 화면과 보유분이 없는 화면을 구분한다 — 없는 값에 0 을 찍지 않는다.
  // ★서버 경로의 사정은 서버 경로의 말로★ `balanceUnloadedReason` 은 브리지 전용
  // (`bridge_down`/`not_connected`)이라 그대로 쓰면 「키움 브리지 확인」이 나간다.
  const balanceState = serverBalanceEligible
    ? serverBalanceSummaryState({
      loaded: serverPortfolio.positionsLoaded,
      positionCount: serverPositions.length,
      reason: serverPortfolio.reason,
    })
    : balanceSummaryState({ loaded: positionsLoaded, positionCount: positions.length, unloadedReason: balanceUnloadedReason })
  // 체결내역을 못 읽은 화면과 당일 거래가 없는 화면을 구분한다 — 잔고와 같은 결함,
  // 다른 실패 지점(`/executions`)이라 문구도 따로다.
  const profitState = profitSummaryState({
    loaded: ordersLoaded, orderCount: orders.length, unloadedReason: executionsUnloadedReason,
  })
  // 화면에 떠 있는 값이 **언제 기준인지**. 브리지가 끊기면 값은 마지막 것 그대로
  // 남아 현재 값처럼 읽힌다 — 값은 지우지 않고 기준시각과 멈춘 시간을 함께 낸다.
  // ★장 마감 뒤에는 이 시각이 거짓이다(조각 ㋿¹⁹⁵ᶠ′³ᶜ¹⁗⁗)★ 브리지가 `opw00018` 을
  // 단락시키고도 캐시를 `ok:true` 로 그대로 주므로 `setPositions` 는 1초마다 계속 돌고
  // `positionsUpdatedAt` 은 매초 지금이 된다 — 값은 장중 마지막으로 읽은 것인데
  // 화면만 「방금 기준」이라고 말한다. 그 회에는 시각 대신 사정을 말한다.
  // ★개장 전은 마감과 다른 회다(조각 ㋿¹⁹⁵ᶠ′³ᶜ¹⁗⁶′ᵇ¹)★ 그때는 `market_closed` 가
  // `false` 라 `opw00018` 이 그대로 나가고 증권사가 답한다 — 기준시각은 참이다.
  // 다만 그 응답의 시세 계열(평가금액·손익·수익률)만 직전 정규장 값이라 그것만 밝힌다.
  // ★체결 쪽(`ordersFresh`)에는 안 넘긴다★ `opt10076` 은 시세에서 나오는 칸이 없다.
  // 서버 경로는 브리지의 장 마감 단락이 없다 — 값을 실제로 받은 시각만 말한다.
  const balanceFresh = serverBalanceEligible
    ? freshnessState({ updatedAt: serverPortfolio.updatedAt, now })
    : balanceFreshnessState({ updatedAt: positionsUpdatedAt, now, marketClosed: bridgeMarketClosed, marketSession: bridgeMarketSession })
  // ★체결내역(`/executions`)도 같은 자리에서 함께 얼어붙는다(조각 ㋿¹⁹⁵ᶠ′³ᶜ¹⁗⁵)★
  // `opt10076` 도 `trcode not in ("opt10081",)` 에 걸려 단락되는데 `get_executions` 는
  // 캐시를 `ok:true` 로 그대로 주므로 `setOrders` 가 1초마다 돌아 이 시각이 매초
  // 지금이 된다. 이 한 줄이 체결·미체결·수익현황 **세 탭**의 기준줄을 함께 바꾼다.
  const ordersFresh = ordersFreshnessState({ updatedAt: ordersUpdatedAt, now, marketClosed: bridgeMarketClosed })
  // 장이 닫혀 있을 때만 선다. 열려 있거나 세션을 못 받았으면 `null` — 종전 화면 그대로다.
  const pendingClosed = pendingActionsClosedNotice(marketSession, new Date(now))
  // 브리지가 밝힌 서버 종류(모의투자/실서버). 모르면 `null` — 아무것도 안 그린다(§178).
  // ★조각 ⓐ-3ᵖ³⁸ᵈ³★ 「체결」 한 곳만 말하던 것을 세 표로 넓혔다. 잔고(`positions`)·
  // 체결·미체결(`orders`)은 **전부 같은 키움 브리지 장부**다 — 셋 다 `parseBridgeBalance`
  // 가 읽는 그 `/balance` 응답과 같은 로그인에서 나온다(`setPositions`·`setOrders` 호출부는
  // `useBridgePortfolio`·`useBridgeWS` 뿐이고, 서버 종류도 같은 응답에 실려 온다).
  // 표마다 고객이 오해하는 것이 달라 문구도 표마다 다르다.
  // ★그 값이 «지금» 것인지도 함께 넘긴다(조각 ⓐ-3ᵖ³⁸ᵈ³ˣ¹)★ `useBridgePortfolio` 는
  // `/balance` 가 `ok` 일 때만 `setBridgeServerKind` 를 부른다 — 브리지가 내려가거나
  // (`bridge_down`) 키움 로그인이 풀리면(`not_connected`) 스토어에는 마지막으로 본 값이
  // 남는데, 종전 문구는 그것을 「지금 … 로그인해 있습니다」라고 현재로 단언했다.
  // 바로 윗줄(`balanceFresh`)이 「N분 전」이라고 말하는 화면에서 아랫줄만 「지금」이면
  // 고객은 연결이 살아 있는 줄로 읽는다(§178). 사정을 아는 자리는 여기뿐이라 여기서 준다.
  const serverKindNote = bridgeServerKindNote(bridgeServerKind, 'filled', balanceUnloadedReason)
  const balanceServerKindNote = bridgeServerKindNote(bridgeServerKind, 'balance', balanceUnloadedReason)
  const pendingServerKindNote = bridgeServerKindNote(bridgeServerKind, 'pending', balanceUnloadedReason)
  // ★조각 ᵃ²′²¹★ 위 세 고지는 «어느 서버인가» 를 가른다. 그런데 같은 서버 안에서도
  // 브리지는 키움 계좌 **하나에만** 로그인한다 — 잔고·총평가손익·보유종목 수가 전부
  // 그 한 계좌 몫인데 이 탭에는 그 근거가 0건이었다(직전 조각 `59590c1f3` 이 조건검색에만
  // 붙였다). 계좌 목록을 못 읽었으면 `null` 이라 한 글자도 안 바뀐다(§178).
  const accountScopeNote = bridgeAccountScopeNote(
    bridgeAccounts, bridgeAccountNo, positions.length, bridgeLinkLost(balanceUnloadedReason),
  )
  // ★서버 경로 잔고가 어느 계좌의 것인지★ 브리지처럼 「여러 계좌 중 하나」가 아니라
  // 선택한 그 인스턴스의 broker 에게 직접 물은 값이다. 다만 모의/실계좌 구분은 알린다.
  // 서버가 안 밝히면(`null`) 아무 말도 안 한다(§178).
  const serverAccountNote = serverBalanceEligible
    ? serverBalanceAccountNote(serverPortfolio.isMock)
    : null

  return (
    <div className="panel h-full flex flex-col">
      <div className="panel-header shrink-0 overflow-x-auto">
        <div className="flex gap-0.5 min-w-max">
          {tabs.map((t) => (
            <button
              key={t.id}
              className={`tab-btn whitespace-nowrap ${portfolioTab === t.id ? 'active' : ''}`}
              onClick={() => setPortfolioTab(t.id)}
            >
              {t.label}
            </button>
          ))}
        </div>
      </div>

      <div className="flex-1 overflow-auto">
        {paperMode ? (
          <PaperPortfolioTabs tab={portfolioTab} />
        ) : (
        <>
        {portfolioTab === 'balance' && (
          <div>
            {/* Summary — 값이 있을 때만. 미연결/보유 0 에 `+0`·`+0.00%` 를 찍지 않는다(§178). */}
            {balanceState.showStats && (
            <div className="grid grid-cols-3 gap-1 p-2">
              <div className="bg-navy-800 rounded p-2 text-center">
                <div className="text-xxs text-slate-500">총평가손익</div>
                {totalProfit === null ? (
                  <div className="text-xs font-mono font-bold text-slate-500">—</div>
                ) : (
                  <div className={`text-xs font-mono font-bold ${totalProfit >= 0 ? 'text-profit' : 'text-loss'}`}>
                    {totalProfit >= 0 ? '+' : ''}{totalProfit.toLocaleString()}
                  </div>
                )}
              </div>
              <div className="bg-navy-800 rounded p-2 text-center">
                <div className="text-xxs text-slate-500">수익률</div>
                {/* 값이 없으면 0 을 찍지 않는다 — 아래에 이유를 밝힌다(§178). */}
                {totalProfitRate === null ? (
                  <div className="text-xs font-mono font-bold text-slate-500">—</div>
                ) : (
                  <div className={`text-xs font-mono font-bold ${totalProfitRate >= 0 ? 'text-profit' : 'text-loss'}`}>
                    {totalProfitRate >= 0 ? '+' : ''}{totalProfitRate.toFixed(2)}%
                  </div>
                )}
              </div>
              <div className="bg-navy-800 rounded p-2 text-center">
                <div className="text-xxs text-slate-500">보유종목</div>
                <div className="text-xs font-mono font-bold text-slate-200">{balanceRows.length}종목</div>
              </div>
            </div>
            )}
            {balanceState.showStats && account.rate === null && (
              <p className="px-2 pb-2 text-[0.625rem] leading-relaxed text-slate-500">
                {serverBalanceEligible ? SERVER_ACCOUNT_RATE_UNAVAILABLE_NOTE : ACCOUNT_RATE_UNAVAILABLE_NOTE}
              </p>
            )}
            {/* 값이 언제 기준인지 - 끊긴 뒤 남은 옛 값을 현재처럼 읽지 않게 한다. */}
            <FreshnessLine state={balanceFresh} />
            {/* Table */}
            <table className="w-full">
              <thead>
                <tr className="bg-navy-800 text-xxs text-slate-500">
                  <th className="text-left px-2 py-1">종목</th>
                  <th className="text-right px-2 py-1">수량</th>
                  <th className="text-right px-2 py-1">평균가</th>
                  {/* 손익·수익률을 한 칸에 위아래로 둔다 — 5칸이면 좁은 메인열에서 표가
                      통째로 넘쳐 가로 스크롤에 덮였다(실측: 배율 130% 32px · 145% 91px,
                      최소창 1280 + 호가/주문열 드래그 최대 340/420). 값은 하나도 안 뺐다. */}
                  <th className="text-right px-2 py-1">손익 / 수익률</th>
                </tr>
              </thead>
              <tbody>
                {balanceState.note && (
                  <tr>
                    <td colSpan={4} className="px-2 py-6 text-center text-xs text-slate-500">
                      {balanceState.note}
                    </td>
                  </tr>
                )}
                {balanceRows.map((p) => (
                  <tr key={p.code} className="border-b border-navy-800 hover:bg-navy-800 cursor-pointer transition-colors">
                    <td className="px-2 py-1.5">
                      <div className="text-xs text-slate-200">{p.name}</div>
                      <div className="text-xxs text-slate-500 font-mono">{p.code}</div>
                    </td>
                    <td className="text-right px-2 py-1.5 text-xs font-mono text-slate-300">{p.quantity}</td>
                    <td className="text-right px-2 py-1.5 text-xs font-mono text-slate-300">{p.avgPrice.toLocaleString()}</td>
                    <td className="text-right px-2 py-1.5">
                      <div className={`text-xs font-mono ${p.profit >= 0 ? 'text-profit' : 'text-loss'}`}>
                        {p.profit >= 0 ? '+' : ''}{p.profit.toLocaleString()}
                      </div>
                      <div className={`text-xxs font-mono ${p.profitRate >= 0 ? 'text-profit' : 'text-loss'}`}>
                        {p.profitRate >= 0 ? '+' : ''}{p.profitRate.toFixed(2)}%
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            {/* ★조각 ⓐ-3ᵖ³⁸ᵈ³★ 이 잔고·평가손익이 **어느 서버 계좌의 것인지** 말한다.
                브리지는 한 번에 키움 한 계좌에만 로그인하므로 위 숫자는 전부 그 서버 것이다.
                모의투자 평가금액을 자기 재산으로 읽으면 고객이 가진 돈을 잘못 안다.
                브리지가 안 실어 주면(옛 exe·원문이 빈 값) `null` 이라 아무것도 안 그린다. */}
            {/* ★서버 경로 계좌에는 이 고지를 그리지 않는다(Q-180 잔여)★ 브리지의 서버
                종류는 **키움 로그인**의 것이고, 이 화면의 잔고는 그 계좌 것이 아니다. */}
            {!serverBalanceEligible && balanceServerKindNote && (
              <div className={`mt-1 px-2 pb-1 text-xxs ${balanceServerKindNote.live ? 'text-warn' : 'text-slate-500'}`}>
                {balanceServerKindNote.stale ? '🔌 ' : balanceServerKindNote.live ? '⚠️ ' : '🧪 '}{balanceServerKindNote.text}
              </div>
            )}
            {/* ★조각 ᵃ²′²¹★ 같은 서버 안에서도 브리지는 키움 «한 계좌» 에만 로그인한다.
                위 잔고·총평가손익·보유종목 수는 그 한 계좌 몫인데 표는 계좌를 가리지 않고
                그렸다 — 특히 보유 0일 때 「연동된 계좌에 보유 종목이 없습니다」는 나머지
                계좌 보유까지 없는 것으로 읽힌다(§178 — 「없다」가 아니라 「안 봤다」다).
                계좌 목록을 못 읽은 회는 `null` 이라 아무것도 안 그린다. */}
            {!serverBalanceEligible && accountScopeNote && (
              <div className={`px-2 pb-1 text-xxs ${accountScopeNote.empty ? 'text-warn' : 'text-slate-500'}`}>
                🏦 {accountScopeNote.text}
              </div>
            )}
            {/* ★서버 경로 잔고의 계좌 고지★ 브리지의 「키움 한 계좌」 고지 대신 이 자리에 선다. */}
            {serverAccountNote && (
              <div className={`px-2 pb-1 text-xxs ${serverAccountNote.mock ? 'text-warn' : 'text-slate-500'}`}>
                {serverAccountNote.mock ? '🧪 ' : '🏦 '}{serverAccountNote.text}
              </div>
            )}
          </div>
        )}

        {portfolioTab === 'filled' && (() => {
          // ★못 읽은 것과 없는 것을 가른다★ 판정은 순수 함수에 있다(`orderListState`).
          const filledEmpty = orderListState({
            tab: 'filled', loaded: ordersLoaded,
            orderCount: orders.length, visibleCount: orders.length,
            unloadedReason: executionsUnloadedReason,
          })
          const moreNote = executedMoreNote({
            hasMore: ordersHasMore, loaded: ordersLoaded, visibleCount: orders.length,
          })
          const filledScope = orderListRowsScopeNote(filledEmpty)
          // ★조각 ᵈʳᵛ-h⁴ᵐ⁶¹ᵐⁱˢ⁽¹¹⁾ — 「여기엔 안 나옵니다」 뒤에 **어디서 보라**를 붙인다★
          // 형제 탭「미체결」과 같은 막다른 골목이었다. 다만 이 탭은 아래 칸
          // (`renderInstanceFills`)을 **가리키지 않는다** — 그 칸은 예약매매·코인 봇
          // 체결만 읽고 손으로 난 주문은 거기 없다(`instanceFills` 꼬리말이 그렇게
          // 적어 둔다). 빈손으로 보내지 않으려고 바깥 앱 한 벌로만 말한다(§178).
          const filledScopeText = orderListFilledScopeText()
          // ★조각 ᵃ²′²¹ᵇ★ 위 두 고지는 «어느 장부인가»(국내주식만)와 «어느 서버인가»
          // (모의/실서버)를 가른다. 그런데 같은 서버 안에서도 브리지는 키움 «한 계좌» 에만
          // 로그인하고 `opt10076` 은 계좌번호 하나짜리 TR 이다 — 이 표의 체결은 전부 그 한
          // 계좌 것인데 근거가 0건이었다. 계좌 목록을 못 읽었으면 `null`(§178).
          const filledAccountScope = bridgeOrderAccountScopeNote(
            bridgeAccounts, bridgeAccountNo, 'filled', filledEmpty.kind,
            bridgeLinkLost(balanceUnloadedReason),
          )
          return (
          <>
          <FreshnessLine state={ordersFresh} />
          <table className="w-full">
            <thead>
              <tr className="bg-navy-800 text-xxs text-slate-500">
                {/* ★조각 ㋷′★ `시간`을 종목 아래로 내려 6칸 → 5칸. 145% 배율 + 호가·주문열을
                    드래그 최대로 벌린 배치에서 표가 25px 넘쳐 맨 오른쪽 `상태` 가 화면 밖으로
                    밀려났다(ETF 처럼 이름이 긴 종목 — 내장 pair_trading 전략이 KODEX 인버스를
                    쓴다). 잔고 표(조각 ㋷)와 같은 처방이고, 같은 표의 `종목`칸이 이미 종목명·
                    코드를 위아래로 두고 있어 새 모양이 아니다. */}
                <th className="text-left px-2 py-1">종목 / 시간</th>
                <th className="text-center px-2 py-1">구분</th>
                <th className="text-right px-2 py-1">수량</th>
                <th className="text-right px-2 py-1">가격</th>
                <th className="text-center px-2 py-1">상태</th>
              </tr>
            </thead>
            <tbody>
              {filledEmpty.note && (
                <tr>
                  <td colSpan={5} className="px-2 py-6 text-center text-xs text-slate-500">
                    {filledEmpty.note}
                    {/* ★조각 ㋿¹⁹⁵ᵈ²★ 「없습니다」가 **어느 장부에서** 없는 것인지 함께 말한다.
                        이 표는 키움 브리지 국내주식 내역만 본다 — 해외주식·코인·파생 주문은
                        `placeInstanceOrder` 로 가서 여기 안 뜬다. 조회해서 0건일 때만 붙는다. */}
                    {filledEmpty.scopeNote && (
                      <div className="mt-1 text-xxs text-slate-600">{filledScopeText}</div>
                    )}
                    {/* ★서버 고지는 여기 두지 않는다★ 표 아래 한 줄(아이콘·색 있는 쪽)이
                        0건일 때도 그려지므로, 여기 두면 **같은 문장이 위아래로 두 번** 떴다. */}
                  </td>
                </tr>
              )}
              {orders.map((o) => (
                <tr key={o.id} className="border-b border-navy-800 hover:bg-navy-800 transition-colors">
                  <td className="px-2 py-1.5">
                    <div className="text-xs text-slate-200">{o.name}</div>
                    <div className="text-xxs font-mono text-slate-500">{o.time}</div>
                  </td>
                  <td className={`px-2 py-1.5 text-xs text-center font-semibold ${o.type === 'buy' ? 'text-profit' : 'text-loss'}`}>
                    {o.type === 'buy' ? '매수' : '매도'}
                  </td>
                  <td className="px-2 py-1.5 text-xs font-mono text-right text-slate-300">{o.quantity}</td>
                  <td className="px-2 py-1.5 text-xs font-mono text-right text-slate-300">{o.price.toLocaleString()}</td>
                  <td className="px-2 py-1.5 text-center">
                    <span className={`text-xxs px-1.5 py-0.5 rounded ${o.status === 'filled' ? 'bg-profit/20 text-profit' : o.status === 'pending' ? 'bg-warn/20 text-warn' : 'bg-slate-700 text-slate-400'}`}>
                      {o.status === 'filled' ? '체결' : o.status === 'pending' ? '대기' : '취소'}
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          {/* ★조각 ㋿¹⁹⁵ᵈ¹ᵃ²′¹ᵃ¹′★ 이 표는 증권사가 준 **첫 목록**뿐이다.
              브리지는 연속조회를 걸지 않는다(`bridge_server.py` `CommRqData(..., 0, ...)`).
              증권사가 「더 있다」고 한 응답을 받았을 때만 붙는다 — 모르면 아무 말도 안 한다. */}
          {moreNote && (
            <div className="mt-1 px-2 text-xxs text-slate-600">{moreNote}</div>
          )}
          {/* ★조각 ㋿¹⁹⁵ᵈ²ᵃ★ 줄이 **있을** 때도 어느 장부를 봤는지 말한다.
              0건일 때는 앞 회차(㋿¹⁹⁵ᵈ²)가 이미 붙였는데, 체결 몇 건이 떠 있는
              화면은 오히려 '다 보고 있다' 로 읽힌다 — 해외주식·코인·파생 체결은
              브리지 장부에 없는데도. 자리·모양은 바로 위 `moreNote` 와 같은 한 벌. */}
          {filledScope && (
            <div className="mt-1 px-2 text-xxs text-slate-600">{filledScopeText}</div>
          )}
          {/* ★조각 ⓐ-3ᵖ³⁸ᵈ★ 범위(국내주식만)는 위에서 말했다. 여기서 말하는 것은
              그 국내주식 장부가 **어느 서버의 것인지** 다 — 브리지는 한 번에 키움
              한 계좌에만 로그인하므로 이 표의 체결은 전부 그 서버 것이다.
              브리지가 안 실어 주면(옛 exe·원문이 빈 값) `null` 이라 아무것도 안 그린다. */}
          {serverKindNote && (
            <div className={`mt-1 px-2 text-xxs ${serverKindNote.live ? 'text-warn' : 'text-slate-500'}`}>
              {serverKindNote.stale ? '🔌 ' : serverKindNote.live ? '⚠️ ' : '🧪 '}{serverKindNote.text}
            </div>
          )}
          {/* ★조각 ᵃ²′²¹ᵇ★ 같은 서버 안의 «계좌 수». 잔고 표(조각 ᵃ²′²¹)와 같은 사실이고
              모양도 같은 한 벌(🏦)이다. 조회해서 0건인 회는 노랑으로 세운다 —
              「당일 체결이 없습니다」를 다른 계좌 체결까지 없는 것으로 읽는 자리다. */}
          {filledAccountScope && (
            <div className={`mt-1 px-2 text-xxs ${filledAccountScope.empty ? 'text-warn' : 'text-slate-500'}`}>
              🏦 {filledAccountScope.text}
            </div>
          )}
          {/* ★조각 ᶜᵖⁿ-b⁶ᵃ⁴ʸ²ᵈ³³ᶜ★ 위 고지들은 「여기엔 없다」로 끝났다 — 그 바로 아래에서
              예약매매가 낸 체결을 실제로 보여 준다. 형제 탭 「미체결」 과 같은 자리·같은 모양. */}
          {renderInstanceFills()}
          </>
          )
        })()}

        {portfolioTab === 'pending' && (() => {
          const pending = orders.filter((o) => o.status === 'pending')
          // ★'읽었는가' 는 `pending` 이 아니라 `orders` 전체로 판정한다★
          // 전량 체결된 날은 체결내역을 멀쩡히 읽고도 `pending` 이 0 이다.
          const pendingEmpty = orderListState({
            tab: 'pending', loaded: ordersLoaded,
            orderCount: orders.length, visibleCount: pending.length,
            unloadedReason: executionsUnloadedReason,
          })
          const pendingScope = orderListRowsScopeNote(pendingEmpty)
          // ★조각 ᵈʳᵛ-h⁴ᵐ⁶¹ᵐⁱˢ⁽¹⁰⁾ — 「여기엔 안 나옵니다」 뒤에 **어디서 보라**를 붙인다★
          // 위 `ORDER_LIST_SCOPE_NOTE` 는 여태 거기서 끝났다. 바로 아래 「증권사·거래소
          // 미체결 주문」 칸이 그 주문을 이미 그리고 있어도 고지는 그 칸을 안 가리켰고,
          // 칸이 안 서는 회(물어볼 계좌가 아니다 · 로그인 전 · 조회 실패)에는 고객이 갈
          // 곳이 한 곳도 없었다 — 안 보여서 한 번 더 내면 실자금 이중주문이다.
          // 판정·문장은 `orderListState` 한 벌이고 폰 문장 글자 그대로다.
          const pendingScopeText = orderListScopeText(
            orderListScopePanelFor(openOrders, openOrdersAssetClass),
          )
          // ★조각 ᵃ²′²¹ᵇ — 여기가 세 표 중 가장 급하다★ 「미체결 주문이 없습니다」를 다른
          // 키움 계좌에 낸 주문까지 없는 것으로 읽으면 같은 주문을 한 번 더 낸다(실서버면
          // 실자금 이중주문). 그리고 다른 계좌 주문은 이 표의 [취소]·[정정] 로 되돌릴 수도
          // 없다. 계좌 목록을 못 읽었으면 `null` 이라 한 글자도 안 바뀐다(§178).
          const pendingAccountScope = bridgeOrderAccountScopeNote(
            bridgeAccounts, bridgeAccountNo, 'pending', pendingEmpty.kind,
            bridgeLinkLost(balanceUnloadedReason),
          )
          // 표에 그려질 줄 중 하나라도 칸을 못 채웠으면 그 사유를 표 밑에 한 번만 낸다.
          const pendingBridgeNote = pending.map((o) => pendingOrderRowView(o).note).find((t) => t) ?? null
          if (pendingEmpty.note) {
            // 빈 화면에도 기준시각을 낸다 - '지금 미체결이 없다' 와 '3시간 전엔 없었다' 는
            // 고객이 할 일이 다르다(취소·정정을 못 하고 지나간다).
            return (
              <div>
                <FreshnessLine state={ordersFresh} />
                <div className="p-4 text-center text-xs text-slate-500">
                  {pendingEmpty.note}
                  {/* ★조각 ㋿¹⁹⁵ᵈ²★ 미체결 탭이 더 급하다 — 방금 낸 코인·해외주식 주문이
                      안 보여 '안 들어갔구나' 로 읽고 한 번 더 내면 실자금 이중주문이 된다. */}
                  {pendingEmpty.scopeNote && (
                    <div className="mt-1 text-xxs text-slate-600">{pendingScopeText}</div>
                  )}
                  {/* ★조각 ⓐ-3ᵖ³⁸ᵈ³★ 0건일 때가 더 급하다 — 실서버에 주문을 냈는데 모의투자
                      화면을 보고 있으면 「미체결이 없습니다」를 '안 들어갔다' 로 읽고 한 번 더
                      낸다. 어느 서버를 보고 있는지 여기서 말한다. */}
                  {pendingServerKindNote && (
                    <div className={`mt-1 text-xxs ${pendingServerKindNote.live ? 'text-warn' : 'text-slate-500'}`}>
                      {pendingServerKindNote.stale ? '🔌 ' : pendingServerKindNote.live ? '⚠️ ' : '🧪 '}{pendingServerKindNote.text}
                    </div>
                  )}
                  {/* ★조각 ᵃ²′²¹ᵇ★ 0건일 때가 가장 급하다 — 다시 내면 이중주문이 된다. */}
                  {pendingAccountScope && (
                    <div className={`mt-1 text-xxs ${pendingAccountScope.empty ? 'text-warn' : 'text-slate-500'}`}>
                      🏦 {pendingAccountScope.text}
                    </div>
                  )}
                </div>
                {/* ★조각 ᶜᵖⁿ-b⁶ᵃ⁴ʸ²ᵈ³³ — 0건 화면이 가장 급하다★ 「미체결 주문이
                    없습니다」를 방금 낸 코인·해외주식 주문까지 없는 것으로 읽고 한 번
                    더 내면 실자금 이중주문이다. 위 꼬리줄은 「여기엔 안 나옵니다」까지만
                    말하고 끝났다 — 이제 그 주문을 **이 자리에서** 보여 준다. */}
                {renderInstanceOpenOrders()}
              </div>
            )
          }
          return (
            <>
            <FreshnessLine state={ordersFresh} />
            {/* ★조각 ᵒᵐᶜ-b¹★ 미체결 줄이 실제로 있을 때만 적는다 — 되돌릴 것이 없는
                화면에 「정정·취소는 …」를 띄우면 그냥 소음이다. 옆 3열의 「장 마감 —
                지금 낸 주문은 접수되지 않을 수 있습니다」를 **이 표의 버튼까지**
                가리키는 말로 읽던 것을 여기서 가른다(`lib/orderPanelClosed`).
                버튼은 막지 않는다 — 문구만이다. */}
            {pendingClosed && (
              <div className="mx-2 mt-1 rounded border border-sky-500/40 bg-sky-500/10 px-2 py-1.5 text-xxs leading-relaxed text-sky-200">
                <p className="font-semibold">{pendingClosed.title}</p>
                <p className="text-sky-200/80">{pendingClosed.when}</p>
                <p className="text-sky-200/80">{pendingClosed.tail}</p>
                {pendingClosed.caveat && <p className="text-sky-200/50">{pendingClosed.caveat}</p>}
              </div>
            )}
            <table className="w-full">
              <thead>
                <tr className="bg-navy-800 text-xxs text-slate-500">
                  {/* ★조각 ㋷′★ 같은 이유로 5칸. 이쪽은 44px 넘쳐 `취소` 버튼이 밀려났다 —
                      주문을 못 물리는 화면이라 체결 탭보다 급했다. */}
                  <th className="text-left px-2 py-1">종목 / 시간</th>
                  <th className="text-center px-2 py-1">구분</th>
                  <th className="text-right px-2 py-1">수량</th>
                  <th className="text-right px-2 py-1">가격</th>
                  {/* ★칸을 늘리지 않고 한 칸에 둘을 넣는다★ 이 표는 이미 44px 이
                      넘쳐 본 자리다(위 주석). [정정] 은 [취소] 옆에 붙인다. */}
                  <th className="text-center px-2 py-1">정정 / 취소</th>
                </tr>
              </thead>
              <tbody>
                {pending.map((o) => {
                  // ★수량·가격 칸은 `o.quantity`·`o.price` 가 아니다★ 그 둘은 폴링
                  //  경로에서 키움 `체결량`·`체결가` 라 미체결 줄에서는 둘 다 0 이다. 이 표가
                  //  말해야 하는 것은 **남은 수량**과 **주문가**다(`lib/pendingOrderRow`).
                  const view = pendingOrderRowView(o)
                  // ★정정은 수량과 가격이 **둘 다** 있어야 말이 된다★ 하나라도 모르면
                  //  버튼을 막고 왜 막혔는지 적는다(`lib/pendingModifyPlan`).
                  const mplan = pendingModifyPlan(o)
                  // ★「수량」 칸이 남은 수량이라 ⟪이미 붙은 몫⟫ 을 적을 자리가 0곳이었다★
                  //  근거·문장은 `lib/pendingOrderRow` 의 `pendingPartialFillNote` 머리말에
                  //  있다. 칸을 늘리지 않고 **줄 밑 전폭 한 줄**로 말한다 — 이 표는 이미
                  //  44px 넘쳐 여섯 칸에서 다섯 칸으로 줄여 본 자리다(위 thead 주석).
                  //  체결량을 모르거나 0 이면 0픽셀이고 종전 화면과 한 글자도 다르지 않다.
                  const partialNote = pendingPartialFillNote(o)
                  return (
                  <Fragment key={o.id}>
                  <tr className={`${partialNote ? '' : 'border-b border-navy-800 '}hover:bg-navy-800 transition-colors`}>
                    <td className="px-2 py-1.5">
                      <div className="text-xs text-slate-200">{o.name}</div>
                      <div className="text-xxs font-mono text-slate-500">{o.time}</div>
                    </td>
                    <td className={`px-2 py-1.5 text-xs text-center font-semibold ${o.type === 'buy' ? 'text-profit' : 'text-loss'}`}>
                      {o.type === 'buy' ? '매수' : '매도'}
                    </td>
                    <td className="px-2 py-1.5 text-xs font-mono text-right text-slate-300">{view.qtyText}</td>
                    <td className="px-2 py-1.5 text-xs font-mono text-right text-slate-300">{view.priceText}</td>
                    <td className="px-2 py-1.5">
                      <div className="flex items-center justify-center gap-1">
                      <button
                        disabled={!mplan.canModify || serverRouteNoCancel}
                        title={serverRouteNoCancel ? SERVER_ROUTE_NO_CANCEL_TEXT : (mplan.blockedReason ?? undefined)}
                        onClick={() => {
                          // ★모르는 값으로 실계좌 정정을 내보내지 않는다★ 취소 쪽에서
                          //  한 번 겪은 자리다(`pendingOrderRow` 주석). 판정이 막았으면
                          //  여기서 창조차 열지 않는다.
                          const prompt0 = pendingModifyPromptText({ name: o.name, side: o.type, plan: mplan })
                          if (!mplan.canModify || mplan.qty === null || mplan.currentPrice === null || prompt0 === null) return
                          // 입력창은 앱이 직접 그린다 — `window.prompt` 는 Electron 에서
                          // 던진다(위 `modifyTarget` 주석에 실측을 적어 뒀다).
                          setModifyConfirm(null)   // 지난번 확인 화면을 물려받지 않는다
                          setModifyTarget({
                            id: o.id, code: o.code, name: o.name, type: o.type,
                            filledQty: o.filledQty, plan: mplan, promptText: prompt0,
                          })
                          setModifyPriceInput(String(mplan.currentPrice))
                        }}
                        className="text-xxs bg-navy-700 hover:bg-navy-600 border border-navy-600 text-slate-300 px-1.5 py-0.5 rounded transition-colors disabled:opacity-40 disabled:cursor-not-allowed disabled:hover:bg-navy-700"
                      >
                        정정
                      </button>
                      <button
                        disabled={!view.canCancel || serverRouteNoCancel}
                        title={serverRouteNoCancel ? SERVER_ROUTE_NO_CANCEL_TEXT : (view.blockedReason ?? undefined)}
                        onClick={() => {
                          // ★모르는 수량으로 실계좌 취소를 내보내지 않는다★ 종전에는
                          //  `qty: o.quantity`(= 체결량)가 나갔고, 미체결 주문은 그 값이 0 이라
                          //  브리지 라우트의 `if not b.get("qty")` 에 걸려 **400 으로 되돌아왔다** —
                          //  PC 에서는 미체결 주문을 한 건도 취소할 수 없었다.
                          const confirmText = pendingCancelConfirmText({
                            name: o.name, side: o.type, view, filledQty: o.filledQty,
                          })
                          if (view.cancelQty === null || confirmText === null) return
                          // ★조각 ⓡ-1ᵃ′ᶜ★ 확인창은 앱이 직접 그린다 — 네이티브 `confirm` 은
                          //  렌더러를 막아 그 사이 잔량이 바뀌어도 다시 잴 수 없었다.
                          setCancelTarget({
                            id: o.id, code: o.code, name: o.name, type: o.type,
                            view, confirmText,
                          })
                        }}
                        className="text-xxs bg-loss/20 hover:bg-loss/30 border border-loss/30 text-loss px-2 py-0.5 rounded transition-colors disabled:opacity-40 disabled:cursor-not-allowed disabled:hover:bg-loss/20"
                      >
                        취소
                      </button>
                      </div>
                    </td>
                  </tr>
                  {partialNote && (
                    <tr className="border-b border-navy-800">
                      <td colSpan={5} className="px-2 pb-1.5 text-xxs text-warn leading-relaxed">
                        {partialNote}
                      </td>
                    </tr>
                  )}
                  </Fragment>
                  )
                })}
              </tbody>
            </table>
            {/* WO-D1: 서버 경로 계좌 - 이 표의 [정정]/[취소] 는 막혀 있다. 이유를 화면에 정직하게 적는다. */}
            {serverRouteNoCancel && (
              <div className="mt-1 px-2 text-xxs text-warn">{SERVER_ROUTE_NO_CANCEL_TEXT}</div>
            )}
            {/* ★조각 ㋿¹⁹⁵ᵈ²ᵃ★ 미체결 탭이 더 급하다 — 국내주식 미체결 3건이 떠 있으면
                고객은 '주문 목록을 다 보고 있다' 로 읽는다. 방금 낸 코인·해외주식 주문은
                그중에 없고, 안 보여서 한 번 더 내면 **실자금 이중주문**이다. */}
            {pendingScope && (
              <div className="mt-1 px-2 text-xxs text-slate-600">{pendingScopeText}</div>
            )}
            {/* ★칸을 비워 둔 이유★ 옛 브리지는 남은 수량·주문가를 안 준다. 그때 표는
                `—` 만 남고 취소 버튼이 막히는데, 이유가 없으면 고객은 앱이 고장 난 줄
                안다. 한 줄이라도 못 읽은 칸이 있는 회에만 뜬다(다 읽었으면 안 그린다). */}
            {pendingBridgeNote && (
              <div className="mt-1 px-2 text-xxs text-amber-500/80">{pendingBridgeNote}</div>
            )}
            {/* ★조각 ⓐ-3ᵖ³⁸ᵈ³★ 이 표에는 [정정]·[취소] 버튼이 붙어 있다 — 누르면 그 서버로
                실제 요청이 나간다. 어느 서버의 주문을 물리는 것인지 표 밑에서 말한다. */}
            {pendingServerKindNote && (
              <div className={`mt-1 px-2 text-xxs ${pendingServerKindNote.live ? 'text-warn' : 'text-slate-500'}`}>
                {pendingServerKindNote.stale ? '🔌 ' : pendingServerKindNote.live ? '⚠️ ' : '🧪 '}{pendingServerKindNote.text}
              </div>
            )}
            {/* ★조각 ᵃ²′²¹ᵇ★ 그 서버 안의 «계좌»다. 미체결 3건이 떠 있어도 다른 키움
                계좌에 낸 주문은 여기 없고, 그 주문은 이 표의 [정정]·[취소] 로 물릴 수도
                없다 — 되돌릴 방법이 있는 줄로 읽지 않게 적는다. */}
            {pendingAccountScope && (
              <div className={`mt-1 px-2 text-xxs ${pendingAccountScope.empty ? 'text-warn' : 'text-slate-500'}`}>
                🏦 {pendingAccountScope.text}
              </div>
            )}
            {/* ★조각 ᶜᵖⁿ-b⁶ᵃ⁴ʸ²ᵈ³³ — 줄이 떠 있는 화면이 오히려 더 믿긴다★ 국내주식
                미체결 3건이 보이면 '주문 목록을 다 보고 있다' 로 읽는다. 바로 위
                꼬리줄(`pendingScope`)이 그렇지 않다고 말은 하지만, 그 주문을 **볼 곳**
                까지는 말하지 않았다. 여기 붙는다. */}
            {renderInstanceOpenOrders()}
            </>
          )
        })()}

        {portfolioTab === 'watchlist' && (
          <div className="p-2 space-y-1">
            {/* 무엇을 담을지 — 종전에는 국내 종목코드 입력칸뿐이라 코인을 담을 길이 없었다. */}
            <div className="flex gap-1 mb-1">
              {([
                { id: 'kr_stock', label: '국내주식' },
                { id: 'us_stock', label: '해외주식' },
                { id: 'crypto', label: '코인(원화)' },
              ] as const).map((m) => (
                <button
                  key={m.id}
                  onClick={() => {
                    // 자산군을 바꾸면 이전 검색 결과를 지운다 — 코인 결과가 남은 채
                    // '해외주식'으로 바꾸면 엉뚱한 종목을 담게 된다.
                    setAddMode(m.id)
                    setSearchQuery('')
                    setSearchHits([])
                    setSearchReason('')
                  }}
                  className={`px-2 py-1 text-xxs rounded border transition-colors ${
                    addMode === m.id
                      ? 'bg-alpha-500/20 border-alpha-500/40 text-alpha-300'
                      : 'bg-navy-800 border-navy-600 text-slate-400 hover:text-slate-200'
                  }`}
                >{m.label}</button>
              ))}
            </div>

            {/* 추가 입력 — 국내주식은 코드 직접 입력 */}
            {addMode === 'kr_stock' && (
              <div className="flex gap-1 mb-2">
                <input
                  type="text"
                  value={watchInput}
                  onChange={(e) => setWatchInput(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' && watchInput.trim()) {
                      addWatch(watchInput.trim())
                      setWatchInput('')
                    }
                  }}
                  placeholder="종목코드 (예: 005930) Enter"
                  className="flex-1 bg-navy-800 border border-navy-600 rounded px-2 py-1 text-xxs text-slate-200 focus:outline-none focus:border-alpha-500"
                />
                <button
                  onClick={() => {
                    if (watchInput.trim()) {
                      addWatch(watchInput.trim())
                      setWatchInput('')
                    }
                  }}
                  className="px-2 bg-blue-600/20 border border-blue-500/30 text-blue-400 text-xxs rounded"
                >+</button>
              </div>
            )}

            {/* 코인·해외주식은 코드를 외울 수 없다 — 이름·티커로 찾아서 담는다. */}
            {addMode !== 'kr_stock' && (
              <div className="mb-2">
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder={PAPER_SEARCH_PLACEHOLDER[addMode]}
                  className="w-full bg-navy-800 border border-navy-600 rounded px-2 py-1 text-xxs text-slate-200 focus:outline-none focus:border-alpha-500"
                />
                {searching && (
                  <div className="text-xxs text-slate-500 px-1 pt-1">찾는 중…</div>
                )}
                {!searching && searchReason && (
                  <div className="text-xxs text-slate-500 px-1 pt-1">{searchReason}</div>
                )}
                {!searching && searchHits.length > 0 && (
                  <div className="mt-1 max-h-40 overflow-y-auto border border-navy-600 rounded divide-y divide-navy-700">
                    {searchHits.map((hit) => {
                      const already = watchlist.includes(hit.code)
                      return (
                        <button
                          key={hit.code}
                          disabled={already}
                          onClick={() => { addWatch(hit.code, hit.name); setSearchQuery('') }}
                          className={`w-full flex items-center justify-between px-2 py-1.5 text-left ${
                            already ? 'opacity-50 cursor-default' : 'hover:bg-navy-700'
                          }`}
                        >
                          <span className="text-xxs text-slate-200">{hit.name}</span>
                          <span className="text-xxs text-slate-500 font-mono">
                            {already ? '담김' : hit.code}
                          </span>
                        </button>
                      )
                    })}
                  </div>
                )}
                <div className="text-xxs text-slate-500 px-1 pt-1">
                  {addMode === 'crypto'
                    ? '업비트 원화마켓 종목입니다. '
                    : '미국 나스닥·뉴욕·아멕스 상장 종목입니다. '}
                  담으면 조건검색의 내 관심종목 스캔에도 함께 들어갑니다.
                </div>
              </div>
            )}

            {watchlist.length === 0 && (
              <div className="text-xxs text-slate-500 text-center py-4">관심 종목을 추가하세요</div>
            )}
            {watchlist.map((code) => {
              // 이름은 ① 담을 때 거래소가 준 것 ② 국내 상장표 순으로 푼다.
              // 둘 다 없으면 **코드를 그대로** 보여준다 — 이름을 지어내지 않는다(§178).
              const name = watchNames[code] || CODE_TO_NAME[code] || code
              const badge = WATCH_BADGE[watchlistAssetOf(code)]
              return (
                <div
                  key={code}
                  className="flex items-center justify-between bg-navy-800 rounded-lg px-3 py-2 hover:bg-navy-700 cursor-pointer transition-colors group"
                  onClick={() => {
                    setSelectedStock({ code, name, price: 0, change: 0, changeRate: 0, volume: 0 })
                    window.dispatchEvent(new CustomEvent('alpha:request-subscribe', { detail: { code } }))
                  }}
                >
                  <div>
                    <div className="text-xs text-slate-200 flex items-center gap-1">
                      {name}
                      {badge && (
                        <span className={`px-1 rounded border text-xxs ${badge.cls}`}>{badge.label}</span>
                      )}
                    </div>
                    <div className="text-xxs text-slate-500 font-mono">{code}</div>
                  </div>
                  <button
                    onClick={(e) => {
                      e.stopPropagation()
                      setWatchlist(watchlist.filter((c) => c !== code))
                    }}
                    className="opacity-0 group-hover:opacity-100 text-xxs text-slate-500 hover:text-loss transition-opacity"
                  >
                    삭제
                  </button>
                </div>
              )
            })}
          </div>
        )}

        {portfolioTab === 'profit' && (
          <>
            {/* 이 타일은 브리지 `orders` 로 만든다 — 브리지가 끊기면 마지막 값에 멈춘
                채 지금 값처럼 읽힌다. 값은 지우지 않고 언제 기준인지만 더한다.
                한 번도 못 읽었으면 `ordersUpdatedAt` 이 null 이라 아무것도 안 그린다. */}
            <FreshnessLine state={ordersFresh} />
            <div className="p-2 space-y-2">
              {!profitState.showStats && (
                <p role="status" className="px-1 py-6 text-center text-xs text-slate-500">
                  {profitState.note}
                </p>
              )}
              {profitState.showStats && (
              <div className="grid grid-cols-2 gap-2">
                {/* ★손익 색(초록·빨강)을 쓰지 않는다★ 이건 손익이 아니라 오간 금액이다.
                    옛 타일은 매도대금에 `>= 0` 을 걸어 **항상 초록 +** 였다. */}
                <div className="bg-navy-800 rounded-lg p-3">
                  <div className="text-xxs text-slate-500 mb-1">당일 매도금액</div>
                  <div className="text-sm font-bold font-mono text-slate-200">
                    {execSummary.sellAmount.toLocaleString()}
                  </div>
                </div>
                <div className="bg-navy-800 rounded-lg p-3">
                  <div className="text-xxs text-slate-500 mb-1">당일 매수금액</div>
                  <div className="text-sm font-bold font-mono text-slate-200">
                    {execSummary.buyAmount.toLocaleString()}
                  </div>
                </div>
                <div className="bg-navy-800 rounded-lg p-3">
                  <div className="text-xxs text-slate-500 mb-1">매도 체결</div>
                  <div className="text-sm font-bold font-mono text-slate-200">{execSummary.sellCount}건</div>
                </div>
                <div className="bg-navy-800 rounded-lg p-3">
                  <div className="text-xxs text-slate-500 mb-1">매수 체결</div>
                  <div className="text-sm font-bold font-mono text-slate-200">{execSummary.buyCount}건</div>
                </div>
              </div>
              )}
              {profitState.showStats && (
              <div className="text-xxs text-slate-500 mt-2 px-1 leading-relaxed">
                ※ 증권사 당일 체결내역 기준입니다. 실현손익·승률은 매입 평균단가가 있어야
                산출되는데 이 내역에는 단가가 없어 여기서는 내지 않습니다 —
                <span className="text-slate-400"> 실현손익은 아래</span>에서 보실 수 있습니다.
              </div>
              )}

              {/* ── 실현손익 ────────────────────────────────────────────────────
                  ★위 타일과 재료가 다르다★ 위는 증권사 브리지 당일 체결내역,
                  여기는 백엔드 청산 집계(`GET /api/account/profit`, KST 일별)다.
                  그래서 **브리지가 꺼져 있어도 이 값은 나온다** — `profitState`
                  게이트 밖에 두는 이유다(브리지 상태로 이 숫자를 숨기면 거짓이다). */}
              <div className="border-t border-navy-700 pt-2">
                <div className="text-xxs text-slate-500 mb-1.5 px-1">실현손익</div>
                {/* 이 줄은 **아래 실현손익 값만** 가리킨다 — 위 체결 타일은 브리지에서
                    따로 오고 그쪽 신선도는 맨 위 `FreshnessLine` 이 이미 말한다. */}
                {realizedFetchedNote && (
                  <div className="flex items-center flex-wrap gap-x-2 gap-y-0.5 px-1 mb-1.5 text-xxs">
                    <span className={realizedFetchedNote.stale ? 'text-warn' : 'text-slate-500'}>
                      {realizedFetchedNote.text}
                    </span>
                    {realizedFetchedNote.stale && (
                      <span className="text-slate-500">그 뒤의 청산은 아직 반영되지 않았습니다.</span>
                    )}
                    <button
                      type="button"
                      onClick={() => setRealizedReloadTick((t) => t + 1)}
                      disabled={realizedLoading}
                      className="ml-auto px-2 py-0.5 rounded border border-navy-600 bg-navy-800 text-slate-300 hover:text-slate-100 hover:bg-navy-700 disabled:opacity-50"
                    >
                      {realizedLoading ? '받는 중…' : '새로고침'}
                    </button>
                    {realizedReloadFailed && (
                      <span className="w-full text-warn">
                        새로고침에 실패했습니다 — 위 기준 시각의 값을 그대로 두고 있습니다.
                      </span>
                    )}
                  </div>
                )}
                {realizedLoading && realizedRows === null ? (
                  <p className="px-1 py-4 text-center text-xs text-slate-500">
                    실현손익 불러오는 중…
                  </p>
                ) : realized.state === 'unloaded' ? (
                  <p role="status" className="px-1 py-4 text-center text-xs text-slate-500">
                    {/* ★원인을 «고르지» 않는다(2026-09-20, 조각 ᵈʳᵛ-g⁶ᵃ²′)★ 아는 회에는
                        서버·클라이언트가 알려 온 사유를 그대로 싣고, 모르는 회에만
                        `realized.note`(= 원인을 안 고르는 한 벌)가 뜬다. */}
                    {realizedFailReason ? realizedUnloadedNote(realizedFailReason) : realized.note}
                  </p>
                ) : (
                  <>
                    <div className="grid grid-cols-2 gap-2">
                      <div className="bg-navy-800 rounded-lg p-3">
                        <div className="text-xxs text-slate-500 mb-1">오늘 실현손익</div>
                        {/* ★못 찾은 것과 0 원을 다르게 말한다★ 오늘 날짜가 창에 없으면
                            0 을 찍지 않는다 — 그건 집계된 적 없는 숫자다(§178). */}
                        {realized.today === null ? (
                          /* ★거기서 끊지 않는다★ 창의 끝 날짜를 알면 "집계는 …까지입니다"
                             가 함께 붙는다 — 고객이 자기 PC 날짜를 의심할 근거가 된다.
                             모르면 예전과 한 글자도 같다(`todayMissingNoteText`). */
                          <div className="text-xxs text-slate-500 leading-relaxed">{realized.todayNote}</div>
                        ) : (
                          <div className={`text-sm font-bold font-mono ${realized.today >= 0 ? 'text-profit' : 'text-loss'}`}>
                            {realizedAmountText(realized.today)}
                          </div>
                        )}
                        {/* ── 위 숫자에 섞인 «연습으로 낸 돈» ──────────────────
                            ★위 숫자에서 빼지 않는다 — 갈라 말할 뿐이다★ 빼면 그
                            청산이 화면에서 통째로 사라진다. 모의투자 계좌의 예약매매도
                            같은 집계에 더해져 내려오므로, 밝히지 않으면 이 칸이 연습으로
                            번 돈을 **실계좌 실현손익**이라 말하는 셈이다(§178).
                            ★연습분이 없으면 줄 자체가 없다★ 0건·못 가름·구버전 백엔드는
                            빈 문자열이라, 실계좌만 굴린 고객의 화면은 예전과 한 글자도
                            같다. 문구·판정은 폰(`realizedScope.todayPaperNote`)과 같은
                            한 벌이고 `check_qty_text_parity.py` 가 그것을 못질한다. */}
                        {realized.todayPaperNote && (
                          <div className="text-xxs text-slate-500 mt-1 leading-relaxed">
                            {realized.todayPaperNote}
                          </div>
                        )}
                        {/* ── 위 숫자가 ⟪확정된 수인가⟫ ───────────────────────
                            ★위 숫자에서 빼지 않는다 — 갈라 말할 뿐이다★ 확정 전
                            손익을 빼 버리는 것도 거짓이다(연습분 줄과 같은 규약).
                            실전 엔진은 매도가 **접수(ack)만 된** 회에도 행을 청산으로
                            닫고 `realized_pnl` 을 ⟪그 시점 현재가⟫ 로 적으므로, 진짜
                            체결가가 확인되면 이 칸의 수가 **말없이 바뀐다** — 밝히지
                            않으면 가정값을 확정된 실현손익이라 말하는 셈이다(§178).
                            ★문장은 서버가 지은 것을 그대로 쓴다★ 전 기간 카드·폰
                            「통합 포트폴리오」·텔레그램 `/잔고`·`/수익`·AI 코파일럿과
                            한 벌이다(글머리 `⚠ ` 까지 같다).
                            ★확정뿐이면 줄 자체가 없다★ 0건·구버전 백엔드는 빈
                            문자열이라 대다수 고객의 화면은 예전과 한 글자도 같다. */}
                        {realized.todayUnconfirmedNote && (
                          <div className="text-xxs text-warn mt-1 leading-relaxed">
                            {realized.todayUnconfirmedNote}
                          </div>
                        )}
                      </div>
                      <div className="bg-navy-800 rounded-lg p-3">
                        {/* ★'이번달' 이라 부르지 않는다★ 창이 '오늘 ~ 29일 전' 이라
                            31일인 달의 말일에는 1일이 창 밖으로 밀린다. 받은 날 수를
                            그대로 이름에 쓴다. */}
                        <div className="text-xxs text-slate-500 mb-1">최근 {realized.days}일 실현손익</div>
                        <div className={`text-sm font-bold font-mono ${realized.window >= 0 ? 'text-profit' : 'text-loss'}`}>
                          {realizedAmountText(realized.window)}
                        </div>
                        {/* ★어느 날부터 어느 날까지인지 밝힌다★ '최근 N일' 만으로는
                            증권사 명세와 맞춰 볼 수 없고, 서버 집계가 밀리면 창이
                            통째로 과거인데도 '오늘까지' 로 읽힌다. 구간을 모르면
                            빈 문자열이라 줄 자체가 안 그려진다(§178). */}
                        {realized.windowNote && (
                          <div className="text-xxs text-slate-500 mt-1 leading-relaxed">{realized.windowNote}</div>
                        )}
                        {/* ── 이 합계에 섞인 «연습으로 낸 돈» ──────────────────
                            ★위 숫자에서 빼지 않는다 — 갈라 말할 뿐이다★ 바로 옆
                            [오늘 실현손익] 칸은 이미 연습분을 밝히는데 이 칸은 안
                            밝혀서, 같은 화면 안에서 오늘 것만 갈라지고 어제 것은
                            섞인 채였다(§178). 연습분이 없거나 백엔드가 한 날이라도
                            못 갈랐으면 빈 문자열이라 줄 자체가 안 그려진다 —
                            실계좌만 굴린 고객의 화면은 예전과 한 글자도 같다.
                            문구·판정은 폰(`realizedScope.windowPaperNote`)과 같은
                            한 벌이고 `check_qty_text_parity.py` 가 그것을 못질한다. */}
                        {realized.windowPaperNote && (
                          <div className="text-xxs text-slate-500 mt-1 leading-relaxed">
                            {realized.windowPaperNote}
                          </div>
                        )}
                        {/* ── 이 합계가 ⟪확정된 수인가⟫ ────────────────────────
                            ★위 숫자에서 빼지 않는다 — 갈라 말할 뿐이다★ 바로 옆
                            [오늘 실현손익] 칸은 2026-10-08 부터 ⚠ 를 세우는데 이
                            칸은 **같은 창의 같은 행들을 더한 수**인데 0글자였다 —
                            오늘 섞인 확정 전 청산은 밝히고 어제 섞인 것은 안 밝히는,
                            한 상자 안에서 앞뒤가 다른 상태였다(§178). 실전 엔진은
                            매도가 **접수(ack)만 된** 회에도 행을 청산으로 닫고
                            `realized_pnl` 을 ⟪그 시점 현재가⟫ 로 적으므로, 진짜
                            체결가가 확인되면 이 합계가 **말없이 바뀐다**.
                            ★글자는 서버가 지은 오늘 줄과 같은 꼴이다★ 건수만 창
                            합계로 바뀐다 — 문구·판정은 폰
                            (`realizedScope.windowUnconfirmedNote`)과 같은 한 벌이고
                            `check_qty_text_parity.py` 가 못질한다.
                            ★확정뿐이면 줄 자체가 없다★ 0건·구버전 백엔드(건수 칸이
                            없다)는 빈 문자열이라 대다수 고객의 화면은 예전과 한
                            글자도 같다. */}
                        {realized.windowUnconfirmedNote && (
                          <div className="text-xxs text-warn mt-1 leading-relaxed">
                            {realized.windowUnconfirmedNote}
                          </div>
                        )}
                      </div>
                      {/* ── 이번달 실현손익 ──────────────────────────────────
                          ★종전에는 이 칸이 없었다★ 창이 30 고정이라 31일인 달의 말일에
                          그 달 1일이 창 밖으로 밀렸고, 하루 빠진 값을 '이번달' 이라
                          부르는 것이 거짓이라 아예 내지 않았다. 이제 화면이 창 길이를
                          맞춰 요청한다. 그래도 **받은 날짜**로 1일을 덮었는지 판정하고
                          (구버전 백엔드·집계 지연), 못 덮었으면 숫자 대신 사유를 낸다. */}
                      {(realized.month !== null || realized.monthMissingNote) && (
                        <div className="bg-navy-800 rounded-lg p-3 col-span-2">
                          <div className="text-xxs text-slate-500 mb-1">이번달 실현손익</div>
                          {realized.month === null ? (
                            <div className="text-xxs text-slate-500 leading-relaxed">{realized.monthMissingNote}</div>
                          ) : (
                            <div className={`text-sm font-bold font-mono ${realized.month >= 0 ? 'text-profit' : 'text-loss'}`}>
                              {realizedAmountText(realized.month)}
                            </div>
                          )}
                          {realized.monthNote && (
                            <div className="text-xxs text-slate-500 mt-1 leading-relaxed">{realized.monthNote}</div>
                          )}
                          {/* ── 이 달 합계에 섞인 «연습으로 낸 돈» ────────────
                              ★위 숫자에서 빼지 않는다 — 갈라 말할 뿐이다★ 바로 위
                              두 칸([오늘]·[최근 N일])은 이미 연습분을 밝히는데 이
                              가운데 칸만 안 밝혀서, 한 화면 안에서 앞뒤가 달랐다
                              (§178). 타일이 사유를 내는 갈래·연습분 0건·백엔드가 그
                              달의 한 날이라도 못 가른 경우는 빈 문자열이라 줄 자체가
                              안 그려진다 — 실계좌만 굴린 고객의 화면은 예전과 한
                              글자도 같다. 문구·판정은 폰(`realizedScope.monthPaperNote`)
                              과 같은 한 벌이고 `check_qty_text_parity.py` 가 못질한다. */}
                          {realized.monthPaperNote && (
                            <div className="text-xxs text-slate-500 mt-1 leading-relaxed">
                              {realized.monthPaperNote}
                            </div>
                          )}
                          {/* ── 이 달 합계가 ⟪확정된 수인가⟫ ────────────────
                              ★위 숫자에서 빼지 않는다 — 갈라 말할 뿐이다★ 바로 위
                              두 칸([오늘]·[최근 N일])은 ⚠ 를 세우는데 이 가운데 칸만
                              0글자였다(§178). 타일이 사유를 내는 갈래·0건·구버전
                              백엔드는 빈 문자열이라 줄 자체가 안 그려진다. 문구·판정은
                              폰(`realizedScope.monthUnconfirmedNote`)과 같은 한 벌이고
                              `check_qty_text_parity.py` 가 못질한다. */}
                          {realized.monthUnconfirmedNote && (
                            <div className="text-xxs text-warn mt-1 leading-relaxed">
                              {realized.monthUnconfirmedNote}
                            </div>
                          )}
                        </div>
                      )}
                    </div>
                    {/* ── 환산 고지 ────────────────────────────────────────
                        ★위 카드 셋의 «원» 이 환산된 값이라는 것을 여기서 밝힌다★
                        미국주식·글로벌선물 청산은 달러로 쌓이고 백엔드가 원화로
                        환산해 내려준다. 종전에는 이 사실도 적용 환율도 [수익추이]
                        탭에만 있어서, 이 탭만 보는 고객은 증권사 명세의 달러 손익과
                        화면의 원화를 맞춰 볼 수 없었다.
                        ★환산이 없었으면 줄 자체가 없다★ 국내주식만 굴린 고객에게
                        '환산했습니다' 는 그 자체가 거짓이다(§178) — 빈 문자열이면
                        예전과 한 글자도 같다. 문구·판정은 [수익추이] 탭과 같은
                        한 벌(`realizedProfitSummary`)이다. */}
                    {realized.fxNote && (
                      <div className="text-xxs text-slate-500 mt-2 px-1 leading-relaxed">
                        {realized.fxNote}
                      </div>
                    )}
                    <div className="text-xxs text-slate-500 mt-2 px-1 leading-relaxed">
                      ※ {REALIZED_SCOPE_NOTE}
                      <span className="text-slate-400"> 날짜별 추이는 [수익추이] 탭</span>에 있습니다.
                    </div>
                  </>
                )}
              </div>
            </div>
          </>
        )}

        {portfolioTab === 'strategy' && (
          <StrategyRunList />
        )}

        {portfolioTab === 'trend' && (
          <ProfitTrendChart />
        )}
        </>
        )}
      </div>

      {/* ── 미체결 주문 «취소» 확인창 ──────────────────────────────────────
          ★네이티브 `confirm` 을 대신한다★ 그 창은 렌더러 스레드를 막아, 떠 있는
          동안 1초 폴링이 멈춘다 — 고객이 머뭇거린 만큼 잔량이 낡고, [확인] 뒤에는
          다시 잴 기회조차 없었다(`lib/pendingOrderRow` 의 ⓡ-1ᵃ′ᶜ 주석에 실측).
          문구는 한 글자도 새로 만들지 않았다 — `pendingCancelConfirmText` 가
          만들어 준 것을 그대로 그린다. */}
      {/* ── 두 창의 경고 줄 글자 크기 ── (조각 ᵈʳᵛ-ᵖᶠᵏᵏᵐᵈˡ⑵ · 2026-10-14)
          ★아래 여섯 줄의 글자 크기는 rem 이다 — px 고정값이 아니다★
          11px = 0.6875rem 이라 **배율 100% 에서 바뀌는 픽셀이 0** 이고, 접근성 배율
          (115/130/145%)에서만 11 → 12.65 → 14.3 → 15.95px 로 같이 커진다. 종전에는
          px 고정이라, 큰글씨를 켠 고객에게 ⟪호가 단위 · 호가 어긋남 · 이 주문이
          사라졌다 · 브리지에 안 닿는다⟫ 를 말하는 줄만 끝까지 11px 에 멈춰 있었다
          (같은 창의 본문 `text-xs`·단추 `text-xs` 는 rem 이라 커졌다).
          ★창에 `max-h-*`·`overflow-y-auto` 를 주지 않았다 — 안 재고 뺀 것이 아니다★
          `_measure_pfmodal.cjs`(미추적, 뼈대는 `_measure_envmodal.cjs`)로 빌드된 실제
          CSS 를 물려 **144조합**(창높이 720/800/900 x 배율 100/115/130/145 x 네 갈래 x
          전/후/후+스크롤)을 쟀다. 올린 뒤 최악 상자는 **456.45px**(창 최소높이 720)로,
          잘린 픽셀 **0/48** · [정정 보내기]·[주문 취소] 가 화면 밖인 조합 **0/48** 이다.
          즉 오늘 내용으로는 스크롤이 필요하지 않다 — 없는 문제를 고치지 않는다(§178).
          경고 줄이 더 늘어나는 회차는 BACKLOG `ᵈʳᵛ-ᵖᶠᵏᵏᵐᵈˡ` 의 실측을 다시 돌려라. */}
      {cancelTarget && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/60"
          onClick={() => { if (!cancelSending) setCancelTarget(null) }}
        >
          <div
            className="bg-navy-900 border border-navy-600 rounded-lg shadow-xl w-[22rem] max-w-[92vw] p-4"
            onClick={(e) => e.stopPropagation()}
            onKeyDown={(e) => {
              if (e.key === 'Escape') { e.preventDefault(); if (!cancelSending) setCancelTarget(null) }
            }}
          >
            <div className="text-xs text-slate-200 whitespace-pre-line leading-relaxed">
              {cancelTarget.confirmText}
            </div>
            {/* ★조각 ⓡ-1ᵃ′ᶜ★ 창을 열어 둔 사이에 그 주문이 바뀌면 여기서 막는다.
                이 창이 든 수량은 이미 틀린 수라 «고쳐서» 보낼 수 없다 — 무엇이
                달라졌는지만 적고 다시 열게 한다(§178). */}
            {cancelFresh.note && (
              <div className="mt-2 text-[0.6875rem] text-amber-300 leading-relaxed">
                ⚠️ {cancelFresh.note}
              </div>
            )}
            {/* ★조각 ᵈʳᵛ-h⁴ᵐ⁶¹ᵐⁱˢ⑷ᶜᵏ★ 그리고 「이 취소가 **나가기는 하는가**」.
                위 `cancelFresh` 와 다른 것을 말한다 — 저쪽은 «이 줄이 아직 그 줄인가»,
                여기는 «요청이 브리지까지 가기는 하는가»다. 닿아 있으면 `null` 이라
                한 글자도 안 바뀐다. 문구 앞에 이미 ⚠ 가 있어 겹쳐 붙이지 않는다. */}
            {cancelSendReach && (
              <div className="mt-2 text-[0.6875rem] text-amber-300 leading-relaxed">
                {cancelSendReach}
              </div>
            )}
            <div className="flex justify-end gap-2 mt-4">
              <button
                disabled={cancelSending}
                onClick={() => setCancelTarget(null)}
                className="text-xs px-3 py-1.5 rounded bg-navy-700 hover:bg-navy-600 border border-navy-600 text-slate-300 disabled:opacity-40"
              >
                닫기
              </button>
              <button
                autoFocus
                disabled={cancelSending || !cancelFresh.fresh}
                title={cancelFresh.note ?? undefined}
                onClick={() => { void submitCancel() }}
                className="text-xs px-3 py-1.5 rounded bg-loss/80 hover:bg-loss text-white disabled:opacity-40 disabled:cursor-not-allowed disabled:hover:bg-loss/80"
              >
                {cancelSending ? '전송 중…' : '주문 취소'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ── 미체결 주문 «정정» 입력창 ──────────────────────────────────────
          ★`window.prompt` 를 대신한다★ Electron 은 prompt 를 던지므로(위
          `modifyTarget` 주석의 실측) [정정] 을 눌러도 아무 일도 일어나지 않았다.
          문구·판정은 한 글자도 새로 만들지 않았다 — `pendingModifyPlan` 이
          만들어 준 것을 그대로 그린다. */}
      {modifyTarget && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/60"
          onClick={() => { if (!modifySending) closeModify() }}
        >
          <div
            className="bg-navy-900 border border-navy-600 rounded-lg shadow-xl w-[22rem] max-w-[92vw] p-4"
            onClick={(e) => e.stopPropagation()}
            onKeyDown={(e) => {
              // 확인 화면에서는 입력칸이 없어 Esc 를 받을 자리가 여기뿐이다.
              if (e.key === 'Escape' && modifyConfirm) {
                e.preventDefault()
                if (!modifySending) setModifyConfirm(null)   // 한 칸 뒤로 — 창은 안 닫는다
              }
            }}
          >
            <div className="text-xs text-slate-200 whitespace-pre-line leading-relaxed">
              {/* ★조각 ⓡ-1ᵃ′ᶜ²★ 2단계에서는 종전 네이티브 `confirm` 이 띄우던
                  그 문구를 그대로 그린다(`pendingModifyConfirmText`). */}
              {modifyConfirm ? modifyConfirm.text : modifyTarget.promptText}
            </div>
            {/* ★조각 ⓡ-1ᵇ¹★ [-]/[+] 는 «호가 한 칸» 이다(대역 경계에서 칸을
                건너뛰지 않는다 — `lib/krxTick`). 방향키 ↑↓ 도 같은 한 칸이다. */}
            <div className={`mt-3 flex items-center gap-2 ${modifyConfirm ? 'hidden' : ''}`}>
              <button
                type="button"
                disabled={modifySending || modifyTickBasis === null}
                onClick={() => bumpModifyPrice(-1)}
                aria-label="호가 한 칸 내리기"
                className="shrink-0 w-8 h-8 rounded bg-navy-700 hover:bg-navy-600 border border-navy-600 text-slate-200 text-sm disabled:opacity-40"
              >
                −
              </button>
              <input
                autoFocus
                type="text"
                inputMode="numeric"
                value={modifyPriceInput}
                disabled={modifySending}
                onChange={(e) => setModifyPriceInput(e.target.value)}
                onKeyDown={(e) => {
                  // ★Enter 는 «보내기» 가 아니라 «확인 화면 열기» 다★ 조각 ⓡ-1ᵃ′ᶜ²
                  //  전에는 여기서 곧장 네이티브 confirm 으로 갔다.
                  if (e.key === 'Enter') { e.preventDefault(); reviewModify() }
                  // Esc 는 창을 닫는다 — prompt 를 그냥 닫던 것과 같다(아무 말도 안 한다).
                  else if (e.key === 'Escape') { e.preventDefault(); if (!modifySending) closeModify() }
                  else if (e.key === 'ArrowUp') { e.preventDefault(); if (!modifySending) bumpModifyPrice(1) }
                  else if (e.key === 'ArrowDown') { e.preventDefault(); if (!modifySending) bumpModifyPrice(-1) }
                }}
                className="flex-1 min-w-0 bg-navy-800 border border-navy-600 rounded px-2 py-1.5 text-sm font-mono text-right text-slate-100 focus:outline-none focus:border-blue-500 disabled:opacity-50"
                placeholder="새 주문가(원)"
              />
              <button
                type="button"
                disabled={modifySending || modifyTickBasis === null}
                onClick={() => bumpModifyPrice(1)}
                aria-label="호가 한 칸 올리기"
                className="shrink-0 w-8 h-8 rounded bg-navy-700 hover:bg-navy-600 border border-navy-600 text-slate-200 text-sm disabled:opacity-40"
              >
                +
              </button>
            </div>
            {/* ★모르면 아무 말도 하지 않는다(§178)★ 가격대를 못 읽으면 이 줄은 안 그린다. */}
            {!modifyConfirm && modifyTickHint && (
              <div className="mt-1.5 text-[0.6875rem] text-slate-400">{modifyTickHint}</div>
            )}
            {/* ★경고는 하되 막지는 않는다★ ETF·ETN 은 호가 체계가 달라, 우리가 안다고
                말할 근거가 없는 것으로 고객의 정정을 거부하지 않는다. */}
            {!modifyConfirm && modifyOffTickWarning && (
              <div className="mt-1.5 text-[0.6875rem] text-amber-300 leading-relaxed">
                ⚠️ {modifyOffTickWarning}
              </div>
            )}
            {/* ★조각 ⓡ-1ᵃ′★ 창을 열어 둔 사이에 그 주문이 바뀌면 여기서 막는다.
                이 창이 든 수량은 이미 틀린 수라 «고쳐서» 보낼 수 없다 — 무엇이
                달라졌는지만 적고 다시 열게 한다(§178). */}
            {modifyFresh.note && (
              <div className="mt-2 text-[0.6875rem] text-amber-300 leading-relaxed">
                ⚠️ {modifyFresh.note}
              </div>
            )}
            {/* ★조각 ᵈʳᵛ-h⁴ᵐ⁶¹ᵐⁱˢ⑷ᶜᵏ★ 그리고 「이 정정이 **나가기는 하는가**」.
                ★확인 칸에서만 말한다★ 이 창은 두 단계다(값 입력 → 확인). 값을 고치는
                동안 띄우면 정작 확인할 가격·수량이 밀리고, 다음 누름이 [정정 보내기] 가
                아니라 [확인] 이라 「지금 정정해도」가 그 자리에서는 참이 아니다. */}
            {modifyConfirm && modifySendReach && (
              <div className="mt-2 text-[0.6875rem] text-amber-300 leading-relaxed">
                {modifySendReach}
              </div>
            )}
            <div className="flex justify-end gap-2 mt-4">
              <button
                disabled={modifySending}
                onClick={() => { if (modifyConfirm) setModifyConfirm(null); else closeModify() }}
                className="text-xs px-3 py-1.5 rounded bg-navy-700 hover:bg-navy-600 border border-navy-600 text-slate-300 disabled:opacity-40"
              >
                {modifyConfirm ? '뒤로' : '취소'}
              </button>
              <button
                ref={modifyConfirmBtnRef}
                disabled={modifySending || !modifyFresh.fresh}
                title={modifyFresh.note ?? undefined}
                onClick={() => { if (modifyConfirm) void submitModify(); else reviewModify() }}
                className="text-xs px-3 py-1.5 rounded bg-blue-600 hover:bg-blue-500 text-white disabled:opacity-40 disabled:cursor-not-allowed disabled:hover:bg-blue-600"
              >
                {modifySending ? '전송 중…' : modifyConfirm ? '정정 보내기' : '정정'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
