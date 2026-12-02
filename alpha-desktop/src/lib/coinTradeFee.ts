/**
 * coinTradeFee — 코인 주문패널이 쓰는 **매수 수수료 한 벌** (2026-09-05, 조각 ㋿¹⁹⁵ᶠ′³ᵇ).
 *
 * ★왜 있나(실측 — 추측 0건)★
 * `CoinOrderPanel.tsx:541` 은 수량 칸 아래에 「수수료 (0.05%)」를 **고객에게 보여주면서**
 * (`:543` `estAmount * 0.0005`), 그 위 [10%]·[25%]·[50%]·[100%] 버튼의 셈
 * (`coinPctQty` 매수 갈래)은 `(budget * pct/100) / price` 로 **수수료를 한 푼도 세지
 * 않았다.** 그래서 [100%] 는 잔고를 꽉 채우는 수량을 넣고, 같은 화면이 바로 아래에서
 * 「수수료 N」을 더 얹어 보여 줬다 — 예상 금액 + 수수료 > 잔고. 화면 스스로 모순된
 * 두 수를 말했고, 그 주문은 거래소가 「잔액 부족」으로 되돌린다.
 * 국내주식 패널은 같은 결함을 이미 닫았다(`stockTradeFee`). 코인만 남아 있었다.
 *
 * ★요율을 지어내지 않았다★ 조각 ㋿¹⁹⁵ᶠ′³ᵇ 가 「거래소별 수수료를 앱이 이미 어디서
 * 말하고 있는지부터 세고, 없으면 지어내지 마라」고 못박았다. 세 본 결과 이 앱이 코인
 * 수수료를 말하는 자리는 **`CoinOrderPanel.tsx:541`·`:543` 한 곳뿐**이고 거기 적힌
 * 값은 거래소와 무관하게 **0.05% 고정**이다. 그 수를 여기로 옮겨 왔을 뿐이며,
 * **새 숫자도 거래소별 표도 만들지 않았다** — 표시 줄과 셈이 이제 같은 상수 하나를
 * 읽으므로 둘이 갈라질 수 없다.
 *
 * ★이 수가 재지 **않은** 것★ 실제 요율은 거래소·등급·메이커/테이커에 따라 다르다.
 * 이 저장소에는 그 표가 0줄이라 여기서 만들지 않는다. 마지막 판정은 거래소가 한다 —
 * 이 파일은 **이 앱이 이미 고객에게 말하고 있는 요율**로만 셈한다.
 */

/** 이 화면이 고객에게 이미 보여 주고 있던 매수 수수료율(`CoinOrderPanel.tsx:543`). */
export const COIN_FEE_RATE = 0.0005

/** 화면에 적히는 라벨(`CoinOrderPanel.tsx:541`). 표시 줄과 셈이 같은 글자를 쓴다. */
export const COIN_FEE_LABEL = '0.05%'

/**
 * 매수 수수료. **내림하지 않는다** — 코인 잔고 통화는 원화가 아닐 수 있어
 * (USDT 등) 1 단위 미만이 실제 금액이다. 종전 표시 줄(`estAmount * 0.0005`)이
 * 쓰던 식 그대로다.
 */
export function coinTradeFee(amount: number, rate: number = COIN_FEE_RATE): number {
  if (!Number.isFinite(amount) || amount <= 0) return 0
  const r = Number.isFinite(rate) && rate >= 0 ? rate : COIN_FEE_RATE
  return amount * r
}

/** 수수료까지 얹은 총 매수금액. */
export function coinBuyTotal(qty: number, price: number, rate: number = COIN_FEE_RATE): number {
  const amount = qty * price
  return amount + coinTradeFee(amount, rate)
}

/**
 * 이 예산으로 살 수 있는 **최대 수량**(표시 단위로 자르기 **전**의 연속값). 못 사면 0.
 *
 * ★자르는 것은 부르는 쪽이다★ 8자리 버림은 `coinPctQty` 가 매도 갈래
 * (`coinHoldPctQty`)와 **같은 한 벌**로 이미 하고 있다. 여기서 또 자르면 같은
 * 반올림 규칙이 두 곳에 생겨 갈라진다.
 */
export function coinBuyQtyForBudget(budget: number, price: number, rate: number = COIN_FEE_RATE): number {
  if (!Number.isFinite(budget) || !Number.isFinite(price)) return 0
  if (!(budget > 0) || !(price > 0)) return 0
  const r = Number.isFinite(rate) && rate >= 0 ? rate : COIN_FEE_RATE
  const raw = budget / (price * (1 + r))
  return Number.isFinite(raw) && raw > 0 ? raw : 0
}

