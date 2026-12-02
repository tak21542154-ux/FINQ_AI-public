/**
 * PaperTradingPanel — 내장 모의투자 주문판.
 *
 * 증권사 모의투자 계좌 신청·OCX 로그인·API 키 없이 프로그램 안에서 매매한다.
 * 시세·호가는 실제 시장 데이터를 쓰고, 주문만 밖으로 나가지 않는다.
 *
 * ★기존 OrderPanel(키움 브리지·해외주식)을 대체하지 않는다.★ 레이아웃 설정의
 *   '모의투자 모드' 를 켰을 때만 주문 열에 이 패널이 뜨고, 끄면 원래대로 돌아온다.
 *
 * ★§178 — 이 화면이 지키는 선★
 *   · 백엔드가 체결하지 못하면(`no_market_data`·`pending`) **그 사유를 그대로**
 *     보여준다. 성공한 것처럼 꾸미지 않는다.
 *   · 체결 근거를 표기한다 — 실호가를 소진했는지(order_book), 호가가 없어
 *     현재가로 체결했는지(last_price), 지연 시세인지.
 *   · 현재가를 못 가져온 보유 종목은 손익을 **비워서** 보여준다. 평균단가를
 *     현재가처럼 써서 "손익 0" 으로 보이게 하지 않는다.
 */
import { useCallback, useEffect, useRef, useState } from 'react'
import MarketSessionNotice from './MarketSessionNotice'
import PaperCandleChart from './PaperCandleChart'
import PaperEquityChart from './PaperEquityChart'

import {
  cancelPaperOrder,
  fetchPaperPerformance,
  fetchPaperPortfolio,
  fetchPaperQuote,
  fetchPaperTrades,
  placePaperOrder,
  resetPaperAccount,
  type PaperMarket,
  type PaperOrderResult,
  type PaperPendingOrder,
  type PaperPerformance,
  type PaperPortfolio,
  type PaperQuote,
  type PaperTrade,
  PAPER_MARKETS,
  paperMoney,
  scheduledPriceText,
} from '../../api/backend'
import { apiErrorText } from '../../lib/apiErrorText'
import { PAPER_RELOAD_ACTION_LABEL, paperAccountFailLines } from '../../lib/paperAccountLoadNote'
import { paperQuoteFailReason } from '../../lib/paperQuoteFailText'
import { liquidationRisk } from '../../lib/liquidationRisk'
import { paperAvgTradeRows } from '../../lib/paperAvgTradeRows'
import { paperFollowCode } from '../../lib/paperFollowCode'
import { paperMarketFromInstance } from '../../lib/paperMarketFromInstance'
import { activeAssetClassOf } from '../../types'
import { paperMainBookPick, paperPriceInputStep, paperPriceInputValue } from '../../lib/paperPriceInput'
import { paperTickHint, paperOffTickWarning, paperPendingTickNote } from '../../lib/paperLimitTick'
import { useAppStore } from '../../store/useAppStore'
import { fillBasisMarks, fillBasisTitle, fillBasisFootnotes } from '../../lib/paperFillBasis'
import { paperQtyInput } from '../../lib/paperQtyInput'
import PaperStrategyForm from './PaperStrategyForm'

// 금액 표기는 paperMoney(값, 자산군) 를 쓴다. 예전에는 무조건 '원' 을 붙이는
// 헬퍼였는데, 달러 계좌(해외주식·글로벌 현물/선물)에서는 화면이 거짓말을 했다.

// 수량 표기. ★단위와 소수 자릿수를 자산군에서 가져온다★ '주' 를 하드코딩하고
// 있어서 코인·글로벌 계좌의 체결이 '0.03주' 로 나왔고, 게다가 toLocaleString
// 기본값은 소수 3자리에서 잘라 0.0001 BTC 를 **'0주'** 로 찍었다 — 고객이 방금
// 낸 주문이 화면에서는 아무 일도 없던 것처럼 보였다.
// ★수량이 나오는 자리는 전부 이걸 거친다★ 체결결과·미체결 예약·강제청산 때
// 함께 취소된 예약·보유 종목·체결 내역 다섯 곳이다. 2026-08-27 까지 체결결과
// 한 곳만 고쳐져 있었고 나머지 네 곳은 '주' 를 그대로 붙이고 있었다.
// 모바일 `app/paper-account.tsx` 의 같은 이름 사본과 한 몸이다 —
// `scripts/check_qty_text_parity.py` 가 두 벌이 갈라지지 않는지 본다.
const fillQtyText = (q: number, integerQty: boolean) =>
  integerQty
    ? `${q.toLocaleString()}주`
    : `${q.toLocaleString(undefined, { maximumFractionDigits: 8 })}개`

const pct = (n: number | null | undefined) =>
  n === null || n === undefined ? '—' : `${n > 0 ? '+' : ''}${n.toFixed(2)}%`

const pnlColor = (n: number | null | undefined) =>
  n === null || n === undefined ? 'text-slate-400' : n > 0 ? 'text-profit' : n < 0 ? 'text-loss' : 'text-slate-300'

/** 체결 근거를 사람이 읽는 문구로. 감추지 않는다. */
function fillModelLabel(r: PaperOrderResult): string {
  const base =
    r.fill_model === 'order_book'
      ? '실시간 호가 기준 체결'
      : r.fill_model === 'last_price'
        ? '현재가 기준 체결 (호가 미연동)'
        : ''
  return r.delayed ? `${base} · 지연 시세` : base
}

