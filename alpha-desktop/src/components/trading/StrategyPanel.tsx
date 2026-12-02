/**
 * StrategyPanel — 전략매매 패널 (예약매매 엔진 실배선)
 *
 * 2026-07 재배선: 죽은 /api/strategy/main → 실동작 예약매매(ScheduledStrategy).
 * - 전략 목록/상태: listScheduled() 5초 폴링 + 'alpha:strategy-refresh' 즉시 갱신
 * - 등록 즉시 백엔드 엔진이 자동 감시·진입·청산 → '실행/정지' 개념 없음.
 *   pending_entry/entered 상태만 '취소'(cancelScheduled) 노출.
 * - 현재가: 국내주식 인스턴스일 때만 키움 브리지 실시세, 실패 시 '—'
 * - 브리지 직결 수동 주문(매수/분할매도/강제손절)은 국내주식 인스턴스일 때만 노출
 * - 정직 원칙: 미로그인/미연결 시 빈상태. 수치·상태는 전부 백엔드 실데이터.
 */

import { useCallback, useEffect, useState } from 'react'
import { useAppStore } from '../../store/useAppStore'
import { orderBuy, orderSell, fetchQuote } from '../../api/bridge'
// ★WO-D1★ 브리지 갈래는 OCX 인스턴스뿐이다 — 판정은 순수 한 벌(`lib/orderRoute`).
import {
  planManualOrder, SERVER_ROUTE_NO_PRICE_TEXT, SERVER_ROUTE_OTHER_ACCOUNT_TEXT,
} from '../../lib/orderRoute'
import { orderAcceptedText } from '../../lib/orderAcceptedText'
import { orderNotConnectedText } from '../../lib/orderNotConnectedText'
import { backendOrderFailText, backendOrderRejectText } from '../../lib/backendOrderFailText'
import {
  listScheduled,
  cancelScheduled,
  getAuthToken,
  placeInstanceOrder,
  fetchMarketQuote,
  scheduledPnlText,
  scheduledPriceText,
  scheduledQtyText,
  scheduledSizeText,
  fetchVenuesMeta,
  type ScheduledStrategyDto,
} from '../../api/backend'
import { brokerAssetClass } from '../../types'
import { toastSuccess, toastError, toastInfo } from '../Toast'
import { usePolling } from '../../hooks/usePolling'
import { setVisibleInterval } from '../../lib/visibleInterval'
import { scheduledEntryLabel } from '../../lib/scheduledEntry'
import {
  entryFillHintText,
  entryFillQtyPending,
  entryFillAtText,
  entryFillAvgNote,
  entryFillAvgPending,
  entryFillAvgPrefix,
  entryFillBadgeText,
  entryFillCutNote,
  entryFillDerivedNote,
} from '../../lib/entryFillPending'
import {
  manualBuyConfirmText,
  manualBuyTooSmallText,
  manualBuyNoPriceText,
  manualOrderScopeNote,
  manualSellConfirmText,
} from '../../lib/manualOrderConfirm'
import { manualOrderFailText } from '../../lib/manualOrderFailText'
import { bridgeMarketOrderAcceptedText } from '../../lib/bridgeOrderAcceptedText'
import { toastOrderFail } from '../../lib/orderFailToast'
import { apiErrorText } from '../../lib/apiErrorText'
import { toastOpenOrdersLeft } from '../../lib/openOrdersLeft'
import { scheduledCancelConfirmText } from '../../lib/scheduledCancelConfirm'
import { infoFailNote, SCHEDULED_LIST_ROUTE, type InfoFailNote } from '../../lib/infoFailNote'
import {
  finqConditionSavedApplies,
  finqConditionSavedLabel,
  finqConditionSavedNote,
} from '../../lib/finqConditionSaved'
import { dcaCapOverrunNote, dcaDropGateApplies, dcaDropGateListNote, scheduledDropPctText } from '../../lib/dcaPreviewText'
import { trailingSavedGateNote } from '../../lib/trailingGate'
// 「이 실현손익은 아직 확정이 아니다」 한 줄 — 예약매매 패널·매매화면 「전략」 목록·폰 카드와 **같은 한 벌**이다.
import { exitPnlUnconfirmedNote } from '../../lib/scheduledExitPending'
// ★⟪얼마에 팔렸는가⟫ 한 칸 — 접수만 된 회에는 「약 」 을 끼운다(진입 「평단」 과 같은 잣대).
import { exitFillPriceShown, exitFillPricePrefix, exitFillPriceNote, exitFillPricePending } from '../../lib/scheduledExitFillPrice'
// ★왜 청산됐는가★ 예약매매 패널·「전략」 목록·폰 카드가 쓰는 그 한 벌.
import { scheduledExitReasonLabel } from '../../lib/scheduledExitReasonLabel'
import { scheduledExpiredDetailNote } from '../../lib/scheduledExpiredDetailNote'
// ★종가청산(`sell_at_close`) — 판정·문구는 폰·목록과 같은 한 벌★ 이 상세는 그 grep
//   **0건** 이었다(조각 ᵈʳᵛ-ˢᵃᶜˡᵈᵉᵗ). 근거는 `lib/sellAtCloseSaved.ts` 머리말.
import { sellAtCloseSavedNote } from '../../lib/sellAtCloseSaved'
import { halfSellTriggerNote, halfSoldNote } from '../../lib/halfSoldNote'
// ★바로 위 「하락폭 N%」 칸이 ⟪그 N% 를 무엇에서 재는가⟫ 를 0글자로 둔 자리★
//   엔진은 「직전 차수 체결가」 에서 재는데(`_dca_should_add`) 이 상세에는 바로 위
//   상자에 「평단」 이 큰 숫자로 찍혀 있다 — 근거는 `lib/dcaNextTriggerNote.ts` 머리말.
import { dcaNextTriggerNote } from '../../lib/dcaNextTriggerNote'
// ★종가매수(`buy_at_close`) — 판정·문구는 폰·목록과 같은 한 벌★ 이 상세도 그 grep
//   **0건** 이었다(조각 ᵈʳᵛ-ᵇᵃᶜˡᵈᵉᵗ). 근거는 `lib/buyAtCloseSaved.ts` 머리말.
import { buyAtCloseSavedNote } from '../../lib/buyAtCloseSaved'
// 「이 전략은 조건이 맞아도 주문이 증권사로 전송되지 않는다」 한 줄 — 예약매매 패널·매매화면 「전략」 목록·폰 카드와 **같은 한 벌**이다.
import { scheduledRowLiveOrderNote } from '../../lib/scheduledRowLiveOrder'
// 「이 전략은 붙을 수 없는 계좌에 걸려 있어 조건 감시조차 못 한다」 한 줄 — 예약매매 패널·매매화면 「전략」 목록과 **같은 한 벌**이다.
import { scheduledRowDeadNotice } from '../../lib/scheduledRowDead'
import { exitSavedCutLabel, exitSavedCutPct, exitSavedCutPctText, exitSavedCutsAtHoldLine, exitSavedTpPctText, exitSavedTpPrice, exitSavedTpPriceNote } from '../../lib/exitGate'
import { useEnvSettingsStore } from '../../store/useEnvSettingsStore'
import { recursiveCycleExhausted, recursiveCycleNote } from '../../lib/recursiveCycleNote'
// 「이 전략은 어느 거래소로 **몇 시까지** 주문을 내는가」 한 줄 — 예약매매 패널·매매화면 「전략」 목록·폰 카드와 **같은 한 벌**이다.
import {
  scheduledVenueText, scheduledVenueLine, scheduledVenueTodayNote,
  type ScheduledVenueHoursRow,
} from '../../lib/scheduledVenue'
// 「그 거래소 설정이 이 계좌의 증권사로 통하는가」 — 예약매매 패널·매매화면 「전략」 목록·폰 카드와 **같은 한 벌**이다.
import { scheduledRowNxtNote } from '../../lib/scheduledRowNxtNote'
// ★「빌린 돈으로 사는 전략인가」 판정 한 벌 — 목록(`StrategyRunList`)·폰 카드와 같은 것.
import { creditStrategyNote } from '../../lib/creditStrategyNote'
// ★「이 전략은 어떻게 파는가 — 시장가인가 지정가인가」 판정 한 벌(`use_market_exit`).
//   값·고지는 전략마켓 상세 표가 쓰는 그 한 벌(`marketplaceMarketExitRow`)에서 온다.
import { exitOrderTypeSavedNote } from '../../lib/exitOrderTypeSaved'
// ★「고객이 멈춘 것인가, 엔진이 스스로 멈춘 것인가」★ 멈춤 사유 문자열을 사람이 읽을
//   꼴로 다듬는 한 벌 — 예약매매 패널·매매화면 「전략」 목록이 같은 자리에 쓰는 것.
import { cleanPauseNote } from '../../lib/pauseNoteText'
// ★「일시정지 중에도 유효기간은 그대로 흐른다」 한 줄 — 예약매매 패널·매매화면 「전략」 목록·폰 카드와 **같은 한 벌**이다.
import { scheduledPausedExpiryLine } from '../../lib/scheduledPausedExpiry'
// ★유효기간이 지난 뒤에도 보유분을 들고 **살아 있는** 전략 한 줄 — 「전략」 목록과 **같은 한 벌**이다.
import { scheduledExpiredHoldingLine } from '../../lib/scheduledExpiredHolding'
// 그 거절이 **몇 시**에 났는지 — 두 화면이 「마지막 실패 사유」 옆에 쓰는 같은 한 벌.
import { scheduledFailAtLabel, kstTimeLabel, scheduledExpiresLabel, scheduledFilledAtLabel, scheduledExitFilledAtLabel } from '../../lib/scheduledFailAt'
import { enginePulseText } from '../../lib/enginePulse'
// ★「분할 조각이 몇 개 나갔나」·「다음 조각은 언제 나가나」 — 이 상세는 둘 다 grep
//   **0건** 이었다(조각 ᵈʳᵛ-ˢᵖˡⁿˣᵃᵗ ㊃). 매매화면 「전략」 목록·예약매매 패널·폰 카드가
//   쓰는 **그 두 한 벌**을 그대로 부른다 — 사본 0개. 근거는 `lib/splitNextAt.ts` 머리말.
// ★「신규매수가 막혀 있다」 한 줄 — 매매화면 「전략」 목록·예약매매 패널·폰 카드가
//   쓰는 **그 한 벌**이다(사본 0개). 이 상세는 `buy_halted` 를 grep **0건** 이었다.
import { splitTrancheProgressText, buyHaltedLineText } from '../../lib/strategyRunPausedSummary'
import { splitNextAtNote } from '../../lib/splitNextAt'
import { shouldRereadAfterFail, NXT_MEMBERS_RETRY_MS } from '../../lib/rereadAfterFail'
import AutoHoldBadge from './AutoHoldBadge'

// ── 헬퍼 ──────────────────────────────────────────────────────────────────────

// 상태 라벨 — 예약매매 엔진 실상태 (감시/진입/청산 실동작)
//
// ★`paused` 가 빠져 있었다(2026-09-26 · 조각 ᵈʳᵛ-h⁴ᵐ⁶¹ᵐⁱˢ)★ 이 표는 화면 파일 안의
//   **지역 사본**이라 이름이 없어 PC↔폰 대조 기계(`pair-sentences.py`)에도,
//   107쌍 이름 비교에도 한 번도 안 걸렸다. 같은 상태를 적는 표가 PC 에 넷인데
//   (`ScheduledStrategyPanel:101`·`StrategyRunList:66`·`ShareTemplateModal:30`)
//   **여기만** 여섯 칸 중 다섯이었고, `?? selected.status` 로 떨어져 일시정지된
//   전략의 배지에 내부 코드 `paused` 가 그대로 찍혔다.
// ★새 말을 지어내지 않았다★ 「일시정지」는 나머지 세 표와 백엔드 표기표
//   (`api/routes/scheduled_strategy.py:310`)에 이미 있는 그 글자다.
// ★`entering`·`exiting` 도 빠져 있었다(2026-09-27 · 조각 ᵈʳᵛ-ˢᵖˡⁱᵗˡᵃᵇ)★ 위 `paused`
//   와 같은 자리다 — `?? selected.status` 로 떨어져 상세 배지에 내부 코드가 찍혔다.
const STATUS_LABEL: Record<string, string> = {
  pending_entry: '대기(감시중)',
  entered: '진입(보유중)',
  entering: '분할매수 중',
  exiting: '분할매도 중',
  paused: '일시정지',
  exited: '청산',
  expired: '만료',
  cancelled: '취소',
}

// 상태 배지 색 — entered=수익(빨강 계열 profit) / pending=경고 / 나머지=슬레이트
// ★`paused` 는 «끝난 것» 과 같은 색으로 두지 않는다★ 재개하면 다시 도는 전략이다.
//   색도 지어내지 않고 `ScheduledStrategyPanel:96` 의 그 줄을 그대로 쓴다.
function statusBadgeClass(status: string): string {
  switch (status) {
    case 'entered':
      return 'bg-profit/20 text-profit border-profit/30'
    case 'pending_entry':
      return 'bg-warn/20 text-warn border-warn/30'
    case 'paused':
      return 'bg-slate-700 text-slate-300 border-slate-500'
    default: // exited | expired | cancelled
      return 'bg-slate-700 text-slate-400 border-slate-600'
  }
}
// 종목 탭의 상태 점 색
function statusDotClass(status: string): string {
  switch (status) {
    case 'entered':
      return 'bg-profit'
    case 'pending_entry':
      return 'bg-warn'
    default:
      return 'bg-slate-500'
  }
}

// 회차(물타기) — 최대 차수(미설정 시 1), 현재 진행 차수(체결 전 0)
function maxTiers(s: ScheduledStrategyDto): number {
  return s.dca_max_tiers && s.dca_max_tiers > 0 ? s.dca_max_tiers : 1
}
function currentTier(s: ScheduledStrategyDto): number {
  return s.dca_current_tier ?? 0
}

// 더 이상 매수하지 않는 상태 — 매수상한 경고를 띄울 이유가 없다.
const TERMINAL_STATUS = new Set(['exited', 'expired', 'cancelled'])

// ── 컴포넌트 ──────────────────────────────────────────────────────────────────

