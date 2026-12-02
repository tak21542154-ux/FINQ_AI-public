/**
 * ★전략 등록 폼이 «이 계좌 예수금으로는 이 전략이 다 안 들어간다» 를 등록 전에 말한다
 *   (2026-10-16 · 조각 `ᵈʳᵛ-ˢᵗʳᵈᵉᵖ`)★
 *
 * ── 왜 생겼나 (실측 — 추측 0건, 소스로 셌다) ───────────────────────────────
 * ⑴ ★엔진은 예수금을 ⟪한 번도⟫ 보지 않는다★
 *    `git grep -n "예수금\|주문가능금액\|deposit" app/engine/scheduled_strategy_engine.py`
 *    ⇒ ★0건★. 엔진이 매수 전에 거는 것은 라이선스 한도(`_blocked_by_license_limit`·
 *    `_limit_blocks_buy`)뿐이다 — 돈이 있는지는 ⟪증권사가 거절할 때⟫ 알게 된다.
 * ⑵ ★폼도 0글자였다★ `StrategyForm.tsx` 에서 `deposit` grep ⇒ ★0건★. 그 폼은
 *    「예상필요금액 약 3,500,000원」을 **적기만** 하고(`:1922`) 계좌에 그 돈이 있는지
 *    견주지 않았다. 그래서 예수금 50만원 계좌에 1회 투입 300만원짜리 전략이
 *    ★아무 경고 없이★ 등록됐고, 전략은 「감시중」으로 돌다가 조건이 맞는 순간
 *    증권사에서 되돌아왔다. 고객이 그 사실을 읽는 자리는 **막힌 뒤** 카드의
 *    `last_check_note` 뿐이다.
 * ⑶ ★같은 앱의 ⟪수동 주문⟫ 은 이미 말한다★ `orderConfirmCapacity` 가 확인창에서
 *    「예수금 … 로 … 최대 N주」 + 「주문가능금액 부족」을 적는다(조각 ⓟ¹ᵐ²).
 *    즉 ⟪한 화면 안에서⟫ 수동 주문은 견주고 전략 등록은 안 견줬다 — 이 줄이 그 어긋남을
 *    메운다. 거절 낱말도 그쪽 한 벌(`CAPACITY_BUY_REJECT`)을 그대로 쓴다.
 *
 * ── §178 — 모르면 침묵한다 ────────────────────────────────────────────────
 * 아래 중 하나라도 걸리면 ★0픽셀★ 이다. 「예수금이 넉넉하다」로 바꿔 적지 않는다.
 *   · 금액을 모른다(`amountKnown=false` — 국내 선물·옵션의 1회 투입은 계약 수다)
 *   · 1회 투입이 **원**이 아니다(해외주식·글로벌은 달러 — 환율을 지어내지 않는다)
 *   · 국내주식 계좌가 아니다(이 예수금은 ★키움 브리지 국내주식 계좌⟫ 의 것이다)
 *   · 예수금을 한 번도 못 받았다(`depositLoaded=false` — 그때 `deposit` 은 초기값 0 일 뿐)
 *   · ★브리지가 그 숫자의 칸 이름을 밝히지 않았다★(`depositFieldTrust` ⇒ `orderable`
 *     이 아니면 침묵) — 옛 브리지는 **계좌 총액**(현금+주식평가)을 `deposit` 에 싣는다.
 *     그 수로 「예수금이 모자랍니다」를 적으면 ⟪없는 문제⟫ 를 만드는 것이다.
 *   · ★그 예수금이 이 전략이 붙는 계좌의 것이 아니다★ 브리지는 한 번에 키움 한 계좌만
 *     보고(`bridgeAccountNo`), 이 폼은 **활성 인스턴스**로 등록한다 — 계좌번호가
 *     맞아떨어지는 회에만 말한다(`bridgeBalance.pickBridgeAccount` 와 같은 규율).
 *   · 넘치지 않는다 · 회차 금액이 하나도 안 읽힌다
 *
 * ★수수료를 셈에 넣지 않는다★ 견주는 것은 ⟪매입금액⟫ 뿐이다. 수수료까지 더하면 실제로는
 *   **더 일찍** 모자랄 수 있는데, 그 방향은 ⟪말을 덜 하는 쪽⟫ 이라 거짓 경고가 되지 않는다.
 *   요율은 계좌마다 다르고(`stockTradeFee` 머리주석) 전략 주문은 이 앱이 수량을 정하지도
 *   않는다 — 안 쓴 요율로 수를 지어내지 않는다.
 *
 * ★막지 않는다★ 등록을 가로막지 않고 저장되는 값도 0글자 바뀌지 않는다 — 예수금은 조회
 *   ⟪시점⟫ 의 값이고 차수는 며칠에 걸쳐 나갈 수 있어(입금·매도가 그 사이에 들어온다)
 *   이 줄로 등록을 막으면 낼 수 있는 고객이 못 낸다. 판정은 증권사가 한다.
 */