/**
 * 화면 라벨 — **가정임을 밝힌다** (2026-09-06, 조각 ㋿¹⁹⁵ᶠ′³ᵇ¹).
 *
 * ★왜 바꿨나(실측 — 추측 0건)★ 종전 라벨은 「수수료 (0.05%)」로, 이 수가 **고객의
 * 거래소가 실제로 떼는 요율인 것처럼** 단정했다. 이 저장소에 거래소별 요율은
 * **0줄**이다 — 조각 ㋿¹⁹⁵ᶠ′³ᵇ¹ 이 시킨 대로 세 본 결과:
 * · `alpha-backend/app/api/routes/crypto.py` — `fee` **0줄**
 * · `app/core/venues.py` 의 `fee_taker_bps` — KRX·NXT 등 **주식 체결소**용이다
 * · `upbit_adapter.py:205`·`coinone_adapter.py:266` 의 `"fee"` — **입출금 내역** 필드다
 * · `ccxt_adapter.py`·`spot_ccxt_adapter.py` — `taker`/`maker`/`load_markets` **0줄**
 * 그래서 요율 표를 **만들지 않았다**(항목이 「없으면 지어내지 마라」고 못박았다).
 * 대신 이 수가 무엇인지를 정직하게 적는다 — 값은 한 자도 안 바뀐다.
 *
 * ★한 벌에서 파생한다★ 라벨을 두 벌로 적어 두면 요율을 고칠 때 갈라진다.
 */
export const COIN_FEE_ASSUMED_LABEL = `${COIN_FEE_LABEL} 가정`

/**
 * 매수 갈래에만 붙는 한 줄. [10/25/50/100%] 버튼의 수량이 **이 가정 요율로** 계산되므로,
 * 실제 요율이 더 높은 거래소·등급에서는 그 주문이 되돌아온다. 그때 고객이
 * 「왜 잔고가 있는데 잔액 부족인가」를 알 수 있어야 한다(§178).
 */
export const COIN_FEE_EXCHANGE_NOTE =
  `요율은 거래소가 최종 판정합니다 — 등급·메이커/테이커에 따라 ${COIN_FEE_LABEL} 보다 높으면 [100%] 매수가 잔액 부족으로 되돌아올 수 있습니다.`

/**
 * 이 회에 수수료 안내를 낼지.
 *
 * ★매도에는 붙이지 않는다★ 매도 % 는 **보유 수량**의 비율이라(`coinHoldPctQty`)
 * 요율이 달라도 수량이 잔고를 넘지 않는다 — 수수료는 받는 돈에서 나간다.
 * 매수만 예산을 나눠 쓰므로 요율이 틀리면 주문이 되돌아온다.
 * ★값이 0 인 회에는 말하지 않는다★ 종목·수량을 아직 안 넣어 예상 금액이 0 이면
 * 되돌아올 주문 자체가 없다 — 빈 화면에 경고를 세워 두지 않는다.
 */
export function coinFeeNote(input: { side: 'buy' | 'sell'; estAmount: number }): string | null {
  if (input.side !== 'buy') return null
  if (!Number.isFinite(input.estAmount) || input.estAmount <= 0) return null
  return COIN_FEE_EXCHANGE_NOTE
}

// ── 거래소가 공시한 요율을 쓸 수 있는 회 ────────────────────────────────────
//  (2026-09-06, 조각 ㋿¹⁹⁵ᶠ′³ᵇ¹′)
//
// ★위 「가정」은 이제 마지막 수단이다★ 직전 조각 ㋿¹⁹⁵ᶠ′³ᵇ¹ 은 「거래소별 요율이
// 이 저장소에 0줄이라 지어내지 않는다」로 멈췄다. 그 뒤 실측(2026-09-06, 인증 없는
// 공개 API)으로 길을 하나 찾았다 — ccxt 의 마켓 표(`load_markets`)에 **거래소가 스스로
// 공시한** 심볼별 `taker` 가 들어 있고, 백엔드 `/api/futures/ticker` 가 `fetch_ticker`
// 를 부르며 그 표를 **이미** 메모리에 올린다. 그래서 요청을 한 건도 더 내지 않고
// 실제 요율을 얻는다(`futures.py:market_fee`).
//
// ★왜 이 수가 돈이 되나★ 같은 실측에서 바이낸스 현물 BTC/USDT 테이커는 **0.1%** 로
// 이 앱의 가정(0.05%)의 두 배였다. [100%] 매수 수량은 이 요율로 계산되므로
// (`coinPctQty` → `coinBuyQtyForBudget`), 가정이 낮으면 그 주문은 거래소가
// 「잔액 부족」으로 되돌린다 — 고객이 겪던 바로 그 일이다.
//
// ★그래도 「고객이 낼 요율」이라 단정하지 않는다(§178)★ 이 값은 그 마켓의 **공시
// 테이커**다. 등급·수수료 할인·지정가(메이커) 체결이면 더 **낮아질 수 있다** —
// 낮아지는 쪽은 수량을 덜 잡을 뿐이라 주문이 되돌아오지 않는다. 문구가 그렇게 말한다.

