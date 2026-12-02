import { useState } from 'react'
import { useAppStore } from '../../store/useAppStore'
import { fetchBalance, orderBuy, orderSell } from '../../api/bridge'
import { notifyTrade } from '../../api/backend'
import { brokerAssetClass } from '../../types'
// ★WO-D1★ 브리지 갈래는 OCX 인스턴스뿐이다 — 판정은 순수 한 벌(`lib/orderRoute`).
import { planManualOrder, SERVER_ROUTE_NO_QUICK_ACTION_TEXT } from '../../lib/orderRoute'
import { sellAllNotice, buyAllNotice } from '../../lib/quickActionNotice'
import { manualOrderFailText } from '../../lib/manualOrderFailText'
import { bridgeMarketOrderAcceptedText } from '../../lib/bridgeOrderAcceptedText'
import {
  bulkSellResultParts, quickActionFullText, quickActionResultParts,
  type BulkSellFailure, type QuickActionResultParts,
} from '../../lib/quickActionResult'
// ★계좌를 먼저 말한다(조각 ᵈʳᵛ-h⁴ᵐ⁶¹ᵒᵃ)★ 두 확인 문구는 한 글자도 안 바뀌고, 그 **앞에**
// 계좌 칸이 붙는다 — 판정은 주문 본진과 같은 한 벌(`lib/orderAccountLine`)이다.
// ★묶인 수량을 누르기 전에 말한다(조각 ᵈʳᵛ-ˢᵉˡˡᵃˡˡˡᵏ)★ 이 버튼은 아래에서 보유
// 수량(`p.quantity`)으로 주문하는데, 주문창 매도 [%] 는 같은 앱에서 이미
// 매매가능수량을 기준으로 쓴다(`lib/stockPctQty.ts:166~173`). 주문 인자는 한 줄도
// 안 바꾸고 **확인창이 그 어긋남을 말하게** 한다.
import {
  quickBuyAllConfirmText, quickSellAllConfirmText, quickSellAllLockedNote,
} from '../../lib/quickActionConfirm'

// 이 빠른실행(동시매입/잔고일괄매도)은 키움 브리지(예수금·시세·잔고)를 전제한 주식 전용 기능이다.
// 코인 인스턴스(crypto/spot/futures)엔 브리지가 없어 항상 '예수금/가격 부족' 오류가 났으므로,
// 코인 인스턴스일 땐 버튼을 비활성화하고 코인 주문창으로 안내한다(가짜 실행 금지).
const COIN_ASSET_CLASSES = new Set(['crypto', 'spot', 'futures'])