import { isOrderableDeposit } from './depositFieldTrust'
import { CAPACITY_BUY_REJECT } from './orderConfirmCapacity'
import { normalizeAccountNo } from './bridgeBalance'

/**
 * ★§178 문턱만 모은 칸들 — ⟪견줄 수 있는 예수금인가⟫ 를 가르는 데 쓰는 것 전부★
 *
 * 한 종목의 차수를 세는 이 파일(`strategyDepositShortfall`)과 ⟪여러 종목의 1차⟫ 를
 * 세는 형제(`batchDepositNote`)가 ★같은 문턱★ 을 써야 한다 — 그래서 따로 두었다.
 * (문턱이 갈라지면 한 앱의 다섯 화면이 같은 계좌를 두고 다른 말을 한다.)
 */
export interface StrategyDepositGateInput {
  /** 금액을 아는 회인가 — `computeDcaPreview().amountKnown`. */
  amountKnown: boolean
  /** 1회 투입 단위. 'krw' 가 아니면 원 예수금과 견줄 수 없다. */
  sizeType: 'krw' | 'usdt' | 'shares'
  /** 이 전략이 붙는 계좌의 자산군. 국내주식(`stock`)만 이 예수금의 몫이다. */
  assetClass?: string | null
  /** 브리지 `/balance` 의 예수금(원). 주문 패널 기준 상자·% 버튼이 보는 그 값. */
  deposit?: number | null
  /** 예수금을 한 번이라도 받은 적이 있는가. false 면 `deposit` 은 초기값 0 일 뿐이다. */
  depositLoaded?: boolean | null
  /** 브리지가 밝힌 `deposit` 의 칸 이름. `null` = 옛 브리지(이름 미확인) → 침묵. */
  depositField?: string | null
  /** 이 전략이 붙는 계좌번호(`TradingInstance.accountNo`). 없으면 침묵. */
  accountNo?: string | null
  /** 브리지가 **지금 로그인해 있는** 계좌번호(`store.bridgeAccountNo`). 없으면 침묵. */
  bridgeAccountNo?: string | null
}

export interface StrategyDepositInput extends StrategyDepositGateInput {
  /** 회차별 매입금액(원) — `dcaPreview.computeDcaPreview().rows[].amount` 그대로. */
  tierAmounts: readonly number[]
}

export interface StrategyDepositShortfall {
  /** 금액이 읽힌 회차 수. */
  tiers: number
  /** 예수금 안에서 끝나는 차수(0 = 1차부터 넘는다). */
  fitTiers: number
  /** 1차 매입금액(원). */
  firstAmount: number
  /** 모든 회차를 채웠을 때의 매입금액 합(원). */
  total: number
  /** 견준 예수금(원). */
  deposit: number
}

/** 수로 읽히는 양수만 금액으로 쓴다. 0·음수·NaN·문자열은 「모름」이다. */
function positiveOrNull(value: unknown): number | null {
  if (typeof value !== 'number' || !Number.isFinite(value)) return null
  return value > 0 ? value : null
}

/** 원 표기는 수동 주문 쪽 문장이 쓰는 꼴 그대로다(`orderConfirmCapacity.won`). */
export function depositWon(v: number): string {
  return `${Math.floor(v).toLocaleString()}원`
}