/** 요율을 화면 글자로. `0.001 → '0.1%'` · 끝의 0 은 떼어 낸다. */
export function coinFeeRateLabel(rate: number): string {
  if (!Number.isFinite(rate) || rate < 0) return COIN_FEE_LABEL
  const pct = rate * 100
  // 소수 4자리면 0.0001%(=1e-6) 까지 적힌다 — 거래소 요율은 그보다 굵다.
  return `${parseFloat(pct.toFixed(4))}%`
}

export interface CoinFeeView {
  /** 셈에 쓸 요율. */
  rate: number
  /** 거래소가 공시한 값을 받았는가 — 못 받았으면 위 가정이다. */
  known: boolean
  /** 화면 라벨. 가정인 회에만 「가정」이 붙는다. */
  label: string
  /**
   * 가정인 회에 **기다리면 오는 값인지**(조각 ㋿¹⁹⁵ᶠ′³ᵇ¹′ᵃ¹). 안내 문장이 갈린다.
   * 부르는 쪽이 안 알려 주면 종전과 같은 `'unavailable'` 이라 화면이 안 바뀐다.
   */
  source: CoinFeeSource
}

/**
 * 이 회에 쓸 요율 한 벌. **라벨·셈·안내가 전부 여기서 나온다** — 세 곳이 갈라지면
 * 화면이 스스로 모순된 두 수를 말하게 되고, 그것이 직전 조각들이 고친 병이다.
 *
 * `taker` 가 없거나(국내 3사는 ccxt 가 아니라 이 길이 안 닿는다) 값이 이상하면
 * 종전 가정 그대로다 — 그 회의 화면은 한 글자도 안 바뀐다.
 */
export function coinFeeView(
  taker: number | null | undefined,
  /**
   * 이 회에 공시 요율이 **올 수 있는 자리인가**(조각 ㋿¹⁹⁵ᶠ′³ᵇ¹′ᵃ¹). 글로벌 거래소 +
   * 종목을 고른 회만 참이다 — 국내 3사는 이 길로 요율이 오지 않는다(위 실측).
   * 값은 셈에 쓰지 않는다. **안내 문장만 갈린다.**
   */
  opts?: { expected?: boolean },
): CoinFeeView {
  if (typeof taker === 'number' && Number.isFinite(taker) && taker >= 0 && taker < 1) {
    return { rate: taker, known: true, label: coinFeeRateLabel(taker), source: 'published' }
  }
  return {
    rate: COIN_FEE_RATE,
    known: false,
    label: COIN_FEE_ASSUMED_LABEL,
    source: opts?.expected ? 'pending' : 'unavailable',
  }
}

/**
 * 공시 요율을 받은 회의 한 줄. 「거래소가 최종 판정한다」는 뜻은 위 가정 갈래와
 * 같지만, **틀릴 수 있는 방향이 반대**라 같은 문장을 쓰면 거짓이 된다:
 * 가정 갈래는 요율이 더 높아 주문이 되돌아올 수 있고, 이 갈래는 등급·할인으로
 * 더 낮아질 수 있을 뿐이다(수량을 덜 잡으므로 되돌아오지 않는다).
 */
export const COIN_FEE_PUBLISHED_NOTE =
  '거래소가 공시한 이 마켓의 테이커 요율입니다 — 등급·수수료 할인·지정가(메이커) 체결이면 실제로는 더 낮을 수 있습니다.'

/**
 * 수수료 안내 — 요율을 어디서 얻었는지에 따라 갈린다.
 * 매도·빈 화면에서 말하지 않는 규칙은 `coinFeeNote` 그대로다(그 함수를 그대로 탄다).
 */