export default function QuickActions() {
  const positions = useAppStore((s) => s.positions)
  const positionsLoaded = useAppStore((s) => s.positionsLoaded)
  const selectedStock = useAppStore((s) => s.selectedStock)
  const instances = useAppStore((s) => s.instances)
  const activeInstanceId = useAppStore((s) => s.activeInstanceId)
  // ★주문이 실제로 나가는 계좌는 «브리지가 로그인해 둔 계좌» 다★ `/order/buy` 요청에
  // 계좌번호가 없어서다(`api/bridge.ts`). 확인창에 적을 값 셋은 주문 본진
  // (`OrderPanel.tsx:57~64`)이 쓰는 그 스토어 칸 그대로다.
  const bridgeAccountNo = useAppStore((s) => s.bridgeAccountNo)
  const bridgeServerKind = useAppStore((s) => s.bridgeServerKind)
  // 위 두 값이 «지금» 것인지 «마지막으로 본» 것인지를 가르는 같은 회의 잔고 사정.
  const balanceUnloadedReason = useAppStore((s) => s.balanceUnloadedReason)
  const [buying, setBuying] = useState(false)
  const [selling, setSelling] = useState(false)
  // ★한 문자열이 아니라 두 조각으로 들고 있는다★ 「접수됐는지 모른다」 갈래의
  // 마지막 한 줄(=다시 누르기 전에 확인하라)을 이 상자도 따로 그리기 위해서다.
  // 일괄매도는 종목별 사유를 **이어 붙이므로** 붙인 뒤에는 못 가른다 — 그래서
  // 상태 자체를 갈라진 꼴로 둔다(`lib/quickActionResult.ts`).
  const [msg, setMsg] = useState<QuickActionResultParts | null>(null)
  /** 한 줄짜리 결과를 그대로 담는다 — 못 가르면 종전과 글자 하나 다르지 않다. */
  const say = (text: string) => setMsg(quickActionResultParts(text))

  const activeInstance = instances.find((i) => i.id === activeInstanceId)
  const assetClass = activeInstance?.assetClass
    ?? (activeInstance ? brokerAssetClass(activeInstance.brokerType) : undefined)
  // 코인 인스턴스면 브리지 경로가 성립하지 않음 → 주식 전용 빠른실행 비활성.
  const isCoinInstance = assetClass !== undefined && COIN_ASSET_CLASSES.has(assetClass)
  // ★WO-D1★ 빠른실행의 잔고·시세·주문은 전부 키움 브리지다. 서버 경로 계좌(KIS 등)에서 이 버튼이
  // 브리지로 나가면 5초 타임아웃이거나, 브리지가 «다른 계좌» 에 로그인해 있으면 그 계좌로 나간다.
  // 서버 갈래 잔고 조회는 이 조각의 범위 밖이라 버튼을 닫고 사실을 말한다(§178).
  const orderPlan = planManualOrder(activeInstance, bridgeServerKind)

  // 동시매입 — 현재 선택 종목으로 시장가 매수 (예수금의 5%)
  const handleBuyAll = async () => {
    if (buying) return
    if (orderPlan.route !== 'bridge') { say(SERVER_ROUTE_NO_QUICK_ACTION_TEXT); return }
    // 탭은 모의인데 브리지가 실서버면 전송하지 않는다(정찰 P1-5) — 확인창도 띄우지 않는다.
    if (orderPlan.blockReason) { say(orderPlan.blockReason); return }
    if (!selectedStock?.code) {
      say('종목 선택 필요')
      return
    }
    if (!confirm(quickBuyAllConfirmText(
      { name: selectedStock.name, code: selectedStock.code },
      { account: activeInstance ?? null, bridgeAccountNo, bridgeServerKind, balanceUnloadedReason },
    ))) return
    setBuying(true)
    setMsg(null)
    try {
      const bal = await fetchBalance().catch(() => null)
      const deposit = bal?.deposit || 0
      const price = selectedStock.price || 0
      // 종전에는 셋(브리지 미응답·예수금 0·시세 없음)을 한 문장으로 묶어
      // "예수금 / 가격 정보 부족 — bridge 미연결 가능" 만 냈다. 무엇을 확인해야
      // 하는지 알 수 없다 — 원인별로 할 일을 붙인다(가드가 막는 조건은 그대로).
      const buyNote = buyAllNotice({ bridgeOk: bal?.ok === true, deposit, price })
      if (buyNote) {
        say(buyNote)
        return
      }
      const budget = deposit * 0.05
      const qty = Math.max(1, Math.floor(budget / price))
      const res = await orderBuy({ code: selectedStock.code, qty, order_type: '03', price: 0 })
      if (res.ok) {
        // ★앞 절은 한 글자도 안 바꾼다★ 뒤에 «어느 표에 서는가» 한 절만 붙인다
        //   (조각 ᶜᵖⁿ-b⁶ᵃ⁴ʸ³ᵃ¹ᵃ — 실패 갈래는 이미 길을 알려 주는데 접수된 회만 침묵했다).
        say(bridgeMarketOrderAcceptedText(`매수 주문 전송됨: ${qty}주 시장가`))
        notifyTrade({ side: '매수', stock_code: selectedStock.code, stock_name: selectedStock.name, qty, price })
      } else {
        // 종전 `res.error || '주문 실패'` 는 브리지 원문(`not connected`)을 영어 그대로
        // 찍거나, 키움이 거절했을 땐(`error` 가 비고 `result` 가 음수) 아무 사유도 없이
        // `주문 실패` 만 냈다. 형제 화면(StrategyPanel·OrderPanel)이 이미 쓰는 문구로 통일한다.
        say(manualOrderFailText({ kind: 'buy', result: res }))
      }
    } catch (e) {
      // ★던져진 것을 그대로 찍지 않는다★ `api/bridge.ts` 의 `post()` 는
      // `Error("/order/buy → 500")` 로 던져 **내부 경로**가 그대로 실렸고,
      // 5초 타임아웃(`bridgeFetch`)까지 「오류」로 묶여 **접수됐을 수도 있는 주문**을
      // 실패라고 단정했다 — 다시 누르면 이중 주문이다(§178).
      say(manualOrderFailText({ kind: 'buy', result: null, error: e }))
    } finally {
      setBuying(false)
    }
  }

  // 잔고일괄매도 — 보유종목 전체 시장가 매도
  const handleSellAll = async () => {
    if (selling) return
    if (orderPlan.route !== 'bridge') { say(SERVER_ROUTE_NO_QUICK_ACTION_TEXT); return }
    if (orderPlan.blockReason) { say(orderPlan.blockReason); return }
    if (!confirm(quickSellAllConfirmText(
      { account: activeInstance ?? null, bridgeAccountNo, bridgeServerKind, balanceUnloadedReason },
      // 확인창은 `fetchBalance()` **전**에 뜨므로 1초 폴링이 담아 둔 그 잔고를 본다 —
      // 고객이 잔고 표에서 읽고 있는 바로 그 값이다.
      quickSellAllLockedNote(positions, positionsLoaded),
    ))) return
    setSelling(true)
    setMsg(null)
    try {
      // bridge 의 실제 잔고를 먼저 가져와서 처리
      const bal = await fetchBalance().catch(() => null)
      const list = bal?.positions || positions
      // ★§178★ 종전에는 목록이 비면 무조건 "보유종목 없음" 이었다. 브리지가 꺼져
      // 있어도 `positions` 초기값이 `[]` 라 같은 문장이 떴고, 손절하려던 고객이
      // 계좌가 빈 줄 알고 물러났다. 판다/안 판다는 그대로고 **문장만** 가른다.
      const sellNote = sellAllNotice({
        bridgeOk: bal?.ok === true,
        positionsLoaded,
        count: list?.length ?? 0,
      })
      if (sellNote) {
        say(sellNote)
        return
      }
      let okCount = 0
      const failures: BulkSellFailure[] = []
      for (const p of list) {
        try {
          const r = await orderSell({ code: p.code, qty: p.quantity, order_type: '03', price: 0 })
          if (r.ok) {
            okCount++
            // BalanceItem 은 profitLoss, Position 은 profit 필드를 가짐 — 둘 다 지원
            const pnl = (p as { profit?: number }).profit ?? (p as { profitLoss?: number }).profitLoss ?? 0
            notifyTrade({
              side: '매도', stock_code: p.code, stock_name: p.name,
              qty: p.quantity, price: p.currentPrice,
              profit: pnl, profit_rate: p.profitRate,
            })
          } else {
            // 종전엔 `r.result` 를 날것으로 찍어 `005930: -300` 같은 **키움 내부 코드**가
            // 그대로 보였다. 종목코드는 어느 줄이 실패했는지 알려 주므로 남긴다.
            // ★이름도 함께 넘긴다★ 고객이 잔고 표에서 읽는 것은 「삼성전자」다 —
            // 이 목록에 이미 있는 값이라(위 notifyTrade 가 쓰던 `p.name`) 새로 묻지 않는다.
            failures.push({ code: p.code, name: p.name, text: manualOrderFailText({ kind: 'sell', result: r }) })
          }
        } catch (e) {
          // 여기엔 `/order/sell → 400` 과 5초 타임아웃이 섞여 들어온다. 타임아웃은
          // **실패가 아니라 모름**이라 일괄매도를 다시 누르면 이중 주문이 된다.
          failures.push({ code: p.code, name: p.name, text: manualOrderFailText({ kind: 'sell', result: null, error: e }) })
        }
      }
      setMsg(bulkSellResultParts({ okCount, total: list.length, failures }))
    } finally {
      setSelling(false)
    }
  }

  // 코인 인스턴스 — 주식 전용 브리지 기능이므로 비활성 안내(오류 대신 명확한 설명).
  if (isCoinInstance) {
    return (
      <div className="panel flex items-center gap-2 px-3 py-2 shrink-0">
        <div className="text-xxs text-slate-500 mr-1">빠른 실행</div>
        <button
          disabled
          title="주식 전용 기능 — 코인은 우측 주문창에서 매수/매도하세요"
          className="px-4 py-1.5 bg-navy-800 border border-navy-600 text-slate-500 text-xs font-semibold rounded-lg cursor-not-allowed"
        >동시매입</button>
        <button
          disabled
          title="주식 전용 기능 — 코인은 우측 주문창에서 잔고를 매도하세요"
          className="px-4 py-1.5 bg-navy-800 border border-navy-600 text-slate-500 text-xs font-semibold rounded-lg cursor-not-allowed"
        >잔고일괄매도</button>
        <span className="text-xxs text-slate-500 ml-1">
          주식 전용 — 코인은 우측 주문창을 이용하세요
        </span>
      </div>
    )
  }

  // 서버 경로 계좌 — 브리지 전제 기능이라 비활성 + 이유(오류 대신 명확한 설명).
  if (orderPlan.route === 'server') {
    return (
      <div className="panel flex items-center gap-2 px-3 py-2 shrink-0">
        <div className="text-xxs text-slate-500 mr-1">빠른 실행</div>
        <button
          disabled
          title={SERVER_ROUTE_NO_QUICK_ACTION_TEXT}
          className="px-4 py-1.5 bg-navy-800 border border-navy-600 text-slate-500 text-xs font-semibold rounded-lg cursor-not-allowed"
        >동시매입</button>
        <button
          disabled
          title={SERVER_ROUTE_NO_QUICK_ACTION_TEXT}
          className="px-4 py-1.5 bg-navy-800 border border-navy-600 text-slate-500 text-xs font-semibold rounded-lg cursor-not-allowed"
        >잔고일괄매도</button>
        <span className="text-xxs text-slate-500 ml-1">{SERVER_ROUTE_NO_QUICK_ACTION_TEXT}</span>
      </div>
    )
  }

  return (
    <div className="panel flex items-center gap-2 px-3 py-2 shrink-0">
      <div className="text-xxs text-slate-500 mr-1">빠른 실행</div>
      <button
        onClick={handleBuyAll}
        disabled={buying}
        className="px-4 py-1.5 bg-alpha-500 hover:bg-alpha-600 disabled:opacity-60 text-white text-xs font-semibold rounded-lg transition-colors flex items-center gap-1.5"
      >
        {buying ? <span className="animate-spin">⟳</span> : null}
        동시매입
      </button>
      <button
        onClick={handleSellAll}
        disabled={selling}
        className="px-4 py-1.5 bg-loss/20 hover:bg-loss/30 disabled:opacity-60 border border-loss/30 text-loss text-xs font-semibold rounded-lg transition-colors flex items-center gap-1.5"
      >
        {selling ? <span className="animate-spin">⟳</span> : null}
        잔고일괄매도
      </button>
      {msg && (
        // ★잘라서 덮지 않는다★ 종전에는 `truncate max-w-xs`(=320px) 라 한 줄을 넘는
        // 문장이 `…` 로 끊겼다. text-xxs(=12px) 한글 12px/자 → **26자**가 한계인데,
        // 이 자리에 나오는 문장은 그보다 길다:
        //   · 미연결 안내 — 뒤쪽 "보유 종목이 없다는 뜻이 아닙니다" 가 통째로 잘렸다.
        //     그 절이 이 안내의 전부인데 마우스를 올려야만(title) 보였다.
        //   · 일괄매도 결과 — "매도 0/3 완료 — 실패: 005930: …" 의 **실패 사유**가
        //     잘려, 어느 종목이 왜 안 팔렸는지 읽을 수 없었다.
        // 폭은 그대로 두고 줄만 나눈다(패널 폭 0px 변경, 긴 문장일 때만 두 줄).
        <span className="text-xxs text-slate-400 ml-2 max-w-xs leading-snug" title={quickActionFullText(msg)}>
          {msg.body}
          {/* ★못 가른 회에는 아무것도 안 그린다(§178)★ 브리지가 분명히 거절한 회
              (`키움이 주문을 거절했습니다` 등)에까지 「확인해 보라」를 씌우면
              없는 불확실을 지어내는 것이다. 그릴 때의 모양은 주문 본진의 결과
              상자(`OrderPanel.tsx:542`)와 같다 — 같은 말은 같게 보여야 한다. */}
          {msg.warning && (
            <span role="alert" className="mt-1 flex items-start gap-1 rounded border border-warn/60 bg-warn/15 px-1.5 py-0.5 font-bold text-warn">
              <span aria-hidden="true">⚠️</span>
              <span>{msg.warning}</span>
            </span>
          )}
        </span>
      )}
    </div>
  )
}
