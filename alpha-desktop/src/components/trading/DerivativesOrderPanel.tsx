// 국내 선물옵션 주문 패널 (2026-07 신규 · KIS)
//
// ⚠️⚠️ 실주문 미검증 스캐폴딩 ⚠️⚠️
//   백엔드 KIS 선물옵션 어댑터가 _LIVE_ORDER_ENABLED=False 로 실제 주문 POST 를
//   차단한다. 실키(회장님 선물옵션 계좌)+장중 검증 전까지 이 패널의 '주문' 은
//   접수되지 않으며, 그 사실을 UI 에 정직하게 안내한다(가짜 체결/시세 금지 · §178).
//
// 주식과 다른 위험(코드/화면 경고):
//   · 증거금·승수(1계약 명목가치 큼) · 만기(월물 소멸) · 양방향(매도=신규 숏 진입 가능)
//   · 콜/풋(option_type)·행사가(strike)로 손익 구조가 완전히 달라짐
//
// 브랜드 크림슨(alpha 토큰) 사용, 매수적(빨강)/매도청(파랑) 유지.

import { useState, useEffect, useRef } from 'react'
import { useAppStore } from '../../store/useAppStore'
import { useLayoutStore } from '../../store/useLayoutStore'
import { derivativesRunStateView } from '../../lib/derivativesRunState'
import { nextOrderPrice, EMPTY_PRICE_SEED } from '../../lib/orderPriceSeed'
import { brokerAssetClass } from '../../types'
import { toastInfo, toastError, toastSuccess } from '../Toast'
import { placeInstanceOrder, getAuthToken, fetchMarketSession, type MarketSessionResponse } from '../../api/backend'
import OrderResultBox from './OrderResultBox'
import { orderPanelClosedNotice } from '../../lib/orderPanelClosed'
import { setVisibleInterval } from '../../lib/visibleInterval'
import {
  backendOrderFailText,
  backendOrderRejectText,
  isOrderNotSentMessage,
  orderNotSentText,
} from '../../lib/backendOrderFailText'
import { withOrderAccount } from '../../lib/orderAccountLine'
import { orderAcceptedText } from '../../lib/orderAcceptedText'
import { orderNotConnectedText } from '../../lib/orderNotConnectedText'
import {
  manualOrderLiveOrderBlockedNotice,
  runningLiveOrderBlockedShort,
  LIVE_ORDER_BLOCKED_MARK,
} from '../../lib/liveOrderBlockedNotice'
import {
  derivativesOrderTarget,
  derivativesConfirmText,
  derivativesContractPick,
} from '../../lib/derivativesOrderTarget'

type DerivKind = 'futures' | 'call' | 'put'