export function coinFeeNoteFor(
  input: {
    side: 'buy' | 'sell'
    estAmount: number
    known: boolean
    /**
     * 가정인 회의 원인(조각 ㋿¹⁹⁵ᶠ′³ᵇ¹′ᵃ¹). 안 주면 종전 갈래 그대로라
     * 이 인자를 모르는 호출부의 화면은 한 글자도 안 바뀐다.
     */
    source?: CoinFeeSource
  },
): string | null {
  if (coinFeeNote({ side: input.side, estAmount: input.estAmount }) === null) return null
  const source: CoinFeeSource = input.source ?? (input.known ? 'published' : 'unavailable')
  if (source === 'published') return COIN_FEE_PUBLISHED_NOTE
  return source === 'pending' ? COIN_FEE_PENDING_NOTE : COIN_FEE_EXCHANGE_NOTE
}

// ── 「가정」에는 원인이 둘이고, 고객이 할 일이 다르다 ──────────────────────────
//  (2026-09-06, 조각 ㋿¹⁹⁵ᶠ′³ᵇ¹′ᵃ¹)
//
// ★먼저 쟀다(항목이 시킨 실측 — 추측 0건)★ `known === false` 회는 실제로 두 갈래다.
// · 공시 요율을 채우는 곳은 `fetchGlobalTickerAcross` **한 곳뿐**이고
//   (`coinmarket.ts:347` `rememberGlobalTaker`), 그것을 부르는 것은 종목바
//   (`StockInfoBar.tsx:132`, `isGlobalCoin` 갈래)와 차트다.
// · 주문패널이 memo 를 찾아보는 열쇠 `feeSymbol` 은 `isGlobal && selectedStock?.code`
//   일 때만 만들어진다(`CoinOrderPanel.tsx:205`). 국내 3사(업비트·빗썸·코인원)는
//   `assetClass` 가 `spot`·`futures` 가 아니라 **열쇠 자체가 null** 이다 —
//   즉 기다려도 이 길로는 요율이 **영영 안 온다**.
// 그런데 종전 화면은 두 갈래에 **같은 한 줄**(`COIN_FEE_EXCHANGE_NOTE`)을 냈다.
// 글로벌 고객은 5초만 기다렸다 다시 누르면 실제 요율로 계산되는데 그 말을 못 들었고,
// 국내 고객은 오지 않을 값을 기다릴 수도 있었다.
//
// ★「곧 온다」고 단정하지 않는다(§178)★ 글로벌이라도 시세가 실패한 회·요율 칸을
// 안 싣는 옛 빌드 백엔드에서는 끝내 안 올 수 있다. 그래서 문장은 **관측한 사실**
// (아직 못 받았다)과 **조건**(시세가 들어온 뒤)만 말한다.

/** 이 회의 요율이 어디서 왔는가. `pending` 만 기다릴 값이 있다. */
export type CoinFeeSource = 'published' | 'pending' | 'unavailable'

/**
 * 아직 못 받은 회. **고객이 할 수 있는 일이 있다** — 시세가 들어온 뒤 다시 누르면
 * 공시 요율로 계산된다(패널이 조각 ㋿¹⁹⁵ᶠ′³ᵇ¹′ᵃ 의 구독으로 그 값을 이미 본다).
 * 되돌아오는 이유는 아래 `COIN_FEE_EXCHANGE_NOTE` 와 같은 말이라 글자를 맞춘다.
 */
export const COIN_FEE_PENDING_NOTE =
  `이 마켓의 공시 요율을 아직 받지 못해 ${COIN_FEE_LABEL} 로 가정하고 계산했습니다 — 가정보다 실제 요율이 높으면 [100%] 매수가 잔액 부족으로 되돌아옵니다. 시세가 들어온 뒤 다시 누르면 공시 요율로 계산합니다.`

