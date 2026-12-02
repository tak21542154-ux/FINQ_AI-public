import { useState, useEffect, useRef } from 'react'
import { useAppStore } from '../../store/useAppStore'
import { nextOrderPrice, EMPTY_PRICE_SEED } from '../../lib/orderPriceSeed'
// ★채운 수가 실시간 체결가가 아니면 그 칸에서 말한다★ 폰은 이미 말하고 있었다
// (`phoneOrderTarget.priceNote`) — PC 만 남아 있던 자리다(`lib/orderPriceSeedNote` 머리말).
import {
  orderPriceSeedNote, priceSeedSourceMemo, type PriceSeedSourceMemo,
} from '../../lib/orderPriceSeedNote'
import { useEnvSettingsStore } from '../../store/useEnvSettingsStore'
import { orderBuy, orderSell } from '../../api/bridge'
import { manualOrderFailText } from '../../lib/manualOrderFailText'
import { bridgeOrderAcceptedText } from '../../lib/bridgeOrderAcceptedText'
import { backendOrderFailText, backendOrderRejectText, orderCheckPanelFor, orderReasonSaysUnknown } from '../../lib/backendOrderFailText'
import { orderAcceptedText } from '../../lib/orderAcceptedText'
import { orderNotConnectedText } from '../../lib/orderNotConnectedText'
import { withOrderAccount } from '../../lib/orderAccountLine'
// ★WO-D1★ 국내주식도 «OCX 인스턴스일 때만» 브리지로 나간다 — 판정은 순수 한 벌(`lib/orderRoute`).
import { planManualOrder, SERVER_ROUTE_NO_BALANCE_NOTE, serverStockBuyPctQty, serverStockSellPctQty } from '../../lib/orderRoute'
import { stockPctQty, heldQtyOf, sellableQtyOf } from '../../lib/stockPctQty'
import { stockOrderBasis } from '../../lib/stockOrderBasis'
import { orderConfirmCapacityWarning } from '../../lib/orderConfirmCapacity'
import { filledQtyNoteText, type FilledQtyNote } from '../../lib/filledQtyNote'
import OrderResultBox from './OrderResultBox'
import { filledQtyScopeAlive, filledQtyScopeSurvivesOrder, stockBalanceBasisKey, stockPctNoteAliveOnBalance, type FilledQtyScope, type OrderSendOutcome } from '../../lib/filledQtyScope'
import { STOCK_FEE_LABEL, STOCK_FEE_RATE, stockTradeFee } from '../../lib/stockTradeFee'
import { orderEstimateAmount } from '../../lib/orderEstimateAmount'
import { PRICE_SOURCE_FDR_DAILY } from '../../lib/stockPriceLabel'
import { notifyTrade, placeInstanceOrder, getAuthToken, fetchMarketSession, type MarketSessionResponse } from '../../api/backend'
import { getInstanceOpenOrders, getStockBalance, getStockHoldings } from '../../api/backend'
import {
  coinOpenOrdersState, openOrderPriceText, openOrderQtyText, openOrderSideLabel,
  openOrdersEmptyText, openOrdersReadonlyNote, openOrdersThrownNote, openOrdersTitle,
  stockOpenOrdersAskable,
  type CoinOpenOrdersState,
} from '../../lib/coinOpenOrders'
// ★조각 ᵒᵐᶜ-c★ 「장이 닫혀 있다」를 «누르기 전에» 말한다 — 판정은 순수 한 벌에 둔다.
import { orderPanelClosedNotice } from '../../lib/orderPanelClosed'
// ★조각 ᵈʳᵛ-h⁴ᵐ⁶¹ᵒ★ 「이 계좌로는 주문이 나가지 않는다」도 «누르기 전에» 말한다 —
//   판정은 탭줄 ⛔ · 등록 폼과 **같은 한 벌**이고, 문장도 등록 자리와 같은 한 벌이다.
import { deadInstanceNotice } from '../../lib/deadInstanceNotice'
import { deadInstanceBlockLine } from '../../lib/deadInstanceRegisterBlock'
import { setVisibleInterval } from '../../lib/visibleInterval'
import { brokerAssetClass } from '../../types'
// ★조각 WO-D1(Q-180)★ 서버 경로(KIS 등 OpenAPI) 국내주식 인스턴스는 키움 OCX
// 브리지가 모르는 계좌다 — 잔고는 `useServerPortfolio` 로 따로 묻는다. 브리지
// 경로(아래 `serverPathEligible` 이 false 인 모든 자리)는 0줄 바뀐다.
import { useServerPortfolio } from '../../hooks/useServerPortfolio'
import { serverStockPctQty, serverStockOrderBasis } from '../../lib/serverStockBalance'
import StrategyForm from './StrategyForm'
import EnvSettingsModal from '../modals/EnvSettingsModal'
// ★조각 ⓡ-1ᵇ¹ᵇ★ 호가표는 여기에 다시 적지 않는다 — 정정 창·폰과 같은 한 벌(`lib/krxTick`).
import { stepOrderPrice, orderTickHint, orderOffTickWarning } from '../../lib/orderPriceStep'

