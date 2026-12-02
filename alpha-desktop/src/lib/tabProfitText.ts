/**
 * 인스턴스 탭줄 '오늘 수익' 칸에 찍을 문자열.
 *
 * ★왜 따로 뺐나★ 이 계산은 §178(정직) 자리다 — 화면이 실제 손익보다 큰 값을 보여주면
 * 안 된다. `InstanceTabBar.tsx` 안 JSX 삼항식에 있던 동안 두 가지가 틀려 있었다:
 *
 *  ① **반올림이라 부풀었다.** 옛 코드는 `(v / 1000).toFixed(0) + 'K'` 라
 *     12,900원을 `+13K` 로 찍었다. 고객이 실제보다 100원 더 벌었다고 읽는다.
 *  ② **음수는 축약이 아예 안 걸렸다.** 조건이 `v >= 1000` 이어서 손실은 else 로 빠져
 *     `-1,234,567` 처럼 통째로 찍혔다. 탭 이름칸이 `max-w-[160px]` 인 좁은 탭줄에서
 *     이 한 칸이 ≈72px(`text-xxs` 12px 모노 10자)를 먹어 뒤 탭을 밀어냈다.
 *
 * 규칙:
 *  - 1,000 미만은 그대로 천단위 콤마(옛 동작과 같다).
 *  - 1,000 이상은 `K`, 1,000,000 이상은 `M`. **0 쪽으로 절사**한다(내림이 아니다 —
 *    음수도 크기를 부풀리지 않아야 하므로 `-12,900` 은 `-12.9K` 다).
 *  - 소수 첫째 자리가 0이면 떼어 `+13K` 로 짧게 쓴다(13,000원은 실제로 딱 13K다).
 *  - 부호는 이 함수가 붙인다. 원값은 탭의 `title` 이 `82a73403e` 부터 이미 보여준다.
 *
 * 절사는 정수 공간에서 한다 — `(v/1000)*10` 로 하면 부동소수 오차로 한 칸 아래로
 * 떨어질 수 있다. `(abs*10)/단위` 는 원 단위 정수에서 나눗셈 결과가 정확히 표현된다.
 */
export function tabProfitText(value: number): string {
  if (!Number.isFinite(value)) return '—'

  const sign = value >= 0 ? '+' : '-'
  const abs = Math.abs(value)
  if (abs < 1000) return `${sign}${abs.toLocaleString()}`

  const unit = abs >= 1_000_000 ? 'M' : 'K'
  const div = unit === 'M' ? 1_000_000 : 1000
  const tenths = Math.trunc((abs * 10) / div)
  const body = tenths % 10 === 0 ? String(tenths / 10) : (tenths / 10).toFixed(1)
  return `${sign}${body}${unit}`
}

/**
 * 같은 칸의 hover 원값(`title`). 축약본과 **같은 판정**을 써야 한다 —
 * 화면은 `—` 인데 hover 는 `undefined.toLocaleString()` 로 터지면 탭줄이 통째로 죽는다
 * (`todayProfit` 을 `x.todayProfit || 0` 으로 받는 자리가 이미 있다: `UnifiedDashboard.tsx:241`).
 */
export function tabProfitTitle(value: number): string {
  if (!Number.isFinite(value)) return '오늘 수익 — (아직 못 받았다)'
  return `오늘 수익 ${value >= 0 ? '+' : ''}${value.toLocaleString()}원`
}
