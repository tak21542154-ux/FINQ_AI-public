/**
 * backtestProfitText — 백테스트(트레이닝) 결과의 손익을 **원 단위를 잃지 않고** 적는다.
 *
 * ★왜 있나 — 지어낸 문제가 아니다★
 * `TrainingSystem.tsx` 는 손익을 `Math.round(profit / 10000)만` 으로 찍었다. 이 화면의
 * 기본 파라미터(`DEFAULT_PARAMS`)는 종목당 투자금 500,000원 · 최대 3차 · 3차부터 4배 ·
 * 목표수익률 5% 다. 그러면 1차 투입은 500,000 × 1/6 ≈ **83,333원**이고 목표선에서 팔면
 * 한 거래 손익이 ≈ **4,166원** — `Math.round(0.4166)` = 0 이라 화면에는 **`+0만`** 이 뜬다.
 * 같은 행 수익률 칸은 `+5.00%` 라고 말한다. 고객은 **기본값 그대로 돌린 백테스트가
 * 얼마를 벌었는지 한 건도 읽을 수 없었다.**
 *
 * 반대쪽도 있다 — `Math.round` 는 **올림**이다. 5,000원 손익이 `+1만`(2배)으로 커진다.
 * 그래서 여기서는 반올림을 쓰지 않고 **버림(`Math.trunc`)** 한다. 축약이 원값보다
 * 커지는 일이 없어야 한다.
 *
 * ★이건 §178(실제 돈 부풀림) 자리가 아니다★ 이 숫자는 `POST /api/backtest/run` 의
 * **과거 시뮬레이션**이지 실계좌·모의계좌 실적이 아니다(08:4x 회차가 이미 그렇게 판정했다).
 * 여기서 고치는 것은 **읽을 수 없음**이다 — 값이 있는데 화면이 `0` 이라고 말하는 것.
 *
 * ★`tabProfitText` 를 쓰지 않는 이유★ 그쪽은 탭줄용 `K`/`M` 축약이라 이 화면의 `만`
 * 표기와 단위가 다르다. 한 화면 안에서 손익만 `K` 로 적으면 더 못 읽는다.
 */

/** 단위 없이 `만`/`억` 으로 줄일 때 소수 1자리까지 **버림**해 본문을 만든다. */
function shortBody(abs: number, div: number): string {
  const tenths = Math.trunc((abs / div) * 10)
  const whole = tenths / 10
  const digits = tenths % 10 === 0 ? 0 : 1
  return whole.toLocaleString('ko-KR', {
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  })
}

/**
 * 표·카드에 찍는 짧은 손익 문자열. 단위를 항상 붙인다 —
 * 1만원 미만은 `만` 으로 줄일 수 없어 원 단위로 적어야 하는데, 단위가 없으면
 * `+4,166` 이 4,166원인지 4,166만원인지 구별되지 않는다.
 *
 * - 값을 못 받았으면(`NaN`/`Infinity`) `—` — 0 으로 위장하지 않는다.
 * - |값| < 10,000 → `+4,166원`
 * - |값| < 1억 → `+8.3만원` (소수 1자리 버림, 딱 떨어지면 `+45만원`)
 * - 그 이상 → `+1.2억원`
 */
export function backtestProfitText(value: number): string {
  if (!Number.isFinite(value)) return '—'

  const sign = value >= 0 ? '+' : '-'
  const abs = Math.abs(value)

  if (abs < 10_000) return `${sign}${Math.trunc(abs).toLocaleString('ko-KR')}원`
  if (abs < 100_000_000) return `${sign}${shortBody(abs, 10_000)}만원`
  return `${sign}${shortBody(abs, 100_000_000)}억원`
}

/**
 * 같은 칸의 hover 원값(`title`). 축약본과 **같은 판정**을 써야 한다 —
 * 화면은 `—` 인데 hover 는 `+0원` 이라고 말하면 둘이 어긋난다.
 */
export function backtestProfitTitle(value: number): string {
  if (!Number.isFinite(value)) return '백테스트 손익 — (값을 받지 못했다)'
  const won = Math.trunc(value)
  return `백테스트 손익 ${won >= 0 ? '+' : ''}${won.toLocaleString('ko-KR')}원`
}
