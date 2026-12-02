// 코인 주문 패널 — 24h 마켓 + 통화 동적화 + 선물 롱/숏 (v11 — 2026-07-04)
//
// 국내주식 (StockOrderPanel) 와 분리: KRX 호가단위 vs 코인 tick size 다름,
// 장 마감 개념 없음 (24/7), 부분 매수/시장가 처리 로직도 다름.
//
// v11 변경:
// - 통화 동적화: crypto(KR)=KRW 호가단위, spot/futures=USDT 소수점 자유 입력
// - 예산 1,000,000 하드코딩 제거 → 인스턴스 실잔고(totalAsset, instance_sync 실데이터)
//   있을 때만 % 버튼 표시 — 없으면 미표시 (가짜 예산 금지)
// - futures: 레버리지 선택(1~20) 별도 관리 액션 + 매수=롱(빨강)/매도=숏(파랑) 명시
//   주문 자체는 기존 placeInstanceOrder 경로 유지 (레버리지 선호출 없음)

import { useEffect, useState, useRef, useCallback, useSyncExternalStore } from 'react'
import { useAppStore } from '../../store/useAppStore'
import { nextOrderPrice, EMPTY_PRICE_SEED } from '../../lib/orderPriceSeed'
import { coinPctQty, coinHoldPctQty } from '../../lib/coinPctQty'
import { coinFeeNoteFor, coinFeeStaleQtyNote, coinFeeView, coinTradeFee, type CoinPctFill } from '../../lib/coinTradeFee'
import { coinBalanceBasisKey, coinPctNoticeSurvivesOrder, coinPctNoticeText, type CoinPctNotice } from '../../lib/coinPctNoticeScope'
import type { OrderSendOutcome } from '../../lib/filledQtyScope'
import { coinPctBudget } from '../../lib/coinPctBudget'
import { coinOrderConfirmCapacityWarning } from '../../lib/coinOrderConfirmCapacity'
import { useEnvSettingsStore } from '../../store/useEnvSettingsStore'
import { brokerAssetClass } from '../../types'
import { toastInfo, toastError, toastSuccess } from '../Toast'
import { placeInstanceOrder, getAuthToken, getCryptoBalance, type CryptoHolding } from '../../api/backend'
import { getInstanceOpenOrders } from '../../api/backend'
import {
  COIN_OPEN_ORDERS_EMPTY_TEXT, COIN_OPEN_ORDERS_READONLY_NOTE, COIN_OPEN_ORDERS_TITLE,
  coinOpenOrdersState,
  openOrderPriceText, openOrderQtyText, openOrderSideLabel, openOrdersThrownNote,
  type CoinOpenOrdersState,
} from '../../lib/coinOpenOrders'
import OrderResultBox from './OrderResultBox'
import { backendOrderFailText, backendOrderRejectText, orderCheckPanelFor, orderReasonSaysUnknown } from '../../lib/backendOrderFailText'
import { orderAcceptedText } from '../../lib/orderAcceptedText'
import { orderNotConnectedText } from '../../lib/orderNotConnectedText'
import { withOrderAccount } from '../../lib/orderAccountLine'
import { instanceAssetNote, type CoinBalanceFail } from '../../lib/instanceAssetNote'
import { canRelinkInstanceKeys } from '../../lib/instanceKeyRelink'
import { orderEstimateAmount } from '../../lib/orderEstimateAmount'
import { setFuturesLeverage, exchangeIdFor, toCcxtSymbol, lastGlobalTaker, subscribeGlobalTaker, krExchangeFor } from '../../api/coinmarket'
import { krCoinSymbol } from '../../lib/coinHeadQuote'
import StrategyForm from './StrategyForm'
import EnvSettingsModal from '../modals/EnvSettingsModal'
import { setVisibleInterval } from '../../lib/visibleInterval'
import { hasCryptoBalanceRoute } from '../../lib/cryptoBalanceTargets'
import { coinAvailableText, coinQuoteCurrency } from '../../lib/coinAvailableText'
import { stepCryptoKrwPrice, cryptoKrwTickHintText, cryptoKrwOffTickWarningText } from '../../lib/cryptoKrwTick'
import { stepCoinoneKrwPrice, coinoneKrwTickHintText, coinoneKrwAlignWarningText } from '../../lib/coinoneKrwTick'
import { coinHeadFallbackPrice } from '../../lib/coinHeadFallbackPrice'

const LEVERAGE_OPTIONS = [1, 2, 3, 5, 10, 15, 20]