// ── 요율이 뒤늦게 들어오면 수량 칸이 옛 가정으로 남는다 ──────────────────────────
//  (2026-09-06, 조각 ㋿¹⁹⁵ᶠ′³ᵇ¹′ᵃ¹¹)
//
// ★고치기 전에 무엇이 틀렸나(실측 — 추측 0건)★
//   고객이 `pending` 회에 [100%] 를 누르면 `coinPctQty` 가 가정 0.05% 로 수량을 잡아
//   `setQty` 한다(`CoinOrderPanel.tsx:518`). 몇 초 뒤 종목바가 공시 0.1% 를 남기면
//   조각 ㋿¹⁹⁵ᶠ′³ᵇ¹′ᵃ 의 구독이 패널을 깨워 **수수료 줄과 안내만** 공시 갈래로 바뀐다 —
//   **수량 칸은 그대로다.** 그 순간 화면은 「거래소가 공시한 … 테이커 요율입니다」라
//   말하면서 그 요율로 계산되지 **않은** 수량을 세워 두고, 그 주문은 거래소가
//   「잔액 부족」으로 되돌린다. 직전 조각이 넣은 `pending` 안내는 **누를 때**의 말이라
//   이 자리를 덮지 못한다.
//
// ★수량을 자동으로 다시 잡지 않는다★ 항목이 못박은 그대로다 — 고객이 손으로 고친
//   수량까지 덮어쓴다. 화면은 **말만** 한다. 다시 누를지는 고객이 정한다.
//
// ★기억할 자리를 먼저 셌다 — 있는 줄 알았던 자리가 못 쓴다★
//   항목은 「`pctNotice` 가 이미 쓰는 `basis` 굳히기 한 벌(`lib/coinPctNoticeScope`)이
//   있는지부터 세고, 있으면 **새 상태 없이** 세워라」고 했다. 세 보니 그 상자는
//   `CoinOrderPanel.tsx:91` 의 `useEffect` 가 **`selectedStock?.price` 를 의존성에 두고**
//   매 회 `setPctNoticeRaw(null)` 로 비운다. 코인 시세는 초당 여러 틱이라 그 기억은
//   공시 요율이 오기(최대 5초) 전에 사라진다 — **이 자리에는 못 쓴다.** 그래서 이
//   조각은 상자 하나를 새로 둔다(`CoinPctFill`). 정직하게 적는다.

/** % 버튼이 **매수** 수량을 채운 회의 기억 — 그때 무엇으로 계산했는가. */
export interface CoinPctFill {
  /** 그때 채워 넣은 수량 문자열 **그대로**. 지금 칸과 다르면 고객이 손으로 고친 것이다. */
  qty: string
  /** 그때 셈에 쓴 요율(`coinFeeView().rate`). */
  rate: number
  /** 그 요율이 가정이었는가(`!coinFeeView().known`). 문장이 갈린다 — 공시를 가정이라 부르지 않는다. */
  assumed: boolean
  /** 그때의 종목 코드. 종목이 바뀌면 이 수량 이야기는 더 이상 이 화면 것이 아니다. */
  code: string
}

/**
 * 수량 칸이 **지금 요율보다 낮은 요율**로 계산된 값인지 — 그럴 때만 한 줄을 낸다.
 *
 * ★말하지 않는 회(전부 「틀린 말이 되기 때문」이다)★
 * · 매도 — `coinHoldPctQty` 는 보유 수량의 %라 요율이 셈에 아예 안 든다.
 * · 아직 공시를 못 받은 회(`known === false`) — 그 회의 참말은 `COIN_FEE_PENDING_NOTE` 다.
 * · 종목이 바뀐 회 — 그 수량은 이 마켓 이야기가 아니다.
 * · 수량을 손으로 고친 회 — 화면의 수는 더 이상 % 버튼이 넣은 값이 아니다.
 * · 요율이 **같거나 낮아진** 회 — 수량을 덜 잡은 것이라 주문이 되돌아오지 않는다.
 *   되돌아오지 않는 일에 경고를 세우지 않는다.
 */
export function coinFeeStaleQtyNote(input: {
  fill: CoinPctFill | null | undefined
  /** 지금 수량 칸의 문자열. */
  qtyNow: string
  /** 지금 고른 종목 코드. */
  codeNow: string | null | undefined
  side: 'buy' | 'sell'
  /** 지금 회의 요율 한 벌(`coinFeeView`). */
  rateNow: number
  known: boolean
}): string {
  const { fill } = input
  if (!fill) return ''
  if (input.side !== 'buy') return ''
  if (!input.known) return ''
  if (!Number.isFinite(input.rateNow) || !Number.isFinite(fill.rate)) return ''
  if ((input.codeNow ?? '') !== fill.code) return ''
  if (input.qtyNow !== fill.qty) return ''
  if (!(input.rateNow > fill.rate)) return ''
  const was = fill.assumed
    ? `${coinFeeRateLabel(fill.rate)} 가정으로`
    : `${coinFeeRateLabel(fill.rate)} 로`
  return `위 수량은 ${was} 계산한 값입니다 — 이 마켓의 공시 요율은 ${coinFeeRateLabel(input.rateNow)} 라 그대로 주문하면 잔액 부족으로 되돌아올 수 있습니다. % 버튼을 다시 눌러 주세요.`
}
