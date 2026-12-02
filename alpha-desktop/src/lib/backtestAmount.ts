/**
 * backtestAmount — 트레이닝 시스템의 금액 칸이 실제로 무엇인지 밝히는 한 벌.
 *
 * ★왜 있나★ 화면은 이 값을 '1회 매수금액' 이라 불렀지만, 백테스트 엔진
 * (`alpha-backend/app/engine/backtester.py`)은 그것을 `initial_amount` —
 * **그 종목에 배정하는 총 자본금** — 으로 받는다. 엔진의 매수 한 줄은
 *
 *     buy_amount = min(cash, initial_amount / max_rounds * multiplier)
 *
 * 이라서, 고객이 "1회 50만원 × 최대 3차 = 150만원" 으로 읽는 설정이 실제로는
 * "총 50만원, 회당 약 16.7만원" 이다. §178 — 숫자는 한 값도 바꾸지 않고
 * **엔진이 실제로 하는 일을 그대로 적어 보여준다.**
 */

/** 차수 하나에 들어가는 매수금액(엔진 계산을 그대로 따라간 것). */
export interface RoundBuy {
  /** 1부터 세는 차수. */
  round: number
  /** 그 차수에서 쓰는 금액(원). 남은 현금 한도에 걸리면 그만큼만. */
  amount: number
}

/**
 * 엔진이 차수마다 쓰는 금액을 그대로 따라 계산한다.
 *
 * 엔진과 같은 것: 회당 상한 `총액 / 최대차수 * 배수`, 남은 현금 한도(`min(cash, …)`),
 * 현금이 0 이 되면 더 사지 않는다.
 * 엔진과 다를 수 있는 것: 실제 체결은 `int(buy_amount / price)` 로 **수량이 정수 절사**되어
 * 이보다 조금 작다. 그 절사分이 현금으로 남기 때문에, 여기서 현금이 0 이 되어 멈춘 뒤에도
 * 엔진은 남은 잔돈으로 차수를 한 번 더 쓸 수 있다. 그리고 엔진은 **매수 신호가 난 날에만**
 * 산다 — 여기 나오는 차수 수는 "최대 여기까지" 이지 "반드시 여기까지" 가 아니다.
 *
 * ★실측(합성 하락 일봉 60개 · 50만원 · 최대 3차, 엔진 직접 호출)★
 *   배수 1배 → 163,140 / 163,744 / 163,779  (여기 계산: 166,666 × 3)
 *   배수 2배 → 331,718 / 163,744 / 4,530    (여기 계산: 333,333 + 166,667)
 *   배수 4배 → 494,858 / 5,117              (여기 계산: 500,000)
 * 뒤쪽의 4,530·5,117 이 바로 절사 잔돈이다 — 그래서 문구는 "모두 소진" 이 아니라
 * "거의 다 쓰고 나머지 차수는 남은 잔돈만" 이라고 적는다.
 *
 * 값을 읽을 수 없으면(0 이하·NaN) 빈 배열을 낸다 — 지어내지 않는다.
 */
export function perRoundBuyPlan(
  totalAmount: number,
  maxRounds: number,
  multiplier: number,
): RoundBuy[] {
  if (!Number.isFinite(totalAmount) || totalAmount <= 0) return []
  if (!Number.isFinite(maxRounds) || maxRounds < 1) return []
  if (!Number.isFinite(multiplier) || multiplier <= 0) return []

  const rounds = Math.floor(maxRounds)
  const cap = (totalAmount / rounds) * multiplier
  const plan: RoundBuy[] = []
  let cash = totalAmount

  for (let r = 1; r <= rounds; r += 1) {
    if (cash <= 0) break
    const amount = Math.min(cash, cap)
    plan.push({ round: r, amount })
    cash -= amount
  }
  return plan
}

function won(amount: number): string {
  return `${Math.floor(amount).toLocaleString('ko-KR')}원`
}

/**
 * 금액 칸 아래에 붙일 한 줄.
 *
 * ★두 가지를 반드시 말한다★
 *  ① 이 금액은 종목 하나에 들어가는 **전부**다(차수마다 이만큼이 아니다).
 *  ② 배수 때문에 최대 차수를 다 쓰지 못하면 **그 사실**을 말한다 — 고객이 3차로
 *     적어 두고 실제로는 1차에서 끝나는 것을 모르는 채로 두지 않는다.
 *
 * 값을 못 읽으면 빈 문자열을 낸다(빈 줄이 되어 화면이 예전과 같아진다).
 */
export function buyAmountNote(
  totalAmount: number,
  maxRounds: number,
  multiplier: number,
): string {
  const plan = perRoundBuyPlan(totalAmount, maxRounds, multiplier)
  if (plan.length === 0) return ''

  const rounds = Math.floor(maxRounds)
  const head = `이 금액이 종목 하나에 들어가는 전부입니다(차수마다 이만큼이 아닙니다).`
  const cap = (totalAmount / rounds) * multiplier

  if (plan.length < rounds) {
    return (
      `${head} 배수 ${multiplier}배가 적용되어 회당 한도가 ${won(cap)}인데 투자금이 ` +
      `${won(totalAmount)}뿐이라, 최대 차수를 ${rounds}차로 두어도 ${plan.length}차에서 ` +
      `거의 다 쓰고 나머지 차수는 남은 잔돈만 삽니다.`
    )
  }
  return (
    `${head} 매수 신호가 날 때마다 최대 ${rounds}차에 걸쳐 회당 ${won(cap)} 한도로 나눠 삽니다` +
    `(체결 수량 정수 절사로 실제는 이보다 조금 작습니다).`
  )
}