export default function OrderPanel() {
  // ★선택자로 읽는다 — 이유는 `PortfolioPanel.tsx:72` 에 적은 그대로다★
  //   (2026-09-05 조각 ㋿¹⁹⁵ᶠ′³ᶜ¹⁗⁶‴ˣ¹⁗⁗⁗′) 이 패널도 `orderBook` 을 안 쓰는데
  //   실시간 호가 한 틱마다 통째로 다시 그려졌다 — 주문 수량·가격 입력칸이 매 틱
  //   다시 그려진다는 뜻이다. 실측: 호가 100 틱에 통째 읽기 **100 회** → 선택자 **0 회**.
  const orderTab              = useAppStore((s) => s.orderTab)
  const setOrderTab           = useAppStore((s) => s.setOrderTab)
  const selectedStock         = useAppStore((s) => s.selectedStock)
  // ★그 현재가에 대해 **서버가 직접 말해 준** 출처★ `'fdr_daily'` 면 그 수는
  // 실시간 체결가가 아니라 마지막 거래일 일봉 종가다. 옛 서버·WS 틱은 `null`.
  const selectedStockPriceSource = useAppStore((s) => s.selectedStockPriceSource)
  const instances             = useAppStore((s) => s.instances)
  const activeInstanceId      = useAppStore((s) => s.activeInstanceId)
  const deposit               = useAppStore((s) => s.deposit)
  const depositLoaded         = useAppStore((s) => s.depositLoaded)
  const depositField          = useAppStore((s) => s.depositField)
  const depositUpdatedAt      = useAppStore((s) => s.depositUpdatedAt)
  const bridgeMarketClosed    = useAppStore((s) => s.bridgeMarketClosed)
  const positions             = useAppStore((s) => s.positions)
  const positionsLoaded       = useAppStore((s) => s.positionsLoaded)
  const balanceUnloadedReason = useAppStore((s) => s.balanceUnloadedReason)
  // ★확인창이 «어느 계좌로 나가는지» 를 말하려면 이 값이 필요하다(조각 45)★
  // 국내주식은 브리지 `/order/buy` 로 나가고 그 요청에는 계좌번호가 없다 —
  // 계좌를 정하는 것은 **브리지가 로그인해 있는 계좌**다(`lib/orderAccountLine` 주석).
  const bridgeAccountNo       = useAppStore((s) => s.bridgeAccountNo)
  // ★어느 «서버» 로 나가는가(조각 ⓐ-3ᵖ³⁸ᵈ³ˣ)★ 브리지가 `/balance` 에 실어 준 값이다
  // (새 요청 0건). 모르면 `null` — 확인창 문구는 종전 그대로다.
  const bridgeServerKind      = useAppStore((s) => s.bridgeServerKind)
  const { showEnvModal, setShowEnvModal } = useEnvSettingsStore()
  const [orderType, setOrderType] = useState<'limit' | 'market'>('limit')
  const [side, setSide] = useState<'buy' | 'sell'>('buy')
  const [price, setPrice] = useState('')
  const [qty, setQty] = useState('')
  const [submitting, setSubmitting] = useState(false)
  const [feedback, setFeedback] = useState<{ kind: 'ok' | 'err'; msg: string } | null>(null)
  // ★가격 칸은 종목을 따라간다★ `useState` 초기값은 마운트 때 한 번뿐이라, 종목을
  // 바꿔도 이전 종목(다른 시장일 수도 있다)의 가격이 지정가 칸에 남아 있었다.
  // 판정은 `lib/orderPriceSeed` 한 벌에 두고 세 주문 패널이 같은 잣대를 쓴다.
  const priceSeed = useRef(EMPTY_PRICE_SEED)
  // ★그 숫자가 «어디서 온 것»인지도 같이 쥔다★ 스토어가 `setSelectedStock(s, priceSource)`
  // 로 함께 실어 주는 서버의 서술이다. 칸을 채운 그 회의 출처를 기억해 두지 않으면,
  // 뒤에 다른 경로(브리지 WS 체결가)가 출처를 지운 뒤에는 무엇을 채웠는지 알 수 없다.
  const [priceSeedMemo, setPriceSeedMemo] = useState<PriceSeedSourceMemo | null>(null)
  useEffect(() => {
    const r = nextOrderPrice(priceSeed.current, { code: selectedStock?.code, price: selectedStock?.price })
    priceSeed.current = r.memo
    if (r.next !== null) {
      setPrice(r.next)
      setPriceSeedMemo(priceSeedSourceMemo(selectedStock?.code, r.next, selectedStockPriceSource))
    }
  }, [selectedStock?.code, selectedStock?.price, selectedStockPriceSource])

  // ── 장 상태 — 누르기 전에 말하기 위한 것이다(조각 ᵒᵐᶜ-c) ────────────────────
  // ★진실원본은 백엔드 하나다★ 여기서 요일·시각으로 다시 계산하지 않는다.
  // 못 받으면 `null` 이고, 그때는 아무 말도 하지 않는다(§178) — 상태바 배지는
  // PC 시각으로 되돌아갈 자리가 있지만(KRX 시간표), 주문 패널은 그 자리에
  // 잘못 적으면 고객이 «닫힌 줄 알고» 주문을 접는다. 지우는 쪽이 낫다.
  const [marketSession, setMarketSession] = useState<MarketSessionResponse | null>(null)


  // v17 — 활성 인스턴스 자산군 판별: us_stock 이면 키움 브리지 대신 백엔드 주문 API 사용
  const activeInstance = instances.find((i) => i.id === activeInstanceId)
  const activeAssetClass = activeInstance ? (activeInstance.assetClass ?? brokerAssetClass(activeInstance.brokerType)) : undefined
  const isUsStock = activeAssetClass === 'us_stock'
  // ★WO-D1 — 주문이 나가는 길★ 종전에는 국내주식이 무조건 브리지(localhost:5000)였다 —
  // 한국투자(REST) 계좌 고객은 [매수] 가 5초 타임아웃이었다. 브리지 갈래는 OCX 인스턴스뿐이고
  // 그 밖(KIS 등)은 미국주식과 같은 `placeInstanceOrder` 다. `blockReason` 은 브리지 갈래에서만
  // 서며, 탭은 모의인데 브리지가 실서버일 때다(전송하지 않고 사유를 보여 준다).
  const orderPlan = planManualOrder(activeInstance, bridgeServerKind)
  const useServerRoute = isUsStock || orderPlan.route === 'server'
  // 서버 갈래가 말하는 자산군 — 문구 판정(모의 KIS·제품 안 엔진 구분)에 그대로 넘긴다.
  const serverAssetClass = isUsStock ? 'us_stock' : 'stock'

  // ★서버 경로 국내주식 인스턴스인가(조각 WO-D1 · Q-180)★ 키움 OCX 브리지는 이
  // 계좌를 모른다 — 브리지가 지금 로그인해 있는 **다른** 계좌의 잔고를 이 화면에
  // 그대로 보여주면 거짓이다(§178). 중지된 계좌는 서버도 「가동 중인 broker」가
  // 없어 물어볼 수 없으므로(`not_running`) 아예 묻지 않는다 — 얻는 것 없는 요청을
  // 저사양 PC·모바일 요금에 얹지 않는다(`lib/stockBalanceLink.stockBalanceTargets`
  // 와 같은 판단).
  const serverPathEligible =
    !isUsStock
    && activeInstance?.connectionType === 'openapi'
    && activeInstance?.status === 'running'
    && !!activeInstance?.backendId
  const serverPortfolio = useServerPortfolio(activeInstance?.backendId, serverPathEligible)

  /**
   * ★이 계좌로는 주문이 한 건도 안 나간다 — 그 사실을 «누르기 전에» 말한다
   *   (2026-09-24 · BACKLOG ᵈʳᵛ-h⁴ᵐ⁶¹ · 소스로 셌다 · 추측 0건)★
   * 탭줄 ⛔(`InstanceTabBar`) · 첫 화면 배너 · 등록 폼은 2026-09-10 부터 이 판정을
   * 걸고 있었는데 **주문 패널만 0건**이었다. 그래서 IBKR·Schwab·TD 계좌가 활성인 채로
   * 종목·수량·가격을 다 채우고 [매수 주문] → 「실행할까요?」 확인창까지 지난 뒤에야,
   * 백엔드가 500 으로 돌려주는 사유(`order_adapter_reason`)로 처음 알게 됐다.
   *
   * ★`isUsStock` 일 때만 본다 — 여기서 자산군을 가리지 않으면 멀쩡한 주문을 막는다★
   * 국내주식 갈래는 이 계좌의 증권사로 나가지 않는다. 키움 OCX 브리지에 **지금
   * 로그인돼 있는 그 계좌**로 나가고(`usedBridge` 갈래 · `orderAccountLine` 의
   * 브리지 꼬리말이 그렇게 적는다), 해외주식 갈래만 `placeInstanceOrder` 로
   * **이 인스턴스의 증권사**를 탄다.
   */
  const deadActive = useServerRoute ? deadInstanceNotice(activeInstance) : null
  const deadBlockLine = deadActive ? deadInstanceBlockLine(deadActive) : null

  // 이 패널이 다루는 것은 주식뿐이다(코인·선물은 `OrderPanelRouter` 가 다른 패널로 보낸다).
  // 그래서 물을 시장은 둘뿐 — 상태바(`StatusBar.badgeMarketOf`)와 같은 잣대다.
  const sessionMarket = isUsStock ? 'us_stock' : 'kr_stock'
  useEffect(() => {
    let cancelled = false
    // ★인스턴스를 갈아탄 순간 낡은 시장의 판정을 남기지 않는다★ 새 응답이 오기 전
    // 한 프레임 동안 국내장 「장 마감」이 미국주식 화면에 그대로 서 있게 된다.
    setMarketSession(null)
    const load = async () => {
      const data = await fetchMarketSession(sessionMarket)
      if (!cancelled) setMarketSession(data)
    }
    load()
    // 1분이면 09:00 개장·15:30 마감 경계를 놓치지 않는다(계산만 하는 가벼운 응답이다).
    // 저사양 PC 대응 — 창이 가려진 동안에는 멈춘다.
    const stop = setVisibleInterval(load, 60_000)
    return () => { cancelled = true; stop() }
  }, [sessionMarket])
  // 비중(%) 버튼이 계산을 못 한 사유를 사용자에게 그대로 알린다(조용히 실패 금지).
  // ★이 줄이 지금 수량의 설명인지 함께 쥔다(조각 ㋿¹⁹⁵ᶠ′³ᶜ¹″ᵃ′²)★ 종전에는 문장만
  // 담아 둬서, % 버튼이 채운 뒤 고객이 수량 칸을 고쳐도 그 문장이 **바뀐 수에 대해**
  // 그대로 서 있었다. 코인 패널(`CoinOrderPanel:403`)이 이미 하던 것과 같은 동작이다.
  const [pctNotice, setPctNotice] = useState<FilledQtyNote>(null)
  // ★그 말이 **어느 종목·어느 가격**에 대한 것이었는지도 함께 쥔다(조각 ㋿¹⁹⁵ᶠ′³ᶜ¹″ᵃ′²ᵅ)★
  // `qty` 는 종목이 바뀌어도 안 비워지므로, 수량만 봐서는 A종목에서 채운 주수의 설명이
  // B종목 화면에 그대로 선다. 가격 칸을 고친 회도 같다 — 그 주수는 고치기 전 가격으로 센 것이다.
  // 판정은 `lib/filledQtyScope` 한 벌이다(실시세 틱으로는 사라지지 않는다 — 그 칸을 안 건드린다).
  const [pctScope, setPctScope] = useState<FilledQtyScope>(null)
  // ★그 말이 **어느 잔고**를 근거로 한 것이었는지도 함께 쥔다(조각 ㋿¹⁹⁵ᶠ′³ᶜ¹″ᵃ′²ᵅ¹ᵃ¹ᵢ)★
  // 잔고는 주문과 무관하게 **1초마다** 다시 읽힌다(`useBridgePortfolio` 의 `POLL_MS`).
  // 그래서 「예수금을 아직 불러오지 못했습니다 — 증권사 연결 상태를 확인해 주세요」가
  // 선 다음 순간 위 기준 상자에는 값이 들어와 있는데, 아래 줄만 멀쩡한 연결을 고치라고
  // 서 있었다(§178). 근거는 % 버튼·기준 상자와 **같은 값**으로 센다(새 요청 0건).
  // ★폴링마다 지우지 않는다★ 근거가 그대로면 사유도 아직 참이라 깜빡이지 않는다.
  // ★서버 경로면 보유목록의 출처가 다르다★ 셈 함수(`heldQtyOf`·`sellableQtyOf`)는
  // 그대로다 — `positions` 배열만 바뀐다(새 판정 0개).
  const heldQtyNow = serverPathEligible
    ? (serverPortfolio.positionsLoaded ? heldQtyOf(serverPortfolio.positions ?? [], selectedStock?.code) : null)
    : (positionsLoaded ? heldQtyOf(positions, selectedStock?.code) : null)
  const sellableQtyNow = serverPathEligible
    ? (serverPortfolio.positionsLoaded ? sellableQtyOf(serverPortfolio.positions ?? [], selectedStock?.code) : null)
    : (positionsLoaded ? sellableQtyOf(positions, selectedStock?.code) : null)
  const balanceBasisNow = serverPathEligible
    ? stockBalanceBasisKey({
      depositLoaded: serverPortfolio.depositLoaded,
      deposit: serverPortfolio.depositLoaded ? serverPortfolio.deposit : null,
      depositField: null,
      unloadedReason: null,
      marketClosed: null,
      depositUpdatedAt: null,
      heldQty: heldQtyNow,
      sellableQty: sellableQtyNow,
    })
    : stockBalanceBasisKey({
      depositLoaded,
      deposit: depositLoaded ? deposit : null,
      depositField,
      unloadedReason: balanceUnloadedReason,
      marketClosed: bridgeMarketClosed,
      depositUpdatedAt,
      heldQty: heldQtyNow,
      sellableQty: sellableQtyNow,
    })
  const [pctBalanceBasis, setPctBalanceBasis] = useState<string | null>(null)
  /** 채우기 버튼이 남기는 말은 **늘 이 한 자리로** 세운다 — 자리를 안 남기고 문장만 남기면 그 줄이 떠돈다. */
  const markPctNotice = (note: FilledQtyNote) => {
    setPctNotice(note)
    setPctScope(note === null ? null : { code: selectedStock?.code ?? null, price })
    setPctBalanceBasis(note === null ? null : balanceBasisNow)
  }
  const backendId = activeInstance?.backendId

  // ── 증권사 미체결 주문 (READ-ONLY · 조각 ᵒᵐᶜ-b¹ᵇ²ᵇ¹ · 국내주식은 ᵒᵐᶜ-b¹ᵇ²ᶜ¹) ──
  // ★왜 여기인가★ 미국장은 한국 새벽(23:30~06:00 KST)이라 지정가를 걸어 두고 자는
  //   고객이 많은데, 아침에 「아직 걸려 있나」를 이 프로그램 안에서 볼 곳이 없었다 —
  //   옆의 「미체결」 표는 키움 브리지 **국내주식** 장부뿐이라(`orderListState.ts:58`)
  //   해외주식 주문은 구조적으로 안 담긴다. 안 보여서 한 번 더 내면 실자금 이중주문이다.
  //   서버는 이미 답한다(`adb2a8a7f` — `KisOverseasBroker.get_open_orders`). 폰은
  //   `cb0fb0008`·`adb2a8a7f` 로 이미 이 칸을 그리고 있었고 **PC 만** 빠져 있었다.
  // ★판정·문구를 여기 적지 않는다★ `[]`(물어봤고 없다)와 `null`(못 물어봤다)을 가르는
  //   것도, 「거래소」/「증권사」를 가르는 것도 `lib/coinOpenOrders` 한 벌이다 —
  //   코인 패널(`CoinOrderPanel`)과 같은 파일이라 두 화면이 갈리지 않는다.
  // ★국내주식도 2026-09-17 부터 묻는다(조각 ᵒᵐᶜ-b¹ᵇ²ᶜ¹)★ 서버에 `HantuBroker.
  //   get_open_orders()` 가 나서 `stock` 이 `SUPPORTED_ASSET_CLASSES` 에 들어왔다
  //   (`f83940892`). 종전 주석이 「국내주식은 물어볼 것이 없다」고 적어 둔 근거 둘 중
  //   하나가 없어진 것이다. 남은 하나(「브리지 표가 이미 그 장부를 그린다」)는
  //   **키움 계좌에서만** 참이라, 그 가름을 `stockOpenOrdersAskable` 한 벌로 옮겼다.
  const [openOrders, setOpenOrders] = useState<CoinOpenOrdersState>({ kind: 'idle' })
  //   ★가름은 증권사 이름이 아니라 «연결 방식» 이다(2026-09-17 조각 ᵒᵐᶜ-b¹ᵇ²ᶜ¹ᵇ)★
  //   서버가 그 값으로 갈라 답한다 — 이름으로 짐작하면 한국투자 HTS 계좌에서
  //   「확인하지 못했습니다」가 **주문이 든 브리지 표 옆에** 섰다.
  const openOrdersAskable = stockOpenOrdersAskable(
    activeAssetClass, activeInstance?.brokerType, activeInstance?.connectionType,
  )
  useEffect(() => {
    if (!openOrdersAskable || !backendId || !getAuthToken()) { setOpenOrders({ kind: 'idle' }); return }
    let cancelled = false
    setOpenOrders({ kind: 'loading' })
    const load = async () => {
      try {
        const r = await getInstanceOpenOrders(backendId)
        if (!cancelled) setOpenOrders(coinOpenOrdersState(r))
      } catch (err) {
        // 던져진 예외(401·404·5xx·타임아웃)도 「없다」가 아니다 — 사유를 문장으로 쥔다.
        if (!cancelled) {
          // ★곳 이름을 안 붙인다★ 던져진 예외는 거래소가 거절한 것이 아니라 우리
          //   서버·고객 인터넷 쪽 실패다(`openOrdersThrownNote` 머리말).
          setOpenOrders({ kind: 'unknown', note: openOrdersThrownNote(err) })
        }
      }
    }
    load()
    // 저사양 PC 대응 — 창이 가려진 동안에는 폴링을 멈춘다(코인 패널과 같은 규칙).
    const stop = setVisibleInterval(load, 15_000)
    return () => { cancelled = true; stop() }
  }, [openOrdersAskable, activeAssetClass, backendId])

  // ★실패 문구가 «바로 아래 칸» 을 가리킬 수 있는 회인가(조각 ᶜᵖⁿ-b⁶ᵃ⁴ʸ²ᵈ³⁴)★
  //   물어봐서 답을 받은 회(`list` — 0건도 답이다)와 **아직 답을 기다리는 회**
  //   (`loading`)를 가른다(조각 ᶜᵖⁿ-b⁶ᵃ⁴ʸ²ᵈ³⁴³ — 폰이 `ᶜᵖⁿ-b⁶ᵃ¹ˣ` 에서 고른 규칙과
  //   같은 벌이다). 못 물어본 회(`unknown`·`idle`)에 그 칸에 서 있는 것은 사유
  //   문장이거나 아무것도 아니라, 거기로 보내면 고객이 빈손으로 본다(§178).
  //   제목은 **화면이 그리는 그 값 그대로** 넘긴다 — 두 곳에서 따로 만들면 문구가
  //   가리키는 칸 이름이 갈린다.
  const openOrdersPanelTitle =
    orderCheckPanelFor(openOrders, openOrdersTitle(activeAssetClass))

  // ★시장가에서는 «친 숫자» 를 곱하지 않는다(조각 ᵈʳᵛ-ᵉˢᵗᵐᵏᵗ)★ 그 수는 주문에
  //   실리지 않고(`price: orderType === 'limit' ? p : undefined`) 가격 칸 자체가
  //   시장가에서는 안 그려져 고객이 보지도 못한다. 판정·문구는 `lib/orderEstimateAmount`
  //   한 벌이고, 그것은 폰 `orderConfirmAmounts` 를 글자 그대로 옮긴 것이다.
  //   ★지정가 갈래는 한 글자도 안 바뀐다★ 아래 `estimate.amount` 는 종전 식 그대로다.
  const estimate = orderEstimateAmount({
    price: parseFloat(price) || 0,
    qty: parseInt(qty) || 0,
    isMarket: orderType !== 'limit',
    quote: selectedStock?.price ?? null,
    quoteDelayed: selectedStockPriceSource === PRICE_SOURCE_FDR_DAILY,
  })
  const estAmount = estimate.amount ?? 0

  // ★조각 ⓡ-1ᵇ¹ᵇ★ 신규 주문 가격 칸의 «호가» 규칙. 칸이 비었으면 지금 종목의
  // 현재가 대역으로 안내한다 — 그 자리에서 고칠 값이기 때문이다.
  const priceCtx = { isUsStock, fallback: selectedStock?.price ?? null }
  const priceTickHint = orderTickHint(price, priceCtx)
  const priceOffTickWarning = orderOffTickWarning(price, priceCtx)
  // 우리가 씨앗으로 채운 그 글자 그대로일 때만 선다(§178 — 고객이 친 수에
  // 「이 값은 일봉 종가입니다」라고 하면 거짓이다).
  const priceSeedNote = orderPriceSeedNote(priceSeedMemo, { code: selectedStock?.code, price })

  const handleSubmit = async () => {
    if (!selectedStock?.code) {
      setFeedback({ kind: 'err', msg: '종목이 선택되지 않았습니다.' }); return
    }
    const q = parseInt(qty)
    if (!q || q <= 0) {
      setFeedback({ kind: 'err', msg: '수량을 1주 이상 입력해주세요.' }); return
    }
    const ot = orderType === 'limit' ? '00' : '03'
    // 미국주식은 소수점 2자리 가격, 국내주식은 정수(원)
    const p = orderType === 'limit'
      ? (isUsStock ? Math.round((parseFloat(price) || 0) * 100) / 100 : parseInt(price) || 0)
      : 0
    if (orderType === 'limit' && p <= 0) {
      setFeedback({ kind: 'err', msg: '지정가는 가격이 필요합니다.' }); return
    }
    // ★WO-D1 — 탭은 모의인데 브리지가 실서버면 «전송하지 않는다»(정찰 P1-5)★ 확인창 문구만으로는
    //   고객이 «안 나가는 줄 알고» 누르는 자리라 돈이 실제로 나간다. 확인창도 띄우지 않는다.
    if (!useServerRoute && orderPlan.blockReason) {
      setFeedback({ kind: 'err', msg: orderPlan.blockReason }); return
    }
    // ★계좌를 먼저 말한다(조각 45)★ 종전 문구는 한 글자도 안 바꾸고 그 **앞에**
    // 계좌 칸을 붙인다 — 계좌를 잘못 고른 것은 수량·가격을 아무리 확인해도 여기서만
    // 잡힌다. 미국주식은 백엔드 인스턴스로 나가고(`placeInstanceOrder`) 국내주식은
    // 키움 브리지로 나가므로 갈래를 그대로 넘긴다(판정은 `lib/orderAccountLine` 한 벌).
    // ★손으로 친 수량을 이 계좌가 낼 수 있는 몫과 견준다(조각 ⓟ¹ᵐ²)★ 이 화면은
    // 매수가능(예수금)·매도가능/보유를 **이미 재서** 기준 상자에 적고 있는데, 확인창은
    // 그 수와 한 번도 견주지 않았다 — 보유 10주 계좌에 1000 을 쳐도 그대로 [확인] 까지
    // 갔고 거절 사유는 증권사에서야 들었다. ★막지 않는다★ 판정은 증권사가 하고, 못 잰
    // 회에는 `null` 이라 종전 문구 그대로다(§178). 판정은 % 버튼과 **같은 한 벌**을 쓴다.
    // ★서버 경로에는 아직 이 사전 경고가 없다(조각 WO-D1 · Q-180)★ 이 함수의
    // 「항목 미확인」 갈래(`depositFieldNote`)는 "브리지가…키움 브리지를…" 이라고
    // **이름을 짚어 말한다** — 서버 경로 계좌에 그대로 쓰면 거짓이다(§178). 새
    // 문구를 짓지 않고, 이 회차는 경고 없이(=종전처럼 증권사가 거절로 답하는 길)
    // 그대로 둔다 — 증권사가 거절하는 것 자체는 한 줄도 안 바뀐다.
    const capacityWarning = serverPathEligible ? null : orderConfirmCapacityWarning({
      side,
      qty: q,
      price: p,
      isMarket: orderType !== 'limit',
      // ★WO-D1★ 서버 갈래 계좌의 잔고는 이 화면이 읽지 않는다 — 브리지 장부(다른 계좌일 수 있다)와 견주지 않는다.
      isUsStock: useServerRoute,
      deposit: depositLoaded ? deposit : null,
      depositLoaded,
      depositField,
      heldQty: heldQtyNow,
      sellableQty: sellableQtyNow,
      unloadedReason: balanceUnloadedReason,
      depositUpdatedAt,
      marketClosed: bridgeMarketClosed,
    })
    const askBody = `${side === 'buy' ? '매수' : '매도'} 주문을 ${q.toLocaleString()}주${orderType === 'limit' ? ` @ ${isUsStock ? `$${p.toFixed(2)}` : `${p.toLocaleString()}원`}` : ' (시장가)'} 실행할까요?`
    const askText = withOrderAccount(
      capacityWarning === null ? askBody : `${askBody}

${capacityWarning}`,
      {
        route: useServerRoute ? 'backend' : 'bridge',
        account: activeInstance ?? null,
        bridgeAccountNo,
        bridgeServerKind,
        // ★그 서버가 «지금» 것인지(조각 ⓐ-3ᵖ³⁸ᵈ³ˣ¹ᶜ)★ 브리지에 못 닿는 동안은
        // 스토어에 마지막으로 본 값이 남는다 — 같은 회의 잔고 사정으로 가른다.
        balanceUnloadedReason,
      },
    )
    if (!confirm(askText)) return
    setSubmitting(true)
    setFeedback(null)
    let usedBridge = false
    // ★이 회가 어떻게 끝났는지(조각 ㋿¹⁹⁵ᶠ′³ᶜ¹″ᵃ′²ᵅ¹)★ 접수가 확인된 회에만 채우기
    // 설명줄을 거둔다 — 판정은 `lib/filledQtyScope` 한 벌이다. 여기서 안 정하고
    // `finally` 에서 한 자리로 적용해, 갈래가 늘어도 빠지는 곳이 없게 한다.
    let outcome: OrderSendOutcome = 'not_sent'
    try {
      if (isUsStock || orderPlan.route === 'server') {
        // v17 — 해외주식(us_stock) · WO-D1 — OCX 가 아닌 국내주식(KIS 등):
        // 키움 OCX 브리지가 아닌 백엔드 인스턴스 주문 API 로 전송
        // (CoinOrderPanel 과 동일 패턴 — 백엔드가 자산군별 어댑터로 디스패치)
        // ★마지막 문★ 위 배너가 이미 막지만, 계좌 목록은 WS 로 1~3초마다 갈린다
        //   (`setInstances`) — 보내기 직전에 한 번 더 본다(폰 `ai-picks.tsx:171` 과 같은 규약).
        const deadNow = deadInstanceNotice(activeInstance)
        if (deadNow) {
          setFeedback({ kind: 'err', msg: deadInstanceBlockLine(deadNow) })
          return
        }
        if (!backendId || !getAuthToken()) {
          // 로그인이 없는 것과 계좌가 안 붙은 것은 **고객이 할 일이 다르다** — 갈라서 말한다.
          setFeedback({
            kind: 'err',
            msg: orderNotConnectedText({
              loggedIn: !!getAuthToken(),
              hasAccount: !!backendId,
              asset: isUsStock ? '해외주식' : '국내주식',
            }).feedback,
          })
          return
        }
        const resp = await placeInstanceOrder(backendId, {
          side,
          symbol: selectedStock.code,
          quantity: q,
          price: orderType === 'limit' ? p : undefined,
          order_type: orderType,
        })
        if (resp.ok) {
          // ★조각 ⓐ-3ᵖ³⁸ᵈ³ˣ¹ᶜ⁵ᵈ★ 종전에는 `message` 를 한 글자도 안 읽었다. 그래서
          // 연동 키가 없어 **밖으로 나가지도 않은** 흉내 주문(`alpaca_broker:158`)까지
          // 초록색 「주문 접수」로 떴고, 번호를 못 받은 회는 그 사실이 사라졌다.
          const accepted = orderAcceptedText({
            kind: side,
            head: `${side === 'buy' ? '매수' : '매도'} 주문 접수 (${selectedStock.code}, ${q}주)`,
            message: resp.message,
            orderId: resp.order_id,
            // ★이 갈래는 `if (isUsStock)` 안이다★ 해외주식은 브리지 장부에 안 들어가서
            //   아래 「미체결」 표에 안 뜬다 — 되돌릴 곳을 따로 말해 준다(조각 ᵒᵐᶜ-b¹ᵇ).
            isMock: activeInstance?.isMock ?? null,
            // ★실패 갈래가 이미 가리키는 그 칸을 접수 갈래도 가리킨다(조각 ᶜᵖⁿ-b⁶ᵃ⁴ʸ²ᵃ′²)★
            //   모의 해외주식은 KIS 모의투자 **실제 서버**라 이 칸이 진짜로 그 주문을
            //   그리는데, 접수 문구만 아무 말도 안 했다. 못 물어본 회는 `null` 이라
            //   종전 문구 글자 그대로다.
            openOrdersPanel: openOrdersPanelTitle,
            // ★못 물어본 회에도 말한다(조각 ᶜᵖⁿ-b⁶ᵃ⁴ʸ²ᵃ′²²ᵇ²)★ 실패 갈래(아래 344·391)가
            //   이미 넘기는 그 두 값이다 — 모의 해외주식은 KIS 모의투자 **실제 서버**라,
            //   조회가 실패해도 그 칸이 잠시 뒤 그 주문을 그린다.
            assetClass: serverAssetClass,
            brokerType: activeInstance?.brokerType ?? null,
          })
          outcome = accepted.outcome
          setFeedback({ kind: accepted.kind, msg: accepted.msg })
          // ★나가지 않은 주문에는 「매수했다」는 알림을 보내지 않는다★ 텔레그램은
          //   고객에게 남는 기록이라, 없던 매매를 적으면 화면보다 오래 거짓말한다.
          if (!accepted.sent) return
          // 텔레그램 알림 (백엔드 인증 + chat_id 등록 시 발송)
          notifyTrade({
            side: side === 'buy' ? '매수' : '매도',
            stock_code: selectedStock.code,
            stock_name: selectedStock.name,
            qty: q,
            price: p || selectedStock.price,
          })
        } else {
          // ★`ok:false` 가 곧 「나간 주문이 없다」는 아니다(조각 ᶜᵖⁿ-b⁶ᵃ⁴ˣ¹ᵃ¹ · §178)★
          //   어댑터가 타임아웃·5xx 를 삼킨 회가 그대로 이 자리로 온다 — 그 회는 모름이다.
          //   ★오늘 이 값이 좌우하는 것은 0픽셀이다★ `filledQtyScopeSurvivesOrder` 는
          //   `outcome !== 'accepted'` 하나만 보므로 `rejected` 와 `unknown` 이 같다
          //   (폰의 `afterOrderRefresh` 같은 갈래가 PC 엔 없다 — 잔고 상자는 주문과
          //   무관하게 1초마다 스스로 다시 읽는다). 아는 사실을 적어 두는 것이지
          //   화면을 바꾸는 줄이 아니다.
          outcome = orderReasonSaysUnknown(resp.message) ? 'unknown' : 'rejected'
          // ★조각 ㋔²⁴★ `message` 가 비면 종전엔 「주문 실패」 넉 자였다 — 지어내지 않되
          // 어디를 볼지는 말해 준다.
          // ★조각 ᶜᵖⁿ-b⁶ᵃ⁴ʸ²ᵈ³★ 이 갈래는 `if (isUsStock)` 안이라 브리지 장부에 안 들어간다 —
          //   「체결내역을 확인해주세요」가 가리키던 표에 이 주문은 구조적으로 0건이다.
          // ★모의 해외주식은 «제품 안 가상엔진» 이 아니다(조각 ᶜᵖⁿ-b⁶ᵃ⁴ʸ²ᵃ′²²ᵇ)★
          //   KIS 모의투자 **실제 서버**로 나가 미체결이 실재한다 — 자산군을 안 넘기면
          //   문구가 「모의 계좌라 확인할 곳이 없습니다」로 끝나 거짓이 된다.
          //   이 줄은 `if (isUsStock)` 안이라 자산군이 값으로 확정돼 있다.
          setFeedback({ kind: 'err', msg: backendOrderRejectText({ kind: side, message: resp.message, isMock: activeInstance?.isMock ?? null, openOrdersPanel: openOrdersPanelTitle, assetClass: serverAssetClass, brokerType: activeInstance?.brokerType ?? null }) })
        }
        return
      }

      // 국내주식 · OCX 인스턴스 — 기존 키움 OCX 브리지 경로 (주문 인자·호출은 그대로다)
      // ★조각 ㋔²³★ 여기서부터가 브리지 갈래다. 아래 `catch` 는 위 해외주식 갈래와
      // 공유되므로, 브리지 사유 판정을 해외 갈래에 끌고 가지 않도록 표시해 둔다.
      usedBridge = true
      const fn = side === 'buy' ? orderBuy : orderSell
      const res = await fn({ code: selectedStock.code, qty: q, price: p, order_type: ot as '00' | '03' })
      if (res.ok) {
        outcome = 'accepted'
        // ★접수 갈래도 «어디서 다루는가» 를 말한다(2026-09-19 · 조각 ᶜᵖⁿ-b⁶ᵃ⁴ʸ³ᵃ¹)★
        //   종전에는 이 한 줄이 전부라, 실패하면 「… 「미체결」 표와 「체결」 표를 먼저
        //   확인해주세요」로 길을 알려 주던 같은 화면이 **성공에는 침묵**했다.
        //   앞 절은 한 글자도 안 바뀐다 — 판정·문구는 `lib/bridgeOrderAcceptedText` 한 벌.
        setFeedback({ kind: 'ok', msg: bridgeOrderAcceptedText({ kind: side, code: selectedStock.code, qty: q }) })
        // 텔레그램 알림 (백엔드 인증 + chat_id 등록 시 발송)
        notifyTrade({
          side: side === 'buy' ? '매수' : '매도',
          stock_code: selectedStock.code,
          stock_name: selectedStock.name,
          qty: q,
          price: p || selectedStock.price,
        })
      } else {
        outcome = 'rejected'
        // ★조각 ㋔²³★ 종전에는 `주문 거부됨 (result=-308)` 처럼 뜻 없는 번호를 그대로
        // 보여 줬다. 판정은 세 주문 자리가 같은 `manualOrderFailText` 한 벌을 쓴다.
        setFeedback({ kind: 'err', msg: manualOrderFailText({ kind: side, result: res }) })
      }
    } catch (e) {
      // ★접수됐는지 **모르는** 회다★ 아래 안내문이 「접수됐을 수 있다」고 말한다 —
      // 모르는 것을 근거로 설명줄을 지우지 않는다(`filledQtyScopeSurvivesOrder`).
      outcome = 'unknown'
      // ★조각 ㋔²³★ 종전 조건은 `msg.includes('fetch') || msg.includes('5000')` 이었는데
      // `bridgeFetch`(`api/bridge.ts:91`)가 던지는 문장은 「브리지가 **5초** 안에 응답하지
      // 않았습니다」라 **둘 다 안 맞았다.** 그래서 타임아웃이 「주문 처리 중 오류」로
      // 떨어졌고, **접수됐을 수 있다**는 사실이 한마디도 안 나왔다(§178).
      // 해외주식 갈래(`placeInstanceOrder`)는 백엔드 응답이라 여기로 끌고 오지 않는다.
      if (usedBridge) {
        setFeedback({ kind: 'err', msg: manualOrderFailText({ kind: side, result: null, error: e }) })
      } else {
        // ★조각 ㋔²⁴★ 여기가 해외주식(백엔드) 갈래다. 종전에는 `apiFetch` 가 살려 둔
        // 상태코드·`detail` 과, POST 타임아웃이 담아 준 「처리됐을 수도 있으니」 경고를
        // **둘 다 지우고** 「주문 처리 중 오류」로 덮었다. 또 `includes('fetch')` 는
        // 해외주식인데 「증권사 연결」을 확인하라 해 엉뚱한 곳을 보게 했다.
        // ★여기도 같은 갈래다(조각 ᶜᵖⁿ-b⁶ᵃ⁴ʸ²ᵃ′²²ᵇ)★ `usedBridge` 가 아닌 회 =
        //   해외주식 백엔드 주문이다. 모의여도 KIS 모의투자 서버에 걸리므로
        //   「확인할 곳이 없다」가 아니라 「지금 못 쟀다」가 사실이다.
        setFeedback({ kind: 'err', msg: backendOrderFailText({ kind: side, error: e, isMock: activeInstance?.isMock ?? null, openOrdersPanel: openOrdersPanelTitle, assetClass: serverAssetClass, brokerType: activeInstance?.brokerType ?? null }) })
      }
    } finally {
      setSubmitting(false)
      // ★접수된 회에는 이 설명줄이 더는 참이 아니다★ 잔고 상자는 1초마다 다시 읽혀
      // (`useBridgePortfolio`) 방금 낸 주문만큼 줄어든 값이 그 자리에 들어오는데,
      // 문장은 「위 「…」 값을 기준으로 셌다」고 말한다. ★수량 값은 안 건드린다★
      if (!filledQtyScopeSurvivesOrder(outcome)) markPctNotice(null)
    }
  }

  const setQtyByPct = (pct: number) => {
    // ★WO-D1★ 서버 갈래 국내주식(KIS 등) — 아래 판정의 재료(`deposit`·`positions`)는 키움 브리지가 읽은
    // «다른 계좌» 의 것이라 수량을 채우지 않는다. 지어내지 않고 직접 입력하라고 말한다(§178).
    if (useServerRoute && !isUsStock) {
      // ★Q-180★ 매수는 그 계좌의 매수가능 현금(`stock-balance`)으로 센다 — 클릭 때 1회 조회.
      //   매도는 서버에 보유 수량 조회가 없어 종전대로 직접 입력을 안내한다.
      if (!backendId) {
        markPctNotice({ qty, note: SERVER_ROUTE_NO_BALANCE_NOTE })
        return
      }
      const priceNow = parseFloat(price) || selectedStock?.price || 0
      if (side === 'sell') {
        // ★Q-180 잔여★ 매도는 그 계좌의 보유(`stock-holdings`)로 센다 — 클릭 때 1회 조회.
        void serverStockSellPctQty({
          pct,
          price: priceNow,
          code: selectedStock?.code,
          fetchHoldings: () => getStockHoldings(backendId),
        }).then((r) => {
          if (r.kind === 'notice') { markPctNotice({ qty, note: r.note }); return }
          markPctNotice(r.basisNote === null || r.basisNote === undefined ? null : { qty: r.qty, note: r.basisNote })
          setQty(r.qty)
        })
        return
      }
      void serverStockBuyPctQty({
        pct,
        price: priceNow,
        hasStock: !!selectedStock?.code,
        fetchBalance: () => getStockBalance(backendId),
      }).then((r) => {
        if (r.kind === 'notice') { markPctNotice({ qty, note: r.note }); return }
        markPctNotice(r.basisNote === null || r.basisNote === undefined ? null : { qty: r.qty, note: r.basisNote })
        setQty(r.qty)
      })
      return
    }
    // ★매수·매도의 기준이 다르다★ 종전에는 `side` 를 아예 보지 않고 늘
    // 「예수금 × % ÷ 현재가」로 수량을 만들어, 삼성전자 10주를 든 계좌에서
    // [100%] 매도를 눌러도 보유와 무관한 주수가 들어갔다. 판정은
    // `lib/stockPctQty` 한 벌에 두고, 보유 수량은 예수금과 **같은 `/balance`
    // 응답**으로 이미 와 있는 `positions` 에서 센다(새 요청 0건).
    // `positionsLoaded` 가 false 면 `null` — 「못 읽음」과 「보유 없음」은 다른 말이다(§178).
    // ★서버 경로는 완전히 분리된 셈을 쓴다(조각 WO-D1 · Q-180)★ 브리지 사정 어휘
    // (`depositField`·`unloadedReason`·`marketClosed`)는 전부 "키움 브리지"를
    // 이름으로 적는 문구라 서버 경로 계좌에 그대로 쓰면 거짓 안내가 된다 — 그래서
    // `stockPctQty` 를 그 계좌에 억지로 맞추지 않고 `serverStockPctQty`(자신의
    // 사정 문구를 쓰는 한 벌)로 보낸다. 브리지 갈래(`else`)는 한 글자도 안 바뀐다.
    const r = serverPathEligible
      ? serverStockPctQty({
        side,
        pct,
        price: parseFloat(price) || selectedStock?.price || 0,
        deposit: serverPortfolio.deposit,
        depositLoaded: serverPortfolio.depositLoaded,
        positions: serverPortfolio.positions,
        positionsLoaded: serverPortfolio.positionsLoaded,
        code: selectedStock?.code,
        hasStock: !!selectedStock?.code,
        reason: serverPortfolio.reason,
      })
      : stockPctQty({
        side,
        pct,
        price: parseFloat(price) || selectedStock?.price || 0,
        deposit,
        // ★「아직 못 읽었다」와 「읽어 보니 0원이다」를 가른다(조각 ㋿¹⁹⁵ᶠ′³ᶜ¹‴)★
        // `deposit` 초기값이 `0` 이라 이 플래그가 없으면 둘이 같은 숫자다 — 종전에는
        // 현금을 다 쓴 계좌에도 「예수금을 아직 불러오지 못했습니다」가 떠, 멀쩡한 브리지
        // 연결을 의심하게 했다. 아래 기준 상자(`stockOrderBasis`)가 보는 그 값과 같다.
        depositLoaded,
        // 브리지가 밝힌 칸 이름 — 아래 기준 상자(`stockOrderBasis`)와 **같은 값**을 본다.
        // 종전에는 버튼만 이 이름표를 안 봐서, 상자는 「항목 미확인」이라 적는데 [100%] 는
        // 그 수(옛 브리지에선 계좌 총액)를 조용히 그대로 썼다(조각 ㋿¹⁹⁵ᶠ′³ᶜ¹′).
        depositField,
        heldQty: heldQtyNow,
        // 매매가능수량은 브리지가 실어 보낼 때만 있다 — 없으면 `null` 이고 종전대로
        // 보유 주수가 기준이다. 여기서 0 으로 대신하면 팔 수 있는 주식을 못 팔게 막는다.
        sellableQty: sellableQtyNow,
        hasStock: !!selectedStock?.code,
        isUsStock,
        // ★잔고를 왜 못 읽었는지 — 아래 기준 상자와 **같은 값**을 본다(조각 ㋿¹⁹⁵ᶠ′³ᶜ¹⁗)★
        // 종전에는 버튼만 이 사정을 안 봐서, 브리지도 로그인도 멀쩡하고 잔고 응답만
        // 기다리는 계좌에 상자는 「기다리는 중입니다」라 적는데 버튼은 「증권사 연결 상태를
        // 확인해 주세요」라고 했다 — 고객은 고칠 것이 없는 연결을 확인하러 갔다.
        unloadedReason: balanceUnloadedReason,
        // ★언제 기준의 예수금으로 셌는지(조각 ㋿¹⁹⁵ᶠ′³ᶜ¹⁗″)★ 아래 기준 상자와 **같은 값**을
        // 본다 — 위아래가 다른 시각을 말하면 둘 중 하나는 고객에게 거짓이 된다.
        depositUpdatedAt,
        // ★장 마감 뒤에는 그 예수금이 얼어 있다(조각 ㋿¹⁹⁵ᶠ′³ᶜ¹⁗‴)★ 아래 기준 상자와
        // **같은 값**을 본다 — 상자만 말하고 버튼이 조용하면 고객은 채워진 주수가 지금
        // 기준인 줄 안다.
        marketClosed: bridgeMarketClosed,
      })
    if (r.kind === 'notice') {
      // 수량은 안 채워졌다 — 그때 칸에 있던 수에 매어 둔다. 고객이 칸을 고치면 이
      // 사유도 지금 수량에 대한 말이 아니게 되므로 거둔다(코인 패널과 같은 동작).
      markPctNotice({ qty, note: r.note })
      return
    }
    // ★채웠어도 말할 것이 있으면 남긴다★ 기준 값의 이름을 확인하지 못했을 때다 —
    // 수량은 그대로 들어가고, 같은 자리에 사유가 선다(조각 ㋿¹⁹⁵ᶠ′³ᶜ¹′).
    markPctNotice(r.basisNote === null || r.basisNote === undefined ? null : { qty: r.qty, note: r.basisNote })
    setQty(r.qty)
  }

  // ★채운 수와 화면의 수가 어긋나면 그 설명은 거둔다(조각 ㋿¹⁹⁵ᶠ′³ᶜ¹″ᵃ′²)★ 판정은
  // 폰과 같은 한 벌이다(`lib/filledQtyNote` — `scripts/check_qty_text_parity.py` 가 대조한다).
  const pctNoticeRaw = filledQtyScopeAlive(pctScope, { code: selectedStock?.code, price })
    ? filledQtyNoteText(pctNotice, qty)
    : null
  // ★그 사유의 **근거였던 잔고**가 달라졌으면 거둔다(조각 ㋿¹⁹⁵ᶠ′³ᶜ¹″ᵃ′²ᵅ¹ᵃ¹ᵢ)★
  // 잔고와 무관한 사유(종목을 안 골랐다 · 현재가를 못 받았다 · 해외주식)는 잔고가
  // 바뀌어도 그대로 낸다 — 참인 안내를 지우지 않는다.
  const pctNoticeText = stockPctNoteAliveOnBalance(pctNoticeRaw, pctBalanceBasis, balanceBasisNow)
    ? pctNoticeRaw
    : null

  // ★[100%] 가 채운 주수의 근거를 화면에 남긴다(조각 ㋿¹⁹⁵ᶠ′³ᵃ)★ 종전에는 이 셋
  // (`deposit`·`positions`·`positionsLoaded`)이 `setQtyByPct` 안에서만 쓰였고 JSX 에는
  // 0회 등장했다 — 고객은 수량 칸에 들어온 수가 무엇을 기준으로 나온 것인지 볼 수 없었다.
  // 기준 값은 % 버튼과 **같은 소스**로 센다(새 요청 0건).
  const basisRaw = stockOrderBasis({
    side,
    hasStock: !!selectedStock?.code,
    isUsStock,
    deposit,
    depositLoaded,
    // 브리지가 밝힌 칸 이름 — 없으면 「매수가능」이라 부르지 않는다(조각 ㋿¹⁹⁵ᶠ′³ᶜ¹).
    depositField,
    heldQty: heldQtyNow,
    sellableQty: sellableQtyNow,
    unloadedReason: balanceUnloadedReason,
    // 예수금을 마지막으로 실제로 받은 시각 — 최신 응답에만 그 칸이 빠진 회에서
    // 「지금 보이는 값은 09:05 기준입니다」를 말하는 데 쓴다(조각 ㋿¹⁹⁵ᶠ′³ᶜ¹⁗″).
    depositUpdatedAt,
    // 브리지가 밝힌 장 마감 단락 여부 — 마감 뒤에는 예수금 TR 이 아예 안 나가서 이 값이
    // 장중 마지막 값에서 얼어붙는다(조각 ㋿¹⁹⁵ᶠ′³ᶜ¹⁗‴). 표식이 없으면 아무 말도 안 한다.
    marketClosed: bridgeMarketClosed,
  })
  // ★서버 경로 국내주식의 기준 상자(Q-180 잔여)★ 서버 잔고를 실제로 읽을 수 있는
  // 계좌(`serverPathEligible`)면 그 계좌의 예수금·보유로 센다 — 브리지가 보고 있는
  // 다른 계좌의 값을 «이 계좌의 기준» 이라 부르지 않는다. 아직 못 읽는 서버 경로
  // 계좌(중지·backendId 없음)는 브리지 값 대신 '—' 와 사유를 쓴다(WO-D1).
  const basis = serverPathEligible
    ? serverStockOrderBasis({
      side,
      hasStock: !!selectedStock?.code,
      deposit: serverPortfolio.deposit,
      depositLoaded: serverPortfolio.depositLoaded,
      heldQty: heldQtyNow,
      sellableQty: sellableQtyNow,
      reason: serverPortfolio.reason,
    })
    : (useServerRoute && !isUsStock
      ? { ...basisRaw, value: side === 'buy' ? '— 원' : '— 주', known: false, note: SERVER_ROUTE_NO_BALANCE_NOTE }
      : basisRaw)

  // 장이 닫혀 있으면 «누르기 전에» 적는다. 열려 있거나 못 받았으면 `null` — 종전 화면 그대로다.
  const closedNotice = orderPanelClosedNotice(marketSession)

  return (
    <div className="panel h-full min-h-0 flex flex-col overflow-hidden">
      {showEnvModal && <EnvSettingsModal />}
      <div className="panel-header shrink-0">
        <div className="flex gap-1">
          <button className={`tab-btn ${orderTab === 'normal' ? 'active' : ''}`} onClick={() => setOrderTab('normal')}>
            일반주문
          </button>
          <button className={`tab-btn ${orderTab === 'strategy' ? 'active' : ''}`} onClick={() => setOrderTab('strategy')}>
            전략매매
          </button>
        </div>
        {/* 구 알파 전략매매 헤더 우측 '⚙ 설정' — 환경설정 모달 오픈 */}
        <button onClick={() => setShowEnvModal(true)}
          className="flex items-center gap-1 px-2 py-1 rounded-md text-xxs text-slate-400 hover:text-alpha-300 hover:bg-navy-800 transition-colors"
          title="환경설정">⚙ 설정</button>
      </div>

      <div className="flex-1 min-h-0 overflow-y-auto p-3 space-y-3">
        {orderTab === 'normal' ? (
          <>
            {/* ★조각 ᵒᵐᶜ-c — 장 마감을 «누르기 전에» 말한다★
                종전에는 종목·수량·가격을 다 채우고 [매수] → 확인창까지 지난 뒤에야
                서버가 거절 사유로 알려 줬다. 주문을 막지는 않는다(문구만 낸다) —
                시간외·예약을 쓰는 고객까지 함께 막게 된다. */}
            {closedNotice && (
              <div
                role="status"
                className={`rounded-lg border px-3 py-2 text-xxs space-y-1 ${
                  closedNotice.imminent
                    ? 'border-amber-400/60 bg-amber-500/15 text-amber-200'
                    : 'border-amber-500/40 bg-amber-500/10 text-amber-300'
                }`}
              >
                <p className="font-semibold">{closedNotice.title}</p>
                <p className={closedNotice.imminent ? 'font-semibold text-amber-100' : 'text-amber-200/80'}>
                  {closedNotice.when}
                </p>
                <p className="text-amber-200/80">{closedNotice.tail}</p>
                {closedNotice.caveat && <p className="text-amber-200/50">{closedNotice.caveat}</p>}
              </div>
            )}

            {/* ★조각 ᵈʳᵛ-h⁴ᵐ⁶¹ᵒ — 「이 계좌로는 주문이 나가지 않는다」를 «누르기 전에» 말한다★
                위 장 마감 안내와 달리 **버튼도 잠근다** — 이 갈래는 시간이 지나면 나가는
                주문이 아니라, 백엔드에 어댑터가 0건이라 한 건도 안 나가는 계좌다
                (`deadInstanceNotice` 머리말의 실측). 문장은 등록 자리와 같은 한 벌이다. */}
            {deadBlockLine && (
              <div
                role="status"
                className="rounded-lg border border-loss/40 bg-loss/10 px-3 py-2 text-xxs leading-relaxed text-red-300"
              >
                {deadBlockLine}
              </div>
            )}

            {/* Buy/Sell toggle */}
            <div className="grid grid-cols-2 gap-1 bg-navy-800 rounded-lg p-1">
              <button
                onClick={() => { setSide('buy'); markPctNotice(null) }}
                className={`py-1.5 rounded-md text-xs font-semibold transition-colors ${side === 'buy' ? 'bg-profit text-white' : 'text-slate-400 hover:text-slate-200'}`}
              >
                매수
              </button>
              <button
                onClick={() => { setSide('sell'); markPctNotice(null) }}
                className={`py-1.5 rounded-md text-xs font-semibold transition-colors ${side === 'sell' ? 'bg-loss text-white' : 'text-slate-400 hover:text-slate-200'}`}
              >
                매도
              </button>
            </div>

            {/* Order type */}
            <div className="flex gap-2">
              {['limit', 'market'].map((t) => (
                <button
                  key={t}
                  onClick={() => setOrderType(t as 'limit' | 'market')}
                  className={`flex-1 py-1 rounded text-xxs border transition-colors ${
                    orderType === t ? 'bg-blue-600/20 border-blue-500 text-blue-300' : 'bg-navy-800 border-navy-600 text-slate-400'
                  }`}
                >
                  {t === 'limit' ? '지정가' : '시장가'}
                </button>
              ))}
            </div>

            {/* Price */}
            {orderType === 'limit' && (
              <div>
                <label className="text-xxs text-slate-500 mb-1 block">{isUsStock ? '가격 (USD $)' : '가격 (원)'}</label>
                <div className="flex">
                  <input
                    type="number"
                    step={isUsStock ? '0.01' : undefined}
                    value={price}
                    onChange={(e) => setPrice(e.target.value)}
                    className="flex-1 bg-navy-800 border border-navy-600 rounded-l-lg px-3 py-2 text-xs font-mono text-slate-100 focus:outline-none focus:border-alpha-500"
                  />
                  <div className="flex flex-col border border-l-0 border-navy-600 rounded-r-lg overflow-hidden">
                    <button
                      onClick={() => setPrice((v) => stepOrderPrice(v, 1, priceCtx))}
                      title={isUsStock ? '+$0.01' : '호가 한 칸 올리기'}
                      className="px-2 text-slate-400 hover:text-bright hover:bg-navy-700 text-xs flex-1"
                    >▲</button>
                    <button
                      onClick={() => setPrice((v) => stepOrderPrice(v, -1, priceCtx))}
                      title={isUsStock ? '-$0.01' : '호가 한 칸 내리기'}
                      className="px-2 text-slate-400 hover:text-bright hover:bg-navy-700 text-xs flex-1"
                    >▼</button>
                  </div>
                </div>
                {/* ★큰글씨(접근성)를 따라 커진다★ 아래 세 줄(호가 단위 힌트 ·
                    호가 어긋남 경고 · 시드가 경고)은 글자 크기가 11px 로 못박혀 있어 배율을 145% 로
                    올려도 11px 에 멈춰 있었다 — 바로 위 라벨(`text-xxs`)과 가격 칸
                    (`text-xs`)은 커지는데 정작 «얼마에 나가는가» 를 말하는 세 줄이
                    안 커졌다. 11px = 0.6875rem 이라 배율 100% 에서는 한 픽셀도 안 바뀐다.
                    ★가로로 잘리는 글자는 0개다★ 세 줄 모두 `truncate`·`nowrap`·
                    `line-clamp` 가 0개인 블록이라 주문열(260/240/220px)에서 접히고,
                    늘어난 높이는 본문 `:578 flex-1 min-h-0 overflow-y-auto` 가 세로로
                    흡수한다(값을 자르지 않는다 — §178). */}
                {/* ★모르면 아무 말도 하지 않는다(§178)★ 가격대를 못 읽거나
                    미국주식이면 이 줄은 안 그린다(미국주식은 KRX 호가가 아니다). */}
                {priceTickHint && (
                  <div className="mt-1 text-[0.6875rem] text-slate-400">{priceTickHint}</div>
                )}
                {/* ★경고는 하되 막지는 않는다★ ETF·ETN 은 호가 체계가 달라, 우리가
                    안다고 말할 근거가 없는 것으로 고객의 주문을 거부하지 않는다. */}
                {priceOffTickWarning && (
                  <div className="mt-1 text-[0.6875rem] text-amber-300 leading-relaxed">
                    ⚠️ {priceOffTickWarning}
                  </div>
                )}
                {/* ★우리가 채운 수가 실시간 체결가가 아니면 여기서 말한다★ 위쪽
                    현재가 밴드는 같은 사실을 마우스를 올려야 뜨는 `title` 로만 말해,
                    가격 칸만 보고 [매수] 를 누르는 고객에게는 없는 것이나 같았다.
                    고객이 한 글자라도 고치면 즉시 사라진다(`lib/orderPriceSeedNote`). */}
                {priceSeedNote && (
                  <div className="mt-1 text-[0.6875rem] text-amber-300 leading-relaxed">
                    ⚠️ {priceSeedNote}
                  </div>
                )}
              </div>
            )}

            {/* Quantity */}
            <div>
              <label className="text-xxs text-slate-500 mb-1 block">수량 (주)</label>
              <div className="flex gap-1">
                <input
                  type="number"
                  value={qty}
                  onChange={(e) => setQty(e.target.value)}
                  className="flex-1 bg-navy-800 border border-navy-600 rounded-lg px-3 py-2 text-xs font-mono text-slate-100 focus:outline-none focus:border-alpha-500"
                />
              </div>
              {/* Quick qty buttons */}
              <div className="grid grid-cols-4 gap-1 mt-1">
                {[10, 25, 50, 100].map((pct) => (
                  <button
                    key={pct}
                    onClick={() => setQtyByPct(pct)}
                    className="bg-navy-800 hover:bg-navy-700 border border-navy-600 rounded text-xxs text-slate-400 py-1 transition-colors"
                  >
                    {pct}%
                  </button>
                ))}
              </div>
              {pctNoticeText && (
                <p className="mt-1 text-xxs text-amber-400 leading-snug">{pctNoticeText}</p>
              )}
            </div>

            {/* 기준 — 매수는 예수금, 매도는 이 종목의 매도가능/보유 주수.
                ★자리·모양을 새로 짓지 않았다★ `CoinOrderPanel:468` 의 「매매가능 (예수금)」
                상자와 같은 위치(예상 금액 바로 위)·같은 클래스다. 값이 라벨 옆에 못 들어가면
                `flex-wrap` 이 아랫줄로 통째로 내린다(숫자 중간은 절대 끊지 않는다). */}
            <div className="flex flex-wrap items-baseline gap-x-2 px-2.5 py-2 rounded-lg bg-navy-800 border border-navy-600">
              <span className="text-xxs text-slate-400 shrink-0">{basis.label}</span>
              <span className={`ml-auto whitespace-nowrap text-right text-xs font-mono font-semibold tabular-nums ${basis.known ? 'text-slate-100' : 'text-slate-500'}`}>
                {basis.value}
              </span>
              {basis.note && (
                // 값 칸은 한 줄이라 문장이 들어갈 자리가 없다 — 같은 상자 안 아랫줄로
                // 통째로 내린다. 색·크기는 위 % 버튼의 `pctNotice` 와 같은 한 벌이다.
                <p className="w-full mt-1.5 text-xxs text-amber-400 leading-snug">{basis.note}</p>
              )}
            </div>

            {/* Estimate */}
            <div className="bg-navy-800 rounded-lg p-2.5">
              {/* ★잘라서 덮지 않는다★ 주문열 최소 220px 에서 값 칸이 좁아 큰 금액이
                  잘렸다. 값이 라벨 옆에 못 들어가면 flex-wrap 이 아랫줄로 통째로 내린다
                  (whitespace-nowrap — 숫자 중간은 절대 끊지 않는다). CoinOrderPanel 과 같은 방식. */}
              {/* ★곱할 값이 없으면 줄 자체를 내지 않는다(§178 · 조각 ᵈʳᵛ-ᵉˢᵗᵐᵏᵗ)★
                  종전에는 시장가에서 현재가를 못 받아도 「예상 금액 0 원 · 수수료 0 원」이
                  실자금 주문 버튼 바로 위에 떠 있었다. 0원을 지어내지 않고, 왜 못 내는지
                  아래 한 줄로 말한다(판정·문구는 `lib/orderEstimateAmount` 한 벌). */}
              {estimate.amount !== null && (<>
              <div className="flex flex-wrap items-baseline gap-x-2 text-xxs mb-1">
                <span className="text-slate-500 shrink-0">예상 금액</span>
                <span className="ml-auto whitespace-nowrap text-right text-slate-200 font-mono tabular-nums">{isUsStock ? `$${estAmount.toFixed(2)}` : `${estAmount.toLocaleString()} 원`}</span>
              </div>
              <div className="flex flex-wrap items-baseline gap-x-2 text-xxs">
                {/* ★표시 줄과 % 버튼의 셈이 같은 상수를 읽는다(조각 ㋿¹⁹⁵ᶠ′³)★
                    종전에는 이 줄만 0.015% 를 알고, `stockPctQty` 매수 갈래는 수수료를
                    아예 몰랐다 — [100%] 가 예상 금액을 예수금에 꽉 채우고 이 줄이 그 위에
                    수수료를 더 얹어, 화면 스스로 예수금을 넘는 두 수를 말했다. */}
                <span className="text-slate-500 shrink-0">수수료 ({STOCK_FEE_LABEL})</span>
                <span className="ml-auto whitespace-nowrap text-right text-slate-400 font-mono tabular-nums">{isUsStock ? `$${(estAmount * STOCK_FEE_RATE).toFixed(2)}` : `${stockTradeFee(estAmount).toLocaleString()} 원`}</span>
              </div>
              </>)}
              {/* ★시장가는 체결가를 모른다★ 색·크기는 이 패널의 다른 주의 줄
                  (`basis.note`·`pctNotice`)과 같은 한 벌이다. 지정가에는 `null` 이라
                  이 상자는 종전과 픽셀 단위로 같다. */}
              {estimate.note && (
                <p className={`text-xxs text-amber-400 leading-snug${estimate.amount !== null ? ' mt-1.5' : ''}`}>{estimate.note}</p>
              )}
            </div>

            {/* Submit */}
            <button
              onClick={handleSubmit}
              disabled={submitting || !!deadBlockLine}
              title={deadBlockLine ?? undefined}
              className={`w-full py-2.5 rounded-lg text-sm font-bold transition-colors disabled:opacity-60 ${
                side === 'buy'
                  ? 'bg-profit hover:bg-profit-700 text-white'
                  : 'bg-loss hover:bg-blue-500 text-white'
              }`}
            >
              {submitting ? '전송 중...' : side === 'buy' ? '매수 주문' : '매도 주문'}
            </button>

            {/* ★조각 ⓐ-3ᵖ³⁸ᵈ³ˣ¹ᶜ⁵ᵉ″★ 접수됐는지 «모르는» 회에는 「다시 누르기 전에
                확인하라」가 이 상자에 **본문에 섞여** 들어왔다. 그 한 줄을 안 읽고 바로
                위 주문 버튼을 한 번 더 누르면 **실자금 이중주문**이다.
                ★상자는 한 벌로 선다(2026-10-16 · 조각 ᵈʳᵛ-ᵒʳᵈʳˢᵇᵒˣ)★ 같은 라우트를
                부르는 코인·파생 패널은 이 자리가 통짜여서 그 ⚠️ 줄이 0픽셀이었다. */}
            {feedback && <OrderResultBox feedback={feedback} />}

            {/* 증권사에 «걸려 있는» 미체결 주문 (READ-ONLY · 해외주식 ᵒᵐᶜ-b¹ᵇ²ᵇ¹ ·
                국내주식 ᵒᵐᶜ-b¹ᵇ²ᶜ¹). 버튼을 달지 않는다: 취소·정정은 증권사 앱이고,
                접수 문구도 그렇게 말한다.
                `idle` 이면 0픽셀이다 — 키움 계좌 화면은 한 글자도 달라지지 않는다
                (그 계좌의 걸린 주문은 옆의 브리지 「미체결」 표가 그린다). */}
            {openOrders.kind !== 'idle' && (
              <div className="px-2.5 py-2 rounded-lg bg-navy-800 border border-navy-600">
                <div className="flex items-baseline gap-x-2">
                  <span className="text-xxs text-slate-400 shrink-0">{openOrdersTitle(activeAssetClass)}</span>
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
                  <p className="mt-1.5 text-xxs text-slate-500 leading-snug">{openOrdersEmptyText(activeAssetClass)}</p>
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
                    <p className="mt-1.5 text-xxs text-slate-500 leading-snug">{openOrdersReadonlyNote(activeAssetClass)}</p>
                  </>
                )}
              </div>
            )}
          </>
        ) : (
          // 전략매매 탭 — 구 알파식 환경설정 폼 인라인 (호가 클릭 → 진입가 프리필, 사전동의·서명)
          <StrategyForm mode="inline" />
        )}
      </div>
    </div>
  )
}