export default function DerivativesOrderPanel() {
  // ★선택자로 읽는다 — 통째로 읽으면 호가 한 틱마다 이 칸이 통째로 다시 그려진다★
  //   (2026-09-05 조각 ㋿¹⁹⁵ᶠ′³ᶜ¹⁗⁶‴ˣ¹⁗⁗⁗‴) `useAppStore()` 는 선택자가 없어 스토어의
  //   **아무 값이나** 바뀌면 깨어난다. 실시간 호가는 `setOrderBook`(`useBackendWS.ts:228` ·
  //   `useBridgeWS.ts:125`)으로 매 푸시마다 들어오는데 이 컴포넌트는 `orderBook` 을 한 번도
  //   안 읽는다 — 그 깨움은 전부 헛것이었다. 실측: 호가 100 틱에 통째 읽기 **100 회** →
  //   선택자 **0 회**.
  //   ★시세 틱의 깨움은 그대로다★ `selectedStock` 은 이 컴포넌트가 실제로 쓰는 값이라
  //   선택자로도 100 틱에 100 회다 — 줄었다고 말하지 않는다(§178).
  const selectedStock    = useAppStore((s) => s.selectedStock)
  const instances        = useAppStore((s) => s.instances)
  const activeInstanceId = useAppStore((s) => s.activeInstanceId)
  const instancesLoaded  = useAppStore((s) => s.instancesLoaded)
  const setMainTab = useLayoutStore((st) => st.setMainTab)
  const [kind, setKind] = useState<DerivKind>('futures')     // 선물 / 콜 / 풋
  const [orderType, setOrderType] = useState<'limit' | 'market'>('limit')
  const [side, setSide] = useState<'buy' | 'sell'>('buy')
  const [strike, setStrike] = useState('')                    // 행사가(옵션 전용)
  const [expiry, setExpiry] = useState('')                    // 만기 (YYYYMM)
  const [price, setPrice] = useState('')
  const [qty, setQty] = useState('')                          // 계약 수
  const [submitting, setSubmitting] = useState(false)
  const [feedback, setFeedback] = useState<{ kind: 'ok' | 'err'; msg: string } | null>(null)
  // ★가격 칸은 종목을 따라간다★ `useState` 초기값은 마운트 때 한 번뿐이라, 종목을
  // 바꿔도 이전 종목(다른 시장일 수도 있다)의 가격이 지정가 칸에 남아 있었다.
  // 판정은 `lib/orderPriceSeed` 한 벌에 두고 세 주문 패널이 같은 잣대를 쓴다.
  const priceSeed = useRef(EMPTY_PRICE_SEED)
  useEffect(() => {
    const r = nextOrderPrice(priceSeed.current, { code: selectedStock?.code, price: selectedStock?.price })
    priceSeed.current = r.memo
    if (r.next !== null) setPrice(r.next)
  }, [selectedStock?.code, selectedStock?.price])


  const activeInstance = instances.find((i) => i.id === activeInstanceId)
  const backendId = activeInstance?.backendId

  // 아래 시스템 트레이딩 줄은 **이 패널이 보고 있는 인스턴스 하나**의 실제 status 로 말한다.
  // 새 조회를 붙이지 않는다 — 스토어가 이미 들고 있는 것만 본다(화면㉒ `RunningStatus` 와 같은 방식).
  const runView = derivativesRunStateView({ instance: activeInstance, loaded: instancesLoaded })

  // 주문 대상 + 주문에 실리지 않는 칸 — 패널이 이미 쥔 값만 본다(새 요청 0건).
  const target = derivativesOrderTarget({
    kind, code: selectedStock?.code, name: selectedStock?.name, strike, expiry,
  })
  // 그 대상이 애초에 «계약» 일 수 있는지 — 이 앱에는 계약을 고르는 검색이 없다(조각 ᵝ′).
  const contract = derivativesContractPick(target.targetCode)

  // 자산군 — 인스턴스 명시 자산군 우선(kr_futures/kr_options), 없으면 brokerType 추정
  const assetClass = activeInstance?.assetClass
    ?? (activeInstance ? brokerAssetClass(activeInstance.brokerType) : undefined)
  const isOption = kind === 'call' || kind === 'put'

  // ── 「주문이 전송되지 않는다」 는 사실 ─────────────────────────────────────
  // ★계좌를 아직 못 읽은 회에도 이 패널은 선물옵션 전용이다★ `OrderPanelRouter:42`
  // 가 `kr_futures`·`kr_options` 일 때만 이 패널을 그린다 — 이 패널이 서 있다는
  // 것 자체가 그 자산군이라는 뜻이라, 자산군이 아직 안 풀린 회에도 선물옵션으로
  // 말한다(없는 사실을 지어내는 것이 아니다).
  // ★판정·문구는 한 벌이다★ 계좌 목록·전략마켓·등록 폼과 같은 파일을 쓴다 —
  // 백엔드에서 `_LIVE_ORDER_ENABLED` 가 열리면 이 자리도 같이 조용해진다.
  const liveBlocked = manualOrderLiveOrderBlockedNotice(assetClass ?? 'kr_futures')
  const runningCaveat = runningLiveOrderBlockedShort(assetClass ?? 'kr_futures')

  // ── 장 상태 — 누르기 전에 말한다(조각 ᵒᵐᶜ-c′) ───────────────────────────────
  // ★파생은 주식과 시간표가 다르다★ KRX 파생 정규장은 09:00~**15:45** 다. 그래서
  // 여기서 `kr_stock` 을 물으면 **실제로 열려 있는 15:30~15:45 에 「장 마감」이라고**
  // 적게 된다 — 상태바가 바로 그 사고를 냈던 자리다(`47e4a1d38`).
  // ★묻는 이름은 «지금 고르고 있는 계약» 이 정한다★ 인스턴스 자산군이 아니다 —
  // 이 패널은 한 화면에서 선물/콜/풋을 갈아 끼우고, 시간표를 가르는 것은 그 쪽이다
  // (지금 두 시간표가 같은 값이라도 인스턴스 자산군이 비어 있을 때 `kr_stock` 으로
  //  조용히 떨어지는 길을 만들지 않는다 — 그 길이 위의 15분을 틀리게 만든다).
  // ★진실원본은 백엔드 하나다★ 여기서 요일·시각으로 다시 계산하지 않는다.
  // 못 받으면 `null` 이고 그때는 아무 말도 하지 않는다(§178).
  const sessionMarket = isOption ? 'kr_options' : 'kr_futures'
  const [marketSession, setMarketSession] = useState<MarketSessionResponse | null>(null)
  useEffect(() => {
    let cancelled = false
    // 종류를 갈아탄 순간 낡은 시장의 판정을 남기지 않는다.
    setMarketSession(null)
    const load = async () => {
      const data = await fetchMarketSession(sessionMarket)
      if (!cancelled) setMarketSession(data)
    }
    load()
    // 1분이면 09:00 개장·15:45 마감 경계를 놓치지 않는다(계산만 하는 가벼운 응답이다).
    // 저사양 PC 대응 — 창이 가려진 동안에는 멈춘다.
    const stop = setVisibleInterval(load, 60_000)
    return () => { cancelled = true; stop() }
  }, [sessionMarket])
  // 장이 열려 있거나 세션을 못 받았으면 `null` — 종전 화면 그대로다.
  const closedNotice = orderPanelClosedNotice(marketSession)

  // 방향 라벨 — 선물옵션은 '매도'로 신규 숏 진입이 가능(주식과 다른 위험)
  const buyLabel = '매수 · 진입'
  const sellLabel = isOption ? '매도 · 진입(숏, 무한손실 위험)' : '매도 · 숏 진입'
  const sideLabel = side === 'buy' ? buyLabel : sellLabel
  // ★실패 문구에 쓰는 라벨★ 화면 라벨을 그대로 쓰되, 옵션 매도의 위험 경고 괄호
  // (「무한손실 위험」)는 토스트 한 줄에서 사유를 밀어내므로 뺀다 — 경고 자체는
  // 상단 배너와 버튼에 그대로 남아 있다.
  const msgLabel = side === 'buy' ? buyLabel : isOption ? '매도 · 진입(숏)' : sellLabel

  const handleSubmit = async () => {
    if (!selectedStock?.code) {
      setFeedback({ kind: 'err', msg: '종목이 선택되지 않았습니다.' }); return
    }
    const q = parseFloat(qty)
    if (!q || q <= 0) {
      setFeedback({ kind: 'err', msg: '계약 수를 입력해주세요.' }); return
    }
    if (isOption && (!strike || parseFloat(strike) <= 0)) {
      setFeedback({ kind: 'err', msg: '옵션은 행사가가 필요합니다.' }); return
    }
    const p = orderType === 'limit' ? parseFloat(price) || 0 : 0
    if (orderType === 'limit' && p <= 0) {
      setFeedback({ kind: 'err', msg: '지정가는 가격이 필요합니다.' }); return
    }
    // ★확인창이 「행사가·만기가 주문을 정한다」고 읽히던 자리★ 값은 한 개도 안 바꾸고
    // (첫 줄은 종전 그대로), **실제로 전송되는 것**과 **실리지 않는 칸**을 함께 말한다.
    // 판정·문장은 `lib/derivativesOrderTarget` 한 벌에 있고 테스트가 못박는다.
    // ★어느 계좌를 겨누고 있는지 한 마디도 안 했던 자리(조각 ᵈʳᵛ-h⁴ᵐ⁶¹ᵒᵃ¹, 2026-09-25)★
    // 종전 문장은 **한 글자도 바꾸지 않고**, 그 앞에 계좌 칸을 옆 두 패널과 **같은 한 벌**로
    // 붙인다(`OrderPanel.tsx:271`·`CoinOrderPanel.tsx:420` 과 같은 함수·같은 갈래).
    // 갈래는 `'backend'` 다 — 파생 주문은 `placeInstanceOrder` 로만 나가고 브리지가 0곳이다.
    // ★`orderBlocked` 를 넘기는 까닭★ 이 자산군은 모의든 실전이든 주문이 전송되지 않아
    // 「실제 자금으로 주문이 나갑니다」·「실제 자금은 나가지 않습니다」가 둘 다 틀린다.
    // 판정은 새로 만들지 않고 이 패널이 배너에 이미 쓰는 `liveBlocked` 한 벌을 그대로 본다.
    if (!confirm(withOrderAccount(
      derivativesConfirmText({
        kind, code: selectedStock.code, name: selectedStock.name,
        strike, expiry, side, sideLabel, qty: q, orderType, price: p,
      }),
      { route: 'backend', account: activeInstance ?? null, orderBlocked: liveBlocked !== null },
    ))) return
    setSubmitting(true)
    setFeedback(null)
    try {
      if (backendId && getAuthToken()) {
        // 백엔드로 전송 — 단, 어댑터가 실주문을 차단(미검증)하므로 ok=false 로
        // '실키 연동 필요' 메시지가 돌아온다(가짜 성공 금지).
        const resp = await placeInstanceOrder(backendId, {
          side,
          symbol: selectedStock.code,
          quantity: q,
          price: orderType === 'limit' ? p : undefined,
          order_type: orderType,
        })
        if (resp.ok) {
          // ★조각 ⓐ-3ᵖ³⁸ᵈ³ˣ¹ᶜ⁵ᵈ★ 위 두 패널과 같은 한 벌로 말한다 — 빈 주문번호를
          // `-` 로 덮지 않고, 서버가 접수와 함께 준 말을 버리지 않는다.
          const accepted = orderAcceptedText({
            kind: side,
            label: msgLabel,
            head: `${sideLabel} 주문 접수`,
            message: resp.message,
            orderId: resp.order_id,
            // 파생 주문도 `placeInstanceOrder` 갈래라 브리지 「미체결」 표에 안 뜬다
            // (조각 ᵒᵐᶜ-b¹ᵇ). 모의계좌면 되돌릴 곳을 말하지 않는다.
            isMock: activeInstance?.isMock ?? null,
          })
          setFeedback({ kind: accepted.kind, msg: accepted.msg })
          if (accepted.sent) toastSuccess(`${sideLabel} 주문 접수`)
          else toastError(accepted.msg)
        } else {
          // 미검증 스캐폴딩 — 백엔드는 **거절이 아니라 미전송**을 200 + ok:false 로 준다.
          // 원문에는 내부 플래그 이름이 들어 있어 그대로 보여 주지 않는다.
          const msg = isOrderNotSentMessage(resp.message)
            ? orderNotSentText({ kind: side, label: msgLabel })
            // ★조각 ᶜᵖⁿ-b⁶ᵃ⁴ʸ²ᵈ³★ 파생도 브리지 장부에 안 들어간다 — 어디서 확인하는지까지 말한다.
            : backendOrderRejectText({ kind: side, label: msgLabel, message: resp.message, isMock: activeInstance?.isMock ?? null })
          setFeedback({ kind: 'err', msg })
          toastInfo(msg)
        }
      } else {
        // 로그인이 없는 것과 계좌가 안 붙은 것은 **고객이 할 일이 다르다** — 갈라서 말한다.
        const notConnected = orderNotConnectedText({
          loggedIn: !!getAuthToken(),
          hasAccount: !!backendId,
          asset: '선물옵션',
        })
        setFeedback({ kind: 'err', msg: notConnected.feedback })
        toastInfo(notConnected.toast)
      }
    } catch (e) {
      // 날것의 `"<경로> → <상태코드>: <JSON>"` 을 고객에게 보여 주지 않는다.
      const msg = backendOrderFailText({ kind: side, error: e, label: msgLabel, isMock: activeInstance?.isMock ?? null })
      setFeedback({ kind: 'err', msg })
      toastError(msg)
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <div className="panel h-full flex flex-col">
      <div className="panel-header shrink-0">
        <div className="flex gap-1 items-center">
          <span className="text-alpha-400 text-xs font-bold">📊 선물옵션 주문 (KIS)</span>
          <span className="text-xxs text-slate-500 ml-2">국내 · KOSPI200 등</span>
        </div>
      </div>

      <div className="flex-1 overflow-auto p-3 space-y-3">
        {/* ⚠️ 리스크·미검증 경고 배너 — 항상 최상단 노출(정직 원칙) */}
        <div className="text-xxs px-2 py-2 rounded-md bg-alpha-900/40 border border-alpha-500/40 text-alpha-200 leading-relaxed">
          ⚠️ <b>선물옵션은 증거금·승수·만기·양방향</b> 거래입니다. 1계약 명목가치가 크고,
          매도(숏)·옵션매도는 손실이 증폭될 수 있습니다.
          {liveBlocked && (
            <>
              <br />
              {liveBlocked.mark} {liveBlocked.text}
            </>
          )}
        </div>

        {/* ★조각 ᵒᵐᶜ-c′ — 장 마감을 «누르기 전에» 말한다★
            종전에는 종류·행사가·만기·수량·가격을 다 채우고 [주문] 을 누른 **뒤에야**
            거절 사유로 알게 됐다. 주문을 막지는 않는다(문구만 낸다).
            위 빨간 배너(실주문 미검증)를 대신하지 않는다 — 다른 사실이라 둘 다 선다. */}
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

        {/* 종류: 선물 / 콜 / 풋 */}
        <div>
          <label className="text-xxs text-slate-500 mb-1 block">종류</label>
          <div className="grid grid-cols-3 gap-1 bg-navy-800 rounded-lg p-1">
            {([['futures', '선물'], ['call', '콜'], ['put', '풋']] as const).map(([k, lbl]) => (
              <button
                key={k}
                onClick={() => setKind(k)}
                className={`py-1.5 rounded-md text-xs font-semibold ${
                  kind === k ? 'bg-alpha-600 text-white' : 'text-slate-400'
                }`}
              >{lbl}</button>
            ))}
          </div>
        </div>

        {/* Buy/Sell — 매수적(빨강)/매도청(파랑). 선물옵션은 매도=신규 숏 진입 가능 */}
        <div className="grid grid-cols-2 gap-1 bg-navy-800 rounded-lg p-1">
          <button
            onClick={() => setSide('buy')}
            className={`py-1.5 rounded-md text-xs font-semibold ${side === 'buy' ? 'bg-profit text-white' : 'text-slate-400'}`}
          >{buyLabel}</button>
          <button
            onClick={() => setSide('sell')}
            className={`py-1.5 rounded-md text-xs font-semibold ${side === 'sell' ? 'bg-loss text-white' : 'text-slate-400'}`}
          >매도 · 진입/청산</button>
        </div>

        {/* 옵션 전용: 행사가(strike) — 콜/풋 손익 구조 결정 */}
        {isOption && (
          <div>
            <label className="text-xxs text-slate-500 mb-1 block">행사가 (strike)</label>
            <input
              type="number"
              step="any"
              value={strike}
              onChange={(e) => setStrike(e.target.value)}
              placeholder="예: 332.5"
              className="w-full bg-navy-800 border border-navy-600 rounded-lg px-3 py-2 text-xs font-mono text-slate-100 focus:outline-none focus:border-alpha-500"
            />
          </div>
        )}

        {/* 만기(expiry) — 월물(YYYYMM). 만기 후 종목 소멸 */}
        <div>
          <label className="text-xxs text-slate-500 mb-1 block">만기 (YYYYMM · 만기 후 소멸)</label>
          <input
            type="text"
            inputMode="numeric"
            value={expiry}
            onChange={(e) => setExpiry(e.target.value)}
            placeholder="예: 202609"
            className="w-full bg-navy-800 border border-navy-600 rounded-lg px-3 py-2 text-xs font-mono text-slate-100 focus:outline-none focus:border-alpha-500"
          />
        </div>

        {/* 지정/시장 */}
        <div className="flex gap-2">
          {(['limit', 'market'] as const).map((t) => (
            <button
              key={t}
              onClick={() => setOrderType(t)}
              className={`flex-1 py-1 rounded text-xxs border ${orderType === t ? 'bg-alpha-500/20 border-alpha-500 text-alpha-300' : 'bg-navy-800 border-navy-600 text-slate-400'}`}
            >{t === 'limit' ? '지정가' : '시장가'}</button>
          ))}
        </div>

        {/* 가격 (지정가) — 선물옵션 가격은 pt 단위(승수 별도) */}
        {orderType === 'limit' && (
          <div>
            <label className="text-xxs text-slate-500 mb-1 block">가격 (pt · 승수 별도)</label>
            <input
              type="number"
              step="any"
              value={price}
              onChange={(e) => setPrice(e.target.value)}
              placeholder="0.00"
              className="w-full bg-navy-800 border border-navy-600 rounded-lg px-3 py-2 text-xs font-mono text-slate-100 focus:outline-none focus:border-alpha-500"
            />
          </div>
        )}

        {/* 수량(계약 수) */}
        <div>
          <label className="text-xxs text-slate-500 mb-1 block">수량 (계약 수)</label>
          <input
            type="number"
            step="1"
            min="1"
            value={qty}
            onChange={(e) => setQty(e.target.value)}
            placeholder="1"
            className="w-full bg-navy-800 border border-navy-600 rounded-lg px-3 py-2 text-xs font-mono text-slate-100 focus:outline-none focus:border-alpha-500"
          />
          <div className="text-xxs text-slate-600 mt-1">
            ⚠️ 1계약 = 승수 × 가격의 명목가치. 증거금·손익이 증폭됩니다.
          </div>
        </div>

        {/* ★이 주문이 무엇을 대상으로 나가는지★ 위 세 칸(종류·행사가·만기)은 화면이
            요구하고 확인창이 되읽어 주지만 주문 바디에는 0회 등장한다 — 선물옵션 계약은
            종목코드 하나로 정해진다(백엔드 `_build_order_payload` 의 `SHTN_PDNO`).
            채운 칸이 없으면 아래 두 번째 줄은 아예 렌더하지 않는다(§178 · 조각 ㋿¹⁹⁵ᶠ′³ᶜ¹″ᵃ′²ᵝ). */}
        <div className="text-xxs rounded-md border border-navy-600 bg-navy-800/60 px-2 py-2 leading-relaxed">
          <div className={target.targetCode ? 'text-slate-300' : 'text-slate-400'}>{target.targetNote}</div>
          {target.droppedNote && (
            <div className="mt-1 text-alpha-300">{target.droppedNote}</div>
          )}
          {/* ★그 코드가 계약을 가리킬 수 있는가★ 위 줄은 「고른 종목에서 코드를 받는다」
              까지만 말해 고른 것이 계약인 것처럼 읽힌다. 이 앱의 종목 검색은
              `kr_stock`·`us_stock` 둘뿐이라 계약을 한 건도 내주지 않는다 —
              그 사실을 늘 적고, 6자리 주식코드로 확실한 회에는 노랑으로 세게 말한다. */}
          <div className={`mt-1 ${contract.state === 'stock_code' ? 'text-amber-300' : 'text-slate-400'}`}>
            {contract.note}
          </div>
        </div>

        {/* Submit — 매수적(빨강)/매도청(파랑) */}
        <button
          onClick={handleSubmit}
          disabled={submitting}
          className={`w-full py-2.5 rounded-lg text-sm font-bold transition-colors disabled:opacity-60 ${
            side === 'buy' ? 'bg-profit hover:bg-profit-700' : 'bg-loss hover:bg-blue-500'
          } text-white`}
        >
          {submitting ? '전송 중...' : (side === 'buy' ? '선물옵션 매수(진입)' : '선물옵션 매도(진입/청산)')}
        </button>

        {/* ★조각 ᵈʳᵛ-ᵒʳᵈʳˢᵇᵒˣ — 세 번째 주문 패널도 같은 상자를 쏘다★
            이 패널은 `backendOrderFailText`·`backendOrderRejectText` 를 삼 형제들과
            같이 쏰다 — 그 한 벌은 「결구통에서 ⚠️ 한 줄로 갈라 그린다」 를
            전제로 씩혔는데(그 파일 머리말) 이 자리만 통짜여서 그 전제가 거짓이었다.
            ★이 화면의 주문은 여전히 `_LIVE_ORDER_ENABLED=False` 로 막혔 있다★ —
            그래서 여기에서는 《이중주문 위험》 을 말하지 않는다(지어내지 않았다 · §178).
            달라지는 것은 《네트워크가 끈긴 회의 확인 안내가 보이는가》 하나다. */}
        {feedback && <OrderResultBox feedback={feedback} />}

        {/* ★2026-08-28 — 여기는 계좌를 한 번도 안 보던 자리였다★ 예전에는 로컬 불리언
            `isRunning` 하나로 「▶ 시작 / ⏹ 중지」를 그리고 클릭이 그 값만 뒤집었다.
            눌러도 전략은 하나도 시작·중지되지 않았고, 아래 안내 블록도 그 가짜 값으로
            켜졌다(§178). 판정은 `lib/derivativesRunState.ts` 로 옮겼고, 진짜 시작/중지는
            통합 대시보드의 계좌별 버튼이라 이 줄은 그리로 보낸다. */}
        <div
          className={`rounded-lg border px-3 py-2 ${
            runView.active
              ? 'border-profit/30 bg-profit/10'
              : 'border-navy-600 bg-navy-800/60'
          }`}
          title={runView.title}
        >
          <div className="flex items-center gap-2">
            <div className={`w-2 h-2 rounded-full shrink-0 ${runView.active ? 'bg-profit animate-pulse' : 'bg-slate-600'}`} />
            <div className={`text-xs font-semibold ${runView.active ? 'text-profit' : 'text-slate-300'}`}>
              {runView.label}
            </div>
          </div>
          <div className="text-xxs text-slate-400 mt-1">{runView.note}</div>
          {runView.actionText && (
            <button
              onClick={() => setMainTab('dashboard')}
              className="mt-2 w-full py-1.5 text-xs font-semibold rounded-md
                bg-navy-800 border border-navy-600 text-slate-300 hover:bg-navy-700 hover:text-white"
            >
              {runView.actionText}
            </button>
          )}
        </div>

        {runView.showLiveCaveat && runningCaveat && (
          <div className="text-xxs text-alpha-300 text-center bg-alpha-900/40 border border-alpha-500/30 rounded py-1">
            🟡 선물옵션 시스템 트레이딩 — {LIVE_ORDER_BLOCKED_MARK} {runningCaveat}
          </div>
        )}
      </div>
    </div>
  )
}