export default function PaperTradingPanel() {
  const selectedStock = useAppStore((s) => s.selectedStock)
  /** 좌측 호가창(`OrderBook.tsx:93` `pickPrice`)이 올려 두는 값. 아래 효과에서 주문가로 받는다. */
  const strategyEntryPrice = useAppStore((s) => s.strategyEntryPrice)
  // ★실전과 같은 길로 자산군을 읽는다(2026-11-02 토니 지시)★ `OrderPanelRouter.tsx`
  //   가 실전 주문창을 고를 때 보는 그 값(인스턴스 탭) 그대로다 — 모의투자만
  //   따로 보는 자리를 두지 않는다.
  const instances = useAppStore((s) => s.instances)
  const activeInstanceId = useAppStore((s) => s.activeInstanceId)
  const activeInstance = instances.find((i) => i.id === activeInstanceId)
  // ★일반주문|전략매매 탭 — 실전 OrderPanel.tsx와 같은 스토어 값(2026-11-02 Phase 2)★
  //   이 패널과 OrderPanelRouter 는 같은 열에서 번갈아 뜨므로(TradingScreen.tsx:317)
  //   같은 값을 공유해도 동시에 둘 다 그려지는 회는 없다 — 전략매매 탭에 있다가
  //   모의투자를 끄면 실전 쪽도 전략매매 탭에서 이어진다(서로 다른 값을 또 둘 이유가 없다).
  const orderTab = useAppStore((s) => s.orderTab)
  const setOrderTab = useAppStore((s) => s.setOrderTab)

  /**
   * 자산군 — 계좌·시세·수수료 규칙이 전부 자산군별로 다르다.
   * ★스토어로 올렸다(2026-11-02 Phase 2)★ 종전엔 이 패널 혼자 `useState` 로 들고
   * 있어 `PortfolioPanel`(모의투자 모드)이 "지금 보고 있는 자산군"을 알 길이
   * 없었다. 값·갈아끼우는 자리는 그대로이고 저장소만 바뀐다(동작 0줄 변경).
   */
  const market = useAppStore((s) => s.paperMarket)
  const setMarket = useAppStore((s) => s.setPaperMarket)
  /**
   * ★인스턴스 탭을 옮기면 모의투자도 같이 옮긴다★ "인스턴스로 이동을 할 때
   * 코인이면 코인, 주식이면 주식 주문만 뜨게" — 실전 주문창은 이미 그렇게
   * 돈다(`OrderPanelRouter.tsx`). 대응 상품이 없는 자산군(국내 선물옵션)으로
   * 옮기면 `paperMarketFromInstance`가 null을 내고, 그 회에는 직전 자산군을
   * 그대로 둔다(아래 수동 탭으로 바꿀 수 있다) — 지어내지 않는다(§178).
   * ★`activeInstanceId`에만 건다★ 같은 인스턴스 안에서 다른 상태가 바뀔 때마다
   * (잔고 갱신 등) 모의투자가 고르던 종목·주문중이던 가격을 잃게 하지 않는다.
   */
  useEffect(() => {
    const resolved = paperMarketFromInstance(activeAssetClassOf(activeInstance))
    if (resolved) {
      setMarket(resolved)
      setResult(null)
      setQty('')
      setPrice('')
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeInstanceId])
  const meta = PAPER_MARKETS[market]
  /**
   * 이 패널의 **가격** 한 벌 — 금액(`paperMoney`)과 다른 자리다.
   *
   * ★왜 갈라야 하나 — 직접 재서 적는다(2026-09-25 · `node` 로 실제 함수를 돌렸다 ·
   * 추측 0건)★ `paperMoney` 는 **금액** 서식이라 달러는 소수 2자리 고정, 원화는
   * 반올림이다. 이 패널은 그것을 **가격** 자리에도 그대로 쓰고 있었다:
   *   · 글로벌 현물 `PEPE/USDT` 0.00000393 → `paperMoney` **`$0.00`**
   *   · 코인(원화) 3.0512원 → `paperMoney` **`3원`** · 0.42원 → **`0원`**
   * 값이 있는데 없다고 말한 것이다(§178). 고객은 그 숫자로 지정가를 정하고,
   * 자기 보유 평단·체결가를 읽는다 — 전부 `0` 으로 보였다.
   *
   * ★새 표기를 만들지 않는다★ 이 앱에 이미 **가격 한 벌**이 있다
   * (`api/backend.scheduledPriceText` — 머리말이 바로 이 실패를 적어 두고 있다:
   * 「달러 2자리 고정이면 SHIB($0.00001234) 가 '$0.00' 이 되고, 원화 반올림이면
   * 업비트 원화마켓의 1원 미만 코인이 '0원' 이 된다」). 예약매매·체결 카드가 쓰는
   * 그것이고 폰 사본과 대조 게이트로 묶여 있다(`check_qty_text_parity.py`).
   * `PaperMarket` 의 값은 그 함수가 받는 자산군 이름과 같아 그대로 넘긴다.
   *
   * ★1 이상 가격은 한 글자도 안 바뀐다★ 그 함수가 1(달러)·1000(원) 이상에서
   * `paperMoney` 를 그대로 호출한다 — 국내주식·해외주식 화면은 종전 그대로다.
   */
  const paperPriceText = (v: number | null | undefined) => scheduledPriceText(v, market)
  // ★주문창은 자기 종목을 고르지 않는다(2026-11-14 토니)★ 메인 화면에서 고른 종목만
  //   주문한다 — 종목 검색칸·목록·자체 호가창을 걷어냈다. 자산군 꼴이 안 맞으면 빈값.
  const code = paperFollowCode(market, selectedStock?.code)
  /** 지금 종목 이름 — 메인 화면 종목선택의 이름(전략매매 탭에 넘긴다). */
  const codeName = code ? (selectedStock?.name ?? '') : ''

  const [side, setSide] = useState<'buy' | 'sell'>('buy')
  const [orderType, setOrderType] = useState<'지정가' | '시장가'>('지정가')
  const [price, setPrice] = useState('')
  const [qty, setQty] = useState('')
  const [submitting, setSubmitting] = useState(false)

  const [portfolio, setPortfolio] = useState<PaperPortfolio | null>(null)
  const [trades, setTrades] = useState<PaperTrade[]>([])
  const [quote, setQuote] = useState<PaperQuote | null>(null)
  const [result, setResult] = useState<PaperOrderResult | null>(null)
  const [perf, setPerf] = useState<PaperPerformance | null>(null)
  const [loadError, setLoadError] = useState('')
  /** 세 조회 중 **못 불러온 칸만** 한 줄씩. 다 받은 회는 빈 배열이다. */
  const [loadFails, setLoadFails] = useState<string[]>([])

  /** 지금 고른 종목의 보유 — 숏 진입 판단(수량)과 차트의 평단 선(평단)에 쓴다. */
  const held = portfolio?.holdings.find((h) => h.code === code) ?? null
  const heldQty = held?.qty ?? 0

  // 장 상태는 포트폴리오와 함께 온다. 못 받았으면(구버전 백엔드) 막지 않는다 —
  // 화면이 모르는 것을 근거로 주문을 차단하면 멀쩡한 주문까지 못 넣는다.
  const session = portfolio?.market_session ?? null
  const marketClosed = session ? !session.is_open : false

  /*
    ★막기만 하면 갇힌다★ 시장가를 고른 채로 장이 닫히면 버튼이 disabled 가 되어
    되돌릴 수도, 주문할 수도 없다. 닫히는 순간 지정가로 옮겨 준다.
  */
  useEffect(() => {
    if (marketClosed && orderType === '시장가') setOrderType('지정가')
  }, [marketClosed, orderType])

  const reload = useCallback(async () => {
    // ★세편을 따로 받는다★ 종전에는 `Promise.all` 이라 하나만 거절돼도 통째로
    //   throw 해서, 성과 조회만 늦은 회에도 예수금·보유·미체결이 함께 사라졌다.
    //   멀줦한 칸은 그대로 그리고, 죽은 칸만 사유를 말한다(조각 `ᵈʳᵛ-o¹ᵇ¹⁵ᵃ¹ᵃ¹ᵃ`).
    const [p, t, pf] = await Promise.allSettled([
      fetchPaperPortfolio(market), fetchPaperTrades(30, market), fetchPaperPerformance(market),
    ])
    // §178: 못 불러온 것을 '빈 계좌'처럼 보여주지 않는다.
    setPortfolio(p.status === 'fulfilled' ? p.value : null)
    setPerf(pf.status === 'fulfilled' ? pf.value : null)
    // ★지난 회의 체결을 남기지 않는다★ 종전 catch 는 `setTrades` 를 안 건드려서,
    //   못 불렀다는 말 밑에 옆회차의 체결 줄이 그대로 서 있었다.
    setTrades(t.status === 'fulfilled' ? t.value.trades : [])
    setLoadFails(paperAccountFailLines([
      { section: 'portfolio', result: p },
      { section: 'performance', result: pf },
      { section: 'trades', result: t },
    ]))
    setLoadError('')
  }, [market])

  useEffect(() => { void reload() }, [reload])


  // 종목이 바뀌면 시세를 새로 가져오고 주문가를 현재가로 맞춘다.
  useEffect(() => {
    if (!code) { setQuote(null); return }
    let alive = true
    void (async () => {
      try {
        const q = await fetchPaperQuote(code, market)
        if (!alive) return
        setQuote(q)
        // ★자산군을 가리지 않고 정수로 반올림하지 않는다★ 0.15달러짜리는 '0' 이
        //   돼 지정가 주문이 막혔고, 310.73 은 311 로 0.73달러 위에 걸렸다.
        if (q.available && q.price) setPrice(paperPriceInputValue(q.price, market))
        else setPrice('')   // 시세가 없으면 이전 종목 가격을 남겨두지 않는다
      } catch (e) {
        if (!alive) return
        // ★사유를 버리지 않는다(조각 ᵈʳᵛ-h⁴ᵐ)★ 종전에는 예외를 인자로 받지도 않고
        //   버려, 세션이 끝난 회에도 이 칸은 늘 「시세를 불러오지 못했습니다.」 뿐이었다 —
        //   바로 위 종목검색 칸(`setSymNote`)은 같은 실패에 「다시 로그인해주세요」 라고
        //   말하고 있어, 한 패널의 위아래가 서로 다른 할 일을 시켰다.
        //   판정·문구는 `lib/paperQuoteFailText` 한 벌(사유가 없으면 종전 글자 그대로).
        setQuote({ code, available: false, reason: paperQuoteFailReason(e) })
      }
    })()
    return () => { alive = false }
  }, [code, market])

  /**
   * 좌측 호가창의 호가 행을 눌렀을 때도 같은 자리에 받는다.
   *
   * 판정은 순수 함수(`paperMainBookPick`)가 한다 — 자산군이 어긋나면(`kr_stock` 이 아니면)
   * 받지 않는다. 반영은 **두 줄**이다(주문가 + 시장가→지정가).
   *
   * ★마운트 때 이미 들어 있던 값은 받지 않는다★ `strategyEntryPrice` 는 전략매매 탭에서
   * 눌러 둔 값이 같은 세션 동안 스토어에 남는다(persist `partialize` 밖이라 재시작엔 안 남는다).
   * 그걸 마운트 때 반영하면 그 사이 종목이 바뀐 경우 **다른 종목의 옛 호가**가 주문가로 들어간다.
   * 그래서 ref 를 지금 값으로 시작해 **바뀐 뒤부터** 받는다. 자산군을 오갔을 때 옛 값이
   * 뒤늦게 들어오지 않도록, 안 받는 갈래에서도 ref 는 따라 옮긴다.
   */
  const lastEntryPick = useRef<number | null>(strategyEntryPrice)
  useEffect(() => {
    if (strategyEntryPrice === lastEntryPick.current) return
    lastEntryPick.current = strategyEntryPrice
    const picked = paperMainBookPick(strategyEntryPrice, market)
    if (!picked) return
    setPrice(picked.price)
    setOrderType(picked.orderType)
  }, [strategyEntryPrice, market])

  const fail = (reason: string, requested = 0): PaperOrderResult => ({
    ok: false, status: 'rejected', code, side, requested_qty: requested, filled_qty: 0, reason,
  })

  const submit = async () => {
    setResult(null)
    if (!code) return
    // ★판정은 폰과 한 벌이다(`paperQtyInput`)★ 여기는 정수 파싱이라
    //   주식 계좌에 1.9 를 넣으면 **말없이 1주로 잘려** 나갔다 — 고객이 낸 수량과
    //   다른 주문이 나가는데 화면은 아무 말도 안 했다(§178). 이제 잘라내지 않고
    //   「1주 단위로만」이라고 말한다. 코인·글로벌은 소수가 정상이라 그대로 통과한다.
    const parsed = paperQtyInput(qty, meta.integerQty)
    if (!parsed.ok) { setResult(fail(parsed.reason)); return }
    const q = parsed.qty
    // 가격은 자산군을 가리지 않고 소수를 허용한다 — 해외주식 309.35 처럼
    // 소수점이 있는 가격이 정상이고, parseInt 로 받으면 309 로 잘린다.
    const p = parseFloat(price)
    if (orderType === '지정가' && (!p || p <= 0)) {
      setResult(fail('지정가 주문에는 주문 가격이 필요합니다.', q)); return
    }
    setSubmitting(true)
    try {
      const r = await placePaperOrder({
        code, side, qty: q, order_type: orderType, market,
        price: orderType === '지정가' ? p : undefined,
      })
      setResult(r)
      if (r.ok) { setQty(''); await reload() }
    } catch (e) {
      setResult(fail(apiErrorText(e, '주문을 보내지 못했습니다.'), q))
    } finally {
      setSubmitting(false)
    }
  }

  const doCancel = async (orderNo: string) => {
    try {
      const out = await cancelPaperOrder(orderNo, market)
      if (!out.ok) { setLoadError(`주문 취소 실패: ${out.message}`); return }
      await reload()
    } catch (e) {
      setLoadError(`주문 취소 실패: ${apiErrorText(e, '잠시 후 다시 시도해주세요')}`)
    }
  }

  const doReset = async () => {
    if (!confirm(`${meta.label} 모의투자 계좌를 초기화할까요?
보유 종목과 체결 내역이 모두 지워지고 예수금이 ${paperMoney(meta.seed, market)} 로 돌아갑니다.`)) return
    try {
      // 시드는 백엔드가 자산군에 맞춰 정한다 — 화면이 정하면 기준이 두 곳이 된다.
      await resetPaperAccount(market)
      setResult(null)
      await reload()
    } catch (e) {
      setLoadError(`초기화 실패: ${apiErrorText(e, '잠시 후 다시 시도해주세요')}`)
    }
  }

  return (
    <div className="panel h-full min-h-0 flex flex-col overflow-hidden">
      <div className="panel-header shrink-0 flex items-center justify-between">
        {/* ★일반주문|전략매매 — 실전 OrderPanel.tsx:693 과 같은 탭 구조(2026-11-02 Phase 2)★
            부제("증권사 계정 없이…")는 첫 탭의 title 로 옮긴다 — 가로가 좁은 주문열에서
            제목+부제+탭+버튼이 한 줄에 다 안 들어간다.
            ★제목("모의투자")은 글자 그대로 남긴다★ `lib/paperPanelGuide.ts` 의
            `PAPER_PANEL_NAME` 안내문이 이 소스에 그 글자가 있다고 전제한다
            (`paperPanelGuide.test.ts` — "이름을 두 벌로 두지 않는다"). */}
        <div className="flex items-center gap-2">
          <span className="text-xs font-semibold text-slate-200">모의투자</span>
        <div className="flex gap-1">
          <button
            type="button"
            className={`tab-btn ${orderTab === 'normal' ? 'active' : ''}`}
            onClick={() => setOrderTab('normal')}
            title="증권사 계정 없이 실시세로 연습 · 실제 주문 없음"
          >
            일반주문
          </button>
          <button
            type="button"
            className={`tab-btn ${orderTab === 'strategy' ? 'active' : ''}`}
            onClick={() => setOrderTab('strategy')}
          >
            전략매매
          </button>
        </div>
        </div>
        <button
          type="button"
          onClick={doReset}
          className="px-2 py-1 rounded-md text-xxs text-slate-400 hover:text-alpha-300 hover:bg-navy-800 transition-colors"
        >
          계좌 초기화
        </button>
      </div>

      <div className="flex-1 min-h-0 overflow-y-auto p-3 space-y-3">
        {/* ★접두사를 여기 고정하지 않는다★ 계좌 조회 말고 주문 취소·초기화도 이 자리를
            쓴다 — '계좌를 불러오지 못했습니다' 를 붙여 두면 취소가 실패했을 때 고객이
            사실이 아닌 말을 읽는다(§178). 각 자리가 제 문장을 싣는다. */}
        {loadError && (
          <div role="alert" className="rounded-lg border border-loss/40 bg-loss/10 px-3 py-2 text-xxs text-loss">
            {loadError}
          </div>
        )}

        {/* ★못 불러온 칸만 제 이름으로 말한다★ 종전에는 셋 중 하나만 죽어도
            「계좌를 불러오지 못했습니다」 한 줄만 뗴고, 다시 부를 자리도 없었다.
            누르는 일은 위 줄들을 만든 그 `reload` 다 — 새 길을 지지 않는다. */}
        {loadFails.length > 0 && (
          <div role="alert" className="rounded-lg border border-loss/40 bg-loss/10 px-3 py-2 text-xxs text-loss space-y-1">
            {loadFails.map((line) => (
              <div key={line}>{line}</div>
            ))}
            <button
              type="button"
              onClick={() => { void reload() }}
              className="px-2 py-0.5 rounded border border-loss/40 bg-navy-800 text-slate-300 hover:text-slate-100 hover:bg-navy-700"
            >
              {PAPER_RELOAD_ACTION_LABEL}
            </button>
          </div>
        )}

        {/* ★실전과 다른 점 · 자산군별 성과 비교 · 실전 전환 준비 상태 — 여기 없다★
            2026-11-02 토니 지시로 주문창 밖(타이틀바의 작은 버튼 3개)으로 옮겼다.
            "주문창에는 이 버튼 설명들이 있으면 안 된다"는 요청대로, 주문에
            쓰이지 않는 참고 안내를 이 화면에서 걷어냈다 — `TitleBar.tsx`의
            「실전과 다른 점」·「자산군별 비교」·「실전 전환」 버튼이 각각
            `PaperInfoModal.tsx`의 독립된 창을 연다. 내용은 한 글자도 안
            바뀌었다 — 자리만 옮겼다. */}

        {/* ── 계좌 요약 ─────────────────────────────────────────── */}
        {/* ★넘침을 가로 스크롤로 덮지 않는다★ 이 패널은 주문열(기본 260px ·
            compact/드래그최소 220px — `useLayoutStore.ts:59·61·79`)에 들어간다.
            줄 폭 = 260 − 2(.panel) − 24(본문 p-3) − 24(요약 p-3) = **210px**,
            최소에서는 **170px**. 그런데 이 줄들은 `flex justify-between` 뿐이라
            `min-width:auto` 때문에 줄이 컨테이너를 넘었고, 부모가 `overflow-y-auto`
            (→ overflow-x 도 auto)라 **가로 스크롤**이 생겼다.
            제일 먼저 넘치는 줄: 평가손익 `-1,234,567원 (-12.34%)` — text-xxs 모노
            12px(0.6em → 7.2px/자)에 한글 '원' 전각 12px → 156px, 라벨 48px = **204px**.
            최소 폭 170px 을 34px 넘긴다.
            고친 방식은 ㉢(`6e4bf72a`)·화면①(`6dbadf29`) 과 같은 한 벌 —
            값이 라벨 옆에 못 들어가면 `flex-wrap` 이 **아랫줄로 통째로** 내린다.
            `whitespace-nowrap` 이라 숫자 중간은 절대 안 끊는다(잘린 금액은 자릿수를
            오해하게 만든다 — §178). 숫자·계산·주문 경로 0줄 변경. */}
        {portfolio && (
          <div className="rounded-lg bg-navy-800 p-3 space-y-1.5">
            <div className="flex flex-wrap items-baseline gap-x-2 text-xxs">
              <span className="text-slate-500 shrink-0">예수금</span>
              <span className="ml-auto whitespace-nowrap text-right tabular-nums font-mono text-slate-200">{paperMoney(portfolio.cash, market)}</span>
            </div>
            {portfolio.reserved_cash > 0 && (
              <div className="flex flex-wrap items-baseline gap-x-2 text-xxs">
                <span className="text-slate-500 shrink-0">주문가능</span>
                <span className="ml-auto whitespace-nowrap text-right tabular-nums font-mono text-slate-300" title="대기 매수 주문이 잡아둔 금액 제외">
                  {paperMoney(portfolio.available_cash, market)}
                </span>
              </div>
            )}
            <div className="flex flex-wrap items-baseline gap-x-2 text-xxs">
              <span className="text-slate-500 shrink-0">평가금액</span>
              <span className="ml-auto whitespace-nowrap text-right tabular-nums font-mono text-slate-200">{paperMoney(portfolio.stock_value, market)}</span>
            </div>
            <div className="flex flex-wrap items-baseline gap-x-2 text-xs border-t border-navy-600 pt-1.5">
              <span className="text-slate-400 shrink-0">총자산</span>
              <span className="ml-auto whitespace-nowrap text-right tabular-nums font-mono font-semibold text-slate-100">{paperMoney(portfolio.total_asset, market)}</span>
            </div>
            <div className="flex flex-wrap items-baseline gap-x-2 text-xxs">
              <span className="text-slate-500 shrink-0">평가손익</span>
              <span className={`ml-auto whitespace-nowrap text-right tabular-nums font-mono ${pnlColor(portfolio.unrealized_pnl)}`}>
                {paperMoney(portfolio.unrealized_pnl, market)} ({pct(portfolio.unrealized_pnl_rate)})
              </span>
            </div>
            <div className="flex flex-wrap items-baseline gap-x-2 text-xxs">
              <span className="text-slate-500 shrink-0">실현손익</span>
              <span className={`ml-auto whitespace-nowrap text-right tabular-nums font-mono ${pnlColor(portfolio.realized_pnl)}`}>{paperMoney(portfolio.realized_pnl, market)}</span>
            </div>
            {/* ★평가하지 못한 종목이 있으면 총자산을 단정하지 않는다★ */}
            {portfolio.partial && (
              <p role="status" className="text-xxs text-amber-400 border-t border-navy-600 pt-1.5">
                ⚠ {portfolio.notice}
              </p>
            )}
          </div>
        )}

        {/* ★시세·호가는 왼쪽 호가창이 보여 준다 — 주문창에 또 그리지 않는다(2026-11-14 토니)★ */}
        {!code && (
          <p role="status" className="rounded-lg bg-navy-800 px-3 py-2 text-xxs text-slate-500">
            메인 화면에서 {PAPER_MARKETS[market].label} 종목을 선택해 주세요.
          </p>
        )}

        {/*
          ── 일봉 차트 ──────────────────────────────────────────
          현재가·호가만으로는 흐름을 못 본다. 기본은 접혀 있고 펼칠 때만
          조회한다(저사양 PC 대응 — 일봉은 FDR 왕복이라 가볍지 않다).
          일봉 소스가 없는 자산군(코인·글로벌 현물/선물)은 백엔드가 준 사유를
          그대로 띄운다 — 빈 화면으로 뭉개지 않는다.
        */}
        <PaperCandleChart code={code} market={market} avgPrice={held?.avg_price ?? null} />

        {/* ── 일반주문|전략매매 — 탭에 따라 이 자리만 갈아끼운다(2026-11-02 Phase 2) ──
            위(자산군·종목·계좌요약·시세·호가·차트)와 아래(성과·자산곡선·미체결·
            보유종목·체결내역)는 두 탭이 **같은 모의계좌**를 보므로 그대로 공유한다. */}
        {orderTab === 'normal' ? (
        <>
        {/* ── 주문 ─────────────────────────────────────────────── */}
        <div className="space-y-2">
          {/* 장 상태를 주문 폼 바로 위에 — 누르기 전에 알아야 의미가 있다. */}
          <MarketSessionNotice session={session} />

          <div className="grid grid-cols-2 gap-1 bg-navy-800 rounded-lg p-1">
            <button
              type="button" aria-pressed={side === 'buy'} onClick={() => setSide('buy')}
              className={`py-1.5 rounded-md text-xs font-semibold transition-colors ${side === 'buy' ? 'bg-profit text-white' : 'text-slate-400 hover:text-slate-200'}`}
            >매수</button>
            <button
              type="button" aria-pressed={side === 'sell'} onClick={() => setSide('sell')}
              className={`py-1.5 rounded-md text-xs font-semibold transition-colors ${side === 'sell' ? 'bg-loss text-white' : 'text-slate-400 hover:text-slate-200'}`}
            >매도</button>
          </div>

          <div className="flex gap-2">
            {(['지정가', '시장가'] as const).map((t) => (
              <button
                key={t} type="button" aria-pressed={orderType === t} onClick={() => setOrderType(t)}
                /* ★장외 시장가는 백엔드가 거부한다★ 누를 수 있게 두면 거부 메시지로만
                   알게 된다. 미리 막고 이유를 title 로 알린다. */
                disabled={marketClosed && t === '시장가'}
                title={marketClosed && t === '시장가' ? '장 마감 — 시장가는 장중에만 받습니다' : undefined}
                className={`flex-1 py-1 rounded text-xxs border transition-colors disabled:opacity-30 disabled:cursor-not-allowed ${
                  orderType === t
                    ? 'border-alpha-500 text-alpha-300 bg-alpha-500/10'
                    : 'border-navy-600 text-slate-400 hover:text-slate-200'
                }`}
              >{t}</button>
            ))}
          </div>

          <div>
            <label className="text-xxs text-slate-500 mb-1 block" htmlFor="paper-price">
              가격 ({meta.currency === 'USD' ? '$' : '원'})
            </label>
            <input
              id="paper-price" type="number" value={price} disabled={orderType === '시장가'}
              /* ★step 이 없어 기본 1 이었다★ 화살표가 310.73 에서 311 로 뛰고,
                 소수 가격이 브라우저 검증에 걸렸다 — 수량칸과 같은 규칙으로 맞춘다. */
              step={paperPriceInputStep(market)}
              onChange={(e) => setPrice(e.target.value)}
              className="w-full bg-navy-800 border border-navy-600 rounded-lg px-3 py-2 text-xs font-mono text-slate-100 focus:outline-none focus:border-alpha-500 disabled:opacity-40"
            />
            {/* ★이 가격대의 호가 단위를 화면이 말한다★ 여태 이 패널은 한 번도 말한 적이
                없다(폰은 직전 회차에 닫았다 — 같은 백엔드인데 기기마다 말이 달랐다).
                국내주식 모의체결은 지정가를 **호가에 맞춰 바꿔서** 판정하는데
                (`paper_fill.simulate_fill` → `round_to_tick`), 대기 목록에는 고객이 넣은
                원래 값이 그대로 남는다(`paper_account.py:569`) — 그 차이를 미리 말한다.
                코인·해외·글로벌은 백엔드가 맞추지 않으므로(`no_tick`) 아무 말도 안 한다. */}
            {orderType === '지정가' && paperTickHint(market, price) !== null && (
              <p className="mt-1 text-xxs text-slate-500">{paperTickHint(market, price)}</p>
            )}
            {/* ★몰래 고쳐 보내지 않는다(§178)★ 전송되는 값은 칸에 둔 그대로고 막지도
                않는다 — 무슨 값으로 판정되는지 미리 알릴 뿐이다. */}
            {orderType === '지정가' && paperOffTickWarning(market, price, side) !== null && (
              <p role="status" className="mt-1 rounded-lg border border-amber-500/40 bg-amber-500/10 px-2 py-1.5 text-xxs text-amber-300">
                {paperOffTickWarning(market, price, side)}
              </p>
            )}
          </div>

          <div>
            <label className="text-xxs text-slate-500 mb-1 block" htmlFor="paper-qty">
              {meta.integerQty ? '수량 (주)' : '수량 (개 · 소수 가능)'}
            </label>
            <input
              id="paper-qty" type="number" value={qty}
              /* ★step 을 자산군 규칙으로★ 'crypto' 하드코딩이 남아 있어 글로벌
                 현물·선물에서 step=1 이 걸렸다 — 0.001 을 아예 입력할 수 없었다. */
              step={meta.integerQty ? 1 : 'any'}
              onChange={(e) => setQty(e.target.value)}
              className="w-full bg-navy-800 border border-navy-600 rounded-lg px-3 py-2 text-xs font-mono text-slate-100 focus:outline-none focus:border-alpha-500"
            />
          </div>

          {/*
            ★숏 진입은 미리 알린다★ 선물에서 보유가 없는데 매도하면 '파는 것' 이
            아니라 **새 레버리지 숏 포지션이 열린다.** 고객이 그걸 모르고 누르면
            의도치 않은 방향 베팅을 하게 되고, 청산가는 진입가 위에 생긴다.
          */}
          {meta.leveraged && side === 'sell' && !heldQty && (
            <div role="status" className="rounded-lg border border-amber-500/40 bg-amber-500/10 px-3 py-2 text-xxs text-amber-300">
              보유 수량이 없어 <b>새 숏(하락 베팅) 포지션</b>이 열립니다.
              가격이 <b>오르면</b> 손실이며, 청산가는 진입가 위에 생깁니다.
            </div>
          )}

          <button
            type="button" onClick={submit} disabled={submitting || !code}
            className={`w-full py-2 rounded-lg text-xs font-semibold transition-colors disabled:opacity-40 ${
              side === 'buy' ? 'bg-profit text-white hover:brightness-110' : 'bg-loss text-white hover:brightness-110'
            }`}
          >
            {submitting
              ? '주문 중…'
              /* 장외에는 체결이 아니라 예약이다 — 버튼이 '매수' 라고 하면 샀다고 오해한다. */
              : `모의 ${side === 'buy' ? '매수' : '매도'}${marketClosed ? ' 예약' : ''}`}
          </button>
        </div>

        {/* ── 주문 결과 — 실패도 사유를 그대로 ───────────────────── */}
        {result && (
          <div
            role="status"
            className={`rounded-lg px-3 py-2 text-xxs border ${
              result.ok ? 'border-alpha-500/40 bg-alpha-500/10 text-alpha-200'
                : 'border-amber-500/40 bg-amber-500/10 text-amber-300'
            }`}
          >
            {result.ok ? (
              <>
                <div className="font-semibold">
                  {result.status === 'partial' ? '부분 체결' : '체결'} — {fillQtyText(result.filled_qty, meta.integerQty)} @ {paperPriceText(result.avg_price)}
                </div>
                <div className="opacity-80 mt-0.5">
                  {fillModelLabel(result)}
                  {result.commission ? ` · 수수료 ${paperMoney(result.commission, market)}` : ''}
                  {result.tax ? ` · 거래세 ${paperMoney(result.tax, market)}` : ''}
                </div>
                {result.reason && <div className="mt-0.5">{result.reason}</div>}
              </>
            ) : (
              <>
                <div className="font-semibold">
                  {result.status === 'no_market_data' ? '체결하지 않았습니다'
                    : result.status === 'pending'
                      ? (result.resting ? '미체결 — 대기 주문으로 등록' : '미체결')
                      : '주문 거절'}
                </div>
                <div className="mt-0.5">{result.reason}</div>
              </>
            )}
          </div>
        )}
        </>
        ) : (
          <PaperStrategyForm market={market} symbol={code} symbolName={codeName} />
        )}

        {/* ── 성과 ─────────────────────────────────────────────── */}
        {/* 계좌 요약과 같은 자리·같은 폭이라 같은 defect 였다. 최근 절반 승률
            `55.0% (전체 52.3%)`(~125px) + 라벨 7자(84px) = 209px > 170px.
            같은 한 벌로 맞춘다 — 두 블록이 갈라지면 한쪽만 다시 넘친다. */}
        {perf && perf.closed_trades > 0 && (
          <div className="rounded-lg bg-navy-800 p-3 space-y-1.5">
            <div className="flex flex-wrap items-baseline gap-x-2 text-xxs">
              <span className="text-slate-500 shrink-0">
                청산 매매
                {/* ★통계는 전체, 목록은 잘린다★ 승률·손익 집계는 누적이라 전체를
                    세지만 거래내역 목록은 상한까지만 보관한다. 밝히지 않으면
                    고객이 목록을 세어 보고 숫자가 안 맞는다고 느낀다. */}
                {perf.history_truncated && (
                  <span
                    className="ml-1 text-slate-600 cursor-help"
                    title={`통계는 전체 기준입니다. 거래내역 목록은 최근 ${
                      perf.trades_kept?.toLocaleString() ?? '일부'
                    }건만 보관합니다.`}
                  >ⓘ</span>
                )}
              </span>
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
            {perf.profit_factor !== null && (
              <div className="flex flex-wrap items-baseline gap-x-2 text-xxs">
                <span className="text-slate-500 shrink-0">손익비</span>
                <span className="ml-auto whitespace-nowrap text-right tabular-nums font-mono text-slate-200">{perf.profit_factor.toFixed(2)}</span>
              </div>
            )}
            {/* ★손익비만으로는 «얼마짜리 비» 인지 알 수 없다★ 2.00 이 평균 +2만원/-1만원
                인지 +200만원/-100만원 인지는 금액을 봐야 안다. 백엔드는 `avg_win`·
                `avg_loss` 를 진작부터 싣고 폰은 그린다 — PC 만 타입에 적어 두고 버렸다.
                판정(0건인 회를 '0원' 으로 적지 않기 등)은 `paperAvgTradeRows` 한 벌이다. */}
            {paperAvgTradeRows(perf)?.map((r) => (
              <div key={r.label} className="flex flex-wrap items-baseline gap-x-2 text-xxs">
                <span className="text-slate-500 shrink-0">{r.label}</span>
                <span className="ml-auto whitespace-nowrap text-right tabular-nums font-mono">
                  <span className={r.amount === null ? 'text-slate-400' : pnlColor(r.amount)}>
                    {r.amount === null ? '—' : paperMoney(r.amount, market)}
                  </span>
                  <span className="ml-1 text-slate-600">({r.sub})</span>
                </span>
              </div>
            ))}
            {perf.max_drawdown_pct !== null && (
              <div className="flex flex-wrap items-baseline gap-x-2 text-xxs">
                <span className="text-slate-500 shrink-0">
                  최대낙폭
                  {/* ★'우리가 본 최저점' 이라는 사실을 숨기지 않는다★ 화면을 자주
                      안 열면 실제보다 작게 나온다 — 실전보다 좋아 보이는 방향이다. */}
                  {perf.mdd_sampled && (
                    <span className="ml-1 text-slate-600 cursor-help" title={perf.notice_mdd}>ⓘ</span>
                  )}
                </span>
                <span className="ml-auto whitespace-nowrap text-right tabular-nums font-mono text-loss">{perf.max_drawdown_pct.toFixed(2)}%</span>
              </div>
            )}
            {/* 금액만으로는 계좌 크기가 다른 자산군끼리 비교가 안 된다 — 시드 대비 %도 준다 */}
            {perf.realized_pnl_rate !== null && (
              <div className="flex flex-wrap items-baseline gap-x-2 text-xxs">
                <span className="text-slate-500 shrink-0">실현 수익률</span>
                <span className={`ml-auto whitespace-nowrap text-right tabular-nums font-mono ${pnlColor(perf.realized_pnl_rate)}`}>
                  {pct(perf.realized_pnl_rate)}
                </span>
              </div>
            )}
            {/* "3일 해보고 승률 70%" 와 "3개월 해보고 55%" 는 전혀 다른 이야기다 */}
            {perf.days_active !== null && (
              <div className="flex flex-wrap items-baseline gap-x-2 text-xxs">
                <span className="text-slate-500 shrink-0">연습 기간</span>
                <span className="ml-auto whitespace-nowrap text-right tabular-nums font-mono text-slate-200">{perf.days_active}일째</span>
              </div>
            )}
            {/*
              최근 절반 승률을 전체와 나란히 둔다. 나아지는지 나빠지는지는
              고객이 판단한다 — 화면이 "좋아지고 있습니다" 라고 말하면 투자자문이 된다.
            */}
            {perf.recent_win_rate !== null && perf.win_rate !== null && (
              <div className="flex flex-wrap items-baseline gap-x-2 text-xxs">
                <span className="text-slate-500 shrink-0">최근 절반 승률</span>
                <span className="ml-auto whitespace-nowrap text-right tabular-nums font-mono text-slate-200">
                  {perf.recent_win_rate.toFixed(1)}%
                  <span className="ml-1 text-slate-600">(전체 {perf.win_rate.toFixed(1)}%)</span>
                </span>
              </div>
            )}
            {/* ★표본이 적으면 숫자를 단정하지 않는다 — 1건 이기고 '승률 100%' 는 거짓말에 가깝다 */}
            {!perf.reliable && (
              <p role="status" className="text-xxs text-amber-400 border-t border-navy-600 pt-1.5">
                ⚠ {perf.notice}
              </p>
            )}
            <p className="text-xxs text-slate-600">{perf.notice_open}</p>
          </div>
        )}

        {/* ── 자산 곡선 ─────────────────────────────────────────────
            PaperEquityChart 는 만들어져 있었지만 **어디에도 배선되지 않아
            고객이 볼 수 없는 상태**였다(작성 세션이 배선을 다음으로 미뤘다).
            이미 받아둔 perf 를 그대로 넘겨 재요청 없이 그린다.
            거래가 없어도 평가 시점마다 점이 쌓이므로 perf.closed_trades 와
            무관하게 노출한다(점이 2개 미만이면 컴포넌트가 안내만 띄운다). */}
        <PaperEquityChart market={market} performance={perf ?? undefined} />

        {/* ── 미체결(대기) 주문 ─────────────────────────────────── */}
        {portfolio && portfolio.pending_orders?.length > 0 && (
          <div>
            <div className="text-xxs text-slate-500 mb-1">
              미체결 주문 ({portfolio.pending_orders.length}건)
            </div>
            <div className="space-y-1">
              {portfolio.pending_orders.map((o: PaperPendingOrder) => (
                <div key={o.order_no} className="rounded-lg bg-navy-800 px-3 py-2 flex items-center justify-between">
                  <div className="min-w-0">
                    <div className="text-xxs">
                      <span className={o.side === 'buy' ? 'text-profit' : 'text-loss'}>
                        {o.side === 'buy' ? '매수' : '매도'}
                      </span>{' '}
                      <span className="font-mono text-slate-200">{o.code}</span>
                    </div>
                    <div className="text-xxs text-slate-500 font-mono">
                      {fillQtyText(o.qty, meta.integerQty)} @ {paperPriceText(o.limit_price)}
                    </div>
                    {/* ★목록 값과 «판정하는 값»이 다르다는 것을 여기서도 말한다★
                        주문 칸의 배너는 주문을 내기 «전»에만 뜬다. 이미 걸어 둔 주문을
                        목록에서 보는 고객(앱을 다시 켠 고객 포함)에게는 그 사실을 말해
                        주는 곳이 한 곳도 없었다 — 목록은 고객이 넣은 원래 값을 그리고
                        (`paper_account.py:569`), 엔진은 호가에 맞춘 값으로 닿았는지를
                        본다(`paper_account.py:717` → `simulate_fill` → `tick_rule`).
                        ★위의 가격은 «넣으신 값 그대로» 둔다★ 판정가로 덮어쓰면 취소·
                        재주문 때 고객이 다른 값을 기억하게 된다 — 한 줄 덧붙일 뿐이다.
                        코인·해외·글로벌은 백엔드가 맞추지 않으므로 아무 말도 안 한다. */}
                    {paperPendingTickNote(market, o.limit_price, o.side) && (
                      <div className="text-[0.625rem] text-amber-300 whitespace-normal break-keep">
                        {paperPendingTickNote(market, o.limit_price, o.side)}
                      </div>
                    )}
                    {/* 언제까지 살아 있는 주문인지 — 실전 지정가처럼 당일 유효다 */}
                    {o.valid_date && (
                      <div className="text-[0.625rem] text-slate-600">
                        {o.valid_date} 장 마감 시 자동 취소
                      </div>
                    )}
                    {/* 가격은 닿았는데 돈이 모자라 못 채운 주문 — 표시가 없으면
                        고객은 지정가에 닿는 것을 보고도 왜 체결이 안 되는지
                        알 수 없다(§178). 갭에서 흔하다. */}
                    {o.hold_reason && (
                      <div className="mt-1 text-[0.625rem] text-amber-300 whitespace-normal break-keep">
                        {o.hold_reason}
                      </div>
                    )}
                  </div>
                  <button
                    type="button"
                    onClick={() => void doCancel(o.order_no)}
                    className="px-2 py-1 rounded-md text-xxs text-slate-400 hover:text-loss hover:bg-navy-700 transition-colors shrink-0"
                  >
                    취소
                  </button>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* 유효기간이 지나 취소된 주문 — 조용히 사라지면 고객은 이유를 모른다 */}
        {portfolio && (portfolio.expired_orders?.length ?? 0) > 0 && (
          <div role="status" className="rounded-lg border border-amber-500/40 bg-amber-500/10 px-3 py-2 text-xxs text-amber-300">
            예약주문 {portfolio.expired_orders!.length}건이 유효기간이 지나 자동
            취소되었습니다 — 잡아둔 예수금은 돌려드렸습니다.
          </div>
        )}

        {/* 대기 주문이 방금 체결됐으면 알려준다 — 조용히 바뀌면 사용자가 모른다 */}
        {portfolio && portfolio.newly_filled?.length > 0 && (
          <div role="status" className="rounded-lg border border-alpha-500/40 bg-alpha-500/10 px-3 py-2 text-xxs text-alpha-200">
            대기 주문 {portfolio.newly_filled.length}건이 체결되었습니다.
          </div>
        )}

        {/*
          ★강제청산은 반드시 알린다★ 포지션이 조용히 사라지면 고객은 무슨 일이
          있었는지 모른 채 "내 종목이 없어졌다" 고만 느낀다. 얼마를 잃었는지,
          어느 가격에서 청산됐는지 그대로 보여준다.
        */}
        {portfolio && (portfolio.liquidated?.length ?? 0) > 0 && (
          <div role="alert" className="rounded-lg border border-loss/50 bg-loss/10 px-3 py-2 space-y-1">
            <div className="text-xxs font-semibold text-loss">
              강제청산 {portfolio.liquidated!.length}건 — 증거금 전액 손실
            </div>
            {portfolio.liquidated!.map((l) => (
              <div key={`${l.code}-${l.liquidation_price}`} className="text-xxs text-slate-300">
                <span className="font-mono">{l.code}</span> {l.leverage}배 ·
                진입 {paperPriceText(l.avg_price)} → 청산 {paperPriceText(l.liquidation_price)} ·
                손실 <span className="text-loss font-mono">{paperMoney(l.lost_margin, market)}</span>
                {/*
                  ★함께 없어진 예약도 말한다★ 포지션이 청산되면 거기 걸어둔
                  익절·손절은 닫을 것이 없어 함께 취소된다. 말하지 않으면 고객은
                  "내 익절 주문은 어디 갔나" 를 스스로 알아내야 한다.
                */}
                {(l.cancelled_orders?.length ?? 0) > 0 && (
                  <div className="text-slate-400">
                    ↳ 이 포지션에 걸어둔 청산 예약 {l.cancelled_orders!.length}건도 함께 취소됨
                    {' ('}
                    {l.cancelled_orders!
                      .map((o) => `${o.side === 'buy' ? '매수' : '매도'} ${fillQtyText(o.qty, meta.integerQty)} @ ${paperPriceText(o.limit_price)}`)
                      .join(', ')}
                    {')'}
                  </div>
                )}
              </div>
            ))}
          </div>
        )}

        {/* ── 보유 종목 ─────────────────────────────────────────── */}
        {portfolio && portfolio.holdings.length > 0 && (
          <div>
            <div className="text-xxs text-slate-500 mb-1">보유 종목</div>
            <div className="space-y-1">
              {portfolio.holdings.map((h) => (
                <div key={h.code} className="rounded-lg bg-navy-800 px-3 py-2">
                  <div className="flex justify-between text-xxs">
                    <span className="font-mono text-slate-200">{h.code}</span>
                    <span className="font-mono text-slate-400">{fillQtyText(h.qty, meta.integerQty)}</span>
                  </div>
                  <div className="flex flex-wrap items-baseline gap-x-2 text-xxs mt-0.5">
                    <span className="text-slate-500 shrink-0">평단 {paperPriceText(h.avg_price)}</span>
                    {/* ★평가 불가 종목은 손익을 비우고 사유를 남긴다★ */}
                    {h.valuation_available ? (
                      <span className={`ml-auto whitespace-nowrap text-right tabular-nums font-mono ${pnlColor(h.pnl)}`}>
                        {paperMoney(h.pnl, market)} ({pct(h.pnl_rate)})
                      </span>
                    ) : (
                      <span className="ml-auto whitespace-nowrap text-right text-amber-400" title={h.reason}>현재가 조회 실패</span>
                    )}
                  </div>
                  {/*
                    ★레버리지 포지션은 청산가를 반드시 함께 보여준다★
                    3배면 진입가 대비 약 33%, 10배면 약 10%만 빠져도 증거금이 사라진다.
                    배율만 보여주고 청산가를 숨기면 고객은 어디서 죽는지 모른 채 들어간다.
                    청산까지 여유가 10% 미만이면 붉게 강조해 위험을 눈에 띄게 한다.
                  */}
                  {(h.leverage ?? 1) > 1 && (
                    <div className="flex flex-wrap items-baseline gap-x-2 text-xxs mt-0.5 pt-0.5 border-t border-navy-700">
                      <span className="text-slate-500 shrink-0">
                        {h.leverage}배 · 증거금 {paperMoney(h.margin ?? null, market)}
                      </span>
                      {h.liquidation_price ? (
                        (() => {
                          // ★롱·숏을 같은 눈으로 본다★ 숏은 청산가가 **위**에
                          //   있어서, 예전처럼 롱 기준으로만 재면 갓 진입한 숏도
                          //   죽기 직전과 똑같이 붉게 칠해졌다. 방향 판정은
                          //   `liquidationRisk` 한 곳에만 있다.
                          const risk = liquidationRisk(h.qty, h.liquidation_gap_pct)
                          return (
                            <span
                              className={`ml-auto whitespace-nowrap text-right tabular-nums font-mono ${
                                risk.danger ? 'text-loss font-semibold' : 'text-amber-400'
                              }`}
                              title={risk.title}
                            >
                              청산 {paperPriceText(h.liquidation_price)}
                              {risk.gapText}
                            </span>
                          )
                        })()
                      ) : (
                        <span className="ml-auto whitespace-nowrap text-right text-slate-500">청산가 계산 불가</span>
                      )}
                    </div>
                  )}
                </div>
              ))}
            </div>
          </div>
        )}

        {/* ── 체결 내역 ─────────────────────────────────────────── */}
        {trades.length > 0 && (
          <div>
            <div className="text-xxs text-slate-500 mb-1">체결 내역</div>
            <div className="space-y-0.5">
              {trades.map((t) => (
                <div key={t.order_no} className="flex flex-wrap items-baseline gap-x-2 text-xxs font-mono text-slate-400">
                  <span className="shrink-0 whitespace-nowrap">
                    <span className={t.side === 'buy' ? 'text-profit' : 'text-loss'}>
                      {t.side === 'buy' ? '매수' : '매도'}
                    </span>{' '}
                    {t.code}
                  </span>
                  <span className="ml-auto whitespace-nowrap text-right tabular-nums">
                    {fillQtyText(t.qty, meta.integerQty)} @ {paperPriceText(t.price)}
                    {fillBasisMarks(t) && (
                      <span className="text-slate-600" title={fillBasisTitle(t)}> {fillBasisMarks(t)}</span>
                    )}
                  </span>
                </div>
              ))}
            </div>
            {fillBasisFootnotes(trades).map((f) => (
              <p key={f} className="text-xxs text-slate-600 mt-1">{f}</p>
            ))}
          </div>
        )}
      </div>
    </div>
  )
}
