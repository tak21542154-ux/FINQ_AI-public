/**
 * stockOrderBasis — 국내주식 주문패널이 **무엇을 기준으로 수량을 채웠는지** 한 줄.
 *
 * 왜 있나(2026-09-05 조각 ㋿¹⁹⁵ᶠ′³ᵃ, BACKLOG 가 「집기 전에 세라」로 열어 둔 자리):
 *
 * `OrderPanel` 은 `deposit`·`positions`·`positionsLoaded` 를 스토어에서 꺼내 놓고도
 * **`setQtyByPct` 안에서만** 썼다(JSX 사용 0회). 그래서 [100%] 가 채운 주수의 근거가
 * 화면에 **한 줄도 없었다** — 고객은 그 수가 맞는지 확인할 방법이 없고, 예수금이 얼마인지
 * 보려면 주문창을 떠나야 했다. 폰 매수 탭은 「매수가능 …원」을 늘 띄운다
 * (조각 ㋿¹⁹⁵ᶠ′·㋿¹⁹⁵ᶠ′²) — 한 제품에서 PC 만 안 말하고 있었다.
 *
 * ★같은 화면이 이미 하고 있는 것을 셌다(추측 0건)★
 * · `CoinOrderPanel:468` 은 같은 자리(예상 금액 바로 위)에 「매매가능 (예수금)」 상자를
 *   이미 그린다. 그래서 새 자리·새 모양을 짓지 않고 **그 상자와 같은 줄**을 쓴다.
 * · `TradingScreen` 의 다른 패널은 예수금을 말하지 않는다(`grep 예수금` — `PaperTradingPanel`
 *   은 모의투자 전용이고 같은 자리에서 동시에 그려지지 않는다: `panels.paperTrading ?
 *   <PaperTradingPanel /> : <OrderPanelRouter />`). **같은 수를 두 곳에서 다르게 그릴 일이 없다.**
 *
 * ★없는 값을 지어내지 않는다(§178)★ `deposit` 의 초기값은 `0` 이라, 「아직 안 읽었다」와
 * 「정말 0원이다」가 같은 숫자다. 그대로 그리면 브리지가 안 붙은 고객에게 「매수가능 0원」이
 * 사실처럼 찍힌다 — 그래서 스토어에 `depositLoaded` 를 두고, 못 읽었으면 숫자 대신 `— 원` 과
 * **무엇을 해야 값이 나오는지**를 낸다(문장은 잔고 탭이 쓰는 `balanceUnloadedNote` 한 벌).
 */
import {
  balanceUnloadedNote,
  depositCarriedOverNote,
  depositMarketClosedNote,
  type BalanceUnloadedReason,
} from './balanceSummaryState'
import {
  DEPOSIT_FIELD_UNNAMED_LABEL,
  depositFieldNote,
  isOrderableDeposit,
} from './depositFieldTrust'
import { NO_STOCK_NOTE, US_STOCK_BUY_NOTE, US_STOCK_SELL_NOTE } from './stockPctQty'

export interface StockOrderBasis {
  /** 「매수가능 (예수금)」 · 「매도가능」 · 「보유」 */
  label: string
  /** `12,345 원` · `10 주` · 못 읽었으면 `— 원` / `— 주` */
  value: string
  /** 값이 실제 조회 결과인가. false 면 화면은 흐리게 그린다. */
  known: boolean
  /** 값이 없거나 기준이 보유와 다를 때 한 줄. 없으면 null. */
  note: string | null
}