export default function CoinOrderPanel() {
  // ★선택자로 읽는다 — 통째로 읽으면 호가 한 틱마다 이 칸이 통째로 다시 그려진다★
  //   (2026-09-05 조각 ㋿¹⁹⁵ᶠ′³ᶜ¹⁗⁶‴ˣ¹⁗⁗⁗‴) `useAppStore()` 는 선택자가 없어 스토어의
  //   **아무 값이나** 바뀌면 깨어난다. 실시간 호가는 `setOrderBook`(`useBackendWS.ts:228` ·
  //   `useBridgeWS.ts:125`)으로 매 푸시마다 들어오는데 이 컴포넌트는 `orderBook` 을 한 번도
  //   안 읽는다 — 그 깨움은 전부 헛것이었다. 실측: 호가 100 틱에 통째 읽기 **100 회** →
  //   선택자 **0 회**.
  //   ★시세 틱의 깨움은 그대로다★ `selectedStock` 은 이 컴포넌트가 실제로 쓰는 값이라
  //   선택자로도 100 틱에 100 회다 — 줄었다고 말하지 않는다(§178).
  const orderTab         = useAppStore((s) => s.orderTab)
  const setOrderTab      = useAppStore((s) => s.setOrderTab)
  const selectedStock    = useAppStore((s) => s.selectedStock)
  const coinHeadPrice    = useAppStore((s) => s.coinHeadPrice)
  const instances        = useAppStore((s) => s.instances)
  const activeInstanceId = useAppStore((s) => s.activeInstanceId)
  const { showEnvModal, setShowEnvModal } = useEnvSettingsStore()
  const [orderType, setOrderType] = useState<'limit' | 'market'>('limit')
  const [side, setSide] = useState<'buy' | 'sell'>('buy')
  const [price, setPrice] = useState('')
  const [qty, setQty] = useState('')
  const [submitting, setSubmitting] = useState(false)
  const [feedback, setFeedback] = useState<{ kind: 'ok' | 'err'; msg: string } | null>(null)
  const [leverage, setLeverage] = useState(10)
  const [levBusy, setLevBusy] = useState(false)
  // % 버튼이 왜 아무 일도 안 했는지 — 종전에는 조용히 빠져나갔다(조각 ㊥).
  // ★그때의 잔고 근거를 문장과 **함께** 쥔다(조각 ㋿¹⁹⁵ᶠ′³ᶜ¹″ᵃ′²ᵅ¹ᵃ¹)★ 잔고 상자는
  // 15초마다 다시 읽히는데, 근거가 달라진 뒤에도 옛 값으로 「입금하라」고 시키던 자리다.
  // 판정은 `lib/coinPctNoticeScope` 한 벌이고 여기서는 값을 담기만 한다.
  const [pctNotice, setPctNoticeRaw] = useState<CoinPctNotice>(null)
  // ★% 버튼이 **무엇으로** 그 수량을 채웠는지 (2026-09-06 조각 ㋿¹⁹⁵ᶠ′³ᵇ¹′ᵃ¹¹)★
  // 공시 요율은 종목바가 지나간 뒤(최대 5초) 뒤늦게 들어온다. 그 사이에 누른 [100%] 는
  // 가정 요율로 잡힌 수량인데, 요율이 들어오면 수수료 줄·안내만 공시 갈래로 바뀌고
  // **수량 칸은 그대로**라 화면이 스스로 모순된 두 수를 말했다.
  // ★바로 위 `pctNotice` 상자에 얹지 못한다★ 그 상자는 아래 `useEffect` 가
  // `selectedStock?.price` 를 의존성에 두고 매 시세 틱마다 비운다 — 코인은 초당 여러
  // 틱이라 공시 요율이 오기 전에 기억이 사라진다. 그래서 상자를 따로 둔다.
  // ★수량을 자동으로 다시 잡지 않는다★ 손으로 고친 수량까지 덮어쓴다. 판정·문장은
  // `lib/coinTradeFee` 한 벌이고 여기서는 값을 담기만 한다.
  const [pctFill, setPctFill] = useState<CoinPctFill | null>(null)
  // ★가격 칸은 종목을 따라간다★ `useState` 초기값은 마운트 때 한 번뿐이라, 종목을
  // 바꿔도 이전 종목(다른 시장일 수도 있다)의 가격이 지정가 칸에 남아 있었다.
  // 판정은 `lib/orderPriceSeed` 한 벌에 두고 세 주문 패널이 같은 잣대를 쓴다.
  const priceSeed = useRef(EMPTY_PRICE_SEED)
  useEffect(() => {
    const r = nextOrderPrice(priceSeed.current, { code: selectedStock?.code, price: selectedStock?.price })
    priceSeed.current = r.memo
    if (r.next !== null) setPrice(r.next)
    // 종목·시세가 바뀌면 직전 사유는 더 이상 사실이 아니다.
    setPctNoticeRaw(null)
  }, [selectedStock?.code, selectedStock?.price])

  const activeInstance = instances.find((i) => i.id === activeInstanceId)
  const backendId = activeInstance?.backendId

  // 자산군 — OrderPanelRouter 와 동일 우선순위 (인스턴스 자산군 → brokerType 추정)
  const assetClass = activeInstance?.assetClass
    ?? (activeInstance ? brokerAssetClass(activeInstance.brokerType) : undefined)
  const isGlobal = assetClass === 'spot' || assetClass === 'futures'
  const isFutures = assetClass === 'futures'
  //  통화 꼬리표는 `lib/coinAvailableText` 한 벌이다 — 매매가능 잔고 줄이 같은 판정을
  //  써야 USDT 잔고에 `KRW` 가 붙는 일이 없다(조각 ㋿¹⁹¹).
  const quote = coinQuoteCurrency(assetClass)

  /*
    ★지정가 칸이 비었을 때의 기준가(BACKLOG ᵒᵇᵏ-c¹ᶜ²ᵃ¹ˣ² 의 코인 갈래)★
    종전에는 `selectedStock?.price` 로 떨어졌는데 **코인에서 그 칸은 언제나 `0`**
    이었다(코인 틱 경로가 0곳 — `lib/coinHeadQuote.ts`). 그래서 [%] 는 늘
    「현재가를 아직 받지 못했습니다」를 냈고 [▲]/[▼] 는 아무 일도 안 했다 —
    바로 위 종목 바가 그 현재가를 그리고 있는 동안에.
    판정(종목 일치·통화 일치·양수)은 `lib/coinHeadFallbackPrice` 한 벌이다.
    ★지정가 칸을 자동으로 채우지는 않는다★ 아래 `priceSeed` 는 손대지 않았다 —
    고객이 치지도 않은 숫자가 주문 폼에 미리 박히면 안 된다.
  */
  const fallbackPrice = coinHeadFallbackPrice(coinHeadPrice, { code: selectedStock?.code, quote })

  // ★코인원은 표가 다르다(BACKLOG ⓡ-1ᵇ¹ᵇ‴ᵇᵗ)★ 「세 거래소 호가표가 같은지」를 재러 갔더니
  //  우리 백엔드에 코인원 표가 이미 있었고(`coinone_adapter._tick_size`), 화면 표(업비트
  //  기준)와 **세 대역이 다르다**(10만~50만 · 100만~200만 · 1,000만 이상). 게다가 코인원만
  //  `_align_price` 로 **값을 내려서** 보낸다 — 업비트·빗썸 어댑터에 정렬은 0건이다.
  //  그래서 코인원 계좌에서는 「반려될 수 있다」가 아니라 「이 값으로 접수된다」가 사실이다.
  //  판정·문구는 `lib/coinoneKrwTick` 한 벌이고 여기서는 어느 표를 쓸지만 고른다.
  const isCoinone = !isGlobal && activeInstance?.brokerType === 'coinone'

  // ★[▲]/[▼] 는 «호가 한 칸» 이다(BACKLOG ⓡ-1ᵇ¹ᵇ′)★ 종전에는 이 파일 안의 네 번째
  // 호가표로 「지금 가격의 단위로 더하고 반대쪽으로 스냅」했다 — 대역 경계에서 [▼] 가
  // 최대 아홉 칸을 건너뛰었고(10,000 → 9,990), [▲] 는 부동소수 오차로 100 원·1 원에서
  // **아무 일도 하지 않았다.** 판정은 `lib/cryptoKrwTick` 한 벌로 옮겼다.
  // ★근거 없는 값을 만들지 않는다★ 칸이 비었고 현재가도 없으면 기준이 없다 —
  // 그때는 칸을 **그대로 둔다**(종전에는 0.0001 이라는 숫자가 만들어졌다).
  const stepPrice = (current: string, dir: 1 | -1): string => {
    const cur = parseFloat(current) || selectedStock?.price || fallbackPrice || 0
    if (!Number.isFinite(cur) || cur <= 0) return current
    return String(isCoinone ? stepCoinoneKrwPrice(cur, dir) : stepCryptoKrwPrice(cur, dir))
  }

  // 원화 마켓에서만 말한다 — USDT 마켓은 호가 체계가 다르고 이 표를 쓰지 않는다.
  const typedPrice = parseFloat(price)
  const krwTickHint = !isGlobal && orderType === 'limit'
    ? (isCoinone ? coinoneKrwTickHintText(typedPrice) : cryptoKrwTickHintText(typedPrice))
    : null
  const krwOffTick = !isGlobal && orderType === 'limit'
    ? (isCoinone ? coinoneKrwAlignWarningText(typedPrice, side) : cryptoKrwOffTickWarningText(typedPrice))
    : null

  // 인스턴스 실잔고 (instance_sync 실데이터) — 없으면 % 버튼 미표시 (가짜 예산 금지)
  const budget = (activeInstance?.totalAsset ?? 0) > 0 ? activeInstance!.totalAsset : null

  // ── 매매가능 잔고 (코인·글로벌 거래소 인스턴스 · READ-ONLY 조회) ───────────────
  // 활성 인스턴스의 저장 키로 available 조회 → 하단에 표시. 미연결/실패 시 null('—').
  // ★글로벌 거래소도 묻는다★ (2026-09-05 조각 ㋿¹⁹¹) 종전 판정은
  //   `assetClass === 'crypto'` 였다. 그런데 이 패널은 `isGlobal`·`isFutures` 갈래로
  //   바이낸스·바이비트·OKX·바이낸스현물·코인베이스·크라켄·쿠코인 **주문을 이미 받는다** —
  //   정작 주문 직전에 쓸 수 있는 돈이 얼마인지는 줄 자체가 안 떴다. 백엔드는 이미
  //   준다(조각 ㋿¹⁸⁸ 이 `crypto-balance` 를 `spot`·`futures` 까지 넓혔고 글로벌
  //   갈래가 정산 통화의 `free` 를 싣는다). 데이터는 오는데 화면이 안 물었다.
  // ★판정을 여기 적지 않는다★ 하이드레이트·통합 대시보드와 **같은 함수**를 부른다 —
  //   두 벌로 갈렸던 것이 조각 ㋿¹⁹⁰ 이 고친 바로 그 병이고, 여기가 세 번째 사본이었다.
  const canAskBalance = hasCryptoBalanceRoute(assetClass)
  const [availKrw, setAvailKrw] = useState<number | null>(null)
  // 'disconnected' = 백엔드 로그인/인스턴스 연결 없음(가짜 잔고 대신 정직 표기)
  const [availState, setAvailState] = useState<'idle' | 'disconnected' | 'loading' | 'ok' | 'error'>('idle')
  // ★왜 비었는지 — 종전에는 한 마디도 없었다(조각 ㋿¹⁷²)★ 이 칸은 `r.available_krw != null`
  //   한 boolean 만 보고 `reason` 을 통째로 버렸고, 부르던 fetcher 는 `!r.ok` 도 `catch` 도
  //   전부 `null` 로 눕혀 예외 문장까지 지웠다. 그래서 **거래소 API 키를 아직 안 건 고객**
  //   (`no_keys` — 자기 손으로 바로 풀 수 있는 유일한 갈래)과 401 세션만료·타임아웃·거래소
  //   오류가 주문 직전 화면에서 전부 같은 회색 `— KRW` 였다(§178).
  //   ★새 문구를 짓지 않는다★ 같은 라우트를 쓰는 통합 대시보드(`UnifiedDashboard`)와
  //   **같은 한 벌**을 탄다 — 호출은 `getCryptoBalance`(`apiFetch` 라 상태코드를 문장에
  //   실어 던진다), 문장은 `instanceAssetNote`.
  const [availFail, setAvailFail] = useState<CoinBalanceFail | null>(null)
  // ★같은 응답의 `holdings` 를 버리지 않는다★ (2026-09-05 조각 ㋿¹⁹³) 매도 % 버튼의
  //   올바른 기준은 금액이 아니라 **보유 수량**이고, 그 값은 이 라우트가 국내·글로벌
  //   양쪽 모두 `holdings[].currency`·`balance` 로 이미 싣고 있었다. 종전에는 여기서
  //   `available_krw` 만 읽고 통째로 버려, 0.5 BTC 를 든 계좌의 [100%] 매도가 보유와
  //   무관한 수량을 넣었다. `null` = 못 받았다 · `[]` = 받았는데 보유가 없다(§178).
  const [holdings, setHoldings] = useState<CryptoHolding[] | null>(null)
  useEffect(() => {
    const token = getAuthToken()
    if (!canAskBalance) {
      setAvailKrw(null); setAvailState('idle'); setAvailFail(null); setHoldings(null)
      return
    }
    if (!backendId || !token) {
      // 코인 인스턴스지만 미연결 — 행은 항상 표시하되 '미연결'로 정직하게.
      setAvailKrw(null); setAvailState('disconnected'); setAvailFail(null); setHoldings(null)
      return
    }
    let cancelled = false
    setAvailState('loading')
    const load = async () => {
      try {
        const r = await getCryptoBalance(backendId)
        if (cancelled) return
        if (r.available_krw != null) {
          setAvailKrw(r.available_krw); setAvailState('ok'); setAvailFail(null)
          setHoldings(Array.isArray(r.holdings) ? r.holdings : [])
          return
        }
        // 서버가 HTTP 200 으로 사유를 돌려준다(`_empty("no_keys")` ·
        // `_empty(f"error: {type(e).__name__}")` — `app/api/routes/instances.py`).
        // 사유가 없으면 `null` 그대로 둔다 — 모르는 것을 아는 척하지 않는다.
        setAvailKrw(null); setAvailState('error'); setHoldings(null)
        setAvailFail(r.reason == null ? null : { kind: 'server', reason: r.reason })
      } catch (err) {
        // 던져진 예외(401·404·5xx·타임아웃·네트워크) — 사유를 손에 쥔다.
        if (cancelled) return
        setAvailKrw(null); setAvailState('error'); setHoldings(null)
        setAvailFail({ kind: 'thrown', error: err })
      }
    }
    load()
    // 저사양 PC 대응 — 창이 가려진 동안에는 폴링을 멈춘다
    const stop = setVisibleInterval(load, 15_000)  // 15초 주기 갱신 (READ-ONLY)
    return () => { cancelled = true; stop() }
  }, [canAskBalance, backendId])

  // 칸이 `— {통화}` 로 정해진 뒤에만 사유를 낸다. 사유를 한 마디도 못 얻으면 `null` 이고,
  // 그때 이 자리는 종전과 **글자까지 같다**(사유 없는 `— KRW` · 글로벌은 `— USDT`).
  //   ★키가 없다고 할 때 «어디서 고치는지» 를 같이 말한다 (2026-09-23 · 조각 `ᵈʳᵛ-o¹ᵇ³ᵃ`)★
  //   종전 꼬리말은 「인스턴스 설정에서 API 키를 연결해 주세요」였는데 PC 에 그 이름의
  //   자리가 **0곳**이었다. 이제 실재하는 자리는 통합 대시보드 계좌 표의
  //   `[🔑 API 키 다시 넣기]` 이고, **이 주문창에는 그 버튼이 없다** — 그래서 여기서는
  //   그 표로 가라고 말한다(`'dashboard'`). 버튼을 못 받는 계좌면 할 일을 안 적는다.
  const availNote = availState === 'error'
    ? instanceAssetNote({
        isCoin: true, fail: availFail, instanceId: backendId,
        relink: canRelinkInstanceKeys({
          assetClass, isMock: activeInstance?.isMock, backendId,
        }) ? 'dashboard' : 'none',
      })
    : null

  // ── 미체결 주문 (READ-ONLY · 조각 ᵒᵐᶜ-b¹ᵇ¹) ───────────────────────────────────
  // ★왜 여기인가★ 접수 문구는 「되돌리려면 거래소 앱에서」라고 말하는데(`76ae8652c`),
  //   정작 **무엇이 걸려 있는지**를 이 프로그램 안에서 볼 곳이 없었다 — 옆의 「미체결」
  //   표는 키움 브리지 국내주식 장부뿐이라 코인 주문은 구조적으로 안 담긴다
  //   (`orderListState.ts:58`). 서버가 이제 답한다(`GET /api/instances/{id}/open-orders`).
  // ★판정을 여기 적지 않는다★ `[]`(물어봤고 없다)와 `null`(못 물어봤다)을 가르는 것은
  //   `lib/coinOpenOrders` 한 벌이다. 뭉치면 걸려 있는 주문을 없는 것으로 읽힌다(§178).
  const [openOrders, setOpenOrders] = useState<CoinOpenOrdersState>({ kind: 'idle' })
  useEffect(() => {
    const token = getAuthToken()
    if (!canAskBalance || !backendId || !token) { setOpenOrders({ kind: 'idle' }); return }
    let cancelled = false
    setOpenOrders({ kind: 'loading' })
    const load = async () => {
      try {
        const r = await getInstanceOpenOrders(backendId)
        if (!cancelled) setOpenOrders(coinOpenOrdersState(r))
      } catch (err) {
        // 던져진 예외(401·404·5xx·타임아웃)도 「없다」가 아니다 — 사유를 문장으로 쥔다.
        if (!cancelled) {
          setOpenOrders({ kind: 'unknown', note: openOrdersThrownNote(err) })
        }
      }
    }
    load()
    // 저사양 PC 대응 — 창이 가려진 동안에는 폴링을 멈춘다(잔고 줄과 같은 규칙).
    const stop = setVisibleInterval(load, 15_000)
    return () => { cancelled = true; stop() }
  }, [canAskBalance, backendId])

  // ★실패 문구가 «바로 아래 칸» 을 가리킬 수 있는 회인가(조각 ᶜᵖⁿ-b⁶ᵃ⁴ʸ²ᵈ³⁴)★
  //   물어봐서 답을 받은 회(`list` — 0건도 답이다)에만 제목을 넘긴다. 못 물어본 회
  //   (모의 코인은 서버가 `paper_engine` 사유로 답한다 — `unknown`)에 그 칸에 서
  //   있는 것은 사유 문장이라, 거기로 보내면 고객이 빈손으로 본다(§178).
  //   제목은 화면이 그리는 그 상수 그대로다 — 두 곳이 갈리면 칸을 못 찾는다.
  //   ★«아직 답이 안 온» 회는 따로 말한다(조각 ᶜᵖⁿ-b⁶ᵃ⁴ʸ²ᵈ³⁴³)★ `loading` 을
  //   `unknown` 과 뭉치면 화면을 막 연 그 순간(조회가 최대 140초까지 걸릴 수 있다)에
  //   「확인할 곳이 없습니다」가 선다 — 아래 칸이 지금 그 답을 받아 오는 중인데도.
  const openOrdersPanelTitle = orderCheckPanelFor(openOrders, COIN_OPEN_ORDERS_TITLE)


  // ★시장가에서는 «친 숫자» 를 곱하지 않는다(조각 ᵈʳᵛ-ᵉˢᵗᵐᵏᵗ ⑵)★ 종전 이 줄은
  //   주문유형을 한 줄도 안 보고 곱했다. 그런데 전송은 `:440`
  //   `price: orderType === 'limit' ? p : undefined` 이고, 가격 칸 자체가 시장가에서는
  //   **안 그려진다**(`:624` `orderType === 'limit' && (`) — 고객은 그 수를 보지도,
  //   고치지도 못한다. 그래서 시장가 상자는 지정가에서 치거나 `orderPriceSeed` 가
  //   말없이 채워 둔 낡은 숫자를 곱한 값이거나, 그 칸이 빈 회에는
  //   **「예상 금액 0 · 수수료 0」** 이었다 — 실자금 주문 버튼 바로 위에서(§178).
  //   판정·문구는 `lib/orderEstimateAmount` 한 벌이다(주식 패널·폰과 같은 한 벌).
  // ★곱할 현재가는 `fallbackPrice` 다 — 이 패널이 이미 쓰는 그 값이다★
  //   코인에서 `selectedStock?.price` 는 구조적으로 언제나 `0` 이라
  //   (`lib/coinHeadQuote.ts`) 그 칸을 곱하면 영영 0 이다. 머리 시세가 남긴 자취를
  //   종목·통화가 일치할 때만 내주는 문이 `coinHeadFallbackPrice` 이고, 같은 화면의
  //   [%]·[▲▼] 가 이미 그 값을 기준으로 쓴다(`:141`·`:702`).
  // ★`quoteDelayed` 는 안 넘긴다(§178)★ 그 갈래는 주식의 `price_source: 'fdr_daily'`
  //   (일봉 종가) 용이다. 코인 머리 시세는 거래소 공개 티커의 실시간 체결가이고
  //   (`coinHeadQuote` — 못 받으면 `null`), 이 저장소에 코인 일봉 폴백은 0곳이다.
  // ★지정가 갈래는 한 글자도 안 바뀐다★ 아래 `estAmount` 는 종전 식 그대로다.
  const estimate = orderEstimateAmount({
    price: parseFloat(price) || 0,
    qty: parseFloat(qty) || 0,
    isMarket: orderType !== 'limit',
    quote: fallbackPrice || null,
  })
  const estAmount = estimate.amount ?? 0
  // ── 수수료율 한 벌 ────────────────────────────────────────────────────────────
  //  (2026-09-06 조각 ㋿¹⁹⁵ᶠ′³ᵇ¹′) 라벨·셈·안내가 **같은 값**에서 나온다.
  //  ★새 요청은 0건이다★ 종목바·차트가 이미 5초 주기로 두드리는 `/api/futures/ticker`
  //  응답에 백엔드가 공시 테이커를 함께 실었고(`futures.py:market_fee`), 그 폴링이
  //  남긴 값을 읽을 뿐이다.
  //  ★국내(업비트·코인원)도 이제 닿는다(2026-10-18 조각 ㋿¹⁹⁵ᶠ′³ᵇ¹′ᵇ, 코인원은
  //  같은 날 ⓨ-2)★ `StockInfoBar` 가 종목이 바뀔 때 `GET /api/crypto/fee/{market}`
  //  로 **한 번만** 묻고(폴링이 아니다 — 계정별 수수료는 자주 안 바뀌고, 인증 호출을
  //  5초마다 늘리지 않는다) 같은 memo(`rememberGlobalTaker`)에 남긴다 — 이 패널은
  //  거래소 이름이 무엇이든 **같은 구독 한 벌**로 읽는다. ★이 게이트가 `StockInfoBar`
  //  의 게이트와 어긋나면 안 된다★ 코인원 ⓨ-2 가 `StockInfoBar.tsx` 의 조회 게이트는
  //  `upbit`·`coinone` 둘 다로 넓혔는데 **이 구독 게이트는 `upbit` 하나로 남아 있었다**
  //  — 그래서 memo 는 코인원 실제 요율로 채워지는데 이 패널은 그 값을 읽지 않고
  //  [100%] 버튼이 계속 종전 「0.05% 가정」으로 수량을 잡았다(§178 — 커밋 메시지의
  //  약속과 다르게 동작). 빗썸도 같은 잣대로 넣는다(2026-10-18, BACKLOG ⓨ-1).
  //  ★값이 들어오는 순간에 바뀐다★ (2026-09-06 조각 ㋿¹⁹⁵ᶠ′³ᵇ¹′ᵃ) 종전에는 렌더 중에
  //  `lastGlobalTaker` 를 그냥 읽었다. 그 값을 채우는 것은 **이 패널이 아니라** 종목바·
  //  차트의 폴링이라, 값을 남겨도 패널은 아무 일도 없었고 다른 이유로 한 번
  //  더 렌더될 때까지 종전 「0.05% 가정」이 서 있었다 — 그 사이 누른 [100%] 는 그
  //  가정으로 잡혔다. 이제 memo 를 구독한다. **새 요청은 0건이다** — 이미 도는
  //  폴링/1회 조회가 남기는 값을 볼 뿐.
  const krExchange = !isGlobal ? krExchangeFor(activeInstance?.brokerType) : null
  const feeSymbol = isGlobal && selectedStock?.code
    ? toCcxtSymbol(selectedStock.code, isFutures ? 'futures' : 'spot')
    : (!isGlobal && (krExchange === 'upbit' || krExchange === 'coinone' || krExchange === 'bithumb') && selectedStock?.code
        ? krCoinSymbol(selectedStock.code)
        : null)
  const feeExchange = isGlobal ? exchangeIdFor(activeInstance?.brokerType) : (krExchange ?? 'upbit')
  const takerSnapshot = useCallback(
    () => (feeSymbol ? lastGlobalTaker(feeSymbol, feeExchange) : null),
    [feeSymbol, feeExchange],
  )
  //  `feeSymbol` 이 있는 회(글로벌 + 종목 선택, 또는 업비트·코인원·빗썸 + 종목 선택)는
  //  실제 요율이 들어오면 위 구독이 그것을 본다 — 고객은 다시 누르기만 하면 된다
  //  (2026-10-18 빗썸 추가, BACKLOG ⓨ-1).
  const fee = coinFeeView(
    useSyncExternalStore(subscribeGlobalTaker, takerSnapshot),
    { expected: feeSymbol !== null },
  )
  const feeNote = coinFeeNoteFor({ side, estAmount, known: fee.known, source: fee.source })
  const amountDigits = isGlobal ? 2 : 0

  // ── % 버튼의 기준 금액 ────────────────────────────────────────────────────────
  // ★매수는 총평가가 아니라 매매가능이다★ (2026-09-05 조각 ㋿¹⁹²) 종전 기준은
  //   `budget`(= `activeInstance.totalAsset`) 하나였는데 그건 예수금 + 코인평가라
  //   **이미 코인으로 바꿔 둔 돈과 미체결 주문에 묶인 돈까지** 포함한다. 그래서
  //   [100%] 가 넣어 준 수량이 거래소에서 잔고부족으로 되돌아왔다 — 화면이 스스로
  //   넣은 수량인데 고객은 이유를 알 길이 없었다. 정작 매매가능 값은 바로 아랫줄이
  //   이미 들고 있다(`availKrw`). 판정·문구는 `lib/coinPctBudget` 한 벌이다.
  // ★매도도 이제 제 기준을 쓴다★ (조각 ㋿¹⁹³) 매도의 기준은 금액이 아니라 **보유 수량**
  //   이고, 그 값은 같은 응답의 `holdings` 로 이미 오고 있었다. 선물(숏 진입)만 종전 그대로다.
  const pctBasis = coinPctBudget({
    side,
    assetClass,
    canAsk: canAskBalance,
    availState,
    avail: availKrw,
    availNote,
    totalAsset: budget ?? 0,
    holdings,
    code: selectedStock?.code ?? null,
  })

  // ── % 버튼 사유줄이 근거로 삼은 잔고 (조각 A1a1) ────────────────────────────────
  //  이 상자는 주문과 **무관하게** 15초마다 다시 읽힌다(위 `setVisibleInterval`).
  //  다른 창에서 입금하거나 미체결을 취소하면 상자만 바뀌고, 그 아래 amber 줄은 옛
  //  값을 근거로 「입금하라」고 계속 시켰다 — 같은 화면의 두 줄이 다른 잔고를 말했다.
  //  ★폴링마다 지우지 않는다★ 값이 그대로면 사유도 아직 참이라, 근거가 **실제로**
  //  달라진 회에만 거둔다. 판정·굳히기는 `lib/coinPctNoticeScope` 한 벌이다.
  const pctBalanceKey = coinBalanceBasisKey({ availState, avail: availKrw, holdings, availNote })
  //  사유를 세울 때 그때의 근거를 함께 담는다 — 호출부(% 버튼)는 종전 그대로 문장만 넘긴다.
  const setPctNotice = (note: string) =>
    setPctNoticeRaw(note === '' ? null : { note, basis: pctBalanceKey })
  //  화면에 그릴 문장 — 근거가 달라졌으면 빈 문자열이라 줄 자체가 안 그려진다.
  const pctNoticeText = coinPctNoticeText(pctNotice, pctBalanceKey)

  //  ── 뒤늦게 들어온 공시 요율 vs 이미 채워 둔 수량 (조각 ㋿¹⁹⁵ᶠ′³ᵇ¹′ᵃ¹¹) ──────────
  //  수량은 **한 자도 안 고친다** — 손으로 고친 값까지 덮어쓰기 때문이다. 대신 그 수가
  //  어느 요율로 계산된 값인지 말한다. 종목이 바뀐 회·손으로 고친 회·요율이 낮아진 회
  //  에는 서지 않는다(전부 틀린 말이 된다) — 판정은 `lib/coinTradeFee` 한 벌이다.
  const staleFeeQtyNote = coinFeeStaleQtyNote({
    fill: pctFill,
    qtyNow: qty,
    codeNow: selectedStock?.code ?? null,
    side,
    rateNow: fee.rate,
    known: fee.known,
  })

  // 방향 라벨 — 선물은 롱/숏 명시 (매수=롱 빨강 / 매도=숏 파랑)
  const buyLabel = isFutures ? '매수 · 롱' : '매수'
  const sellLabel = isFutures ? '매도 · 숏' : '매도'
  const sideLabel = side === 'buy' ? buyLabel : sellLabel

  // 레버리지 설정 — 관리 액션 (주문과 분리, placeInstanceOrder 선호출 아님)
  const handleApplyLeverage = async () => {
    if (!selectedStock?.code) {
      toastError('종목이 선택되지 않았습니다.'); return
    }
    const sym = toCcxtSymbol(selectedStock.code, 'futures')
    if (!sym) {
      toastError(`심볼 변환 실패: ${selectedStock.code}`); return
    }
    setLevBusy(true)
    try {
      const r = await setFuturesLeverage(exchangeIdFor(activeInstance?.brokerType), sym, leverage)
      if (r.ok) toastSuccess(r.message)
      else toastError(r.message)
    } finally {
      setLevBusy(false)
    }
  }

  const handleSubmit = async () => {
    if (!selectedStock?.code) {
      setFeedback({ kind: 'err', msg: '종목이 선택되지 않았습니다.' }); return
    }
    const q = parseFloat(qty)
    if (!q || q <= 0) {
      setFeedback({ kind: 'err', msg: '수량을 입력해주세요.' }); return
    }
    const p = orderType === 'limit' ? parseFloat(price) || 0 : 0
    if (orderType === 'limit' && p <= 0) {
      setFeedback({ kind: 'err', msg: '지정가는 가격이 필요합니다.' }); return
    }
    // ★계좌를 먼저 말한다(조각 45)★ 종전 문구는 한 글자도 안 바꾸고 그 **앞에**
    // 계좌 칸을 붙인다. 코인·선물은 늘 백엔드 인스턴스로 나간다(`placeInstanceOrder`
    // — 아래 갈래가 `backendId` 없이는 주문을 아예 안 보낸다).
    // ★손으로 친 수량을 이 계좌가 낼 수 있는 몫과 견준다(조각 ⓟ¹ᵐ²ᵇ)★ 이 화면은
    // 매매가능(예수금)·보유 수량을 **이미 재서** 아랫줄과 % 버튼에 쓰고 있는데, 확인창은
    // 그 수와 한 번도 견주지 않았다 — 0.01 BTC 를 든 계좌에 1 을 쳐도 그대로 [확인] 까지 갔고
    // 거절 사유는 거래소에서야 들었다. ★막지 않는다★ 판정은 거래소가 하고, 못 잴 회에는
    // `null` 이라 종전 문구 그대로다(§178). 기준은 % 버튼이 고른 `pctBasis` 한 벌을 그대로 받는다.
    const capacityWarning = coinOrderConfirmCapacityWarning({
      side,
      basis: pctBasis,
      qty: q,
      price: p,
      isMarket: orderType !== 'limit',
      canAsk: canAskBalance,
      assetClass,
      feeRate: fee.rate,
      feeLabel: fee.label,
    })
    const askBody = `${selectedStock.name} ${sideLabel} ${q}${orderType === 'limit' ? ` @ ${p.toLocaleString(undefined, { maximumFractionDigits: 8 })} ${quote}` : ' (시장가)'}?`
    const askText = withOrderAccount(
      capacityWarning === null ? askBody : `${askBody}

${capacityWarning}`,
      { route: 'backend', account: activeInstance ?? null },
    )
    if (!confirm(askText)) return
    setSubmitting(true)
    setFeedback(null)
    // ★이 회가 어떻게 끝났는지(조각 ㋿¹⁹⁵ᶠ′³ᶜ¹″ᵃ′²ᵅ¹ᵃ)★ 접수가 확인된 회에만 % 버튼이
    // 남긴 잔고 사유줄을 거둔다 — 판정은 `lib/coinPctNoticeScope` 한 벌이다. 여기서
    // 안 정하고 `finally` 에서 한 자리로 적용해, 갈래가 늘어도 빠지는 곳이 없게 한다.
    let outcome: OrderSendOutcome = 'not_sent'
    try {
      // v9: 활성 인스턴스가 있고 백엔드 인증되어있으면 실거래
      if (backendId && getAuthToken()) {
        const resp = await placeInstanceOrder(backendId, {
          side,
          symbol: selectedStock.code,
          quantity: q,
          price: orderType === 'limit' ? p : undefined,
          order_type: orderType,
        })
        if (resp.ok) {
          // ★조각 ⓐ-3ᵖ³⁸ᵈ³ˣ¹ᶜ⁵ᵈ★ 종전 `resp.order_id ?? '-'` 는 어댑터가 기본값으로
          // 쓰는 **빈 문자열**을 못 걸러 「주문 접수: 」로 끝났고, `message` 도 버렸다.
          const accepted = orderAcceptedText({
            kind: side,
            label: sideLabel,
            venue: 'exchange',
            head: `${sideLabel} 주문 접수`,
            message: resp.message,
            orderId: resp.order_id,
            // ★되돌릴 곳을 말할지의 근거(조각 ᵒᵐᶜ-b¹ᵇ)★ 이 주문은 이 화면의 「미체결」
            //   표에 안 뜬다(그 표는 키움 브리지 국내주식만 본다). 모의계좌면 걸려
            //   있는 주문 자체가 없어 아무 말도 안 한다 — 판정은 `orderManageNotice`.
            isMock: activeInstance?.isMock ?? null,
            // ★실패 갈래가 이미 가리키는 그 칸을 접수 갈래도 가리킨다(조각 ᶜᵖⁿ-b⁶ᵃ⁴ʸ²ᵃ′²)★
            //   모의 코인은 제품 안 가상엔진이라 이 값이 `null`(사유 문장) 이고, 그 회는
            //   종전처럼 **한 글자도 안 바뀐다**.
            openOrdersPanel: openOrdersPanelTitle,
            // ★그 «칸이 없는 것이 사실인» 회를 가른다(조각 ᶜᵖⁿ-b⁶ᵃ⁴ʸ²ᵃ′²²)★ 모의
            //   코인·현물·선물은 제품 안 가상엔진이라 걸려 있는 주문이 생기지 않고
            //   이 프로그램에 그 체결이 뜨는 칸도 없다 — 그 사실을 말해 주지 않으면
            //   고객이 「체결」·「미체결」 표를 뒤지다 한 번 더 낸다.
            assetClass,
            brokerType: activeInstance?.brokerType ?? null,
            // ★배선을 새로 내지 않는다(조각 ᶜᵖⁿ-b⁶ᵃ⁴ʸ²ᵃ′²²ᵇ²²ᵃ²ᵅ)★ 이 값은 **방금 온
            //   이 응답** 안에 있다 — 주문 뒤 한 번 더 묻지 않는다(저사양 기기 폴링
            //   규약). 서버가 주문을 받은 그 어댑터에게 물어 실어 보낸 값이다.
            sandbox: typeof resp.sandbox === 'boolean' ? resp.sandbox : null,
            // ★같은 응답 안에 있는 또 한 값(조각 ᶜᵖⁿ-b⁶ᵃ⁴ʸ²ᵃ′²²ᵇ²²ᵃ²ᵅ¹)★ 인메모리
            //   모의 현물은 접수 즉시 체결이라 「미체결 주문」 칸에 뜨지 않는 것이
            //   맞다 — 그 사실을 말해 주지 않으면 빈 칸을 보고 한 번 더 낸다.
            //   배선 0곳(다시 묻지 않는다) · 값이 없으면 종전 문구 그대로다.
            filled: typeof resp.filled === 'number' ? resp.filled : null,
            // ★같은 응답 안에 있는 «얼마에» (조각 ᶜᵖⁿ-b⁶ᵃ⁴ʸ²ᵃ′²²ᵇ²²ᵃ²ᵅ¹ᵃ²ᵃ)★ 백엔드는
            //   이미 이 값을 실어 보내는데(`104b13a70`) 화면이 **한 곳에서도** 안 읽어,
            //   접수 문구는 「체결 수량」 만 말하고 단가는 고객이 알 길이 없었다.
            //   배선 0곳(다시 묻지 않는다) · 못 잰 회(`null`)는 종전 문구 그대로다.
            filledPrice: typeof resp.filled_price === 'number' ? resp.filled_price : null,
            // 단위는 이 화면이 이미 쓰는 한 벌 그대로다(`coinQuoteCurrency`) — 여기서
            // 새로 정하면 잔고·수수료 칸과 다른 통화를 적게 된다.
            quote,
          })
          outcome = accepted.outcome
          setFeedback({ kind: accepted.kind, msg: accepted.msg })
          if (accepted.sent) toastSuccess(`${sideLabel} 주문 접수`)
          else toastError(accepted.msg)
        } else {
          // ⓓ 200 인데 ok:false — message 가 비면 종전엔 「주문 실패」 넉 자뿐이었다.
          // ★그런데 `ok:false` 가 곧 「나간 주문이 없다」는 아니다(조각 ᶜᵖⁿ-b⁶ᵃ⁴ˣ¹ᵃ¹ · §178)★
          //   국내 코인 어댑터 셋은 타임아웃·5xx 를 **삼키고** 「나갔는지는 확인되지
          //   않았습니다」를 `message` 에 담아 이 자리로 보낸다 — 그 회는 거절이 아니라
          //   모름이고, 잔고가 그대로라는 보장도 없다.
          //   ★오늘 이 값이 좌우하는 것은 0픽셀이다★ `coinPctNoticeSurvivesOrder` 는
          //   `outcome !== 'accepted'` 면 그대로 세우므로 `rejected` 와 `unknown` 이 같다.
          //   아는 사실을 적어 두는 것이지 화면을 바꾸는 줄이 아니다.
          outcome = orderReasonSaysUnknown(resp.message) ? 'unknown' : 'rejected'
          // ★「체결내역을 확인해주세요」가 가리키던 표에 이 주문은 0건이다(조각 ᶜᵖⁿ-b⁶ᵃ⁴ʸ²ᵈ³)★
          //   판정·문구는 `orderCheckLedgerNote` 한 벌 — 모르면 종전 문장 그대로다.
          // ★접수 갈래가 이미 가르는 그 회를 실패 갈래도 가른다(조각 ᶜᵖⁿ-b⁶ᵃ⁴ʸ²ᵇ¹ᵃ²ᵞ)★
          //   여태 이 두 줄만 자산군·sandbox 를 안 넘겨, testnet 에 진짜로 걸린 모의
          //   현물·선물 주문에 「확인할 곳이 없습니다」를 적었다(§178). 값은 **방금 온
          //   이 응답** 안에 있다 — 다시 묻는 배선 0곳이다.
          const msg = backendOrderRejectText({ kind: side, venue: 'exchange', label: sideLabel, message: resp.message, isMock: activeInstance?.isMock ?? null, openOrdersPanel: openOrdersPanelTitle, assetClass, brokerType: activeInstance?.brokerType ?? null, sandbox: typeof resp.sandbox === 'boolean' ? resp.sandbox : null })
          setFeedback({ kind: 'err', msg })
          toastError(msg)
        }
      } else {
        // 2026-07 정직화: 이전엔 600ms 가짜 지연 후 성공풍(초록) '시뮬' 피드백을
        // 표시해 주문이 접수된 것으로 오인 가능했음('주문성공 가정 금지' 위반).
        // 주문이 전송되지 않았음을 에러 스타일로 명확히 알린다.
        // 로그인이 없는 것과 계좌가 안 붙은 것은 **고객이 할 일이 다르다** — 갈라서 말한다.
        const notConnected = orderNotConnectedText({
          loggedIn: !!getAuthToken(),
          hasAccount: !!backendId,
          asset: '코인',
        })
        setFeedback({ kind: 'err', msg: notConnected.feedback })
        toastInfo(notConnected.toast)
      }
    } catch (e) {
      // ★접수됐는지 **모르는** 회다★ 아래 안내문이 「접수됐을 수 있다」고 말한다 —
      // 모르는 것을 근거로 사유줄을 지우지 않는다(`coinPctNoticeSurvivesOrder`).
      outcome = 'unknown'
      // 종전엔 e.message 를 날것으로 띄워 고객이 `/api/instances/12/order → 400: {"detail":…}`
      // 를 그대로 봤다. 타임아웃도 「실패」와 구분되지 않았다 — 그건 모름이고, 접수됐을 수 있다.
      // ★예외로 끝난 회에는 `sandbox` 를 «잰 적이 없다»(§178)★ 응답 자체가 없다 —
      //   넘기지 않으면 칸이 목록을 받은 회(`ready`)만 가려지고, 그 밖은 종전 그대로다.
      const msg = backendOrderFailText({ kind: side, venue: 'exchange', label: sideLabel, error: e, isMock: activeInstance?.isMock ?? null, openOrdersPanel: openOrdersPanelTitle, assetClass, brokerType: activeInstance?.brokerType ?? null })
      setFeedback({ kind: 'err', msg })
      toastError(msg)
    } finally {
      setSubmitting(false)
      // ★접수된 회에는 잔고를 근거로 센 사유가 더는 참이 아니다★ 이 패널의 잔고 상자는
      // 15초마다 다시 읽혀(`setVisibleInterval(load, 15_000)`) 방금 낸 주문이 반영된
      // 값이 들어오는데, 사유줄은 옛 값을 근거로 「입금하라」·「걸어 둔 주문을
      // 취소하라」고 시킨다. ★수량·가격 값은 안 건드린다★
      setPctNoticeRaw((cur) => (cur === null || coinPctNoticeSurvivesOrder(cur.note, outcome) ? cur : null))
    }
  }

  return (
    <div className="panel h-full min-h-0 flex flex-col overflow-hidden">
      {showEnvModal && <EnvSettingsModal />}
      {/* 일반주문 | 전략매매 탭 (주식 OrderPanel 과 동일 구조) */}
      <div className="panel-header shrink-0 flex-wrap gap-y-1">
        <div className="flex gap-1 shrink-0">
          <button className={`tab-btn ${orderTab === 'normal' ? 'active' : ''}`} onClick={() => setOrderTab('normal')}>
            일반주문
          </button>
          <button className={`tab-btn ${orderTab === 'strategy' ? 'active' : ''}`} onClick={() => setOrderTab('strategy')}>
            전략매매
          </button>
        </div>
        <div className="flex items-center gap-2 shrink-0 min-w-0">
          <span className="text-xxs text-warn font-bold">
            ₿ {isGlobal ? `${quote} 마켓` : '24h'}
          </span>
          {/* 구 알파 전략매매 헤더 우측 '⚙ 설정' — 환경설정 모달 오픈 */}
          <button onClick={() => setShowEnvModal(true)}
            className="flex items-center gap-1 px-2 py-1 rounded-md text-xxs text-slate-400 hover:text-alpha-300 hover:bg-navy-800 transition-colors"
            title="환경설정">⚙ 설정</button>
        </div>
      </div>

      {orderTab === 'strategy' ? (
        // 전략매매 탭 — 코인도 사전동의 예약매매 등록 가능 (자산군 그대로 StrategyForm 이 사용)
        <div className="flex-1 min-h-0 overflow-y-auto p-3">
          <StrategyForm mode="inline" />
        </div>
      ) : (
      <div className="flex-1 min-h-0 overflow-y-auto p-3 space-y-3">
        {/* Buy/Sell — 매수(롱)=빨강 / 매도(숏)=파랑 */}
        <div className="grid grid-cols-2 gap-1 bg-navy-800 rounded-lg p-1">
          <button
            onClick={() => setSide('buy')}
            className={`py-1.5 rounded-md text-xs font-semibold ${side === 'buy' ? 'bg-profit text-white' : 'text-slate-400'}`}
          >{buyLabel}</button>
          <button
            onClick={() => setSide('sell')}
            className={`py-1.5 rounded-md text-xs font-semibold ${side === 'sell' ? 'bg-loss text-white' : 'text-slate-400'}`}
          >{sellLabel}</button>
        </div>

        {/* 레버리지 — futures 전용 관리 액션 (주문 시 선호출하지 않음) */}
        {isFutures && (
          <div>
            <label className="text-xxs text-slate-500 mb-1 block">레버리지 (관리 설정)</label>
            <div className="flex gap-1">
              <select
                value={leverage}
                onChange={(e) => setLeverage(Number(e.target.value))}
                className="flex-1 bg-navy-800 border border-navy-600 rounded-lg px-2 py-1.5 text-xs font-mono text-slate-100 focus:outline-none focus:border-warn"
              >
                {LEVERAGE_OPTIONS.map((x) => (
                  <option key={x} value={x}>{x}x</option>
                ))}
              </select>
              <button
                onClick={handleApplyLeverage}
                disabled={levBusy}
                className="px-3 py-1.5 rounded-lg text-xxs font-semibold bg-navy-800 border border-navy-600 text-slate-300 hover:bg-navy-700 disabled:opacity-60"
              >{levBusy ? '설정 중...' : '레버리지 설정'}</button>
            </div>
            <div className="text-xxs text-slate-600 mt-1">
              거래소 계정에 적용되는 별도 설정 — 주문과 독립적으로 동작
            </div>
          </div>
        )}

        {/* 지정/시장 */}
        <div className="flex gap-2">
          {(['limit', 'market'] as const).map((t) => (
            <button
              key={t}
              onClick={() => setOrderType(t)}
              className={`flex-1 py-1 rounded text-xxs border ${orderType === t ? 'bg-warn/20 border-warn text-warn' : 'bg-navy-800 border-navy-600 text-slate-400'}`}
            >{t === 'limit' ? '지정가' : '시장가'}</button>
          ))}
        </div>

        {/* 가격 (지정가) — KRW: 호가단위 스텝, USDT: 소수점 자유 입력 */}
        {orderType === 'limit' && (
          <div>
            <label className="text-xxs text-slate-500 mb-1 block">가격 ({quote})</label>
            <div className="flex">
              <input
                type="number"
                step="any"
                value={price}
                onChange={(e) => { setPctNotice(''); setPrice(e.target.value) }}
                placeholder={isGlobal ? '0.00' : undefined}
                className={`flex-1 bg-navy-800 border border-navy-600 px-3 py-2 text-xs font-mono text-slate-100 focus:outline-none focus:border-warn ${isGlobal ? 'rounded-lg' : 'rounded-l-lg'}`}
              />
              {/* KRW 호가단위 ▲▼ — USDT 마켓엔 KRW 호가단위 미적용이므로 숨김 */}
              {!isGlobal && (
                <div className="flex flex-col border border-l-0 border-navy-600 rounded-r-lg overflow-hidden">
                  <button
                    onClick={() => setPrice((v) => stepPrice(v, 1))}
                    title="호가 한 칸 올리기"
                    className="px-2 text-slate-400 hover:text-bright hover:bg-navy-700 text-xs flex-1"
                  >▲</button>
                  <button
                    onClick={() => setPrice((v) => stepPrice(v, -1))}
                    title="호가 한 칸 내리기"
                    className="px-2 text-slate-400 hover:text-bright hover:bg-navy-700 text-xs flex-1"
                  >▼</button>
                </div>
              )}
            </div>
            {/* ★모르면 아무 말도 하지 않는다(§178)★ 칸을 못 읽으면 두 줄 다 안 그린다. */}
            {krwTickHint && (
              <div className="mt-1 text-xxs text-slate-500">{krwTickHint}</div>
            )}
            {krwOffTick && (
              <div className="mt-1 text-xxs text-warn leading-relaxed">{krwOffTick}</div>
            )}
          </div>
        )}

        {/* 수량 */}
        <div>
          <label className="text-xxs text-slate-500 mb-1 block">수량</label>
          <input
            type="number"
            step="any"
            value={qty}
            onChange={(e) => { setPctNotice(''); setQty(e.target.value) }}
            placeholder="0.001"
            className="w-full bg-navy-800 border border-navy-600 rounded-lg px-3 py-2 text-xs font-mono text-slate-100 focus:outline-none focus:border-warn"
          />
          {/* % 버튼 — 인스턴스 실잔고 있을 때만 (하드코딩 예산 제거) */}
          {budget !== null && (
            <>
              <div className="grid grid-cols-4 gap-1 mt-1">
                {[10, 25, 50, 100].map((pct) => (
                  <button
                    key={pct}
                    onClick={() => {
                      // 기준을 못 잡으면 수량을 만들지 않고 사유만 낸다 — 총평가로
                      // 조용히 갈아타지 않는다(그게 종전 동작이고, 고객은 그 숫자를
                      // 매매가능인 줄 안다).
                      if (pctBasis.kind === 'notice') { setPctNotice(pctBasis.note); return }
                      // 매도 — 기준이 수량이라 가격으로 나누지 않는다(시세가 없어도 계산된다).
                      if (pctBasis.kind === 'qty') {
                        const h = coinHoldPctQty({
                          held: pctBasis.held,
                          pct,
                          symbol: pctBasis.symbol,
                          //  기준이 보유인지 매도가능인지는 판정이 이미 정했다 —
                          //  사유 문장이 실제로 잰 것과 다른 말을 하지 않게 그대로 넘긴다.
                          basisLabel: pctBasis.basisLabel,
                        })
                        if (h.kind === 'ok') { setPctNotice(''); setQty(h.qty) }
                        else setPctNotice(h.note)
                        return
                      }
                      const r = coinPctQty({
                        budget: pctBasis.budget,
                        pct,
                        price: parseFloat(price) || selectedStock?.price || fallbackPrice || 0,
                        hasStock: !!selectedStock,
                        quote,
                        feeRate: fee.rate,
                        feeLabel: fee.label,
                      })
                      if (r.kind === 'ok') {
                        setPctNotice('')
                        //  그때의 요율을 수량과 **함께** 쥔다 — 뒤늦게 공시가 들어와
                        //  더 높으면 아래 한 줄이 그 사실을 말한다(조각 ㋿¹⁹⁵ᶠ′³ᵇ¹′ᵃ¹¹).
                        setPctFill({ qty: r.qty, rate: fee.rate, assumed: !fee.known, code: selectedStock?.code ?? '' })
                        setQty(r.qty)
                      }
                      else setPctNotice(r.note)
                    }}
                    className="bg-navy-800 hover:bg-navy-700 border border-navy-600 rounded text-xxs text-slate-400 py-1"
                  >{pct}%</button>
                ))}
              </div>
              <div className="text-xxs text-slate-600 mt-1 text-right">
                {/* 무엇의 몇 % 인지는 갈래마다 다르다 — 매도·비대상 자산군은 종전 글자 그대로. */}
                {pctBasis.caption}
              </div>
              {pctNoticeText && (
                <p className="mt-1 text-xxs text-amber-400 leading-snug">{pctNoticeText}</p>
              )}
              {/* 공시 요율이 뒤늦게 들어와 위 수량이 옛 요율로 계산된 값이 된 회
                  (조각 ㋿¹⁹⁵ᶠ′³ᵇ¹′ᵃ¹¹). 색·크기는 바로 위 사유줄과 같은 한 벌이다. */}
              {staleFeeQtyNote && (
                <p className="mt-1 text-xxs text-amber-400 leading-snug">{staleFeeQtyNote}</p>
              )}
            </>
          )}
        </div>

        {/* 매매가능 — 코인·글로벌 거래소 인스턴스 저장 키로 조회한 available (READ-ONLY).
            그 자산군이면 항상 표시. 미연결/실패/0원도 정직하게 표기(가짜 잔고 금지). */}
        {canAskBalance && (
          // ★잘라서 덮지 않는다★ 주문열은 기본 260px·compact/최소 220px 이라
          //   이 줄의 값 칸이 기본에서 108px, 최소에서 68px 밖에 안 됐다.
          //   값은 text-xs 모노(14px·0.6em → 8.4px/자)라 `10,000,000 KRW`(14자)가
          //   117.6px — 기본 폭에서도 잘려 예수금이 1,000만인지 1억인지 못 읽었다.
          //   flex-wrap 으로 값이 라벨 옆에 못 들어가면 아랫줄로 통째로 내린다
          //   (whitespace-nowrap — 숫자 중간은 절대 끊지 않는다). FinancePanel StatRow 와 같은 방식.
          <div className="flex flex-wrap items-baseline gap-x-2 px-2.5 py-2 rounded-lg bg-navy-800 border border-navy-600">
            <span className="text-xxs text-slate-400 shrink-0">매매가능 (예수금)</span>
            <span className="ml-auto whitespace-nowrap text-right text-xs font-mono font-semibold tabular-nums text-slate-100">
              {availState === 'loading'
                ? <span className="text-slate-400">조회 중…</span>
                : availState === 'disconnected'
                  ? <span className="text-warn">미연결</span>
                  : availState === 'ok' && availKrw != null
                    ? coinAvailableText(availKrw, assetClass)
                    : <span className="text-slate-500">{coinAvailableText(null, assetClass)}</span>}
            </span>
            {availNote && (
              // 값 칸은 `whitespace-nowrap` 한 줄이라 문장이 들어갈 자리가 없다 —
              // 같은 상자 안 아랫줄로 통째로 내린다(`w-full` 로 flex 줄을 새로 연다).
              // 색·크기는 바로 위 % 버튼의 `pctNotice` 와 같은 한 벌이다.
              <p className="w-full mt-1.5 text-xxs text-amber-400 leading-snug">{availNote}</p>
            )}
          </div>
        )}

        {/* Estimate */}
        <div className="bg-navy-800 rounded-lg p-2.5">
          {/* ★곱할 값이 없으면 줄 자체를 내지 않는다(§178 · 조각 ᵈʳᵛ-ᵉˢᵗᵐᵏᵗ ⑵)★
              종전에는 시장가에서 현재가를 못 받아도 「예상 금액 0 · 수수료 0」이
              실자금 주문 버튼 바로 위에 떠 있었다. 0 을 지어내지 않고, 왜 못 내는지
              아래 한 줄로 말한다(판정·문구는 `lib/orderEstimateAmount` 한 벌).
              수수료 줄도 같이 접힌다 — `estAmount` 가 0 이면 `coinFeeNoteFor` 도
              `null` 이라(`coinTradeFee.ts:99`) 이 상자는 사유 한 줄만 남는다. */}
          {estimate.amount !== null && (<>
          <div className="flex flex-wrap items-baseline gap-x-2 text-xxs">
            <span className="text-slate-500 shrink-0">예상 금액</span>
            <span className="ml-auto whitespace-nowrap text-right text-slate-200 font-mono tabular-nums">
              {estAmount.toLocaleString(undefined, { maximumFractionDigits: amountDigits })} {quote}
            </span>
          </div>
          <div className="flex flex-wrap items-baseline gap-x-2 text-xxs">
            {/* 종전에는 이 줄만 0.05% 를 알고, `coinPctQty` 매수 갈래는 수수료를
                한 푼도 안 세서 [100%] 가 잔고를 꽉 채우는 수량을 넣고 이 줄이 그 위에
                수수료를 더 얹어, 화면 스스로 잔고를 넘는 두 수를 말했다(조각 ㋿¹⁹⁵ᶠ′³ᵇ).
                이제 표시와 셈이 같은 상수 하나를 읽는다 — 값은 종전 그대로다. */}
            <span className="text-slate-500 shrink-0">수수료 ({fee.label})</span>
            <span className="ml-auto whitespace-nowrap text-right text-slate-400 font-mono tabular-nums">
              {coinTradeFee(estAmount, fee.rate).toLocaleString(undefined, { maximumFractionDigits: amountDigits })} {quote}
            </span>
          </div>
          </>)}
          {/* ★시장가는 체결가를 모른다★ 색·크기는 이 상자의 `feeNote` 와 같은 한 벌이다.
              지정가에는 `null` 이라 그 갈래는 종전과 픽셀 단위로 같다. */}
          {estimate.note && (
            <p className={`text-xxs text-amber-400 leading-snug${estimate.amount !== null ? ' mt-1.5' : ''}`}>{estimate.note}</p>
          )}
          {/* 이 요율은 **이 앱의 가정**이다 — 거래소별 표가 저장소에 0줄이라 지어내지
              않았다(조각 ㋿¹⁹⁵ᶠ′³ᵇ¹). % 버튼 수량이 이 가정으로 계산되므로, 실제 요율이
              더 높은 거래소·등급에서 [100%] 매수가 되돌아오는 이유를 여기서 말한다.
              색·크기는 바로 위 % 버튼의 `pctNotice` 와 같은 한 벌이다. */}
          {feeNote && (
            <p className="mt-1.5 text-xxs text-amber-400 leading-snug">{feeNote}</p>
          )}
        </div>

        {/* Submit — 매수(롱)=빨강 / 매도(숏)=파랑 */}
        <button
          onClick={handleSubmit}
          disabled={submitting}
          className={`w-full py-2.5 rounded-lg text-sm font-bold transition-colors disabled:opacity-60 ${
            side === 'buy' ? 'bg-profit hover:bg-profit-700' : 'bg-loss hover:bg-blue-500'
          } text-white`}
        >
          {submitting
            ? '전송 중...'
            : isFutures
              ? (side === 'buy' ? '롱 진입 (매수)' : '숏 진입 (매도)')
              : (side === 'buy' ? '코인 매수' : '코인 매도')}
        </button>

        {/* ★조각 ᵈʳᵛ-ᵒʳᵈʳˢᵇᵒˣ — 이 자리가 《통짜》여서 이중주문을 막는 한 줄이 0픽셀이었다★
            타임아웃·서버 부재 회의 문구는 「다시 누르기 전에 … 확인해주세요(이중 주문이 될 수
            있습니다)」 를 한 줄로 달고 오는데(`backendOrderFailText`), 이 패널은 그걸
            `text-xxs` 한 덭어리로 그렸다 — 바로 위가 다시 눌릴 수 있는 주문 버튼이다.
            주식 패널(`OrderPanel`)은 2026-09-09 부터 그 한 벌을 쏰고 있었다. */}
        {feedback && <OrderResultBox feedback={feedback} />}

        {/* 미체결 주문 — 거래소에 «걸려 있는» 주문 (READ-ONLY).
            버튼을 달지 않는다: 취소·정정은 거래소 앱이고, 접수 문구도 그렇게 말한다. */}
        {openOrders.kind !== 'idle' && (
          <div className="px-2.5 py-2 rounded-lg bg-navy-800 border border-navy-600">
            <div className="flex items-baseline gap-x-2">
              <span className="text-xxs text-slate-400 shrink-0">{COIN_OPEN_ORDERS_TITLE}</span>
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
              <p className="mt-1.5 text-xxs text-slate-500 leading-snug">{COIN_OPEN_ORDERS_EMPTY_TEXT}</p>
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
                <p className="mt-1.5 text-xxs text-slate-500 leading-snug">{COIN_OPEN_ORDERS_READONLY_NOTE}</p>
              </>
            )}
          </div>
        )}

        {/* 코인 시스템 트레이딩 — 전략매매 탭(사전동의 예약매매)으로 유도 */}
        <button
          onClick={() => setOrderTab('strategy')}
          className="w-full py-2 text-white text-xs font-semibold rounded-lg bg-warn hover:bg-amber-400"
        >
          ▶ 코인 시스템 트레이딩 시작
        </button>
        <div className="text-xxs text-slate-500 text-center">
          전략매매 탭에서 종목·진입·매수/매도 전략을 설정하고 사전동의 후 등록합니다.
        </div>
      </div>
      )}
    </div>
  )
}
