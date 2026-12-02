/**
 * orderQtyText — 호가창 **잔량 칸**의 주식수 표기.
 *
 * ★왜 있나 — 지어낸 문제가 아니다(조각 ㋸⁗³ᵐ⁸ᵖ 의 실측)★
 * 호가 잔량 칸은 폭이 **px 고정**(`useLayoutStore` COL_MIN_LEFT=140 · compact 170 ·
 * wide-chart 180 · 기본 200 · COL_MAX_LEFT=340)인데 글자는 rem 이라 접근성 배율을
 * 그대로 따라간다. 앞 회차가 Electron 오프스크린으로 5폭 × 4배율 × 6잔량 × 매도/매수
 * = **240칸을 재 154칸이 잘렸다**(기본 200px·100% 에서도 잘린다). 열 비율을 넓히는
 * 안은 **재고 버렸다** — 가격 칸이 `whitespace-nowrap` + min-content 라 `fr` 은 그
 * 뒤 여백만 나눠, `2fr/0.001fr/2fr` 로 밀어도 154→142칸뿐이다. 즉 **비율로는 안
 * 풀리고 문자열 길이를 줄여야 한다.**
 *
 * ★있는 축약을 재사용하지 못한 이유★ 이 코드베이스에 만/억 축약이 이미 세 벌 있다 —
 * `backtestProfitText`(`+8.3만원`) · `donutLegendText`(`…원`) ·
 * `equityAxisText.compactMoneyText`(`1,234만` / 1만 미만은 `6,998원`). 셋 다 **돈
 * 전용**이라 주식수에 그대로 걸면 잔량이 `원` 을 달고 나온다. 그래서 한 벌을 새로
 * 두되 **절사 방향은 그것들과 맞춘다**(0 쪽으로 버림 — 축약이 원값보다 커지면 안 된다).
 *
 * ★코인 잔량은 여기 오지 않는다★ `0.00004509`(BTC 실측값)를 줄이는 것은 값을 지우는
 * 것이다(§178 — `formatCoinQty` 가 존재하는 이유가 그것이다). 코인은 종전대로
 * `formatCoinQty` + `title` 로 간다.
 *
 * ★표시와 `title` 은 반드시 갈라 쓴다★ 축약은 자릿수를 버리므로, 원값을 읽을 자리가
 * 화면 어딘가에 남아 있어야 한다. 호출부(`OrderBook`·`MultiOrderbook`)의 `title` 은
 * `stockQtyExact` 를 쓴다.
 */

/** `unit` 단위로 0 쪽 절사. 본체가 100 이상이면 소수를 버린다(`1,234만` 이 `1,234.5만` 보다 짧다). */
function shortBody(abs: number, unit: number): string {
  const tenths = Math.trunc((abs / unit) * 10)
  const whole = tenths / 10
  // 본체가 100 이상이면 소수를 버린다(`1,234만` 이 `1,234.5만` 보다 짧다).
  // ★`maximumFractionDigits: 0` 은 **반올림**이라 여기 쓰면 안 된다★ 1,234.5 가
  //   `1,235만` 으로 커진다 — 축약이 원값보다 커지면 안 된다.
  if (whole >= 100 || tenths % 10 === 0) return Math.trunc(whole).toLocaleString('en-US')
  return whole.toLocaleString('en-US', { minimumFractionDigits: 1, maximumFractionDigits: 1 })
}

/**
 * 호가 잔량 칸에 찍을 **짧은** 주식수. 가장 긴 결과가 `9,999만`·`123.4만` 으로 7자를
 * 넘지 않는다(종전 `1,234,567` 은 9자였다).
 *
 * - 값을 못 받았으면 `—` — 0 으로 위장하지 않는다(§178).
 * - 1만 미만 → `9,999` (원값 그대로. 여기서 줄이면 잃는 것만 있다)
 * - 1억 미만 → `12.8만` · `1,234만` (소수 1자리 **버림**)
 * - 그 이상 → `1.2억`
 */
export function stockQtyShort(v: number): string {
  if (!Number.isFinite(v)) return '—'
  const sign = v < 0 ? '-' : ''
  const abs = Math.abs(v)
  if (abs < 10_000) return `${sign}${Math.trunc(abs).toLocaleString('en-US')}`
  if (abs < 100_000_000) return `${sign}${shortBody(abs, 10_000)}만`
  return `${sign}${shortBody(abs, 100_000_000)}억`
}

/** 같은 칸의 hover 원값(`title`). 축약본과 **같은 판정**을 쓴다 — 화면은 `—` 인데 hover 만 `0` 이면 둘이 어긋난다. */
export function stockQtyExact(v: number): string {
  if (!Number.isFinite(v)) return '—'
  return v.toLocaleString('en-US')
}