export default function StrategyPanel() {
  // ★선택자로 읽는다 — 통째로 읽으면 호가 한 틱마다 이 패널이 통째로 다시 그려진다★
  //   (2026-09-05 조각 ㋿¹⁹⁵ᶠ′³ᶜ¹⁗⁶‴ˣ¹⁗⁗⁗ᵃ‴) `useAppStore()` 는 선택자가 없어 스토어의
  //   **아무 값이나** 바뀌면 깨어난다. 실시간 호가는 `setOrderBook`(`useBackendWS.ts:228` ·
  //   `useBridgeWS.ts:125`)으로 매 푸시마다 들어오고, 그 두 훅은 `TradingScreen.tsx:114·116`
  //   에서 `mainTab` 과 무관하게 돌아간다 — 전략 탭에 머무는 동안에도 틱은 계속 들어온다.
  //   이 컴포넌트는 `orderBook` 도 `selectedStock` 도 한 번도 안 읽는다 — 그 깨움은 전부
  //   헛것이었다. 실측(react-dom 렌더 수): 호가 100 틱 · 시세 100 틱 모두 통째 읽기
  //   **100 회** → 선택자 **0 회**.
  const instances            = useAppStore((s) => s.instances)
  const activeInstanceId     = useAppStore((s) => s.activeInstanceId)
  const setShowStrategyModal = useAppStore((s) => s.setShowStrategyModal)
  // ★확인창이 «어느 계좌로 나가는지» 를 말하려면 이 값이 필요하다(조각 46)★
  // 수동 매수·분할매도·강제손절은 모두 브리지 `/order/buy`·`/order/sell` 로 나가고
  // 그 요청에는 계좌번호가 없다 — 계좌를 정하는 것은 **브리지가 로그인해 있는 계좌**다
  // (`lib/orderAccountLine` 주석). 주문 패널(`OrderPanel`)과 같은 값을 쓴다.
  const bridgeAccountNo      = useAppStore((s) => s.bridgeAccountNo)
  // ★수동 매수·분할매도·강제손절이 어느 «서버» 로 나가는가(조각 ⓐ-3ᵖ³⁸ᵈ³ˣ)★
  // 브리지가 `/balance` 에 실어 준 값이다(새 요청 0건). 모르면 `null` — 종전 문구 그대로.
  const bridgeServerKind     = useAppStore((s) => s.bridgeServerKind)
  // ★그 서버가 «지금» 것인가(조각 ⓐ-3ᵖ³⁸ᵈ³ˣ¹ᶜ)★ 브리지에 못 닿는 회에는
  // `setBridgeServerKind` 가 안 불리므로 스토어 값이 «마지막으로 본 것» 이 된다.
  // 표 셋과 같은 판정 한 벌(`bridgeLinkLost`)로 가른다 — 새 요청 0건.
  const balanceUnloadedReason = useAppStore((s) => s.balanceUnloadedReason)
  const perStockBuyLimit = useEnvSettingsStore((st) => st.settings.perStockBuyLimit)
  const [strategies, setStrategies] = useState<ScheduledStrategyDto[]>([])
  const [loaded, setLoaded] = useState(false)
  // 마지막 조회가 왜 실패했는가. 성공하면 다시 null 이라 다음 폴링에서 저절로 사라진다.
  const [loadFail, setLoadFail] = useState<InfoFailNote | null>(null)
  const [selectedIdx, setSelectedIdx] = useState(0)
  const [currentPrice, setCurrentPrice] = useState<number | null>(null)
  const [busyId, setBusyId] = useState<number | null>(null)
  /* ★실패한 조회를 다시 낼 «때»★ 이 패널이 이미 도는 5초 주기 조회에 얹는다 —
     아래 `nxtMembers` 효과가 이 칸을 deps 로 보고 `shouldRereadAfterFail` 이
     «지금 물을 때인가» 를 판정한다. 성공해 둔 값이 있으면 이 칸이 올라도
     조회는 안 나간다(예약매매 패널과 같은 꼴). */
  const [rereadTick, setRereadTick] = useState(0)

  // 활성 인스턴스가 국내주식일 때만 키움 브리지 직결 기능 사용
  const active = instances.find((i) => i.id === activeInstanceId)
  const isDomesticStock = active
    ? (active.assetClass ?? brokerAssetClass(active.brokerType)) === 'stock'
    : false
  // ★WO-D1 — 수동 매수·분할매도·강제손절이 나가는 길★ 종전에는 무조건 브리지였다. 한국투자(REST) 등
  // OCX 가 아닌 계좌는 `placeInstanceOrder`(서버)로 보낸다. `blockReason` 은 브리지 갈래에서만 서며
  // 탭은 모의인데 브리지가 실서버일 때다(전송하지 않는다).
  const orderPlan = planManualOrder(active, bridgeServerKind)
  const sendServerManualOrder = async (p: {
    symbol: string; side: 'buy' | 'sell'; qty: number; head: string; strategyInstanceId?: number | null
  }) => {
    const backendId = active?.backendId
    if (!backendId || !getAuthToken()) {
      toastError(orderNotConnectedText({ loggedIn: !!getAuthToken(), hasAccount: !!backendId, asset: '국내주식' }).toast)
      return
    }
    if (p.strategyInstanceId && p.strategyInstanceId > 0 && p.strategyInstanceId !== backendId) {
      toastError(SERVER_ROUTE_OTHER_ACCOUNT_TEXT)
      return
    }
    const isMock = active?.isMock ?? null
    const brokerType = active?.brokerType ?? null
    try {
      const resp = await placeInstanceOrder(backendId, {
        side: p.side, symbol: p.symbol, quantity: p.qty, order_type: 'market',
      })
      if (resp.ok) {
        const accepted = orderAcceptedText({
          kind: p.side, head: p.head, message: resp.message, orderId: resp.order_id,
          isMock, openOrdersPanel: null, assetClass: 'stock', brokerType,
        })
        if (accepted.kind === 'ok') toastSuccess(accepted.msg)
        else toastOrderFail(accepted.msg)
      } else {
        toastOrderFail(backendOrderRejectText({
          kind: p.side, message: resp.message, isMock, openOrdersPanel: null, assetClass: 'stock', brokerType,
        }))
      }
    } catch (e) {
      toastOrderFail(backendOrderFailText({
        kind: p.side, error: e, isMock, openOrdersPanel: null, assetClass: 'stock', brokerType,
      }))
    }
  }

  // ── 전략 목록 로드 (5초 폴링 + 등록/취소 이벤트 즉시 갱신) ───────────────────
  const load = useCallback(async () => {
    if (!getAuthToken()) {
      // 미인증 — 빈 목록 (가짜 데이터로 채우지 않음)
      setStrategies([])
      setLoaded(true)
      return
    }
    setRereadTick((n) => n + 1)
    try {
      const data = await listScheduled()
      setStrategies(data || [])
      setLoadFail(null)
    } catch (e) {
      // 백엔드 미연결 — 마지막 성공 데이터 유지 (임의 생성 금지).
      // ★사유를 버리지 않는다★ 이 패널은 캐시 스토어가 없어서, 첫 조회가 실패하면
      // `strategies` 가 [] 인 채 빈상태가 「등록된 전략 없음」이라고 **단정**했다 —
      // 서버에 묻지도 못했는데 «없다» 고 말하는 자리다(§178). 같은 라우트를 쓰는
      // `ScheduledStrategyPanel`(조각 ㋿¹⁴⁵)과 같은 한 벌로 사유를 만든다.
      setLoadFail(infoFailNote(SCHEDULED_LIST_ROUTE, e))
    } finally {
      setLoaded(true)
    }
  }, [])

  // 저사양 PC 대응 — 창이 가려진 동안에는 폴링을 멈춘다
  usePolling(load, 5000)

  useEffect(() => {
    const onRefresh = () => load()
    window.addEventListener('alpha:strategy-refresh', onRefresh)
    return () => window.removeEventListener('alpha:strategy-refresh', onRefresh)
  }, [load])

  // 목록 축소 시 선택 인덱스 보정
  useEffect(() => {
    if (selectedIdx >= strategies.length && strategies.length > 0) setSelectedIdx(0)
  }, [strategies.length, selectedIdx])

  const selected: ScheduledStrategyDto | undefined =
    strategies[Math.min(selectedIdx, strategies.length - 1)]

  // ── 선택 종목 현재가 — 국내주식 인스턴스 + 브리지 연결 시에만 실시세 ────────
  useEffect(() => {
    setCurrentPrice(null)
    if (!selected?.symbol || !isDomesticStock) return
    let alive = true
    const code = selected.symbol
    // WO-D1: 서버 갈래 계좌는 브리지 시세가 없다 - 서버 시세(/api/market/quote)로 받는다.
    const viaServer = orderPlan.route === 'server'
    const poll = async () => {
      if (viaServer) {
        const sq = await fetchMarketQuote('kr_stock', code)
        if (!alive) return
        setCurrentPrice(sq && sq.price > 0 ? sq.price : null)
        return
      }
      const q = await fetchQuote(code).catch(() => null)
      if (!alive) return
      setCurrentPrice(q?.ok && q.price && q.price > 0 ? q.price : null)
    }
    poll()
    // 저사양 PC 대응 — 창이 가려진 동안에는 폴링을 멈춘다
    const stop = setVisibleInterval(poll, 5000)
    return () => {
      alive = false
      stop()
    }
  }, [selected?.symbol, isDomesticStock, orderPlan.route])

  /**
   * ★이 상세가 고른 전략이 «그 시간대로 주문을 낼 수 있는 계좌» 인가 (조각 ᵈʳᵛ-ⁿˣᵗᵈᵉᵗ)★
   * 직전 조각(`4b67e8d13`)이 이 상세에 「거래소 … 평일 08:00~20:00 접수」 한 줄을
   * 세웠다. 그런데 **그 시간대가 이 계좌의 증권사로 실제로 통하는지**는 아직
   * 0글자다 — 비회원 증권사 계좌가 `auto`·`nxt` 로 걸려 있으면 국내장이 닫힌 뒤의
   * 주문은 거절되고, 그 거절이 **3연속** 쌓이면 서킷브레이커가 전략을 **영구
   * 정지**시킨다(자동 재개 없음 · `scheduled_strategy_engine.py` `_kr_offhours_note` ㉡).
   * 예약매매 패널·매매화면 「전략」 목록·폰 카드는 셋 다 그것을 ⚠ 로 적는데
   * 이 상세는 `scheduledRowNxtNote` grep **0건** 이었다 — 같은 전략을 어느 화면으로
   * 보느냐로 갈려 있었다.
   *
   * ★판정에는 서버 목록이 필요하다★ 회원 표는 백엔드 `app/core/venues.py` 의
   * `NXT_MEMBER_BROKERS` 한 벌이고, 화면이 사본을 두면 낡는다 — 그래서 묻는다
   * (`GET /api/venues` · 인증 불요).
   * ★언제 묻는가★ 이 ⚠ 줄이 **설 수 있는 전략을 지금 보고 있을 때만** 이다.
   * 코인·미국주식·선물옵션 전략을 보고 있거나 끝난 전략을 보고 있으면 조회가
   * 한 번도 안 나간다(저사양 PC). 한 번 받으면 다시 묻지 않는다.
   * ★실패는 «아직 오는 중» 과 갈라 쥔다★ `null` 하나로 겹쳐 쥐면 한 번 실패한
   * 고객은 이 탭을 떠날 때까지 대조가 한 글자도 안 선다. 판정은 형제 화면들과
   * 같은 한 벌(`lib/rereadAfterFail`)이고, 이미 도는 5초 주기 조회에 얹어
   * **실패한 동안에만 1분에 한 번** 다시 묻는다.
   */
  const [nxtMembers, setNxtMembers] = useState<string[] | null>(null)
  /* 그 조회가 **실패로 끝났는가.** 형제 여섯(`ScheduledStrategyPanel`·`StrategyRunList`·
     `StrategyForm`·`RegisterConfirmModal`·`ImageProposeModal`·`AIRecommendations`)과
     같은 칸이다. */
  const [nxtMembersFailed, setNxtMembersFailed] = useState(false)
  /* ★같은 한 번의 조회에서 ⟪거래소 줄⟫ 도 함께 꺼낸다 — 새 라우트 0개★
     `GET /api/venues` 응답에는 회원 증권사 목록과 `venues[]` 가 같이 온다. 이 상세는
     종전에 `venues[]` 를 **버렸다** — 그 안에 그 날만 다른 시간표(`hours_today`)가
     있고, 그것이 없으면 아래 「거래소 … 평일 08:00~20:00 접수」 줄이 특례일(수능 등)에
     거짓이 된다(`lib/scheduledVenue.scheduledVenueTodayNote` 머리말).
     ★손에 든 줄은 안 비운다★ 위 회원 목록과 같은 잣대다 — 뒤 회차가 실패해도
     성공해 둔 값으로 계속 적는다(배열이 아닌 응답에는 손대지 않는다).
     ★형제 두 화면과 같은 칸이다★(`ScheduledStrategyPanel`·`StrategyRunList` —
     같은 전략을 그리는 자리라 갈리면 세 화면이 같은 날을 다르게 적는다). */
  const [venueRows, setVenueRows] = useState<ScheduledVenueHoursRow[] | null>(null)
  /* 마지막으로 이 조회를 **시작한** 시각(ms). `0` 은 「아직 한 번도 안 읽음」이다. */
  const [nxtMembersAt, setNxtMembersAt] = useState(0)
  //: ★아래 렌더 문과 **같은 둘**이다★ 그릴 데가 없는 회에 `GET /api/venues` 를 긁지 않는다.
  const wantNxtMembers =
    selected?.asset_class === 'stock' && !TERMINAL_STATUS.has(selected.status)
  useEffect(() => {
    if (!shouldRereadAfterFail({
      need: wantNxtMembers,
      have: nxtMembers !== null,
      lastAttemptAt: nxtMembersAt,
      now: Date.now(),
      minRetryMs: NXT_MEMBERS_RETRY_MS,
    })) return
    //: 날아가 있는 동안 같은 조회가 두 번 나가지 않게 **시작할 때** 올린다.
    setNxtMembersAt(Date.now())
    let alive = true
    /* ★`null` 은 «실패» 다 — 그 사실을 버리지 않는다★ 성공하면 (빈 배열이라도)
       배열이 오고 실패하면 `null` 이다. 성공하면 실패 칸을 다시 내린다. */
    fetchVenuesMeta().then(({ nxtMemberBrokers: rows, venues }) => {
      if (!alive) return
      if (rows) setNxtMembers(rows)
      if (venues) setVenueRows(venues)
      setNxtMembersFailed(rows === null)
    })
    return () => { alive = false }
    //: `rereadTick` 은 이 패널의 5초 주기 조회가 올리는 칸이다 — 실패한 동안 다시
    //:   물을 «때» 를 주는 신호로 그것을 그대로 쓴다(새 타이머 0개).
  }, [wantNxtMembers, nxtMembers, nxtMembersAt, rereadTick])

  // ── 취소 — pending_entry/entered 만 가능. cancelScheduled 후 즉시 갱신 ────────
  //: ★«취소» 가 매도가 아니라는 사실을 누르기 전에 말한다★
  //:   (2026-09-26 · BACKLOG ᵈʳᵛ-h⁴ᵐ⁶¹ᵐⁱˢ 의 `--locals onCancel` 쌍)
  //:   `entered` 전략을 취소하면 이미 사 둔 물량은 그대로 남고 익절·손절 감시만
  //:   사라진다(라우트가 `status` 만 쓴다). 종전 확인창은 이름만 말했다.
  const handleCancel = async (s: ScheduledStrategyDto) => {
    const id = s.id
    if (!confirm(scheduledCancelConfirmText({
      symbol: s.symbol, symbolName: s.symbol_name, status: s.status,
      entryFillQty: s.entry_fill_qty, assetClass: s.asset_class,
    }))) return
    setBusyId(id)
    try {
      // ★응답을 버리지 않는다 (2026-09-14 · BACKLOG ㋐-2ᵃ⁵ᵃ′ᵃ¹ᵇ²ᵃ¹ᶜ¹)★
      //   예약 취소는 전략 상태만 바꾼다 — 증권사에 이미 나간 지정가 주문은
      //   **그대로 살아 있다.** 종전에는 반환값을 받지도 않아 「전략 취소됨」 한 마디였다.
      const res = await cancelScheduled(id)
      await load()
      // 목록을 먼저 맞춘 «뒤» 에 띄운다. 할 말이 없으면 종전 성공 토스트 그대로.
      if (!toastOpenOrdersLeft(res)) toastSuccess('전략 취소됨')
    } catch (e) {
      toastError(`취소 실패: ${apiErrorText(e, '잠시 후 다시 시도해주세요')}`)
    } finally {
      setBusyId(null)
    }
  }

  // ── 빈 상태 ─────────────────────────────────────────────────────────────────
  if (!selected) {
    return (
      <div className="flex flex-col h-full items-center justify-center text-slate-500 gap-3">
        <svg width="36" height="36" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5">
          <path d="M3 3h18v18H3z M9 9h6m-6 4h6m-6 4h4" />
        </svg>
        {loaded && loadFail ? (
          /* ★조회가 실패했다 — «없다» 고 말할 근거가 없다★ 이 패널은 캐시가 없어서
             실패하면 목록이 늘 비어 있고, 종전 문구는 그것을 「등록된 전략 없음」이라
             단정했다. 서버 엔진은 앱이 꺼져 있어도 도는데(예약 전략은 살아 있다)
             화면만 «없다» 고 하면 고객이 같은 전략을 다시 건다. */
          <div className="text-xxs text-center max-w-[220px]">
            <div className="text-warn">{loadFail.head}</div>
            <div className="text-slate-500 mt-1">{loadFail.detail}</div>
          </div>
        ) : (
          <div className="text-xs">{loaded ? '등록된 전략 없음' : '전략 목록 불러오는 중...'}</div>
        )}
        {loaded && (
          <button
            onClick={() => setShowStrategyModal(true)}
            className="text-xxs bg-blue-600/20 border border-blue-500/40 text-blue-400 px-3 py-1.5 rounded-lg hover:bg-blue-600/30 transition-colors"
          >
            + 종목 추가
          </button>
        )}
      </div>
    )
  }

  // ── 선택 전략 파생값 (전부 백엔드 실데이터 기반) ───────────────────────────
  const name = selected.symbol_name || selected.symbol
  const tiers = maxTiers(selected)
  const tier = currentTier(selected)
  const isEntered = selected.status === 'entered'
  // ★취소할 수 있는가는 서버가 정한다★ 백엔드는 `exited`·`expired`·`cancelled`
  //   **셋만** 막는다(`api/routes/scheduled_strategy.py:1403`). 그런데 이 화면은
  //   `pending_entry`·`entered` 둘만 허용해 **일시정지된 전략을 못 끄게** 했다 —
  //   예약 매매 탭의 일시정지 카드에도 [▶ 재개] 만 있어(`ScheduledStrategyPanel:1551`)
  //   고객은 PC 어디에서도 그 전략을 끝낼 수 없었다. 서버가 받는 것을 화면이 막지
  //   않는다. 목록은 계정 전체라 앞으로 상태가 늘어도 «막는 셋» 만 막는다.
  const canCancel = !TERMINAL_STATUS.has(selected.status)
  // 평단 — 체결가 (감시중이면 0)
  const avgPrice = selected.entry_fill_price ?? 0
  const holdingQty = selected.entry_fill_qty ?? 0
  // ★이 값이 «체결가» 인가 «가정값» 인가 — 서버가 칸으로 또박또박 적어 보낸다★
  //   `entry_fill_confirmed === false` 면 증권사가 **접수(ack)만** 한 상태이고
  //   `entry_fill_price` 는 그 시점 현재가를 가정한 값이다(§178 — 서버 DTO 머리말).
  //   이 상세는 그 칸을 **0건** 읽어서 접수만 된 회도 초록 「✓ 체결」 로 단정했고,
  //   고객은 한 주도 안 산 전략을 샀다고 믿은 채 목표선·손절 예상가까지 읽었다.
  //   판정·글자는 `lib/entryFillPending` 한 벌 — 예약매매 패널과 같은 글자다.
  //: ★「접수됨」 과 ⟪샀는지 자체를 모른다⟫ 는 같은 말이 아니다(조각 ᵈʳᵛ-ᶠⁱˡˡˢʳᶜ)★
  //:   잔고 교차확인·체결폴링·대사로 **체결은 확정됐고 가격만 모르는** 회가 있다 —
  //:   그 회의 포지션은 살아 있으므로 초록 점·초록 배지가 거짓이 아니다. 판정은
  //:   한 벌(`lib/entryFillPending`)이고 여기서 다시 셈하지 않는다.
  const entryQtyPending = entryFillQtyPending(selected.entry_fill_confirmed, selected.entry_fill_source)
  const entryHint = entryFillHintText(selected.entry_fill_confirmed, selected.entry_fill_source)
  // 목표선/손절 예상가 — 평단에 % 적용 (체결 전이면 미표시)
  // ★반올림하지 않는다★ 호가가 1원(1달러) 미만인 코인은 Math.round 를 거치면
  //   목표가·손절가가 통째로 0 이 된다. 자릿수는 `scheduledPriceText` 가 정한다.
  // ★엔진과 같은 판정으로 고른다★ 엔진의 익절은 `change_pct >= (take_profit_pct or 999)`
  //   라 (1) 목표 0 이면 999% 로 바뀌어 **아예 안 팔고** (2) 목표가 음수면 평단에서
  //   이미 참이라 **진입 직후** 판다. 그런데 여기서 `평단 × (1 + tp/100)` 를 그대로
  //   계산하던 때는 목표 0 이 '평단에서 판다'(10,000원), 목표 -2 가 '평단 아래에서
  //   판다'(9,800원) 로 찍혔다 — 둘 다 엔진이 파는 자리가 아니다.
  const tpInput = { takeProfitPct: selected.take_profit_pct }
  const targetPrice = exitSavedTpPrice(avgPrice, tpInput)
  // 가격이 아닌 경우(진입 직후 · 익절 없음)에 가격 자리에 대신 찍을 말. 모르면 null 이라
  // 화면이 지금까지대로 `—` 를 찍는다.
  const targetNote = exitSavedTpPriceNote(tpInput)
  // ★엔진과 같은 판정으로 고른다★ 0·음수로 저장된 보유선에서 엔진은 손절선으로
  //   되돌아간다(`scheduled_strategy_engine.py:541-546` 의 `hold_line and hold_line > 0`).
  //   `hold_line_pct != null` 로 고르던 때는 보유선 0 이면 `stopPct` 가 0 이 되어
  //   **예상 보유선가가 평단과 같게**(손실 ≈ 0) 찍혔다 — 실제로는 손절선에서 끊긴다.
  const cutInput = { stopLossPct: selected.stop_loss_pct, holdLinePct: selected.hold_line_pct }
  const cutsAtHoldLine = exitSavedCutsAtHoldLine(cutInput)
  const cutLabel = exitSavedCutLabel(cutInput)
  const stopPct = exitSavedCutPct(cutInput)
  const cutPrice = avgPrice > 0 && stopPct !== null ? avgPrice * (1 - stopPct / 100) : null
  // 평가손익 — 청산 완료면 실현손익, 진입중이면 현재가 실시세로 계산 (없으면 '—')
  const profit =
    selected.status === 'exited'
      ? selected.realized_pnl
      : currentPrice !== null && holdingQty > 0
        ? (currentPrice - avgPrice) * holdingQty
        : null
  const profitRate =
    selected.status === 'exited'
      ? selected.realized_pnl_pct
      : currentPrice !== null && avgPrice > 0
        ? ((currentPrice - avgPrice) / avgPrice) * 100
        : null
  // ★평단만 흐려 놓으면 그 평단으로 만든 수들이 거짓으로 남는다★ 위 평단 칸은 확정 전
  //   값을 「약 73,500원」 으로 흐리게 적는데, **같은 상자 안**의 목표·손절 예상가·
  //   수익률·평가손익은 넷 다 그 가정값을 곱하거나 뺀 수다 — 평단이 확정되면 넷이
  //   함께 바뀐다. 손절 예상가를 믿고 현금을 그만큼만 남겨 둔 고객이 다른 선을 받는다.
  //   칸마다 「약 」 을 더 붙이지 않는다(한 상자에 「약」 이 다섯이면 무엇이 가정인지
  //   되레 잃고, 목표·손절은 한 줄에 나란히 서서 300px 를 넘긴다) — 상자에 한 줄이다.
  //   판정·글자는 `lib/entryFillPending` 한 벌 · 넷이 전부 `—` 인 회에는 0픽셀.
  // ★청산된 회에는 말하지 않는다★ 그 회의 평가손익·수익률은 `realized_pnl`·
  //   `realized_pnl_pct` 로 바뀌어 **평단을 안 거친다** — 그 회에 이 문장이 서면
  //   안 꾸민 수를 꾸몄다고 적는 꼴이다(§178). 그 수의 미확정은 바로 아래
  //   `exitPnlNote` 가 청산 쪽 글자로 따로 말한다.
  const entryDerivedNote =
    selected.status === 'exited'
      ? null
      : entryFillDerivedNote({
          entryFillConfirmed: selected.entry_fill_confirmed,
          entryFillPrice: avgPrice,
          derived: [targetPrice, cutPrice, profit, profitRate],
        })
  // ★위 줄은 그 상자의 마지막 자식이라 상자 밖 타일까지 닿지 않는다★ 「예상 손절가」
  //   타일(아래 `:1142` 의 **별개 그리드**)의 큰 숫자와 꼬리말 「손실 ≈ 」 도 둘 다
  //   그 가정 평단으로 셈한 수다. 고객은 ⟪위 줄은 위 상자 얘기, 이 타일은 확정된 수⟫
  //   로 갈라 읽는데 **손실 금액은 현금을 얼마 남겨 둘지를 정하는 수**다(§178).
  // ★`exited` 를 빼지 않는다 — 위 파생 줄과 다른 점이다★ 그 줄은 청산된 회에 침묵한다
  //   (평가손익·수익률이 `realized_pnl` 로 바뀌어 평단을 안 거치기 때문이다). 이
  //   타일의 두 수는 상태와 무관하게 **언제나** `avgPrice` 를 거친다.
  // ★판정·문장은 `lib/entryFillPending` 한 벌★ 손절·보유선 미설정(`cutPrice === null`)
  //   이면 그 타일이 「—」 라 0픽셀이다 — 없는 수를 가리키는 경고를 세우지 않는다.
  const entryCutNote = entryFillCutNote({
    entryFillConfirmed: selected.entry_fill_confirmed,
    entryFillPrice: avgPrice,
    cutPrice,
  })
  // ★청산된 회의 그 수는 체결가로 계산된 것이 아닐 수 있다★ 위에서 `exited` 면
  //   평가손익·수익률이 `realized_pnl`·`realized_pnl_pct` 로 바뀌는데, 실전 엔진은
  //   매도 주문이 **접수(ack)만 된** 회에도 행을 청산으로 닫고 그 시점 **현재가를
  //   가정해** 손익을 계산해 둔다(`scheduled_strategy_engine.py:2421~2450` ::
  //   `exit_fill_confirmed=False` · `exit_fill_source='assumed_ack'`). 나중에 재폴링·
  //   재기동 대사가 진짜 체결가로 되쓰면 `realized_pnl` 이 다시 계산되므로
  //   (`_sync_strategy_fill:943~948`) **고객이 이미 읽은 수가 말없이 바뀐다.**
  //   서버는 조회마다 `exit_fill_confirmed` 로 그 사실을 함께 내려주고 있었다
  //   (`routes/scheduled_strategy.py:295`).
  //   판정·문장은 PC 예약매매 패널·매매화면 「전략」 목록·폰 예약 카드와 **같은 한 벌**이다
  //   (`lib/scheduledExitPending` — 폰 사본과 parity 검사로 묶여 있다).
  //   ★청산이 아닌 회엔 0픽셀★ 감시·보유 중인 줄의 평가손익은 실시세로 계산한 값이라
  //   체결 확인과 아무 상관이 없다 — 있지도 않은 청산을 말하면 §178 위반이다.
  //   ★모르면 침묵한다★ 구버전 서버가 그 칸을 안 주면 `undefined` 라 `null` 이다 —
  //   「확정됐다」 와 「모른다」 를 가를 근거가 없다(패널·목록·폰과 같은 규약).
  const exitPnlNote =
    selected.status === 'exited' ? exitPnlUnconfirmedNote(selected.exit_fill_confirmed, selected.exit_fill_source) : null
  // 브리지 수동주문 규모 — 예약매매의 진입 예정 금액(entry_size_value)을 차수 투입금으로 사용
  const perTierAmount = selected.entry_size_value ?? 0
  // 고른 전략이 키움 브리지가 다루지 못하는 자산군이면 그 사실(문구만). 아니면 null.
  const scopeNote = manualOrderScopeNote({ assetClass: selected.asset_class, symbol: selected.symbol })
  // ★이미 등록된 전략은 매수상한을 넘긴 채 살아 있을 수 있다★ 등록 폼은 이제
  // 상한을 넘는 차수를 등록하지 않지만, 그 전에 등록된 전략은 서버에 회차 그대로
  // 남아 있고 백엔드에는 상한 컬럼이 없어 엔진이 총액을 막지 않는다. 고객 전략을
  // 화면이 몰래 바꿀 수는 없으므로 얼마까지 사게 되는지 사실만 보여 준다(§178).
  const capOverrunNote = TERMINAL_STATUS.has(selected.status)
    ? null
    : dcaCapOverrunNote({
        entrySizeType: selected.entry_size_type,
        entrySizeValue: selected.entry_size_value,
        tiers: selected.dca_max_tiers,
        multiplier: selected.dca_multiplier,
        // ★들어가지 않을 돈으로 경고하지 않는다★ 하락 트리거가 0 이면 엔진은
        // 2차 이후를 아예 평가하지 않는다 — 3차로 등록돼 있어도 실제로 나가는
        // 돈은 1차뿐이다. 폰은 이미 이 게이트를 태운다(`dcaPlan.ts`).
        dropPct: selected.dca_drop_pct,
        assetClass: selected.asset_class,
        capAmount: Number(perStockBuyLimit) || 0,
      })

  // ★상한이 꺼져 있으면 위 경고는 영영 안 뜬다★ `dcaCapOverrunNote` 는 상한 초과일
  // 때만 문구를 만든다 — 환경설정 '종목당 매수금액 제한' 을 안 쓰거나 1차가 상한
  // 안이면 하락 트리거 0 · 3회차 전략을 열어도 상세에 아무 말이 없었다. 게이트
  // 사실은 상한과 독립이므로 별도 줄로 낸다. **위 경고와 배타적**이다 — 상한 초과
  // 문구는 게이트가 걸렸을 때 이미 꼬리말로 같은 사실을 달고 있다(`dcaOffTail`).
  // 청산·만료·취소된 전략에는 붙이지 않는다 — 더 들어갈 돈이 없다.
  const dropGateNote =
    capOverrunNote ||
    TERMINAL_STATUS.has(selected.status) ||
    !dcaDropGateApplies({ tiers: selected.dca_max_tiers, dropPct: selected.dca_drop_pct })
      ? null
      : dcaDropGateListNote(selected.dca_max_tiers ?? 2)

  // ★상세는 트레일링을 아예 표시하지 않았다★ 등록 폼 경고(`caf7ee88`)는 등록하는
  // 순간에만 보인다 — `arm=0` 이나 `distance=-0.3` 으로 이미 저장된 전략을 열어도
  // 이 화면에 트레일링이라는 글자가 한 번도 안 나왔다. 매수 쪽 경고(상한·하락
  // 트리거)와 **독립**이라 배타 처리하지 않는다 — 서로 다른 사실이다.
  // 청산·만료·취소된 전략에는 붙이지 않는다 — 더 청산할 것이 없다.
  const trailGateNote = TERMINAL_STATUS.has(selected.status)
    ? null
    : trailingSavedGateNote({
        armPct: selected.trailing_arm_pct,
        distancePct: selected.trailing_distance_pct,
      })

  // ★상세는 「주문이 애초에 전송되지 않는다」를 0글자로 두었다★ 국내 선물·옵션
  // (`kr_futures`·`kr_options`)은 `app/adapters/kis_derivatives_broker.py:42` 의
  // `_LIVE_ORDER_ENABLED = False` 때문에 `_place()` 가 **POST 전에** 돌려보낸다
  // (모의도 같다 — 그 차단문은 `is_mock` 을 보지 않는다). 조건 감시·기록은 **실제로
  // 돌아서** 이 상세는 배지·진입 현황·목표선·🔍 점검 시각까지 멀쩡히 적는데, 조건이
  // 도달해도 주문은 0건이고 체결내역에 아무것도 남지 않는다.
  // ★서버는 조회마다 그 사실을 함께 내려주고 있었다★ `live_order_supported`·
  //   `live_order_notice`(`routes/scheduled_strategy.py:302`).
  // ★판정·표식·문장은 네 화면이 같은 한 벌★ `lib/scheduledRowLiveOrder` — PC 예약매매
  //   패널·매매화면 「전략」 목록·폰 예약 카드가 이미 그 한 벌을 부른다. 같은 전략을
  //   「전략」 목록에서 보면 ⚠ 가 서는데 바로 위 종목 탭을 눌러 상세로 보면 사라졌다.
  // ★⛔(broker 가 안 붙음)·NXT(15:30 이후 거절)·매수경고와 다른 사실이다★ 여기는
  //   broker 가 붙고 감시도 도는 채 **시간대와 무관하게 늘** 주문만 막힌다 — 함께
  //   서도 중복이 아니다(예약매매 패널이 이미 그렇게 세운다).
  // ★청산·만료·취소된 전략에는 0픽셀★ 이제 주문할 일이 없는 줄에 「주문이 나가지
  //   않습니다」 를 현재형으로 적으면 지나간 일을 지금 일처럼 말하는 것이 된다(§178).
  //   이 집합은 「전략」 목록이 이 줄에 쓰는 `scheduledGroup(...) === 'active'` 와
  //   **같은 다섯**이다(`strategyRunPausedSummary.ts:311`) — 새 판정 0개.
  // ★모르면 침묵한다★ 플래그가 `false` 가 **아닌** 모든 회(주문이 나가는 자산군 ·
  //   필드를 안 주는 구버전 서버)는 `null` 이라 0픽셀이다.
  const liveOrderNote = TERMINAL_STATUS.has(selected.status)
    ? null
    : scheduledRowLiveOrderNote(selected)

  // ★그 위에 더 센 사실이 하나 더 0글자였다 — 이 상세는 ⛔ 도 안 적었다★
  // 바로 위 ⚠(`liveOrderNote`)는 broker 가 **붙은 채** 주문만 막히는 경우다. 이 줄은
  // 그보다 앞선다 — 이 전략이 걸려 있는 «계좌» 가 백엔드에 어댑터가 없는 증권사로
  // 만들어진 것이면 엔진은 broker 를 아예 못 만들고
  // `_record_check("증권사/거래소 연결이 없어 점검할 수 없습니다.")` 만 남기고 끝난다
  // (`scheduled_strategy_engine.py:2859`). 상태는 `pending_entry` 그대로라 배지는
  // **영원히 「감시중」** 이고, 조건 감시 자체가 돌지 않으므로 아래 진입 현황·회차·
  // 목표선·🔍 점검 시각이 **전부 거짓**이 된다 — 그래서 ⚠ 보다 먼저 선다.
  // ★판정·표식·문장은 PC 한 벌 그대로★ `lib/scheduledRowDead` → `deadInstanceNotice`
  //   (탭줄 ⛔ · 첫 화면 배너와 같은 것). 예약매매 패널은 2026-09-10 부터, 매매화면
  //   「전략」 목록은 조각 ᵈʳᵛ-ᵈᵉᵃᵈˡˢᵗ 부터 적는데 이 상세는 `dead` grep **0건**
  //   이었다 — 같은 전략을 어느 화면으로 보느냐로 갈려 있었다(조각 ᵈʳᵛ-ᵈᵉᵃᵈᵈᵉᵗ).
  // ★지금 고른 계좌(`active`)로 세지 않는다★ `GET /api/strategies/scheduled` 의 필터는
  //   `user_id` 라 지금 다른 계좌를 보고 있어도 죽은 계좌로 걸어 둔 전략이 이 상세에
  //   열린다. 그래서 **이 전략이 쥔 제 `instance_id`** 로 센다(목록·패널과 같은 규약).
  // ★청산·만료·취소된 전략에는 0픽셀★ 이웃 ⚠ 줄들과 **같은 문**이다 — 이제 주문할
  //   일이 없는 줄에 현재형으로 적으면 지나간 일을 지금 일처럼 말하는 것이 된다(§178).
  // ★모르면 침묵한다★ 계좌 목록을 아직 못 읽었거나 `instance_id` 가 어느 계좌와도
  //   안 맞으면(다른 PC 에서 만든 계좌 · 동기화 전 · 지워진 계좌) 판정이 `null` 이다.
  const deadNote = TERMINAL_STATUS.has(selected.status)
    ? null
    : scheduledRowDeadNotice(selected.instance_id, instances)

  // ★그 ⛔ 보다도 앞서는 사실 하나가 이 상세에서 0글자였다 — 「엔진이 이 전략을 스스로
  //   멈췄다」 (§178 · 조각 ᵈʳᵛ-ᶜᵇᵈᵉᵗ)★
  // 주문이 **연속 3회** 최종실패하면 엔진은 그 전략을 `status='paused'` +
  //   `exit_reason='circuit_breaker'` 로 바꾸고 **자동 재개를 하지 않는다**
  //   (`scheduled_strategy_engine.py:1636` `_apply_circuit_breaker`). 즉 고객이 손수
  //   [재개] 를 누르기 전까지 그 전략은 영영 아무것도 사지 않는다.
  // ★그런데 이 상세는 그 전략에 「일시정지」 넉 자만 찍었다★ 위 `STATUS_LABEL` 은
  //   `paused` 를 「일시정지」로 적을 뿐이라, **제 손으로 멈춘 전략**과 **엔진이
  //   거절을 쌓다 멈춘 전략**이 한 글자도 다르지 않았다. 앞의 것은 누르면 도로 돌고,
  //   뒤의 것은 원인을 안 고치면 재개해도 또 3연속으로 멈춘다 — 전혀 다른 일이다.
  // ★서버는 진작부터 싣고 있었다★ 조회마다 `exit_reason`·`note`·`last_fail_reason`·
  //   `last_fail_at` 을 함께 내려준다(`routes/scheduled_strategy.py:289`·`:304`·`:305`).
  // ★같은 전략을 옆 화면에서 보면 섰다★ 매매화면 「전략」 목록(`StrategyRunList.tsx:602`)
  //   과 예약매매 패널의 일시정지 카드(`ScheduledStrategyPanel.tsx:1898`)는 둘 다
  //   ⛔ 긴급정지(연속실패) 배지와 📌 마지막 실패 사유를 적는다. 폰 카드도 적는다
  //   (`(tabs)/scheduled.tsx:1856`). 이 파일만 `circuit_breaker` grep **0건** 이었다.
  // ★판정·글자를 여기서 새로 짓지 않는다★ 조건은 두 화면과 **글자까지 같은 하나**
  //   (`status === 'paused' && exit_reason === 'circuit_breaker'`) 고, 다듬기는
  //   `cleanPauseNote`, 시각은 `scheduledFailAtLabel` — 둘 다 그 두 화면이 쓰는 한 벌이다.
  //   새 낱말 0글자 · 새 색 0개(`text-warn`·`text-loss` 는 이 패널이 이미 쓴다).
  // ★모르면 침묵한다★ 사유·시각이 없는 회(옛 행 · 실패 이력 없음)에는 그 줄을 아예
  //   안 그린다 — 「원인 없음」 으로 바꿔 적지 않는다(§178).
  // ★끝난 전략에는 0픽셀★ `paused` 하나만 보므로 청산·만료·취소에는 저절로 침묵한다.
  const circuitNote =
    selected.status === 'paused' && selected.exit_reason === 'circuit_breaker'
      ? {
          pauseNote: cleanPauseNote(selected.note),
          failReason: selected.last_fail_reason || '',
          failAt: scheduledFailAtLabel(selected.last_fail_at),
        }
      : null

  // ★「이 전략은 지금 돌지 않는다」 가 아니라 「멈춰 둔 동안에도 유효기간은 타고
  //   있다」 (§178 · 조각 `ᵈʳᵛ-ᵖˢᵉˣᵖᵈᵗ`)★
  // `paused` 는 엔진의 `ACTIVE_STATUSES` 에 **없고**(`scheduled_strategy_engine.py:72`)
  //   `expires_at` 은 등록 때 박히는 **절대 시각**이다 — 그 값을 미루는 라우트가
  //   **0개** 라 「3일 멈춤」 은 유효기간 3일을 그냥 태운다.
  // ★그런데 이 상세는 그 전략에 「일시정지」 넉 자만 찍었다★ 같은 전략을 바로 옆
  //   「전략」 목록(`StrategyRunList.tsx:1402`)·예약매매 패널의 일시정지 카드
  //   (`ScheduledStrategyPanel.tsx:2026`)·폰 카드(`(tabs)/scheduled.tsx`)에서 보면
  //   셋 다 적는다 — 이 파일만 `expires_at` grep **0건** 이었다(2026-10-04 · 소스로 셌다).
  // ★서버는 진작부터 싣고 있었다★ 이 상세는 그 셋과 **같은 엔드포인트**
  //   (`listScheduled()`)를 읽어 `ScheduledStrategyDto` 를 그대로 쥐므로, 판정에
  //   필요한 넷(`status`·`expires_at`·`note`·`entry_fill_qty`)이 **진작부터 손에 있었다**.
  // ★판정·글자·색을 여기서 다시 짓지 않는다★ 세 화면이 쓰는 그 한 벌을 부른다 —
  //   새 낱말 0글자 · 새 색 0개(`text-warn`·`text-loss` 는 이 패널이 이미 쓴다) ·
  //   만료 시각을 화면에서 **직접 세지 않는다**(시간대·복귀 자리 규칙이 두 벌이 되면
  //   화면과 백엔드 400 이 서로 다른 집합에 말한다).
  // ★단추를 여기서 잠그지 않는다★ 이 상세에는 [재개] 단추가 0개다(재개는 예약매매
  //   패널·「전략」 목록에서 한다) — 여기서는 **사실만** 적는다.
  // ★모르면 침묵한다★ 멈춘 줄이 아니거나 · `expires_at` 이 없거나(구버전 서버·옛
  //   행) 날짜로 안 읽히거나 · 보유분(`entered`)의 재개처럼 백엔드가 막지 않는
  //   회에는 판정이 `null` 이다 — 그러면 줄째 안 그린다.
  const pausedExpiry = scheduledPausedExpiryLine(selected)

  // ★바로 위 형제 줄의 머리말은 「돌고 있는 전략의 만료는 엔진이 제때 판정한다」 고
  //   적어 두었다 — ★그 말은 ⟪진입 전⟫ 에만 맞다★ (§178 · 조각 `ᵈʳᵛ-ᵉˣᵖᵃᵗˡˢᵗ` ㊅-ⓐ)★
  // 엔진의 자동 만료 문은 `status == "pending_entry"` 인 회에만 열려
  //   (`scheduled_strategy_engine.py:4296`) ★진입한 전략은 유효기간이 지나도 status 가
  //   안 바뀐다★ — 그런데 그 회에 엔진은 매수를 전부 막는다
  //   (`_expired_blocks_buy`:2133 → 진입 `:2335`·차수 추가매수 `:3128`·분할매수 `:3620`).
  // ★그래서 이 상세가 거짓말을 했다★ 위 「전략 파라미터」 상자의 「만료 09/30 15:30 KST」
  //   한 줄(조각 `ᵈʳᵛ-ᵉˣᵖᵃᵗˡˢᵗ` ㊀)은 ⟪이미 지난 시각⟫ 을 멀쩡한 앞날처럼 적고, 같은
  //   상세의 「분할매수 1/3」·「다음 조각 …」 줄(조각 `ᵈʳᵛ-ˢᵖˡⁿˣᵃᵗ`)은 ★영영 나가지
  //   않을 조각★ 의 시각을 계속 약속한다 — 고객은 남은 조각을 기다리며 돈을 묶어 둔다.
  // ★같은 전략을 바로 옆 「전략」 목록에서 보면 2026-10-14 부터 이 줄이 선다★
  //   (`StrategyRunList.tsx` · 그 조각 `2ec95bc87`) — 종목 탭을 눌러 상세로 보면
  //   **사라졌다**. 이 상세는 그 목록과 같은 엔드포인트(`listScheduled()`)를 읽어
  //   판정에 필요한 넷(`status`·`expires_at`·`note`·`entry_fill_qty`)을 진작부터 쥐고 있었다.
  // ★판정·글자·색을 여기서 다시 짓지 않는다★ `lib/scheduledExpiredHolding` 한 벌을
  //   부른다 — 새 낱말 0글자(문장은 엔진이 제 점검 사유에 적는 그 말이다) · 새 색 0개.
  // ★같은 사실을 두 번 말하지 않는다★ 재개 자리가 `pending_entry` 인 `paused` 는 위
  //   형제 줄이 이미 말하므로 이 판정이 `null` 이다 — 두 줄이 함께 서는 회는 0건이다.
  // ★단추를 여기서 잠그지 않는다★ 막는 것은 엔진이고 이 줄은 그 사실만 옮긴다.
  const expiredHolding = scheduledExpiredHoldingLine(selected)

  // ★바로 아래 「거래소 …」 줄은 «몇 시까지» 만 적는다 — 이 줄은 «그 시간대가 이
  //   계좌의 증권사로 통하는가» 다(조각 ᵈʳᵛ-ⁿˣᵗᵈᵉᵗ)★ 엔진은 `auto`·`nxt` 전략을
  //   20:00 까지 처리하지만, 그 계좌의 증권사가 넥스트레이드 회원이 아니면 국내장이
  //   닫힌 뒤의 주문은 거절된다. 그 거절이 **3연속** 쌓이면 서킷브레이커가 전략을
  //   **영구 정지**시키고 자동 재개가 없다 — 뒤로 되돌릴 수 없는 일이다.
  // ★판정·문구는 다섯 자리가 같은 한 벌★ `lib/scheduledRowNxtNote` → 등록 폼·폰·
  //   예약매매 패널·매매화면 「전략」 목록이 함께 쓰는 `nxtVenueNote` 다. 새 낱말
  //   0글자 · 새 색 0개(`text-loss` 는 바로 위 ⛔ 줄이 쓰는 그 색이다).
  // ★붙을 수 없는 계좌(⛔)에는 적지 않는다★ 그 계좌로는 주문이 한 건도 안 나가므로
  //   거절도 3연속 정지도 없다 — 패널의 `NxtRowNote`·목록과 **같은 한 벌**로 가린다.
  // ★같은 붉은 상자가 둘 설 일이 없다★ 이 상세는 **한 번에 한 전략**만 그린다
  //   (목록이 실패 갈래를 `scheduledRowNxtFailureRowIds` 로 골라야 했던 까닭이 없다).
  // ★모르면 침묵한다★ 국내주식이 아니거나 `krx` 로 거래소를 박아 둔 전략 · 모의
  //   계좌 · 구버전 서버 · 아직 오는 중인 회원 목록에는 한 글자도 안 적는다(§178).
  // ★문은 이웃 줄들과 같은 하나★ 청산·만료·취소된 전략에는 0픽셀이다 — 지나간
  //   전략이 «지금부터 거절될 수 있다» 고 적으면 거짓말이 된다.
  const nxtNote = TERMINAL_STATUS.has(selected.status) || deadNote
    ? null
    : scheduledRowNxtNote({
        assetClass: selected.asset_class,
        venue: selected.venue,
        instanceId: selected.instance_id,
        instances,
        members: nxtMembers,
        membersFailed: nxtMembersFailed,
      })

  // ★상태 배지에 붙는 「체결한 조각 / 전체 조각」 — 이 상세는 `split_buy_done` grep
  //   **0건** 이었다(2026-10-03 · 소스로 셌다 · 조각 ᵈʳᵛ-ˢᵖˡⁿˣᵃᵗ ㊃)★
  // 아래 「전략 파라미터」 는 `분할매수 3회` 처럼 **등록값**만 적는다 — 그래서 3회짜리
  //   전략이 지금 몇 조각 나갔는지는 이 상세 어디에도 0글자였다. 같은 전략을 바로 옆
  //   「전략」 목록(`StrategyRunList:600`)·예약매매 패널(`ScheduledStrategyPanel:1664`)·
  //   폰 카드에서 보면 배지가 「분할매수 중 2/3」 인데, 종목 탭을 눌러 상세로 보면
  //   「분할매수 중」 넉 자로 줄었다.
  // ★판정은 그 세 화면과 같은 한 벌★ `splitTrancheProgressText` — 서버가 칸을 안 실은
  //   회·분할을 안 쓴 전략(`count <= 1`)·`entering`·`exiting` 아닌 상태에는 **빈 글자**다
  //   (§178 — 0 으로 가정해 「1/3」 을 적으면 지어낸 수다).
  const splitTranche = splitTrancheProgressText(
    selected.status,
    selected.split_buy_done,
    selected.split_buy_count,
    selected.split_sell_done,
    selected.split_sell_count,
  )

  return (
    <div className="flex flex-col h-full">

      {/* ── 종목 탭 ─────────────────────────────────────────── */}
      {/* ★가로 스크롤로 덮지 않는다 — 줄을 나눈다★ 이 패널은 전략매매 탭의
          고정 300px 열에 들어간다(`TradingScreen.tsx:319` `1fr 300px`).
          테두리 1px×2 와 `px-2` 16 을 빼면 탭이 쓸 수 있는 폭은 **282px** 인데,
          탭 하나가 점 6 + gap 6×2 + 이름 4자 48 + `1/3` 17 + `px-2.5` 20 +
          테두리 2 = 약 **105px** 다. 2개 + `[+]`(약 25px) = 243px 까지는 들어가지만
          **3개째부터 282px 를 넘겨** `overflow-x-auto` 가 넘친 탭과 함께
          **`[+]` 신규등록 버튼까지 화면 밖으로 밀어냈다.** 알림이라곤 navy-900
          위의 navy-700 4px 스크롤바(`index.css:97`)뿐이라 사실상 안 보인다.
          → `flex-wrap` 으로 아랫줄에 내린다. 들어가는 폭에서는 전과 픽셀 단위로
          같고(`row-gap` 은 줄이 생길 때만 쓰인다), 넘칠 때만 줄이 늘어난다.
          바깥 컨테이너가 `overflow-auto`(같은 파일 호출부)라 세로는 이미 흐른다. */}
      <div className="flex flex-wrap gap-1 px-2 pt-2 shrink-0">
        {strategies.map((s, i) => (
          <button
            key={s.id}
            onClick={() => setSelectedIdx(i)}
            className={`flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xxs whitespace-nowrap transition-all border
              ${selectedIdx === i
                ? 'bg-blue-600/20 border-blue-500/50 text-blue-300'
                : 'bg-navy-800 border-navy-600 text-slate-400 hover:border-navy-500'}`}
          >
            <span className={`w-1.5 h-1.5 rounded-full shrink-0 ${statusDotClass(s.status)}`} />
            <span className="font-medium">{s.symbol_name || s.symbol}</span>
            <span className="text-slate-600">{currentTier(s)}/{maxTiers(s)}</span>
          </button>
        ))}
        <button
          onClick={() => setShowStrategyModal(true)}
          className="px-2 py-1 rounded-lg text-xxs text-slate-600 hover:text-slate-400 border border-dashed border-navy-600 hover:border-navy-500 transition-colors"
        >
          +
        </button>
      </div>

      {/* ── 보유 현황 헤더 ──────────────────────────────────── */}
      <div className="mx-2 mt-2 bg-navy-800 rounded-xl p-3 shrink-0">
        <div className="flex items-center justify-between mb-2">
          {/* ★가로 스크롤로 덮지 않는다 — 줄을 나눈다★ 이 패널은 고정 300px 열에 들어가고
              (`TradingScreen.tsx:319` `1fr 300px`) `mx-2`+`p-3` 를 빼면 이 줄이 쓸 수 있는
              폭은 약 **260px** 다. 왼쪽 묶음(이름·코드·배지 ≈150px)과 오른쪽 회차 묶음
              (≈96px)은 그 안에 들어가지만, 배지에 조각 수 「 2/3」(≈17px)가 붙으면
              이름이 긴 종목·배율을 올린 고객에서 넘친다. → `flex-wrap` 으로 아랫줄에
              내린다(이 파일 종목 탭 줄이 쓰는 그 손질이다). 들어가는 폭에서는 전과 픽셀
              단위로 같다 — `flex-wrap` 은 줄이 생길 때만 쓰인다. */}
          <div className="flex items-center gap-2 flex-wrap">
            <span className="text-xs font-bold text-slate-200">{name}</span>
            <span className="text-xxs text-slate-500 font-mono">{selected.symbol}</span>
            {/* ★「분할매수 중」 만으로는 3회짜리 전략이 몇 조각 나갔는지 알 수 없었다★
                조각 수는 「전략」 목록·예약매매 패널·폰 카드가 적는데 이 상세만 0글자였다
                (위 `splitTranche` 머리말). 빈 글자면 한 글자도 안 붙는다(§178). */}
            <span className={`text-xxs px-1.5 py-0.5 rounded border ${statusBadgeClass(selected.status)}`}>
              {`${STATUS_LABEL[selected.status] ?? selected.status}${splitTranche ? ` ${splitTranche}` : ''}`}
            </span>
          </div>
          {/* 회차 진행 배지 (물타기 차수) */}
          <div className="flex items-center gap-1">
            <span className="text-xxs text-slate-500">{tier}/{tiers} 진행</span>
            <div className="flex gap-0.5">
              {Array.from({ length: tiers }).map((_, i) => (
                <div
                  key={i}
                  className={`w-4 h-4 rounded text-xxs flex items-center justify-center font-bold transition-colors ${
                    i < tier ? 'bg-blue-600 text-white' : 'bg-navy-700 text-slate-600'
                  }`}
                >
                  {i + 1}
                </div>
              ))}
            </div>
          </div>
        </div>

        {/* 보유 핵심 지표 — 2열 + 평가손익 전폭.
            이 패널은 `TradingScreen.tsx:319` 의 `grid-cols-[1fr_300px]` 오른쪽,
            즉 **고정 300px** 안에 들어간다. 안쪽 글자는 rem 이라 배율을 따라가는데
            열 폭은 안 따라가므로 3열이면 한 칸이 145%에서 72px 까지 줄어든다 —
            `평단 1,375,000`(110px)·`평가손익 +1,234,567`(122px) 이 옆 칸 위로
            흘러나오고 패널이 조용히 가로 스크롤된다(실측 130% 8px · 145% 21px).
            값을 지우거나 줄이지 않고 칸 수를 줄여 폭 안에 넣는다. */}
        <div className="grid grid-cols-2 gap-2">
          <div>
            <div className="text-xxs text-slate-500 mb-0.5">보유수량</div>
            <div className="text-sm font-bold text-slate-200 font-mono">
              {/* 단위를 자산군에서 가져온다 — '주' 를 하드코딩하고 있어 0.0031 BTC 가
                  '0.003주' 였고 0.0001 BTC 는 '0주' 로 사라졌다. */}
              {scheduledQtyText(holdingQty, selected.asset_class)}
            </div>
          </div>
          <div>
            <div className="text-xxs text-slate-500 mb-0.5">평단</div>
            {/* ★이 칸이 이 화면에서 가장 단정하는 자리였다★ 바로 위 「진입 현황」 줄은
                그 판정 한 벌(`entryFillHintText`)을 읽어 「접수됨 (체결 확인 중)」·
                「(체결가 확인 중)」 으로 갈라 적는데, 이
                칸은 그 판정을 **0건** 읽고 같은 가정값을 `font-bold` 로 찍었다 —
                배지를 읽고 「아직 확인 중」을 안 고객이 몇 줄 아래에서 같은 수를 굵게
                다시 읽는 꼴이다. 판정·글자는 `lib/entryFillPending` 한 벌 ·
                확정이거나 **모르는 회**(구버전 서버)에는 0픽셀.
                ★꼬리말을 줄로 붙이지 않는다★ 이 칸은 고정 300px 의 **반폭**
                (위 머리말 — 145% 에서 72px 까지 줄어든다)이라 `(체결 확인 중)` 을
                아래 줄에 두면 패널이 조용히 가로 스크롤된다. 글자는 「약 」 하나,
                한 문장은 `title` 로 — 폭을 0px 도 안 쓴다. */}
            <div
              className={`text-sm font-bold font-mono ${
                entryFillAvgPending({
                  entryFillConfirmed: selected.entry_fill_confirmed,
                  entryFillPrice: avgPrice,
                })
                  ? 'text-slate-400'
                  : 'text-slate-200'
              }`}
              title={entryFillAvgNote({
                entryFillConfirmed: selected.entry_fill_confirmed,
                entryFillPrice: avgPrice,
              }) ?? undefined}
            >
              {entryFillAvgPrefix({
                entryFillConfirmed: selected.entry_fill_confirmed,
                entryFillPrice: avgPrice,
              })}
              {scheduledPriceText(avgPrice, selected.asset_class)}
            </div>
          </div>
          <div className="col-span-2">
            <div className="text-xxs text-slate-500 mb-0.5">평가손익</div>
            <div className={`text-sm font-bold font-mono ${
              profit === null ? 'text-slate-500' : profit >= 0 ? 'text-profit' : 'text-loss'
            }`}>
              {scheduledPnlText(profit, selected.asset_class)}
            </div>
            {/* ★확정 전이면 그 사실을 꾸미는 수 바로 아래에 적는다★ 이 칸은 `exited` 인
                회에 `realized_pnl` 을 찍는다 — 매도가 접수만 된 회의 그 수는 그 시점
                현재가로 계산한 가정값이고, 나중에 체결가로 되쓰이면 말없이 바뀐다.
                자리는 예약매매 패널·「전략」 목록과 같다(꾸미는 수 ★바로 아래★ · 바로
                밑줄의 수익률보다 ★위★). 이 div 는 이미 `col-span-2` 라 한 줄을 통째로
                쓴다 — 반폭에 갇혀 토막나지 않는다. */}
            {exitPnlNote && (
              <div role="status" className="text-warn text-xxs mt-1 leading-relaxed">
                ⚠ {exitPnlNote}
              </div>
            )}
            {/* ★이 수가 ⟪무엇 때문에⟫ 확정된 수인지 — 같은 상자에서 답한다(§178)★
                위 칸은 `exited` 인 회에 `realized_pnl` 을 찍는데, 그 청산이 목표가
                도달인지·손절인지·트레일링인지·장 마감 청산인지는 이 상세에 **0글자**
                였다. 같은 전략을 바로 옆 예약매매 패널에서 보면 종료 내역 줄에 그 말이
                섰고 폰 카드도 적는다 — 상세만 입을 다물었다.
                ★말표는 그 두 화면과 같은 한 벌★ `lib/scheduledExitReasonLabel`.
                ★청산이 아닌 회·사유가 빈 회엔 0픽셀★ 감시·보유 중인 줄에 청산 사유를
                붙이면 끝난 것처럼 보인다(폰 카드와 같은 규약). */}
            {selected.status === 'exited' && !!scheduledExitReasonLabel(selected.exit_reason) && (
              <div className="text-slate-400 text-xxs mt-1 leading-relaxed">
                청산 사유 · {scheduledExitReasonLabel(selected.exit_reason)}
              </div>
            )}
            {/* ★「라이선스 만료·계정 정지」는 사유 이름일 뿐이다 — 할 일은 따로 말한다★
                (2026-10-17 · 조각 ᵈʳᵛ-ᵉˣᵖʳᵈˡᶜⁿˢ ㊁ · PC `ScheduledStrategyPanel`·
                `StrategyRunList` 와 같은 lib) 서버가 인스턴스 쪽 안내에는 적어 두는
                "다시 등록해야 한다 · 고객센터 번호" 가 이 줄에는 0글자였다. */}
            {selected.status === 'exited' && scheduledExpiredDetailNote(selected.exit_reason) && (
              <div className="text-slate-500 text-xxs mt-1 leading-relaxed">
                {scheduledExpiredDetailNote(selected.exit_reason)}
              </div>
            )}
          </div>
        </div>

        {/* 현재가 + 수익률 — 브리지 실시세만 표시 (미연결 시 '—') */}
        <div className="flex items-center justify-between mt-2 pt-2 border-t border-navy-700">
          <div className="flex items-center gap-2">
            <span className="text-xs font-mono text-slate-200">
              {currentPrice !== null ? `${currentPrice.toLocaleString()}원` : '현재가 —'}
            </span>
            {profitRate !== null ? (
              <span className={`text-xxs font-mono font-bold ${profitRate >= 0 ? 'text-profit' : 'text-loss'}`}>
                {profitRate >= 0 ? '+' : ''}{profitRate.toFixed(2)}%
              </span>
            ) : (
              <span className="text-xxs text-slate-600">{isDomesticStock ? '시세 미수신' : '국내주식 인스턴스 아님'}</span>
            )}
          </div>
          <div className="flex items-center gap-3 text-xxs text-slate-500">
            <span>목표 <span className="text-profit font-mono">{targetNote ?? scheduledPriceText(targetPrice, selected.asset_class)}</span></span>
            <span>{cutLabel} <span className="text-loss font-mono">{scheduledPriceText(cutPrice, selected.asset_class)}</span></span>
          </div>
        </div>

        {/* ★이 상자의 수들이 «확정 전 평단으로 셈한 값» 이라는 사실 — 상자에 한 줄★
            위 평단 칸은 「약 」 으로 갈라 적게 됐는데(그 조각), 그 평단을 곱하거나 뺀
            목표·손절 예상가·수익률·평가손익은 흐리지 않은 채 남아 있었다. 자리는 그
            넷의 **맨 아래**다 — 꾸며진 수를 다 읽은 뒤에 서야 「이 수들」 이 가리킬
            것이 있다. 이 줄은 상자의 **전폭**(`p-3` 안 ≈260px)을 쓰므로 반폭 칸처럼
            토막나지 않는다. 글자는 `lib/entryFillPending` 한 벌 — 화면에서 짓지 않고,
            null 이면 한 글자도 안 적는다(§178). */}
        {entryDerivedNote && (
          <div role="status" className="text-warn text-xxs mt-2 leading-relaxed">
            ⚠ {entryDerivedNote}
          </div>
        )}
      </div>

      {/* ── 엔진이 스스로 멈춘 전략 (연속실패 긴급정지) ─────────
          ★맨 위에 선다★ 아래 ⛔(계좌가 안 붙음)·⚠(주문 미전송)·상한·하락 트리거는
          전부 「이 전략이 **돌 때** 무엇이 잘못되는가」 인데, 이 상자는 「이 전략은
          **지금 돌지 않는다. 그리고 저절로 다시 돌지 않는다**」 다 — 아래 칸 전부보다
          앞선 사실이다(「전략」 목록·예약매매 패널의 순서와 같다).
          ★글자를 여기서 다시 짓지 않는다★ 배지·문장은 두 화면이 쓰는 그대로다. */}
      {circuitNote && (
        <div role="status" className="mx-2 mt-2 shrink-0 rounded-xl border border-warn/40 bg-warn/10 p-2.5 text-xxs text-warn leading-relaxed">
          <div className="font-bold">⛔ 긴급정지(연속실패)</div>
          {/* 엔진이 적어 둔 멈춤 사유 — 없으면 한 글자도 안 적는다(§178). */}
          {circuitNote.pauseNote && (
            <div className="text-slate-400 mt-1">{circuitNote.pauseNote}</div>
          )}
          {/* #22: 실제 실패 사유(브로커 거부 메시지)를 그대로 노출.
              ★시각까지 적어야 아래 「원인 확인 후 재개하세요」 가 확인할 수 있는 말이
              된다★ 장중 거절과 15:30 이후 거절은 원인이 전혀 다르다. */}
          {/* ★`break-words` — 여기도 증권사가 준 글자 그대로다(재서 고쳤다)★
              이 값은 「브로커 거부 메시지/예외」 를 `str(fail_reason)[:300]` 으로 그냥
              담은 것이다(`scheduled_strategy_engine.py:1647`) — 위 🔍 줄보다 100자 길다.
              ★실측(`_measure_chknotebrk.cjs` · 안쪽 252px = 300 − 2 − 10 − `mx-2`16 − `p-2.5`20)★
                종전 넘친 폭 :: 100% +6px · 115% +45 · 130% +84 · 145% **+122**
                (`api.bybit.com/…` 꼴은 115% +29 · 130% +66 · 145% +103)
              넘치면 바로 아래 「원인 확인 후 재개하세요」 가 가리키는 ⟪그 원인⟫ 의
              뒤끝과 거절 시각이 패널 밖으로 밀린다 — 재개를 판단할 수 없게 된다.
              ★한글뿐인 거부 메시지는 한 픽셀도 안 바뀐다★ 대조군 높이가 네 배율
              전부 그대로다(59/67/76/113). */}
          {circuitNote.failReason && (
            <div className="text-loss mt-1 break-words">
              📌 마지막 실패 사유: {circuitNote.failReason}
              {circuitNote.failAt && (
                <span className="ml-1 opacity-70">({circuitNote.failAt} 거절)</span>
              )}
            </div>
          )}
          <div className="mt-1">연속 실패로 자동 정지되었습니다. 원인 확인 후 재개하세요.</div>
        </div>
      )}

      {/* ── 멈춘 동안에도 유효기간은 타고 있다 ─────────────
          ★위 ⛔ 상자 **밖**이다★ 그 상자는 `exit_reason === 'circuit_breaker'` 인 회에만
          열리는데, 고객이 **손수** [일시정지] 를 누른 전략은 그렇지 않다 — 상자
          안에 넣으면 **가장 흔한 회에 줄째 사라진다**(「전략」 목록이 이 줄을
          「일시정지 사유」 상자 밖에 둔 까닭과 같다).
          ★그러나 ⛔ 보다는 아래에 선다★ ⛔ 는 「지금 돌지 않고 저절로 다시 돌지도
          않는다」 이고, 이 줄은 「그 상태로 둘 때 언제까지 여유가 있는가」 다 —
          예약매매 패널·「전략」 목록도 사유 다음에 이 줄을 둔다(세 화면 순서 동일).
          ★문장·색은 그 한 벌 그대로★ 새 낱말 0글자. */}
      {pausedExpiry && (
        <div
          role="status"
          className={`mx-2 mt-2 shrink-0 rounded-xl border p-2.5 text-xxs leading-relaxed ${
            pausedExpiry.tone === 'loss'
              ? 'border-loss/40 bg-loss/10 text-loss'
              : 'border-warn/40 bg-warn/10 text-warn'
          }`}
        >
          {pausedExpiry.text}
        </div>
      )}

      {/* ── 유효기간이 지났는데도 보유분을 들고 살아 있다 ─────────
          ★형제 「멈춘 동안에도 흐른다」 줄 바로 아래다★ 둘 다 ⟪유효기간⟫ 을 말하는
          줄이고, 한 전략에 둘이 함께 서는 회는 0건이다(판정이 서로를 가린다 —
          시험 한 건이 그것을 센다). 「전략」 목록도 이 둘을 이 순서로 둔다.
          ★상자 꼴·색은 바로 위 형제 줄 그대로★ 새 색 0개 · 새 낱말 0글자. */}
      {expiredHolding && (
        <div
          role="status"
          className="mx-2 mt-2 shrink-0 rounded-xl border border-warn/40 bg-warn/10 p-2.5 text-xxs leading-relaxed text-warn"
        >
          {expiredHolding.text}
        </div>
      )}

      {/* ── 이 계좌로는 조건 감시조차 못 한다 ─────────────────────
          ★맨 위에 선다★ 아래 ⚠ 줄들(주문 미전송·상한·하락 트리거·트레일링)은 모두
          「broker 는 붙었는데 주문이 어떻게 되는가」 인데, 이 줄은 broker 가 아예
          안 붙어 **조건 감시가 돌지 않는다** 는 뜻이다 — 아래 칸 전부가 거짓이 되는
          단 하나의 경우다(예약매매 패널·「전략」 목록의 순서와 같다).
          ★표식·문장을 여기서 다시 짓지 않는다★ `lib/scheduledRowDead` 한 벌이 쥔다. */}
      {deadNote && (
        <div role="status" className="mx-2 mt-2 shrink-0 rounded-xl border border-loss/40 bg-loss/10 p-2.5 text-xxs text-loss font-bold leading-relaxed">
          {deadNote.mark} {deadNote.text}
        </div>
      )}

      {/* ── 이 자산군은 주문이 증권사로 전송되지 않는다 ───────────
          ★매수 경고 셋보다 먼저 선다★ 상한·하락 트리거·트레일링은 「얼마가/언제
          나가는가」 인데, 이 줄은 「애초에 한 건도 나가지 않는다」 다 — 더 센 사실을
          먼저 말한다(예약매매 패널·「전략」 목록의 순서와 같다).
          ★표식·문장을 여기서 다시 짓지 않는다★ 전문은 서버가 쓴다. */}
      {liveOrderNote && (
        <div role="status" className="mx-2 mt-2 shrink-0 rounded-xl border border-warn/40 bg-warn/10 p-2.5 text-xxs text-warn leading-relaxed">
          {liveOrderNote.mark} {liveOrderNote.text}
        </div>
      )}

      {/* ── 인스턴스를 멈췄는데 이 전략은 계속 감시·주문한다 ─────────
          ★이 상세에는 0글자였다 — 소스로 셌다(2026-10-07 · 추측 0건)★ 서버 DTO 가
          「비어 있지 않으면 **반드시 보여줄 것** · 안 보여주면 고객은 아무 주문도 안
          나간다고 믿는다」고 적어 둔 칸이다(`api/backend.ts` 의 `instance_notice`).
          같은 전략을 「전략」 목록(`StrategyRunList:1245`)·예약매매 패널
          (`ScheduledStrategyPanel:1752`)·폰 카드(`(tabs)/scheduled.tsx:1259`)에서 보면
          ★셋 다★ ⚠ 로 적는데 이 상세만 `grep instance_notice` ★0건★ 이었다.
          ★[정지] 를 손수 누른 회와 다르다★ 그때는 전략도 함께 일시정지되지만, 백엔드
          재시작 뒤 상태 정정으로 `stopped` 가 된 회에는 전략이 그대로 살아 있다 —
          그때만 서버가 이 문장을 내려보낸다. 즉 이 줄이 없는 상세는 ⟪아무 주문도 안
          나간다⟫ 고 믿는 고객에게 「감시중」 석 자만 보여 주는데, 그 전략은 조건이
          맞으면 ★실제로 주문을 낸다★(§178).
          ★자리는 여기다 — 셋이 세운 그 순서 그대로★ 위 ⛔(계좌가 안 붙음)·⚠(실주문
          미전송)은 «아예 한 건도 못 나간다» 는 사실이라 먼저 서고, 이 줄은 «멈췄다고
          믿은 전략이 지금 돌고 있다» 는 사실이라 그 아래, 매수 경고 셋(상한·하락
          트리거·트레일링) 위다 — 두 화면이 이 줄을 매수정지 ⏸ 보다 위에 둔 그 순서와
          같다(`ScheduledStrategyPanel:1752` < `:1804`).
          ★문구는 서버가 쓴다★ 화면은 `⚠ ` 만 붙여 그대로 그린다 — 새 낱말 0글자 ·
          새 색 0개(`text-warn` 은 바로 위 ⚠ 줄이 쓰는 그 색) · 새 라우트 0개 · 새 조회
          0회(이 상세는 셋과 ★같은 엔드포인트★ `listScheduled()` 를 읽어 그 칸이
          진작부터 손에 있었다).
          ★모르면 침묵한다★ 빈 문자열·`undefined`(구버전 서버)에는 ★0픽셀★ ·
          「가동중」 이라고 바꿔 적지 않는다(§178). ★단추 0개★ 이 상세에는 인스턴스
          손잡이가 없어 ★사실만 적는다★ — 저장된 값 0글자 바뀜. */}
      {!!selected.instance_notice && (
        <div role="status" className="mx-2 mt-2 shrink-0 rounded-xl border border-warn/40 bg-warn/10 p-2.5 text-xxs text-warn leading-relaxed">
          ⚠ {selected.instance_notice}
        </div>
      )}

      {/* ── 이 전략은 지금 신규매수가 막혀 있다 (매수정지) ───────────
          ★이 상세에는 0글자였다 — 소스로 셌다(2026-10-04 · 추측 0건)★ 백엔드에
          매수정지 라우트가 두 벌 있고(`scheduled_strategy.py:1536` `/halt-buy` ·
          `:1557` `/resume-buy`) 목록 응답은 `buy_halted` 를 진작부터 실어 보낸다
          (`:308`). 그 칸을 읽는 PC·폰 화면이 셋인데(매매화면 「전략」 목록은 배지 ·
          예약매매 패널·폰 카드는 한 줄) **이 상세만 `grep buy_halted` 0건**이었다.
          같은 전략을 바로 옆 「전략」 목록에서 보면 「⏸ 매수정지」가 서는데, 종목
          탭을 눌러 상세로 보면 그냥 「감시중」·「보유중」이라 ⟪조건이 맞아도 안 사는
          까닭 · 물타기가 안 나가는 까닭 · 남은 분할 조각이 안 나가는 까닭⟫ 을 물을
          곳이 없었다 — 바로 아래 「진입 현황」·목표선·회차가 전부 「곧 산다」는 꼴로
          서 있는데 실제로는 한 주도 안 산다(§178).
          ★자리는 여기다 — 세 화면이 세운 그 잣대 그대로★ 위 ⛔(계좌가 안 붙음)·
          ⚠(실주문 미전송)은 «아예 한 건도 못 나간다» 는 하드한 사실이라 먼저 서고,
          아래 매수 경고 셋(상한·하락 트리거·트레일링)은 「얼마가/언제 나가는가」 다 —
          「지금 매수만 막아 뒀다」는 그 사이에 선다(예약매매 패널 `:1790` 의 순서와
          같다. 아래 「🔍 점검 진단」 보다 위인 것도 그 화면과 같다).
          ★판정·글자를 여기서 다시 짓지 않는다★ `buyHaltedLineText` 는 네 화면이 같은
          몸을 쓴다 — 새 낱말 0글자 · 새 색 0개(`text-warn` 은 바로 위 ⚠ 줄이 쓰는 그 색).
          ★모르면 침묵한다★ `true` 만 참으로 읽어 구버전 서버(`undefined`)에는 0픽셀 ·
          청산완료·만료·취소에는 안 적는다(엔진이 끝난 전략의 그 칸을 더 보지 않으므로
          적으면 「지금 막혀 있다」는 거짓이 된다) · `paused` 는 **문구를 갈라** 적는다 —
          그 전략은 매수·매도가 둘 다 멈춘 것이라 「매도는 계속됩니다」가 거짓이고,
          대신 ⟪재개하면 매도는 돌아오지만 신규매수는 계속 막혀 있다⟫ 를 적는다
          (`/pause`·`/resume`·`resume_strategy_row` 가 이 칸을 안 지운다 — 되돌리는
          곳은 `/resume-buy` 하나뿐이다).
          ★단추 0개★ 이 상세에는 매수정지 손잡이가 없어 **사실만 적는다** — 저장된
          값 0글자 바뀜 · 새 라우트 0개 · 새 조회 0회. */}
      {!!buyHaltedLineText(selected.status, selected.buy_halted) && (
        <div role="status" className="mx-2 mt-2 shrink-0 rounded-xl border border-warn/40 bg-warn/10 p-2.5 text-xxs text-warn leading-relaxed">
          {buyHaltedLineText(selected.status, selected.buy_halted)}
        </div>
      )}

      {/* ── 매수상한 초과 경고 (환경설정 '종목당 매수금액 제한' 대비) ─── */}
      {capOverrunNote && (
        <div className="mx-2 mt-2 shrink-0 rounded-xl border border-warn/40 bg-warn/10 p-2.5 text-xxs text-warn leading-relaxed">
          ⚠ {capOverrunNote}
        </div>
      )}

      {/* ── 하락 트리거 0 — 2차 이후 미실행 (상한과 독립) ─────── */}
      {dropGateNote && (
        <div className="mx-2 mt-2 shrink-0 rounded-xl border border-warn/40 bg-warn/10 p-2.5 text-xxs text-warn leading-relaxed">
          ⚠ {dropGateNote}
        </div>
      )}

      {/* ── 트레일링 스탑이 저장돼 있지만 엔진에서 안 돎 (매수 경고와 독립) ─────── */}
      {trailGateNote && (
        <div className="mx-2 mt-2 shrink-0 rounded-xl border border-warn/40 bg-warn/10 p-2.5 text-xxs text-warn leading-relaxed">
          ⚠ {trailGateNote}
        </div>
      )}

      {/* ── 진입/체결 현황 ───────────────────────────────────── */}
      <div className="mx-2 mt-2 shrink-0">
        <div className="text-xxs text-slate-500 mb-1.5 px-1">진입 현황</div>
        <div className="bg-navy-800 rounded-xl p-3">
          {avgPrice > 0 ? (
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <span className={`text-xxs font-bold ${entryQtyPending ? 'text-slate-400' : 'text-profit'}`}>
                  {entryFillBadgeText(selected.entry_fill_confirmed, selected.entry_fill_source)}
                </span>
                {/* ★접수만 된 회에는 초록 점을 찍지 않는다★ 이 점은 「체결돼서 보유 중」
                    으로 읽힌다 — 지정가가 아직 안 닿은 회에 찍으면 배지만 회색으로
                    바꿔도 그림이 「샀다」 고 말한다. */}
                {isEntered && !entryQtyPending && <span className="w-1.5 h-1.5 rounded-full bg-profit animate-pulse" />}
                {entryHint && (
                  <span className="text-xxs text-slate-500">{entryHint}</span>
                )}
              </div>
              <span className={`text-xs font-mono ${entryQtyPending ? 'text-slate-400' : 'text-slate-200'}`}>
                {holdingQty > 0
                  ? `${scheduledQtyText(holdingQty, selected.asset_class)} ${entryFillAtText(selected.entry_fill_confirmed)}`
                  : entryFillAtText(selected.entry_fill_confirmed)}
                {scheduledPriceText(avgPrice, selected.asset_class)}
              </span>
            </div>
          ) : (
            <div className="flex items-center justify-between">
              <span className="text-xxs text-warn">감시중</span>
              {/* ★조건검색식 진입은 '어느 조건식인지' 까지 적는다★ 서버가 이름을
                  내려줄 때만 끼운다 — 폰(`alpha-mobile`)과 같은 한 벌이다. */}
              <span className="text-xs font-mono text-slate-400">
                {finqConditionSavedLabel(
                  scheduledEntryLabel(selected.entry_condition_type, selected.entry_value, selected.asset_class),
                  {
                    entryConditionType: selected.entry_condition_type,
                    entryConditionName: selected.entry_condition_name,
                    entryConditionMissing: selected.entry_condition_missing,
                  },
                )}
              </span>
            </div>
          )}
          {/* ★바로 위 「감시중 · 진입조건」 줄이 거짓말이 되는 경우(§178 · 조각 ᵈʳᵛ-ᵇᵃᶜˡᵈᵉᵗ)★
              종가매수(`buy_at_close`)로 등록한 국내주식 전략에서 엔진은 그 진입조건을
              **한 번도 평가하지 않는다** — 종가매수 분기가 진입을 실행하고 곧바로
              `return` 한다(`scheduled_strategy_engine.py:4417~`) 고, 진입 가격(지정가)도
              안 본다(`engine:2365~2366` 의 `"market" if buy_at_close`).
              ★없던 사실이 아니다 — 이 상세에서 읽는 자리가 0곳이었다★ 조회 응답은
              `buy_at_close`·`close_time_kst` 를 진작부터 싣고(`scheduled_strategy.py:266`·
              `:267`) PC DTO 도 칸을 선언해 뒀는데(`backend.ts:1960`) 이 파일은 그 grep
              **0건** 이었다 — 같은 전략을 바로 옆 「전략」 목록에서 보면 ⚠ 가 서는데
              (`StrategyRunList.tsx`) 종목 탭을 눌러 상세로 보면 **사라졌다**.
              폰 카드는 2026-08-27 부터 적고 있었다.
              ★자리가 «바로 아래 조건검색식 고지의 그 자리» 인 근거★ 서버는 이 전략에
              조건식 고지를 **일부러 끈다** — `not (buy_at_close and asset_class ==
              "stock")`(`scheduled_strategy.py:456` · 「조건식이 없어도 매수는 나간다」).
              즉 종가매수가 켜진 국내주식 전략에서 아래 블록은 **영원히 0픽셀**이고,
              이 줄이 그 빈자리에 선다 — 둘이 같은 회에 함께 서는 일은 없다.
              ★판정·문구는 셋이 같은 한 벌★ `lib/buyAtCloseSaved` — 새 낱말 0글자 ·
              새 색 0개(`text-warn` 은 이 패널이 이미 쓰는 그 색이다) · 새 조회 0회.
              「위 진입조건」에 끼우는 이름은 이 화면에 **실제로 찍힌 글자**를 그대로
              넘긴다(바로 위 줄이 쓰는 그 `finqConditionSavedLabel(scheduledEntryLabel(…))`).
              ★바꾸기 칸 0개★ 읽기 한 줄뿐이고 저장된 값 0글자 바뀜 · 금액·수익 0글자.
              ★모르면 침묵한다★ 구버전 서버가 칸을 안 주면(`undefined`) 0픽셀 — `false` 를
              「조건대로 삽니다」로 바꿔 적지 않는다(§178). 진입이 끝난 회·끝난 전략에도
              0픽셀이다 — 그 한 벌이 `pending_entry` 만 보고 스스로 침묵한다.
              ★매수정지와 두 말 하지 않는다★ `buy_halted` 가 켜져 있으면 엔진이 이 분기에
              닿지도 않는데(`engine:4403~4414`), 그 사실은 이 화면의 다른 한 벌
              (`strategyRunPausedSummary.buyHaltedLineText`)이 이미 적고 있어 손대지 않았다. */}
          {(() => {
            const entryLabel = finqConditionSavedLabel(
              scheduledEntryLabel(selected.entry_condition_type, selected.entry_value, selected.asset_class),
              {
                entryConditionType: selected.entry_condition_type,
                entryConditionName: selected.entry_condition_name,
                entryConditionMissing: selected.entry_condition_missing,
              },
            )
            const note = buyAtCloseSavedNote({
              buyAtClose: selected.buy_at_close,
              assetClass: selected.asset_class,
              status: selected.status,
              closeTimeKst: selected.close_time_kst,
              entryConditionLabel: entryLabel,
            })
            if (!note) return null
            return <div className="text-warn text-xxs mt-1 leading-relaxed">⚠ {note}</div>
          })()}
          {/* 진입 조건으로 건 조건검색식이 **지워졌으면** 이 전략은 영영 사지
              않는다. 등록 뒤 삭제는 아무도 막지 않고, 엔진은 로그만 남기고
              보류한다(`_finq_condition_met`). 문구는 서버가 쓴다 — 진입 전이
              아니거나 종가매수 전략이면 서버가 안 내려주므로 여긴 조용하다. */}
          {finqConditionSavedApplies({
            entryConditionType: selected.entry_condition_type,
            entryConditionMissing: selected.entry_condition_missing,
            entryConditionNotice: selected.entry_condition_notice,
          }) && (
            <div className="mt-2 rounded-lg border border-warn/40 bg-warn/10 p-2 text-xxs text-warn leading-relaxed">
              ⚠ {finqConditionSavedNote({
                entryConditionType: selected.entry_condition_type,
                entryConditionMissing: selected.entry_condition_missing,
                entryConditionNotice: selected.entry_condition_notice,
              })}
            </div>
          )}
          {/* 회차 진행률 (물타기) */}
          <div className="mt-2 flex items-center gap-2">
            <span className="text-xxs text-slate-500 shrink-0">회차</span>
            <div className="flex-1 bg-navy-900 rounded-full h-1.5">
              <div
                className="h-1.5 rounded-full bg-blue-500 transition-all"
                style={{ width: `${Math.min(100, (tier / tiers) * 100)}%` }}
              />
            </div>
            <span className="text-xxs font-mono text-slate-400 shrink-0">{tier}/{tiers}차</span>
          </div>
          {/* ── 🔍 엔진이 지금 무엇을 하고 있는가 ─────────────────────────
              ★이 상세는 그 줄이 0곳이었다(조각 ᵈʳᵛ-ᶜʰᵏᵈᵉᵗ)★ `last_check_note`·
              `last_check_at`·`engine_poll_age_sec` 세 칸 모두 이 파일 grep **0건**
              이었다 — 서버는 조회마다 셋을 다 싣는데(`routes/scheduled_strategy.py`
              `_to_dict` · `_with_engine_pulse:507`) 같은 전략을 바로 옆 「전략」
              목록(`StrategyRunList:1343`)·예약매매 패널(`ScheduledStrategyPanel`
              `CheckNoteRow:468`)·폰 카드(`scheduled.tsx:1845`)로 보면 서는 줄이
              종목 탭을 눌러 상세로 보면 **사라졌다.**
              ★표시용 값이 아니다★ 「휴장 — 10/06(월) 09:00 부터 이어집니다」·「조건
              충족 대기」·「시세를 가져오지 못해 이번 점검을 건너뛰었습니다」는 엔진이
              **그 회차에 무엇을 했는지** 제 손으로 적은 문장이다. 그 줄이 없으면
              상세는 「감시중」 한 마디뿐이라, 조건이 아직 안 맞은 것인지 엔진이
              멈춘 것인지 고객이 가릴 수 없었다.
              ★새 문장을 0줄 짓는다(§178)★ 엔진이 쓴 글자를 그대로 그린다.
              ★시각은 KST 로 못 박는다★ 이 컬럼은 naive `TIMESTAMP` 라 offset 없이
              올 수 있어(`db/runtime_migrations.py`) JS 가 UTC 를 로컬로 읽으면 KST
              PC 에서도 9시간 이르게 찍힌다 — 멀쩡히 도는 엔진이 9시간째 멈춘 것처럼
              보인다. 같은 패널의 「거절」 줄과 **같은 한 벌**(`kstTimeLabel`)이고,
              못 읽으면 괄호째 그리지 않는다.
              ★「점검한 때」가 아니다★ 백엔드는 글자까지 같은 문장을 최대 5분 다시
              쓰지 않는다(`throttle_sec=300`) — 그래서 「부터 같은 상태」로 적는다.
              ★그래서 생존은 따로 묻는다★ `engine_poll_age_sec` 는 throttle 과
              무관하게 루프가 돌 때마다 갱신되므로 「지금 살아 있는가」에 답한다
              (`enginePulseText` — 그 두 화면이 쓰는 그 한 벌 · 본문 0글자 바뀜).
              ★모르면 침묵한다★ 서버가 문장을 안 주면(구버전·아직 한 바퀴도 안 돈
              엔진) **0픽셀**이다 — 「정상」이라고 바꿔 적지 않는다(§178). */}
          {/* ★`break-words` — 증권사가 준 글자에는 ⟪끊을 수 없는 토막⟫ 이 든다(재서 고쳤다)★
              이 문장은 엔진이 어댑터 예외를 `str(exc)` 그대로 올려
              (`scheduled_strategy_engine.py:402`) 「(증권사가 알려 온 사유: …)」 로
              붙인 것이고(:4415), ccxt 어댑터는 `fetch_ticker` 예외를 `raise` 로 그냥
              전파한다(`spot_ccxt_adapter.py:145`) — 그 안에는 URL 이 통째로 들어온다.
              한글은 글자 사이에서 접히지만 URL 은 **한 낱말**이라 안 접힌다.
              ★실측(`_measure_chknotebrk.cjs` · 안쪽 248px = 300 − 테두리2 − 스크롤바10
                − `mx-2`16 − `p-3`24)★ 종전 넘친 폭 ::
                · `…koreainvestment.com:29443` 꼴 — 100% **+14px** · 115% +53 · 130% +92 · 145% **+132**
                · `api.bybit.com/v5/market/instruments-info` 꼴 — 115% +33 · 130% +70 · 145% +107
              그 열은 `overflow-auto`(`screens/TradingScreen.tsx:386`) 라 넘친 만큼
              **가로 스크롤**이 생기고, 문장 뒤끝(시각·엔진 생존)이 패널 밖으로 밀렸다.
              ★종전 한국어 문장은 한 픽셀도 안 바뀐다★ 같은 하네스의 대조군(한글뿐인
              사유)은 넘침 0 이고 높이가 네 배율 전부 그대로다(78/112/152/170). */}
          {selected.last_check_note && (
            <div className="text-xxs text-slate-500 mt-2 leading-relaxed break-words">
              🔍 {selected.last_check_note}
              {kstTimeLabel(selected.last_check_at) && (
                <span className="ml-1 opacity-70">
                  ({kstTimeLabel(selected.last_check_at)}부터 같은 상태)
                </span>
              )}
              {(() => {
                const pulse = enginePulseText(selected.engine_poll_age_sec)
                if (!pulse) return null
                return (
                  <span className={`ml-1 ${pulse.stale ? 'text-warn' : 'opacity-70'}`}>
                    · {pulse.text}
                  </span>
                )
              })()}
            </div>
          )}
        </div>
      </div>

      {/* ── 예상 손절가 / 투입금 ─────────────────────────────── */}
      {/* ★칸 폭이 글씨를 못 담으면 2열을 버리고 위아래로 쌓는다★ 이 패널은 전략매매 탭의
          **고정 300px** 열에만 들어간다(`TradingScreen.tsx:321` — 유일한 자리). 거기서
          2열을 고정하면 큰 글씨 설정에서 금액이 옆 칸 숫자 위로 겹쳐 찍혔다:
          안쪽 칸은 300 − 테두리 2(`index.css:104`) − 세로 스크롤바 4(`:97`, 그 열은
          `overflow-auto`) − `mx-2` − `gap-2` 를 반으로 나눈 뒤 `p-2.5` 를 뺀 값이라
          100/115/130/145% 에서 115 / 110.2 / 105.4 / 100.6px 인데, 값은 `text-sm`
          =**1rem**(`tailwind.config.js:102`)에 통화 접미(`paperMoney` → `…원`/`$…`)까지
          붙어 `12,000,000원` 이 130% 에서 145.6px · 145% 에서 162.4px 다. 넘친 폭이
          자기 패딩+gap+옆 타일 패딩(36.4/40.6px)을 넘어서면 **옆 칸 글자와 겹친다**
          (130% 에서 3.8~16.3px · 145% 에서 7.3~35.1px — 겹친 숫자는 둘 다 거짓으로 읽힌다, §178).
          ★스크롤로 덮지 않는다★ `auto-fit` 이 칸 수를 줄인다 — 트랙 최소 8rem 은
          **rem 이라 글씨 배율을 따라간다**: 열 폭은 픽셀 고정인데 rem 만 커지므로
          100% 에서는 2열(17.4rem ≥ 8+8+0.5)이 그대로 유지되고 115% 이상(≤15rem)에서만
          1열로 내려간다. 기본 설정 화면은 한 픽셀도 안 바뀐다. */}
      <div
        className="mx-2 mt-2 grid gap-2 shrink-0"
        style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(8rem, 1fr))' }}
      >
        {/* ★이 타일 두 수는 확정 전 평단으로 셈한 값이다★ 큰 숫자에는 접두사를 못
            붙인다 — 재서 알았다(`_measure_cutprefix.cjs`): 기본 100% 2열의 안쪽 폭
            117px 에 `약 1,375,000원` 이 130px 로 **「투입금」 숫자 위로 겹친다**
            (겹친 두 수는 둘 다 거짓으로 읽힌다). 그래서 보이는 표시는 ① 꼬리말의
            「약 」(`text-xxs` 로 20케이스 전부 든다) ② 그리드 **밖** 전폭 한 줄이고,
            타일 자체에는 폭을 0px 쓰는 `title` 만 건다. */}
        <div className="bg-navy-800 rounded-xl p-2.5" title={entryCutNote ?? undefined}>
          <div className="text-xxs text-slate-500 mb-1">{cutsAtHoldLine ? '예상 보유선가' : '예상 손절가'}</div>
          <div className="text-sm font-mono font-bold text-loss">
            {scheduledPriceText(cutPrice, selected.asset_class)}
          </div>
          <div className="text-xxs text-slate-600 mt-0.5">
            {/* 손실 추정도 정산 통화다 — '만원' 으로 고정하면 달러 손실을 원으로 적는다.
                사이즈 타입을 비워 넘기면 `scheduledSizeText` 가 금액으로 본다(주석 참조).
                ★「약 」 은 `lib/entryFillPending` 그 한 벌★ — 확정이거나 모르는 회
                (구버전 서버)에는 빈 글자라 이 줄이 전과 픽셀 단위로 같다. */}
            {cutPrice !== null && holdingQty > 0
              ? `손실 ≈ ${entryFillAvgPrefix({
                  entryFillConfirmed: selected.entry_fill_confirmed,
                  entryFillPrice: avgPrice,
                })}${scheduledSizeText(null, (avgPrice - cutPrice) * holdingQty, selected.asset_class)}`
              : `${cutLabel} ${exitSavedCutPctText(cutInput)}`}
          </div>
        </div>
        <div className="bg-navy-800 rounded-xl p-2.5">
          <div className="text-xxs text-slate-500 mb-1">투입금</div>
          <div className="text-sm font-mono font-bold text-slate-200">
            {scheduledSizeText(selected.entry_size_type, perTierAmount, selected.asset_class)}
          </div>
          <div className="text-xxs text-slate-600 mt-0.5">
            {tier}/{tiers}차 진행
          </div>
        </div>
      </div>

      {/* ★그리드 밖 전폭 한 줄 — 위 타일의 큰 숫자가 말하지 못한 것★ 「보유 현황」 상자의
          파생 고지는 그 상자의 마지막 자식이라 여기까지 닿지 않는다(그 조각). 이 줄은
          그리드 **밖**이라 `mx-2` 안쪽 ≈284px 를 통째로 쓴다 — 타일 폭(100% 2열에서
          117px)에 갇히지 않으므로 큰 숫자를 겹치게 만들지 않는다.
          문장은 `lib/entryFillPending` 한 벌 · 위 상자의 문장과 **다른 글자**다(같은
          화면에 같은 문장이 둘이면 무엇을 가리키는지 잃는다) · null 이면 0픽셀(§178). */}
      {entryCutNote && (
        <div role="status" className="mx-2 mt-1 shrink-0 text-warn text-xxs leading-relaxed">
          ⚠ {entryCutNote}
        </div>
      )}

      {/* ── 전략 파라미터 요약 (백엔드 설정값 그대로) ─────────── */}
      <div className="mx-2 mt-2 bg-navy-800 rounded-xl p-2.5 shrink-0">
        <div className="text-xxs text-slate-500 mb-2">전략 파라미터</div>
        {/* ★이 전략이 ⟪언제 끝나는가⟫ — 이 상세는 0글자였다(조각 ᵈʳᵛ-ᵉˣᵖᵃᵗˡˢᵗ ㊀)★
            서버는 조회마다 `expires_at` 을 함께 내려주고(`routes/scheduled_strategy.py`
            `_to_dict`) 컬럼이 `nullable=False` 라 **등록된 전략에는 언제나 있다**
            (`models.py:691` — 등록 시점 + N일). 폰 카드는 그 값을 「만료 09/30 15:30 KST」
            로 적는다(`alpha-mobile/app/(tabs)/scheduled.tsx` → `lib/scheduledExpiresAt`).
            그런데 이 파일은 `expires_at` grep **0건** 이었다 — 같은 전략을 바로 옆
            「전략」 목록에서 보면 2026-10-14 부터 「만료 …」 가 선다(`StrategyRunList.tsx`
            · 그 조각 `e870c6308`) — 종목 탭을 눌러 상세로 보면 **사라졌다**.
            ★아래 「멈춘 동안에도 유효기간은 타고 있다」 한 줄이 가리킬 날짜가 이
            화면에 없었다★ 그 줄(`scheduledPausedExpiryLine` — 위 `pausedExpiry`)은
            `status === 'paused'` 인 회에만 열린다 — 돌고 있는 전략에는 0픽셀이라,
            고객은 ⟪언제까지⟫ 를 이 상세에서 읽을 자리가 0곳이었다. 위 평가손익
            상자에 어제부터 서는 「청산 사유」 열은 ★그 날이 와도 0글자다★ —
            엔진(`scheduled_strategy_engine.py:4301`)은 `status = "expired"` 만 적고
            `exit_reason` 은 안 적는다(`exit_reason='expired'` 는 ⟪계정 잠금⟫ 갈래의
            말이다 · 2026-10-15 에 쟀다) ⇒ 그 날을 읽을 자리가 ★이 줄뿐이다★.
            ★꼴·산술은 같은 패널의 「거절」·🔍 줄과 한 벌★ `lib/scheduledFailAt` 의
            `scheduledExpiresLabel` — KST 로 못 박고(서버는 UTC 를 넣는데 컬럼에
            offset 이 없을 수 있다) 「전략」 목록·폰이 내는 글자와 한 글자도 다르지 않다.
            ★살아 있는 전략에만 적는다★ 잣대는 이 패널의 이웃 여섯 줄이 쓰는
            `TERMINAL_STATUS`(`:174` — `exited`·`expired`·`cancelled`) 그대로이고,
            「전략」 목록이 이 줄에 쓰는 `scheduledGroup(...) === 'active'` 와 **같은
            다섯**이다(`strategyRunPausedSummary.ts:314`) — 새 판정 0개. 끝난 줄에
            「만료 …」 를 적으면 아직 남은 날이 있는 것처럼 읽힌다.
            ★자리가 격자 «위» 인 근거★ 아래 아홉 칸에 붙은 주석 여섯이 전부
            「바로 위 '…' 칸」 으로 그 격자를 가리킨다 — 사이에 줄을 끼우면 그 말이
            틀린다. 그리고 이 줄은 격자 칸(`grid-cols-3` — 고정 300px 열에서 한 칸
            ≈80px)에 못 든다: `09/30 15:30 KST`(text-xxs=0.75rem mono ≈108px) 는 상자
            **전폭**(`mx-2`·`p-2.5` 안 ≈258px)에서만 토막나지 않는다.
            ★모르면 침묵한다★ 값이 없는 옛 행은 0픽셀이고(폰의 `-` 를 베끼지 않았다 —
            컬럼이 `nullable=False` 라 「만료가 없다」는 사실이 아니다), 날짜로 못
            읽히면 원문 그대로 남긴다.
            ★바꾸기 칸 0개★ 읽기 한 줄뿐 — 저장된 값 0글자 바뀜 · 새 라우트 0개 ·
            새 조회 0회 · 새 낱말 0글자(「만료」 는 「전략」 목록·폰이 쓰는 그 글자). */}
        {!TERMINAL_STATUS.has(selected.status) && !!scheduledExpiresLabel(selected.expires_at) && (
          <div className="flex justify-between text-xxs mb-2">
            {/* ★`shrink-0`/`min-w-0 break-all` 는 쟀기 때문에 붙었다 — 「전략」 목록의 그 줄과 같은 고침이다
                (2026-10-14 · 조각 ᵈʳᵛ-ᵉˣᵖᵃᵗˡˢᵗ ㊂ · `_measure_expgrid.cjs`)★
                이 상자는 ★고정 300px 열★ 안이라 안쪽이 ≈252px 로 **고객이 넓힐 수
                없다**(`.panel` 테두리 2 + 스크롤바 10 + `mx-2` 16 + `p-2.5` 20).
                꼴이 읽힌 `09/30 15:30 KST` 는 145% 에서도 186.7px 로 들어가지만,
                `scheduledExpiresLabel` 의 ⟪원문 폴백⟫(`2026-09-30T15:30:00+00:00`)은
                291~312px 로 넘어 ★두 글자 한글 라벨이 「만」/「료」 로 쪼개졌다★ —
                flex 항목이 `min-width:auto` 라 라벨도 함께 줄기 때문이다.
                라벨은 줄이지 않고 값만 접게 둔다(값은 한 글자도 가려지지 않는다). */}
            <span className="text-slate-600 shrink-0">만료</span>
            <span className="text-slate-300 font-mono min-w-0 break-all text-right">{scheduledExpiresLabel(selected.expires_at)}</span>
          </div>
        )}
        {/* ★이 포지션을 ⟪언제부터 들고 있는가⟫ — 이 상세는 0글자였다
            (2026-10-14 · 조각 ᵈʳᵛ-ᵉⁿᵗʳᶠˡᵈᵃᵗ ㎀ · 소스로 셨다 · 추측 0건)★
            서버는 조회마다 `entry_filled_at` 을 내려준다
            (`routes/scheduled_strategy.py` `_to_dict`:287 · 스키마 :179). 그런데 이
            파일은 `entry_filled_at` grep **0건** 이었다 — 바로 옆 「전략」 목록은
            2026-10-14 부터 「진입 …」 을 적는데(`StrategyRunList.tsx` · 그 조각
            `149dcd82c`) 종목 탭을 눌러 상세로 보면 **사라졌다**.
            이 상자는 평단·투입금·목표선·만료까지 적으면서 **언제 들어갔는지** 만
            비워 두었다 — 보유 기간은 고객이 ⟪지금 할까⟫ 를 정할 때 먼저 보는
            수이고, 바로 위 「만료」 와 짝을 이뤄야 ⟪언제부터 언제까지⟫ 가 닫힌다.
            ★꼴·산술은 바로 위 「만료」 줄과 한 벌★ `lib/scheduledFailAt` 의
            `scheduledFilledAtLabel` — 둘 다 `kstStampOrRaw` 를 거쳐 「09/30 15:30 KST」
            꼴이라 「전략」 목록·폰과 한 글자도 다르지 않다. 화면 안에 사본 0개.
            ★상태로 거르지 **않는다**★ 바로 위 「만료」 는 `TERMINAL_STATUS` 로 가르는데
            (끝난 전략에 남은 날을 적으면 거짓이다) ⟪언제 들어갔던 것인가⟫ 는
            청산된 전략에도 **참**이다 — 위 평가손익 상자의 「청산 사유」·실현손익과
            함께 읽혀야 한 매매가 설명된다(「전략」 목록이 둔 그 잣대 그대로다).
            ★모르면 침묵한다★ 아직 진입 전(`pending_entry`)은 `null` 이라 0픽셀이다 —
            「-」 로 덮지 않는다(산 적이 없는 것과 모르는 것은 다르다).
            ★바꾸기 칸 0개★ 읽기 한 줄뿐 — 저장된 값 0글자 바뀜 · 새 라우트 0개 ·
            새 조회 0회 · 새 낱말 0글자(「진입」 은 「전략」 목록이 쓰는 그 글자). */}
        {!!scheduledFilledAtLabel(selected.entry_filled_at) && (
          <div className="flex justify-between text-xxs mb-2">
            {/* 라벨은 줄이지 않고 값만 접는다 — 형제 「만료」 줄이 `_measure_expgrid.cjs` 로
                잡은 그 병을 같이 막는다(flex 항목은 `min-width:auto` 라 두 글자 한글
                라벨이 먼저 「진」/「입」 으로 위아래로 선다). 이 상자는 ★고정 300px 열★
                안이라 안쪽이 ≈252px 로 고객이 넓힐 수 없다. */}
            <span className="text-slate-600 shrink-0">진입</span>
            <span className="text-slate-300 font-mono min-w-0 break-all text-right">{scheduledFilledAtLabel(selected.entry_filled_at)}</span>
          </div>
        )}
        {/* ★이 포지션이 ⟪언제 끝났는가⟫ — PC·폰 어느 화면도 0글자였다
            (2026-10-15 · 조각 ᵈʳᵛ-ᵉˣᵗᶠˡᵈᵃᵗ · 소스로 셌다 · 추측 0건)★
            바로 위 「진입」 줄이 ⟪언제부터⟫ 를 말하기 시작한 지금, ⟪언제까지였는가⟫ 만
            비어 있었다 — 위 평가손익 상자는 이 전략의 「실현손익」·「수익률」·「청산 사유」
            를 전부 적으면서 ★몇 시에 팔렸는가★ 만 말하지 않았다.
            증권사 명세서·거래 내역과 대사할 때 고객이 먼저 찾는 수다(형제 조각
            `ᵈʳᵛ-ᵉⁿᵗʳᶠˡᵈᵃᵗ ㊃` 가 「남은 두 칸」 으로 적어 둔 그 자리다).
            ★새 라우트·새 조회 0개★ 서버는 조회마다 `exit_filled_at` 을 내려주고 있었다
            (`routes/scheduled_strategy.py` `_to_dict`:290 · 스키마 :182) — 그런데 이 앱
            전부에 `grep exit_filled_at` 을 돌리면 타입 선언·주석만 나왔다.
            ★꼴·산술은 바로 위 「진입」 줄과 한 벌★ `lib/scheduledFailAt` 의
            `scheduledExitFilledAtLabel` — 그 둘·「만료」 셋이 같은 `kstStampOrRaw` 를
            거쳐 「09/30 15:30 KST」 을 낸다(새 포맷 규칙 0개 · 화면 속 사본 0개).
            ★상태로 거를 필요가 0줄이다 — 엔진이 제 손으로 비운다★ 반복매매가
            재무장하는 자리(`scheduled_strategy_engine.py:4919`)에서 이 칸이 `None` 으로
            돌아간다 ⇒ 다시 도는 전략에 지난 사이클의 시각이 남아 서는 회가 없다.
            ★모르면 침묵한다★ 아직 청산 전인 전략은 `null` 이라 0픽셀이다 —
            「-」 로 덮지 않는다. ★바꾸기 칸 0개★ 읽기 한 줄뿐 · 새 낱말 0글자
            (「청산」 은 이 상자가 「청산 사유」 로 이미 쓰는 그 글자). */}
        {!!scheduledExitFilledAtLabel(selected.exit_filled_at) && (
          <div className="flex justify-between text-xxs mb-2">
            {/* 라벨은 줄이지 않고 값만 접는다 — 형제 「만료」·「진입」 줄이
                `_measure_expgrid.cjs` 로 잡은 그 병을 같이 막는다(flex 항목은
                `min-width:auto` 라 두 글자 한글 라벨이 먼저 「청」/「산」 으로 위아래로
                선다). 이 상자는 ★고정 300px 열★ 안이라 안쪽이 ≈252px 다. */}
            <span className="text-slate-600 shrink-0">청산</span>
            <span className="text-slate-300 font-mono min-w-0 break-all text-right">{scheduledExitFilledAtLabel(selected.exit_filled_at)}</span>
          </div>
        )}
        {/* ★이 포지션이 ⟪얼마에 팔렸는가⟫ — PC·폰 어느 화면도 0글자였다
            (2026-10-15 · 조각 ᵈʳᵛ-ᵉˣᵗᶠˡᵖʳᶜ · 소스로 셌다 · 추측 0건)★
            바로 위 「청산」 줄이 ⟪언제 팔렸는가⟫ 를 말하기 시작한 지금 ⟪얼마에⟫ 만
            비어 있었다 — 진입 쪽 짝인 `entry_fill_price` 는 이 상자가 「평단」 으로
            이미 적는데(`:864`) 그 반대쪽 끝이 ★이 앱 통틀어 0곳★ 이었다
            (형제 조각 `ᵈʳᵛ-ᵉˣᵗᶠˡᵈᵃᵗ ㊁` 이 「청산가는 아직 0곳이다」 로 적어 둔 자리).
            실현손익만으로는 ⟪얼마에 사서 얼마에 팔았는가⟫ 를 되짚을 수 없다 —
            증권사 거래내역과 대사하려면 평단과 ★짝이 되는 수★ 가 있어야 한다.
            ★새 라우트·새 조회 0개★ 서버는 조회마다 `exit_fill_price` 를 내려주고 있었다
            (`routes/scheduled_strategy.py` `_to_dict`:291 · 스키마 :183).
            ★⟪시각보다 조심스럽다⟫ — 그래서 「약 」 을 끼운다(§178)★ 매도가 접수만 된 회
            (`exit_fill_confirmed === false`)의 그 값은 ★체결가가 아니라 그 시점 현재가★ 다
            (`lib/scheduledExitPending` 머리말) · 나중에 `_sync_strategy_fill:958` 이 진짜
            체결가로 되쓴다. 판정·글자는 `lib/scheduledExitFillPrice` 한 벌이고
            접두사는 진입 「평단」 이 쓰는 `ENTRY_FILL_PENDING_PREFIX` ★그대로★ 다(새 글자 0자).
            ★값이 0 인 회는 0픽셀이다★ `scheduledPriceText(0)` 은 「—」 라
            거기에 접두사가 붙으면 「약 —」 라는 없는 말이 선다 — 반복매매 재무장
            (`scheduled_strategy_engine.py:4920` `= 0.0`)·가격을 안 적던 옛 행이 그 회다
            (그 회에도 바로 위 ⟪시각⟫ 줄은 참이라 짝이 어긋나지 않는다).
            ★바꾸기 칸 0개★ 읽기 한 줄뿐 · 저장된 값 0글자 바뀜 · 새 색 0개. */}
        {exitFillPriceShown(selected.exit_fill_price) && (
          <div className="flex justify-between text-xxs mb-2">
            {/* 라벨은 줄이지 않고 값만 접는다 — 형제 세 줄(만료·진입·청산)과 같은 손질이다
                (`_measure_expgrid.cjs` 가 잡은 그 병 — flex 항목은 `min-width:auto` 라
                 한글 라벨이 먼저 쪼개진다). 이 상자는 ★고정 300px 열★ 안이라
                안쪽이 ≈252px 다. */}
            <span className="text-slate-600 shrink-0">청산가</span>
            <span
              className={`font-mono min-w-0 break-all text-right ${
                exitFillPricePending({
                  exitFillConfirmed: selected.exit_fill_confirmed,
                  exitFillPrice: selected.exit_fill_price,
                }) ? 'text-slate-400' : 'text-slate-300'
              }`}
              title={exitFillPriceNote({
                exitFillConfirmed: selected.exit_fill_confirmed,
                exitFillPrice: selected.exit_fill_price,
              }) ?? undefined}
            >
              {exitFillPricePrefix({
                exitFillConfirmed: selected.exit_fill_confirmed,
                exitFillPrice: selected.exit_fill_price,
              })}
              {scheduledPriceText(selected.exit_fill_price, selected.asset_class)}
            </span>
          </div>
        )}
        <div className="grid grid-cols-3 gap-x-3 gap-y-1">
          {[
            { label: '목표선', value: exitSavedTpPctText(tpInput), color: 'text-profit' },
            { label: cutLabel, value: exitSavedCutPctText(cutInput), color: 'text-loss' },
            { label: '절반매도', value: selected.half_sell_pct != null ? `${selected.half_sell_pct}%` : '—', color: 'text-warn' },
            { label: '회차', value: `${tiers}회`, color: 'text-slate-300' },
            /* ★「하락폭」 은 ⟪0 이 꺼짐⟫ 이다 — 숫자로 적으면 ⟪0% 하락 시 즉시 추가매수⟫ 로
               읽혀 뜻이 정반대가 된다(판정·근거는 `lib/dcaPreviewText` 의
               `scheduledDropPctText` 머리말). 0보다 큰 값은 종전과 한 글자도 같고,
               못 받은 회는 종전처럼 `—` 다. 왜 2차가 안 나가는지의 문장은
               `dcaDropGateListNote` 한 벌 그대로 `title` 에 달린다 — 위 `dropGateNote`
               가 침묵하는 갈래(상한초과 경고가 뜬 회 · ★청산·만료·취소된 전략★)에서도
               손이 닿는 자리가 0곳이 되지 않게 한다. 픽셀은 0줄 늘지 않는다. */
            {
              label: '하락폭',
              value: scheduledDropPctText(selected.dca_drop_pct),
              color: 'text-slate-300',
              title: dcaDropGateApplies({ tiers: selected.dca_max_tiers, dropPct: selected.dca_drop_pct })
                ? dcaDropGateListNote(selected.dca_max_tiers ?? 2)
                : undefined,
            },
            { label: '배수', value: selected.dca_multiplier != null ? `×${selected.dca_multiplier}` : '—', color: 'text-slate-300' },
            { label: '분할매수', value: selected.split_buy_count != null ? `${selected.split_buy_count}회` : '—', color: 'text-slate-300' },
            { label: '분할매도', value: selected.split_sell_count != null ? `${selected.split_sell_count}회` : '—', color: 'text-slate-300' },
            { label: '반복', value: selected.recursive ? '사용' : '사용안함', color: 'text-slate-300' },
          ].map(({ label, value, color, title }: { label: string; value: string; color: string; title?: string }) => (
            <div key={label} className="flex justify-between text-xxs" title={title}>
              <span className="text-slate-600">{label}</span>
              <span className={`font-mono ${color}`}>{value}</span>
            </div>
          ))}
        </div>

        {/* ★바로 위 '절반매도' 칸은 ⟪이미 한 번 나갔다⟫ 를 못 적는다(§178)★
            ★표시용 값이 아니다 — 엔진의 문(gate)이다★ 절반익절은
            `half_sell_pct and not half_sold` 일 때만 평가된다
            (`scheduled_strategy_engine.py:4834`) · 성공하면 그 자리에서 `half_sold = True`
            가 박혀(`:3372`·`:3377`) ★같은 회차에 다시 평가되지 않는다★.
            그런데 바로 위 칸은 `half_sell_pct` ★하나만★ 읽어 「2%」 를 적으므로,
            절반이 이미 팔린 뒤에도 ★글자가 한 픽셀도 다르지 않았다★.
            ★그 함수가 「보유수량」 을 깎는다★ `s.entry_fill_qty -= sell_qty`
            (`engine:3371`) — 이 상세의 「보유수량」 칸(위 `:774` 근처)이 바로 그 수다.
            ★서버는 진작부터 싣고 있었다★ 조회마다 `half_sold` 가 함께 내려오는데
            (`routes/scheduled_strategy.py:272`) 그 칸을 ⟪그리는 자리⟫ 를 전수로 세니
            ★PC·폰 합쳐서 0곳★ 이었다 — PC 타입 선언 한 줄(`api/backend.ts:1968`)·
            폰 주석 한 줄(`alpha-mobile/src/lib/halfSellEntry.ts:26`) 뿐이다.
            ★바꾸기 칸 0개★ 읽기 세 칸뿐이고 위 아홉 칸은 그대로 둔다.
            ★모르면 침묵한다★ 구버전 서버가 칸을 안 주면 0픽셀 · `false` 를
            「아직 안 나갔습니다」 로 바꿔 적지 않는다(그 말은 위 칸이 이미 하고 있다) ·
            청산·만료·취소된 전략에도 0픽셀이다(보유가 남은 갈래만 말한다).
            ★새 낱말 0글자 · 새 색 0개★ 끄는 선의 이름은 이 화면에 실제로 찍힌
            그 `cutLabel` 을 넘긴다 · 색은 이 줄이 가리키는 칸이 쓰는 `text-warn` 이다.
            ★그런데 이 줄의 세 번째 마디가 ⟪일어나지 않는 일⟫ 을 단정하고 있었다(조각
            ᵈʳᵛ-ʰˢᵉˣⁱᵗᵃʰ · 2026-10-14)★ 「남은 보유는 앞으로 위 목표선·{끄는 선}으로만
            청산됩니다」 — «자동보유선»(`auto_hold_enabled`)이 켜진 전략은 엔진이 그
            분기에서 매 폴링 `return` 하므로(엔진 `:4820` 「정규 매도 로직 스킵」)
            남은 보유가 ★위 목표선으로 나가는 일은 없다★. 실제로 나가는 자리는
            자동보유선 부분매도(`:4798`)·되밀림 전량청산선(`:4803`)·급락 안전장치
            (`:4815`) 셋이고, 바로 아래 `AutoHoldBadge`(`:1606`)가 그 셋을 제 글자로
            적는다 — 그래서 이 줄은 ★그 한 마디만 빼고★ 나머지는 종전과 한 글자도
            같다(앞의 두 마디 ⟪이미 한 번 나갔다⟫·⟪그래서 보유수량이 줄어 있다⟫ 는
            그 회에도 참이다 · 지우면 「덜 사진 것이 아닙니다」 가 다시 0픽셀이 된다).
            ★형제 조각 ᵈʳᵛ-ʰˢᵃᵘᵗᵒʰˡᵈ(`4655239f1`)가 아래 ℹ 줄에서 한 그 일이고,
            그 조각이 ⟪다음 조각⟫ 으로 적어 둔 바로 이 자리다★ */}
        {(() => {
          const note = halfSoldNote({
            halfSold: selected.half_sold,
            halfSellPct: selected.half_sell_pct,
            status: selected.status,
            cutLabel,
            autoHoldEnabled: selected.auto_hold_enabled,
          })
          if (!note) return null
          return <div className="text-warn text-xxs mt-1 leading-relaxed">✓ {note}</div>
        })()}

        {/* ★그 2% 가 ⟪수량⟫ 으로 읽힌다 — 나가기 전에는 아무도 말하지 않았다(§178)★
            바로 위 '절반매도' 칸은 `half_sell_pct` 를 ⟪수만⟫ 찍는데(「2%」) 그 수는
            엔진에서 ★평단 대비 수익률의 문턱★ 이다(`scheduled_strategy_engine.py:4823`
            ~`:4825`) · 파는 수량은 `_execute_half_sell` 의 `int(total / 2)` 로
            ★언제나 절반★ 이고 고객이 고를 수 없다. 그런데 같은 격자의 형제 칸은
            전부 수량·횟수(「회차 3회」·「분할매도 2회」)이고, `half_sell_pct` 에
            실리는 값은 ★목표선 원값★ 이라(`StrategyForm.tsx:650`) 바로 왼쪽
            「목표선 +2%」 와 ★같은 수가 두 칸에 찍힌다★ — 구별할 단서가 0글자였다.
            ★같은 저장소가 다른 화면에서는 제대로 적는다★ `TemplateDetailModal.tsx:87`
            :: 「+2% 도달 시 절반 익절」.
            ★위 아홉 칸은 한 글자도 안 바꾼다★ 네 시험이 그 꼴을 박아 두었고, 고칠
            것은 ⟪빠진 설명⟫ 이다 · 두 줄이 같이 서지 않는다(`half_sold` 로 갈린다) ·
            새 색 0개(이 줄이 가리키는 칸이 쓰는 `text-warn`).
            ★그런데 이 줄이 ⟪일어나지 않는 일⟫ 을 단정하던 갈래가 하나 있었다(조각
            ᵈʳᵛ-ʰˢᵃᵘᵗᵒʰˡᵈ)★ «자동보유선»(`auto_hold_enabled`)이 켜진 전략은 엔진이
            그 분기에서 매 폴링 `return` 하므로(엔진 `:4820` 「정규 매도 로직 스킵」)
            아래 절반매도 가지(`:4823`)에 ★한 번도 닿지 않는다★ — 그런데 이 줄은
            그 전략에도 「평단보다 N% 오르면 그때 보유의 절반이 나갑니다」 를 적었고,
            같은 화면 아래 `AutoHoldBadge`(`:1606`)는 「위 목표선(익절)·절반매도·
            트레일링은 돌지 않습니다」 를 적었다 — ★한 화면이 서로 어긋난 두 말을
            동시에 했다★. 폰 카드는 2026-10 부터 그 갈래를 0픽셀로 두고 있었다
            (`alpha-mobile/src/lib/halfSoldNote.ts` `halfSellArmedNote`) ·
            PC 가 이제 그 판정을 따라붙는다(새 낱말 0글자 · 새 줄 0개). */}
        {(() => {
          const note = halfSellTriggerNote({
            halfSellPct: selected.half_sell_pct,
            halfSold: selected.half_sold,
            status: selected.status,
            autoHoldEnabled: selected.auto_hold_enabled,
            cutLabel,
          })
          if (!note) return null
          return <div className="text-warn text-xxs mt-1 leading-relaxed">ℹ {note}</div>
        })()}

        {/* ★바로 위 '하락폭' 칸은 ⟪그 N% 를 무엇에서 재는가⟫ 를 못 적는다(§178)★
            ★표시용 값이 아니다 — 엔진의 문(gate)이다★ 다음 차수 물타기는
            `_dca_should_add`(`scheduled_strategy_engine.py:3119`)가 참일 때만 나가고,
            그 함수가 재는 기준은 ★「직전 차수 체결가」★ 다 —
            `base = dca_last_fill_price or entry_fill_price`(`:3125`) ·
            `trigger = base * (1 - dca_drop_pct / 100)`(`:3127`) ·
            `current_price <= trigger`(`:3128`).
            ★그 기준은 바로 위 상자의 「평단」 과 ⟪다른 수⟫ 다★ 2차가 체결되는 그
            자리에서 엔진은 둘을 서로 다른 값으로 적는다(`:3193`~`:3198`) —
            `entry_fill_price` 는 가중평균(=「평단」 `:783`)이고
            `dca_last_fill_price` 는 ★그 차수의 체결가★ 다. 그래서 2차가 들어간 뒤로
            둘이 갈라지고, 3차의 트리거는 평단으로 셈한 수가 아니다.
            ★서버는 진작부터 싣고 있었고 그리는 자리는 0곳이었다★ 조회마다
            `dca_last_fill_price` 가 함께 내려오는데(`routes/scheduled_strategy.py`
            `_to_dict`) 그 칸을 ⟪그리는 자리⟫ 를 전수로 세니 ★PC·폰·웹 합쳐 0곳★
            이었다 — PC 타입 선언 한 줄(`api/backend.ts:1967`)뿐이고
            `alpha-mobile/`·`alpha-web-trading/` 은 ★grep 0파일★ 이다(선언조차 없다).
            ★판정·문구는 `lib/dcaNextTriggerNote` 한 벌★ 새 낱말 0글자 —
            「물타기」·「차수」 는 엔진이 고객 알림에 쓰는 글자(`engine:3147`) ·
            「평단」·「하락폭」 은 이 화면에 실제로 찍힌 글자 · 가격 표기는
            `scheduledPriceText` 그 한 벌(1원 미만 코인도 0 으로 사라지지 않는다).
            ★바꾸기 칸 0개★ 읽기 여섯 칸뿐이고 저장된 값 0글자 바뀜 · 새 라우트 0개.
            ★모르면 침묵한다★ 엔진이 그 문을 ⟪지금⟫ 평가하는 갈래
            (`status == "entered"` · `engine:4739`)에서만 적는다 — 매수정지
            (`:4794` 가 건너뛴다)·회차 1 이하·하락 트리거 0·남은 차수 0·기준가
            미확인은 ★0픽셀★ 이고, 「곧 들어갑니다」로 바꿔 적지 않는다.
            하락 트리거 0 의 사유는 같은 상자의 `dropGateNote` 줄이 이미 말한다. */}
        {(() => {
          const note = dcaNextTriggerNote({
            status: selected.status,
            buyHalted: selected.buy_halted,
            tiers: selected.dca_max_tiers,
            currentTier: selected.dca_current_tier,
            dropPct: selected.dca_drop_pct,
            lastFillPrice: selected.dca_last_fill_price,
            entryFillPrice: selected.entry_fill_price,
            assetClass: selected.asset_class,
          })
          if (!note) return null
          return <div className="text-sky-300 text-xxs mt-1 leading-relaxed">➕ {note}</div>
        })()}

        {/* ★바로 위 '목표선'·'절반매도' 칸이 거짓말이 되는 경우(§178)★
            «자동보유선»(#8 계단식 트레일링 익절)이 켜진 전략은 엔진이 그 분기에서
            매 폴링 `return` 하므로(`scheduled_strategy_engine.py:3002~3030`) 위에 찍힌
            목표선(정규 익절)·절반매도·트레일링을 **한 번도 평가하지 않는다**(하드 손절만 병행).
            예약매매 패널·전략매매 현황과 **같은 배지**를 쓴다(`AutoHoldBadge`) — 세 벌로
            갈라지면 같은 전략을 여러 화면으로 보는 고객이 서로 다른 말을 듣는다.
            ★저장된 숫자는 손대지 않는다★ 위 아홉 칸은 그대로 두고 한 줄을 덧붙일 뿐이다.
            꺼진 전략·구버전 서버는 침묵한다 — 안 쓰는 고객 화면은 0픽셀도 안 바뀐다. */}
        {/* ★위 '분할매수 3회'·'분할매도 3회' 두 칸은 **등록값**이다 — 「그래서 다음
            조각은 언제 나가는가」는 이 상세에서 0글자였다(조각 ᵈʳᵛ-ˢᵖˡⁿˣᵃᵗ ㊃)★
            ★표시용 값이 아니다 — 엔진의 문(gate)이다★ 분할이 도는 동안 엔진은 조각을
            체결할 때마다 다음 조각 시각을 제 손으로 적고(`scheduled_strategy_engine.py:3609`·`:3842`)
            **그 시각에 닿기 전엔 아무것도 내지 않는다**(`:4558`·`:4586` → `_due`).
            간격은 고객이 등록 폼에 「초」로 직접 적는 칸이고 상한이 없다
            (`StrategyForm.tsx:1370`·`:1378`) — 3600 을 적으면 조각 사이가 한 시간이다.
            ★서버는 진작부터 싣고 있었다★ 조회마다 `split_next_at` 을 함께 내려주는데
            (`routes/scheduled_strategy.py:_to_dict`) 이 파일은 그 grep **0건** 이었다 —
            같은 전략을 바로 옆 「전략」 목록(`StrategyRunList:1049`)·예약매매 패널·폰
            카드에서 보면 🕒 가 서는데 종목 탭을 눌러 상세로 보면 **사라진다.**
            ★엔진이 적는 «언제» 문장으로는 메워지지 않는다★ `last_check_note` 의
            「… 부터 이어집니다」는 **휴장·접수 시간대 밖**에 걸린 회에만 쓰이므로
            (`engine:4474`) 장중에 간격을 기다리는 회에는 아무 문장도 남지 않는다.
            ★자리·순서는 그 세 화면과 같다★ 바로 아래 ⚠ 종가청산 줄 **앞**이다
            (`StrategyRunList:1049` → `:1053`·예약매매 패널도 그 순서다) — 아래 ⚠/↻ 줄은
            「돌 때 무엇이 함께 일어나는가」인데 이 줄은 「지금 무엇을 기다리고 있는가」다.
            ★새 낱말 0글자 · 새 색 0개★ 「분할매수」·「분할매도」는 위 상태 배지가 찍는
            그 글자(`STATUS_LABEL`), 색은 이 패널이 이미 쓰는 `text-sky-300`.
            ★바꾸기 칸 0개★ 읽기 한 줄뿐이고 저장된 값 0글자 바뀜.
            ★모르면 침묵한다★ 분할을 안 쓴 전략·구버전 서버(칸 없음)·못 읽는 시각·
            남은 조각이 없는 회는 **0픽셀** — 「곧 나갑니다」로 바꿔 적지 않는다(§178).
            `entering`·`exiting` 아닌 상태 전부에 0픽셀이라 일시정지·종료된 전략에는
            별도 문을 내지 않았다 — 멈춘 전략에 「다음 조각」은 거짓이다. */}
        {(() => {
          const note = splitNextAtNote({
            status: selected.status,
            splitNextAt: selected.split_next_at,
            splitBuyDone: selected.split_buy_done,
            splitBuyCount: selected.split_buy_count,
            splitSellDone: selected.split_sell_done,
            splitSellCount: selected.split_sell_count,
            // 만료된 전략의 분할매수 조각은 엔진이 막는다 — 그 회는 0픽셀이다(§178).
            expiresAt: selected.expires_at,
          })
          if (!note) return null
          return <div className="text-sky-300 text-xxs mt-1 leading-relaxed">🕒 {note}</div>
        })()}

        {/* ★바로 위 '목표선'·cutLabel 두 칸이 전부가 아닌 또 하나의 경우(§178 · 조각 ᵈʳᵛ-ˢᵃᶜˡᵈᵉᵗ)★
            종가정산(`sell_at_close`)으로 듈 국내주식 전략은 그 두 선에 닿지
            않아도 마감 시각이 지나는 지점에 **보유분 전량이 시장가로 심산된다**
            (`scheduled_strategy_engine.py:4594~4597` — `exit_reason = "close_time"`).
            ★없던 사실이 아니다 — 이 상세에서 읽는 자리가 0곣이었다★ 조회 상답은
            `sell_at_close`·`close_time_kst` 를 진작부터 싣는다
            (`routes/scheduled_strategy.py:262`·`:264`). 그런데 이 파일은 그 grep
            **0건** 이었다 — 같은 전략을 바로 앨 「전략」 목록에서 보면 ⚠ 가 섬는데
            (`StrategyRunList.tsx:1042`) 종목 탭을 눌러 상세로 보면 **사라진다**.
            폰 카드는 2026-08-27 부터 적고 있었다.
            ★자리가 자동보유선 배지 «위» 인 근거★ 엔진이 보는 새 — 종가정산
            분기(`:4595`)가 물하기(`:4608`)·자동보유선(`:4618`)보다 먼지다. 그래서
            자동보유선을 쬘 전략에도 이 고지가 참이다 — 목록이 두 줄을 세운 그 새다.
            ★판정·문구는 셋이 같은 한 벌★ `lib/sellAtCloseSaved` — 새 낙말 0글자 ·
            새 색 0개(`text-warn` 은 목록이 이 줄에 쓰는 그 색이고 이 패널도 이미 쓴다).
            「위」가 가리퓨 이름은 이 화단에 실제로 직힌 글자를 넘긴다 — 바로 위 여듬 칸
            중 둘째가 쓰는 그 `cutLabel`(「손절선」 또는 「보유선」)이다.
            ★바꾸기 칸 0개★ 읽기 한 줄뿐이다 — 저장된 값 0글자 바뀜.
            ★모르면 침밵한다★ 구버전 서버가 칸을 안 주면(`undefined`) 0픽셀 — `false` 를
            「밤을 넘겨 보유합니다」로 바꿔 적지 않는다(§178).
            ★끝난 전략에는 0픽셀★ 별도 문을 내지 않는다 — 그 한 벌이 `pending_entry`·
            `entered` 만 보고 나머지는 스스로 침밵한다(목록·폰과 같은 한 벌). */}
        {(() => {
          const note = sellAtCloseSavedNote({
            sellAtClose: selected.sell_at_close,
            assetClass: selected.asset_class,
            status: selected.status,
            closeTimeKst: selected.close_time_kst,
            autoHoldEnabled: selected.auto_hold_enabled,
            cutLabel,
          })
          if (!note) return null
          return <div className="text-warn text-xxs mt-1 leading-relaxed">⚠ {note}</div>
        })()}

        <AutoHoldBadge s={selected} />

        {/* ★바로 위 '반복' 칸이 다 못 하는 말(§178)★ 그 칸은 `recursive` 하나만 읽어
            ON/OFF 를 적는다. 그런데 엔진은 **한도**(`recursive_max_cycles`)에 닿으면
            청산 뒤 재진입을 영영 그만둔다(`scheduled_strategy_engine.py:4714`) —
            그래서 「최대 3회」를 다 채운 전략도 여기서는 계속 「반복 ON」이었다.
            판정·문구는 `lib/recursiveCycleNote.ts` 한 곳(새 어휘 0글자).
            반복매매를 안 쓰는 전략·`cycle_count` 를 안 보내는 구버전 서버는 침묵한다 —
            그 고객 화면은 0픽셀도 안 바뀐다.

            ★끝난 전략에는 안 적는다(§178 · 2026-09-28 조각 ᵈʳᵛ-ʳᶜʸᶜ¹ⓖ)★ 이 블록은
            상태 문이 **0개**여서 청산·만료·취소된 전략에도 「앞으로 몇 번 더 도는가」
            줄이 섰다 — 이 패널은 종료된 전략도 고르는데(바로 아래 「… — 종료된 전략」),
            다시 돌 일이 없는 줄에 **앞날의 이야기를 지금 일처럼** 적은 것이다.
            문은 같은 패널의 이웃 세 줄과 **글자까지 같은 하나**다
            (`capOverrunNote`·`dropGateNote`·`trailGateNote` — 전부 `TERMINAL_STATUS`).
            ★`paused` 는 안 막는다★ 되돌릴 수 있는 정지라 재개하면 다시 도는
            전략이고(위 `statusBadgeClass` 가 색으로 이미 그렇게 갈라 둔다),
            거기서 이 줄을 지우면 「반복 ON」 칸만 남아 이 결함이 되살아난다. */}
        {!TERMINAL_STATUS.has(selected.status) && (() => {
          // 칸 셋을 **한 번만** 모은다 — 두 판정에 같은 값을 따로 적으면 한쪽만
          // 고쳐져 문구와 색이 서로 다른 전략을 가리키는 꼴이 난다.
          const cyc = {
            recursive: selected.recursive,
            maxCycles: selected.recursive_max_cycles,
            cycleCount: selected.cycle_count,
          }
          const note = recursiveCycleNote(cyc)
          if (!note) return null
          const done = recursiveCycleExhausted(cyc)
          return (
            <div className={`mt-2 px-2 py-1 rounded-lg border text-xxs leading-snug ${
              done
                ? 'border-slate-600 bg-navy-900 text-slate-400'
                : 'border-sky-500/40 bg-sky-500/10 text-sky-300'
            }`}>
              {done ? '✓ ' : '↻ '}{note}
            </div>
          )
        })()}

        {/* ★바로 위 줄이 «몇 바퀴 더» 라면 이 줄은 «몇 시까지» 다(§178)★
            백엔드는 예약 전략마다 `venue`(`krx`|`nxt`|`auto`)를 저장하고 조회 응답에
            그대로 싣는다(`routes/scheduled_strategy.py:212`). 엔진은 그 값으로 **접수
            시간대**를 가른다(`scheduled_strategy_engine.py:2044` `_kr_offhours_note`
            → `app/core/venues.py`). 등록 폼이 여태 이 필드를 안 보냈으므로 고객의
            국내주식 예약은 대부분 `auto` 다 — 상태바가 15:30 부터 「장 마감」이라
            적는 동안에도 20:00 까지 조건을 보고 주문을 낸다.
            ★그런데 이 상세만 입을 다물었다★ 이 파일은 `scheduledVenue` grep **0건** 이었다.
            예약매매 패널(`ScheduledStrategyPanel` 의 `VenueRow`)·매매화면 「전략」 목록
            (`StrategyRunList` · `cb0500f07`)·폰 카드는 진작부터 적고 있었다 — 같은
            전략을 어느 화면으로 보느냐로 갈려 있었다(조각 ᵈʳᵛ-ᵈᵉᵃᵈᵈᵉᵗ 의 ㊁).
            ★표·판정은 네 자리가 같은 한 벌★ `lib/scheduledVenue.ts` — 새 낱말 0글자 ·
            새 색 0개(`text-slate-500` 은 패널·목록이 이 줄에 쓰는 그 색이다).
            ★바꾸기 칸은 안 단다★ 패널의 `VenueRow` 는 `<select>` 로
            `retargetScheduledVenue` 를 부르는데, 그 길은 비회원 증권사에서 전략을
            죽일 수 있어 묻는 절차가 딸려 있다(`scheduledRowNxtNote`). 여기서는
            **읽기 한 줄만** 덧붙인다 — 저장된 값 0글자 바뀜.
            ★모르면 침묵한다★ 국내주식이 아니거나 구버전 서버가 필드를 안 주면
            한 글자도 안 적는다(§178) — 그 고객 화면은 0픽셀도 안 바뀐다.
            ★문은 이웃 줄들과 같은 하나★ `!TERMINAL_STATUS.has(selected.status)` —
            목록이 이 줄에 쓰는 `scheduledGroup(...) === 'active'` 와 같은 집합이다.
            지나간 전략이 몇 시까지 주문을 냈는지를 현재형(「접수」)으로 적으면
            틀린 말이 된다(폰 카드·목록이 적어 둔 것과 같은 까닭). */}
        {!TERMINAL_STATUS.has(selected.status) && (() => {
          const v = scheduledVenueText(selected.asset_class, selected.venue)
          if (!v) return null
          /* ★그 날만 시간표가 다른 날, 위 줄은 ⟪평소 표⟫ 라 거짓이다★
             (2026-10-09 · BACKLOG `ᵈʳᵛ-ʰʳˢᵗᵈʸ` ㊀ᵇ² — 폰 몫 `7dee4a831` ·
              PC 「예약 매매」 패널 몫 `4b712463c` 에 이어 이 상세 몫이다)
             수능일(2026-11-19) KRX 는 10:00~16:30 · NXT·SOR 는 10:00~20:00 이다
             (NXT 는 프리마켓을 안 열어 08:00~10:00 두 시간이 없다). 그 날 위 줄만
             읽은 고객은 ⑴ 08:00 에 접수될 것으로 기다리고 ⑵ KRX 전략이라면 15:30 에
             끝난 줄 알고 **실제로 열려 있는 한 시간**을 안 쓴다.
             ★문장·판정은 한 벌이다★ `scheduledVenueTodayNote` → `venueHoursTodayView`
             (폰과 한 글자도 다르지 않다) — 화면이 말을 짓지 않는다.
             ★평소와 같은 날·아직 못 받은 회는 0픽셀이다(§178)★ */
          const todayNote = scheduledVenueTodayNote(selected.asset_class, selected.venue, venueRows)
          return (
            <>
              <div className="text-slate-500 text-xxs mt-1 leading-relaxed">
                거래소 {scheduledVenueLine(v)}
              </div>
              {todayNote && (
                <div className="text-warn text-xxs mt-0.5 leading-relaxed font-semibold">
                  {todayNote}
                </div>
              )}
            </>
          )
        })()}

        {/* ★바로 위 줄은 «몇 시까지» 만 적는다 — 이 줄은 «그 시간대가 이 계좌의
            증권사로 통하는가» 다(§178 · 조각 ᵈʳᵛ-ⁿˣᵗᵈᵉᵗ)★ 판정·문구·문은 위 `nxtNote`
            가 쥔다(`lib/scheduledRowNxtNote` 한 벌). 못 받은 목록을 «없다» 로 바꿔
            적지 않으므로, 모르는 회에는 이 자리가 0픽셀이다. */}
        {nxtNote && (
          nxtNote.tone === 'warn' ? (
            <div className="text-loss text-xxs mt-1 leading-relaxed">⚠ {nxtNote.text}</div>
          ) : (
            <div className="text-slate-500 text-xxs mt-1 leading-relaxed">{nxtNote.text}</div>
          )
        )}

        {/* ★위 줄들은 «언제·어디서·몇 %에 파는가» 고 이 줄은 «그래서 어떻게 파는가» 다
            (§178 · 조각 ᵈʳᵛ-ᵉˣᵗᵒʳᵈᵈᵉᵗ)★
            ★없던 사실이 아니다 — 등록한 뒤 이 값을 읽는 자리가 0곳이었다★ 조회 응답은
            `use_market_exit` 을 진작부터 싣고(`routes/scheduled_strategy.py:247` ·
            DTO `backend.ts:1905`) 엔진은 청산 네 자리에서 **전부** 그 값으로 주문
            종류를 가른다(`scheduled_strategy_engine.py:2582`·`:3295`·`:3437`·`:3847`
            — `"market" if strategy.use_market_exit else "limit"`). 지정가 쪽은
            한도가격이 그 시점의 `current_price` 라 **가격이 그 아래로 지나가면
            체결되지 않고 보유가 그대로 남는다.** 그런데 이 전략을 그리는 PC 화면 셋
            (`StrategyPanel`·`StrategyRunList`·`ScheduledStrategyPanel`)에서 그 grep 이
            **각 0건** 이었다(예약매매 패널의 2건은 «등록 요청 본문» 이고 그리는 자리가
            아니다) — 전략마켓 상세 표와 등록 폼은 2026-10-14 부터 이 값을 글자로
            적는데(`marketplaceMarketExitRow`·`marketExitClone`), **돌고 있는** 전략을
            열면 그 글자가 사라졌다. 지정가로 등록한 고객이 「왜 익절선에 닿았는데 아직
            보유 중인가」를 물을 자리가 0곳이었다.
            ★판정·문구는 마켓 상세 표와 같은 한 벌★ `lib/exitOrderTypeSaved` →
            `marketExitRowVerdict` — 새 낱말 0글자(행 이름도 그 표의 그것이다) ·
            새 색 0개(`text-warn` 은 바로 위 종가청산 줄이 쓰는 그 색이다).
            ★바꾸기 칸 0개★ 읽기 한 줄뿐이다 — 저장된 값 0글자 바뀜.
            ★시장가(기본값)·모르는 회는 0픽셀★ 이웃 두 줄과 같은 규칙으로 ⟪위험한 쪽이
            켜진 회⟫ 만 적는다 — 거의 모든 고객 화면이 0픽셀도 안 바뀐다. 구버전 서버가
            칸을 안 주면(`undefined`) 서버 기본값(`True`)으로 「시장가다」 라고 단정하지
            않는다(§178).
            ★끝난 전략에는 0픽셀★ 문은 그 한 벌이 쥔다(`scheduledGroup(...) === 'active'`
            = 이웃들의 `!TERMINAL_STATUS` 와 같은 다섯) · `paused` 는 안 막는다 —
            멈춰 둬도 보유분은 그대로 남아 재개하면 그 방식으로 팔린다. */}
        {(() => {
          const note = exitOrderTypeSavedNote({
            useMarketExit: selected.use_market_exit,
            status: selected.status,
          })
          if (!note) return null
          return <div className="text-warn text-xxs mt-1 leading-relaxed">⚠ {note}</div>
        })()}

        {/* ★위 줄들은 «언제·어디로 주문이 나가는가» 고 이 줄은 «그 돈이 누구 돈인가» 다
            (§178 · 조각 ᵈʳᵛ-ᶜʳᵈᵈᵉᵗ)★
            ★없던 사실이 아니다 — 이 상세에서 읽는 자리가 0곳이었다★ 조회 응답은
            `use_credit` 을 진작부터 싣고(`routes/scheduled_strategy.py:261`) 엔진은
            그 값을 어댑터에 그대로 넘겨 **실제로 신용융자 매수 주문**을 낸다
            (`scheduled_strategy_engine.py:2263`·`:2991`·`:3492` —
            `credit=bool(getattr(strategy,"use_credit",False))`). 신용융자는 이자가
            붙고 반대매매가 걸린다. 그런데 이 파일은 `use_credit` grep **0건** 이었다 —
            같은 전략을 바로 옆 「전략」 목록에서 보면 「⚠️ 신용융자」 배지가 섰는데
            (`StrategyRunList.tsx:648` · `cb0500f07` 이전부터) 종목 탭을 눌러 상세로
            보면 **사라졌다**. 폰 카드도 2026-09-27 부터 적고 있었다.
            ★판정·문구는 세 자리가 같은 한 벌★ `lib/creditStrategyNote` — 새 낱말
            0글자(두 상수는 폰 등록 폼 스위치 글자 그대로다) · 새 색 0개
            (`text-warn` 은 목록이 이 배지에 쓰는 그 색이고 이 패널도 이미 쓴다).
            ★배지가 아니라 한 줄로 적는다★ 목록은 좁아서 글자를 `title`(마우스 툴팁)에
            숨겼는데 상세는 폭이 있다 — 폰 카드가 쓰는 그 꼴(`⚠️ ` + 같은 한 벌)을
            그대로 쓴다. 지어낸 문장 0개.
            ★바꾸기 칸 0개★ 읽기 한 줄뿐이다 — 저장된 값 0글자 바뀜.
            ★모르면 침묵한다★ 구버전 서버는 이 칸을 안 준다(`undefined`) — `false` 로
            가정해 「현금 매수」라고 적으면 그것이 단정이다(§178). 안 쓰는 고객 화면은
            0픽셀도 안 바뀐다.
            ★끝난 전략에는 0픽셀★ 더 살 것이 없는 전략에 「매수」를 앞날의 이야기로
            적으면 거짓이다. 문은 이웃 줄들과 같은 하나
            `!TERMINAL_STATUS.has(selected.status)` — 목록이 이 배지에 쓰는
            `scheduledGroup(...) === 'active'` 와 **같은 다섯**이다
            (`strategyRunPausedSummary.ts:311`). ★`paused` 는 안 막는다★ 멈춰 둬도
            빌린 돈으로 산 주식은 그대로 남아 이자가 붙고 반대매매 위험도 그대로다
            (근거는 `creditStrategyNote.ts` 머리말 · 조각 ᵈʳᵛ-ʳᶜʸᶜ¹ ⓙ). */}
        {!TERMINAL_STATUS.has(selected.status) && (() => {
          const note = creditStrategyNote({ useCredit: selected.use_credit })
          if (!note) return null
          return <div className="text-warn text-xxs mt-1 leading-relaxed">⚠️ {note}</div>
        })()}
      </div>

      {/* ── 상태 안내 + 취소 (엔진 자동 실행 — '실행/정지' 없음) ─────
          예약매매는 등록 즉시 백엔드 엔진이 자동 감시·진입·청산한다.
          pending_entry/entered 만 취소(cancelScheduled) 가능. */}
      <div className="mx-2 mt-2 shrink-0">
        {canCancel ? (
          <button
            disabled={busyId === selected.id}
            onClick={() => handleCancel(selected)}
            className="w-full py-2 text-xxs rounded-lg font-medium border bg-loss/20 hover:bg-loss/30 border-loss/30 text-loss transition-colors disabled:opacity-50"
          >
            {busyId === selected.id ? '취소 중...' : '전략 취소'}
          </button>
        ) : (
          <div className="w-full py-2 text-xxs rounded-lg font-medium border bg-navy-800 border-navy-600 text-slate-500 text-center">
            {STATUS_LABEL[selected.status] ?? selected.status} — 종료된 전략
          </div>
        )}
      </div>

      {/* ── 어긋난 자산군 알림 — 전략 목록은 계정 전체라 코인·해외 전략도 여기 뜬다.
             버튼을 막지는 않는다(막는 것은 실행 경로다). 어디로 나가는 주문인지만 말한다. ─── */}
      {isDomesticStock && scopeNote && (
        <div className="mx-2 mt-1.5 px-2 py-1 rounded-lg border border-amber-500/40 bg-amber-500/10 text-xxs text-amber-400 leading-snug shrink-0">
          {scopeNote}
        </div>
      )}

      {/* ── 브리지 직결 수동 주문 — 국내주식 인스턴스일 때만 ─── */}
      {isDomesticStock && (
        <div className="mx-2 mt-1.5 mb-2 grid grid-cols-3 gap-1.5 shrink-0">
          <button
            onClick={async () => {
              if (currentPrice === null) {
                // ★사유만 바꾼다 — 막는 조건(currentPrice === null)은 그대로다★
                toastError(orderPlan.route === 'server'
                  ? SERVER_ROUTE_NO_PRICE_TEXT
                  : manualBuyNoPriceText({ name, assetClass: selected.asset_class, symbol: selected.symbol }))
                return
              }
              if (perTierAmount <= 0) { toastError('투입금 정보 없음'); return }
              const qty = Math.floor(perTierAmount / currentPrice)
              if (qty < 1) {
                toastError(manualBuyTooSmallText({
                  entrySizeType: selected.entry_size_type,
                  entrySizeValue: selected.entry_size_value,
                  assetClass: selected.asset_class,
                  currentPrice,
                }))
                return
              }
              // WO-D1: 모의 탭인데 브리지가 실서버면 전송하지 않는다(정찰 P1-5) - 확인창도 띄우지 않는다.
              if (orderPlan.route === 'bridge' && orderPlan.blockReason) { toastError(orderPlan.blockReason); return }
              // ★확인창 문구만 만든다 — 아래 orderBuy 인자는 한 글자도 바뀌지 않았다★
              if (!confirm(manualBuyConfirmText({
                route: orderPlan.route === 'server' ? 'backend' : 'bridge',
                name, qty, currentPrice,
                entrySizeType: selected.entry_size_type,
                entrySizeValue: selected.entry_size_value,
                assetClass: selected.asset_class,
                isMock: active?.isMock ?? false,
                account: active ?? null,
                bridgeAccountNo,
                bridgeServerKind,
                balanceUnloadedReason,
              }))) return
              // WO-D1: OCX 가 아닌 계좌는 서버 경로 - 브리지(`orderBuy`)는 아래 OCX 갈래에서만 쓴다.
              if (orderPlan.route === 'server') {
                await sendServerManualOrder({
                  symbol: selected.symbol, side: 'buy', qty: qty,
                  head: `매수 주문 접수 — ${name} ${qty}주`, strategyInstanceId: selected.instance_id,
                })
                return
              }
              // ★사유만 바꾼다 — orderBuy 인자는 한 글자도 안 바뀐다★
              // 던져진 예외를 버리지 않는다: 상태코드·타임아웃이 사유를 가른다.
              let buyErr: unknown
              const r = await orderBuy({ code: selected.symbol, qty, order_type: '03', price: 0 })
                .catch((e) => { buyErr = e; return null })
              // ★앞 절은 한 글자도 안 바꾼다★ 뒤에 «어느 표에 서는가» 한 절만 붙인다
              //   (조각 ᶜᵖⁿ-b⁶ᵃ⁴ʸ³ᵃ¹ᵃ · 시장가라 「체결」 표가 먼저다).
              if (r?.ok) toastSuccess(bridgeMarketOrderAcceptedText(`매수 주문 전송됨 — ${name} ${qty}주`))
              else toastOrderFail(manualOrderFailText({ kind: 'buy', result: r, error: buyErr }))
            }}
            className="py-2 bg-profit/20 hover:bg-profit/30 border border-profit/30 text-profit text-xxs rounded-lg transition-colors font-medium"
          >
            수동 매수
          </button>
          <button
            onClick={async () => {
              const halfQty = Math.floor(holdingQty / 2)
              if (halfQty <= 0) { toastInfo('보유 수량 없음'); return }
              // WO-D1: 모의 탭인데 브리지가 실서버면 전송하지 않는다(정찰 P1-5) - 확인창도 띄우지 않는다.
              if (orderPlan.route === 'bridge' && orderPlan.blockReason) { toastError(orderPlan.blockReason); return }
              // ★확인창 문구만 만든다 — 아래 orderSell 인자는 한 글자도 바뀌지 않았다★
              if (!confirm(manualSellConfirmText({
                route: orderPlan.route === 'server' ? 'backend' : 'bridge',
                name, qty: halfQty, kind: 'half',
                assetClass: selected.asset_class,
                symbol: selected.symbol,
                isMock: active?.isMock ?? false,
                account: active ?? null,
                bridgeAccountNo,
                bridgeServerKind,
                balanceUnloadedReason,
              }))) return
              // WO-D1: OCX 가 아닌 계좌는 서버 경로 - 브리지(`orderSell`)는 아래 OCX 갈래에서만 쓴다.
              if (orderPlan.route === 'server') {
                await sendServerManualOrder({
                  symbol: selected.symbol, side: 'sell', qty: halfQty,
                  head: `분할매도 주문 접수 — ${halfQty}주`, strategyInstanceId: selected.instance_id,
                })
                return
              }
              // ★사유만 바꾼다 — orderSell 인자는 한 글자도 안 바뀐다★
              let halfErr: unknown
              const r = await orderSell({ code: selected.symbol, qty: halfQty, order_type: '03', price: 0 })
                .catch((e) => { halfErr = e; return null })
              // ★앞 절은 한 글자도 안 바꾼다★ 뒤에 «어느 표에 서는가» 한 절만 붙인다
              //   (조각 ᶜᵖⁿ-b⁶ᵃ⁴ʸ³ᵃ¹ᵃ · 시장가라 「체결」 표가 먼저다).
              if (r?.ok) toastSuccess(bridgeMarketOrderAcceptedText(`분할매도 주문 전송됨 — ${halfQty}주`))
              else toastOrderFail(manualOrderFailText({ kind: 'half', result: r, error: halfErr }))
            }}
            className="py-2 bg-loss/20 hover:bg-loss/30 border border-loss/30 text-loss text-xxs rounded-lg transition-colors font-medium"
          >
            분할매도
          </button>
          <button
            onClick={async () => {
              if (holdingQty <= 0) { toastInfo('보유 수량 없음'); return }
              // WO-D1: 모의 탭인데 브리지가 실서버면 전송하지 않는다(정찰 P1-5) - 확인창도 띄우지 않는다.
              if (orderPlan.route === 'bridge' && orderPlan.blockReason) { toastError(orderPlan.blockReason); return }
              // ★확인창 문구만 만든다 — 아래 orderSell 인자는 한 글자도 바뀌지 않았다★
              if (!confirm(manualSellConfirmText({
                route: orderPlan.route === 'server' ? 'backend' : 'bridge',
                name, qty: holdingQty, kind: 'all',
                assetClass: selected.asset_class,
                symbol: selected.symbol,
                isMock: active?.isMock ?? false,
                account: active ?? null,
                bridgeAccountNo,
                bridgeServerKind,
                balanceUnloadedReason,
              }))) return
              // WO-D1: OCX 가 아닌 계좌는 서버 경로 - 브리지(`orderSell`)는 아래 OCX 갈래에서만 쓴다.
              if (orderPlan.route === 'server') {
                await sendServerManualOrder({
                  symbol: selected.symbol, side: 'sell', qty: holdingQty,
                  head: `강제손절 주문 접수 — ${holdingQty}주 전량`, strategyInstanceId: selected.instance_id,
                })
                return
              }
              // ★사유만 바꾼다 — orderSell 인자는 한 글자도 안 바뀐다★
              let stopErr: unknown
              const r = await orderSell({ code: selected.symbol, qty: holdingQty, order_type: '03', price: 0 })
                .catch((e) => { stopErr = e; return null })
              // ★앞 절은 한 글자도 안 바꾼다★ 뒤에 «어느 표에 서는가» 한 절만 붙인다
              //   (조각 ᶜᵖⁿ-b⁶ᵃ⁴ʸ³ᵃ¹ᵃ · 시장가라 「체결」 표가 먼저다).
              if (r?.ok) toastSuccess(bridgeMarketOrderAcceptedText(`강제손절 주문 전송됨 — ${holdingQty}주 전량`))
              else toastOrderFail(manualOrderFailText({ kind: 'all', result: r, error: stopErr }))
            }}
            className="py-2 bg-loss/30 hover:bg-loss/40 border border-loss/40 text-loss text-xxs rounded-lg transition-colors font-medium"
          >
            강제손절
          </button>
        </div>
      )}
      {!isDomesticStock && <div className="mb-2" />}
    </div>
  )
}