export interface StockOrderBasisInput {
  side: 'buy' | 'sell'
  /** 종목을 골랐는가(매도 기준은 종목별이다). */
  hasStock: boolean
  /** 해외주식 인스턴스인가 — 원화 예수금도 키움 보유목록도 기준이 못 된다. */
  isUsStock: boolean
  /** 브리지 `/balance` 의 예수금. */
  deposit: number
  /** 예수금을 **한 번이라도 받은 적이 있는가**. false 면 `deposit` 은 초기값 0 일 뿐이다. */
  depositLoaded: boolean
  /**
   * 브리지가 밝힌 `deposit` 의 **칸 이름**(조각 ㋿¹⁹⁵ᶠ′³ᶜ¹). 없으면 옛 브리지라
   * 그 숫자는 주문가능금액이 아니라 **계좌 총액**일 수 있다 — 그때는 「매수가능」이라
   * 부르지 않는다. 판정은 `depositFieldTrust` 한 벌이 한다.
   */
  depositField?: string | null
  /** 이 종목 보유 주수. `null` = 잔고를 아직 못 읽었다. */
  heldQty: number | null
  /** 증권사가 알려준 매매가능 주수. `null` = 그 칸이 안 왔다(= 0주가 아니다). */
  sellableQty?: number | null
  /** 못 읽은 사정. 모르면 null — 그때는 잔고 탭의 종전 문구 그대로다. */
  unloadedReason?: BalanceUnloadedReason | null
  /**
   * 예수금을 마지막으로 **실제로 받은** 시각(조각 ㋿¹⁹⁵ᶠ′³ᶜ¹⁗″). 스토어의
   * `depositUpdatedAt` 을 그대로 넘긴다. 최신 응답에만 그 칸이 빠진 회
   * (`unloadedReason === 'deposit_missing'` 인데 값은 이미 읽어 둔 회)에서
   * **언제 기준인지**를 말하는 데 쓴다. 모르면 시각을 지어내지 않는다.
   */
  depositUpdatedAt?: number | null
  /**
   * 브리지가 밝힌 **장 마감 단락 여부**(조각 ㋿¹⁹⁵ᶠ′³ᶜ¹⁗‴). 스토어의
   * `bridgeMarketClosed` 를 그대로 넘긴다.
   * ★`true` 일 때만 말한다★ `null` 은 이 표식을 안 싣는 옛 브리지라 **모르는 것**이고,
   * `false` 는 장중이라 할 말이 없다. 둘 다 종전 화면 그대로다.
   */
  marketClosed?: boolean | null
}

const LABEL_BUY = '매수가능 (예수금)'
const LABEL_SELLABLE = '매도가능'
const LABEL_HELD = '보유'