/**
 * ★§178 문턱 하나로 — 넘으면 ⟪견줄 수 있는 예수금(원)⟫, 하나라도 걸리면 `null`★
 *
 * 머리주석의 「모르면 침묵한다」 목록이 ⟪여기 한 군데⟫ 에 있다. 한 종목의 차수를
 * 세는 `strategyDepositShortfall` 과 ⟪여러 종목의 1차⟫ 를 세는 형제
 * (`batchDepositNote`)가 이것을 같이 부른다 — 사본 0줄이다.
 *
 * ★식은 한 글자도 안 바뀌었다★ 2026-10-16 까지 `strategyDepositShortfall` 안에
 * 있던 일곱 줄을 ⟪옮기기만⟫ 했다(순서·여유·비교 모두 그대로).
 */
export function comparableDeposit(input: StrategyDepositGateInput): number | null {
  if (!input.amountKnown) return null
  if (input.sizeType !== 'krw') return null
  // 이 예수금은 키움 브리지 국내주식 계좌의 것이다 — 다른 자산군에 갖다 대지 않는다.
  if ((input.assetClass ?? 'stock') !== 'stock') return null
  if (input.depositLoaded !== true) return null
  // 칸 이름을 모르는 숫자로는 아무 말도 하지 않는다(옛 브리지 = 계좌 총액).
  if (!isOrderableDeposit(input.depositField)) return null

  const account = normalizeAccountNo(input.accountNo)
  const bridge = normalizeAccountNo(input.bridgeAccountNo)
  if (account === null || bridge === null || account !== bridge) return null

  const deposit = input.deposit
  if (typeof deposit !== 'number' || !Number.isFinite(deposit) || deposit < 0) return null
  return deposit
}

/**
 * 예수금으로 이 전략의 차수를 다 채울 수 있는가 — 못 채우면 그 수, 채우면 `null`.
 *
 * ★누계로 견준다★ 차수마다 따로 주문이 나가지만 ⟪쓴 돈은 돌아오지 않는다⟫ —
 * 1차가 나간 뒤 예수금은 그만큼 줄어 있으므로 2차는 남은 돈과 견뤄야 한다.
 * (라이선스 ⟪종목당⟫ 한도가 주문 단위로 견주는 것과 다른 자리다 — 그쪽은 한도가
 * 주문마다 다시 서고 이쪽은 ⟪같은 지갑⟫ 이다.)
 */
export function strategyDepositShortfall(input: StrategyDepositInput): StrategyDepositShortfall | null {
  const deposit = comparableDeposit(input)
  if (deposit === null) return null

  const amounts: number[] = []
  for (let i = 0; i < input.tierAmounts.length; i += 1) {
    const each = positiveOrNull(input.tierAmounts[i])
    if (each !== null) amounts.push(each)
  }
  if (amounts.length === 0) return null

  let cumulative = 0
  let fitTiers = 0
  for (let i = 0; i < amounts.length; i += 1) {
    cumulative += amounts[i]
    // 부동소수 오차로 ⟪딱 맞는⟫ 회를 모자란다고 하지 않는다(한도 쪽과 같은 여유).
    if (cumulative <= deposit * (1 + 1e-9)) fitTiers = i + 1
    else break
  }
  const total = amounts.reduce((s, v) => s + v, 0)
  if (fitTiers >= amounts.length) return null

  return { tiers: amounts.length, fitTiers, firstAmount: amounts[0], total, deposit }
}

/** 모자라면 한 줄, 아니면 `null`. */
export function strategyDepositNote(input: StrategyDepositInput): string | null {
  const s = strategyDepositShortfall(input)
  if (s === null) return null

  if (s.fitTiers === 0) {
    return (
      `⚠️ 1차 투입 금액 ${depositWon(s.firstAmount)}이 이 계좌에서 읽은 예수금 ${depositWon(s.deposit)}을 넘습니다 — ` +
      `${CAPACITY_BUY_REJECT} 1차부터 한 주도 들어가지 않습니다. ` +
      `예수금을 채우거나 1회 투입금을 줄여주세요.`
    )
  }
  return (
    `⚠️ ${s.tiers}개 회차를 다 채우면 ${depositWon(s.total)}이 필요한데 이 계좌에서 읽은 예수금은 ${depositWon(s.deposit)}입니다 — ` +
    `그 사이 입금·매도가 없으면 ${s.fitTiers}차까지만 들어가고 나머지 회차는 ${CAPACITY_BUY_REJECT} ` +
    `예수금을 채우거나 회차·배수를 줄여주세요.`
  )
}