/** 국내주식 주문패널의 기준 한 줄. 값을 모르면 **숫자를 만들지 않는다.** */
export function stockOrderBasis(input: StockOrderBasisInput): StockOrderBasis {
  const {
    side, hasStock, isUsStock, deposit, depositLoaded, depositField = null,
    heldQty, sellableQty = null, unloadedReason = null, depositUpdatedAt = null,
    marketClosed = null,
  } = input

  if (side === 'buy') {
    if (isUsStock) return { label: LABEL_BUY, value: '— 원', known: false, note: US_STOCK_BUY_NOTE }
    if (!depositLoaded || !Number.isFinite(deposit)) {
      return { label: LABEL_BUY, value: '— 원', known: false, note: balanceUnloadedNote(unloadedReason) }
    }
    // ★이름을 확인한 값에만 「매수가능」이라 쓴다(조각 ㋿¹⁹⁵ᶠ′³ᶜ¹)★
    // 옛 브리지는 이 자리에 계좌 총액(현금+주식 평가금액)을 싣는다. 그 숫자를 「매수가능」
    // 이라 부르면 현금 0원인 계좌에 살 수 있는 돈이 있는 것처럼 보인다.
    // ★숫자는 지우지 않는다★ 지우면 고객은 프로그램이 고장 난 줄 안다 — 값은 그대로 두고
    // 이름을 단정하지 않으며, 무엇을 하면 되는지를 함께 낸다.
    const named = isOrderableDeposit(depositField)
    // ★값은 읽었는데 **최신 응답에만** 그 칸이 빠진 회(조각 ㋿¹⁹⁵ᶠ′³ᶜ¹⁗″)★
    // `setDeposit` 은 값이 올 때만 도므로 `depositLoaded` 는 true 로 남고, 화면은
    // **직전 회의 예수금**을 지금 값처럼 찍는다. 그 사이가 얼마나 되는지는 실측했다 —
    // 브리지에 자동 주기 refresh 가 없고(`bridge_server.py:1856~1857` 에서 꺼 뒀다)
    // 다시 두드리는 것은 이 앱의 30초 `?refresh=1` 뿐이라, **1초 폴링 30회 동안 같은
    // 응답이 반복된다.** 「한 회만 빠지고 만다」가 아니다.
    // ★숫자는 지우지 않는다★ 지우면 고객은 프로그램이 고장 난 줄 안다 — 값은 그대로
    // 두고 **언제 기준인지**만 함께 말한다(`depositFieldNote` 와 같은 방향).
    const carriedOver = unloadedReason === 'deposit_missing'
    // ★장 마감 뒤에는 이 값이 **더는 갱신되지 않는다**(조각 ㋿¹⁹⁵ᶠ′³ᶜ¹⁗‴)★
    // 브리지가 마감 신호를 받으면 `opw00001` 을 내보내지도 않고(`bridge_server.py:615`)
    // 캐시를 `ok: True` 로 그대로 돌려준다 — 예수금 칸도 멀쩡히 들어 있어 `deposit_missing`
    // 조차 안 뜬다. 마감 뒤 입금한 돈이 안 보이는데 화면은 그냥 「매수가능」이라 찍었다.
    // 숫자는 지우지 않는다(지우면 고장 난 줄 안다) — 언제 것인지만 함께 말한다.
    const closed = marketClosed === true
    const staleNote = carriedOver
      ? depositCarriedOverNote(depositUpdatedAt, closed)
      : closed
        ? depositMarketClosedNote()
        : null
    const fieldNote = depositFieldNote(depositField)
    const notes = [staleNote, fieldNote]
    return {
      label: named ? LABEL_BUY : DEPOSIT_FIELD_UNNAMED_LABEL,
      value: `${Math.floor(deposit).toLocaleString()} 원`,
      known: true,
      // 둘 다 말할 것이 있으면 둘 다 낸다 — 이름표를 못 믿는 것과 값이 옛것인 것은
      // **다른 사실**이고, 하나를 버리면 나머지 하나를 고객이 모르게 된다.
      note: notes.filter((n): n is string => n !== null).join(' ') || null,
    }
  }

  // ── 매도 — 기준은 예수금이 아니라 이 종목의 주수다 ──
  if (isUsStock) return { label: LABEL_HELD, value: '— 주', known: false, note: US_STOCK_SELL_NOTE }
  if (!hasStock) return { label: LABEL_HELD, value: '— 주', known: false, note: NO_STOCK_NOTE }
  if (heldQty === null || !Number.isFinite(heldQty)) {
    return { label: LABEL_HELD, value: '— 주', known: false, note: balanceUnloadedNote(unloadedReason) }
  }
  // ★기준은 「팔 수 있는 주수」다★ % 버튼(`stockPctQty`)이 쓰는 기준과 **같은 수**를
  // 그린다 — 화면이 10주라 적고 버튼이 3주를 채우면 고객은 둘 중 하나를 못 믿는다.
  const sellable =
    typeof sellableQty === 'number' && Number.isFinite(sellableQty) && sellableQty >= 0
      ? Math.min(sellableQty, heldQty)
      : null
  if (sellable === null) {
    return { label: LABEL_HELD, value: `${heldQty.toLocaleString()} 주`, known: true, note: null }
  }
  return {
    label: LABEL_SELLABLE,
    value: `${sellable.toLocaleString()} 주`,
    known: true,
    // 묶인 주수가 있을 때만 말한다 — 같은 수면 굳이 한 줄을 더 쓰지 않는다.
    // ★원인을 단정하지 않는다★ 미체결 매도인지 대용/담보인지 브리지는 말해 주지 않는다.
    note: sellable < heldQty
      ? `보유 ${heldQty.toLocaleString()}주 중 증권사가 알려준 매매가능수량입니다.`
      : null,
  }
}
