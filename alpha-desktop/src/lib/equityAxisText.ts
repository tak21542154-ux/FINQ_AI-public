/**
 * 모의투자 자산곡선(`PaperEquityChart`) y축 눈금에 찍을 문자열.
 *
 * ★왜 따로 뺐나★ 이 컴포넌트 안에 있던 `compactWon()` 은 **원화 전용**이었다.
 * 파일 머리의 주석이 "달러 계좌의 총자산 $6,998.45 가 '6,998원' 으로 나왔다"며
 * 요약 타일을 공용 `paperMoney` 로 고쳐 놓았는데, **같은 화면의 y축은 그대로 남아
 * 있었다.** 달러 모의계좌(해외주식·글로벌 현물/선물, 시드 $7,000)에서 실제로:
 *
 *  ① 자산이 $10,000 을 넘으면 `abs >= 10_000` 갈래에 걸려 `$10,500` 이 **`1만`**
 *     으로 찍힌다 — 금액도 통화도 틀렸다.
 *  ② 그 갈래는 눈금 셋($10,479 / $10,500 / $10,521)을 **전부 같은 `1만`** 으로
 *     뭉갠다. 축이 「변동 없음」이라고 말하는데 선은 올라가 있다(§178).
 *  ③ $10,000 미만이면 단위가 아예 안 붙어 `6,998` 로 나온다 — 원화로 읽힌다.
 *
 * 그래서 두 가지를 함께 판정한다:
 *  - **통화** — 자산군에서 받은 `currency` 로 `$` / `억·만·원` 을 가른다.
 *  - **눈금 간격(`gap`)** — 이웃 눈금과의 차이가 한 단위보다 작으면 소수를 늘려
 *    **같은 글자로 뭉개지지 않게** 한다. 축이 셋 다 같은 값을 찍으면 그것은
 *    읽을 수 없는 축이 아니라 **틀린 축**이다.
 *
 * 반올림하지 않고 **0 쪽으로 절사**한다 — 조각 ㋐(`tabProfitText`)·㋔
 * (`ProfitTrendChart`)과 같은 방향이다. 같은 화면의 요약 타일(`paperMoney`)이
 * 원값을 그대로 주므로, 축이 그보다 큰 값을 말하면 안 된다.
 */
export type EquityAxisCurrency = 'KRW' | 'USD'

/** 이웃 눈금과 `gap` 만큼 떨어져 있을 때, `unit` 단위에서 필요한 소수 자릿수(0~2). */
function decimalsFor(gap: number, unit: number): number {
  const g = Math.abs(gap) / unit
  if (!Number.isFinite(g) || g >= 1) return 0
  if (g >= 0.1) return 1
  return 2
}

/** 0 쪽으로 절사해 `decimals` 자리까지 남긴 문자열(천단위 콤마 포함). */
function truncText(abs: number, unit: number, decimals: number): string {
  const scale = 10 ** decimals
  const scaled = Math.trunc((abs * scale) / unit)
  const whole = Math.trunc(scaled / scale)
  if (decimals === 0) return whole.toLocaleString('en-US')
  const frac = Math.abs(scaled) - Math.abs(whole) * scale
  return `${whole.toLocaleString('en-US')}.${String(frac).padStart(decimals, '0')}`
}

export function equityAxisText(value: number, gap: number, currency: EquityAxisCurrency): string {
  if (!Number.isFinite(value)) return '—'
  const sign = value < 0 ? '-' : ''
  const abs = Math.abs(value)
  if (currency === 'USD') {
    // 달러는 축약 단위가 없다. 자릿수만 눈금 간격에 맞춘다($7,014 / $6,998.45).
    return `${sign}$${truncText(abs, 1, decimalsFor(gap, 1))}`
  }
  if (abs >= 100_000_000) return `${sign}${truncText(abs, 100_000_000, Math.max(decimalsFor(gap, 100_000_000), 2))}억`
  if (abs >= 10_000) return `${sign}${truncText(abs, 10_000, decimalsFor(gap, 10_000))}만`
  return `${sign}${truncText(abs, 1, decimalsFor(gap, 1))}원`
}

/**
 * 이웃 눈금이 없는 **단일 금액**의 축약 표기(자산 배분 도넛 중앙 '총 평가금액' 등).
 *
 * ★왜 필요했나 — 조각 ㋔‴★ `AssetAllocationChart` 중앙은
 * `Math.round(total / 10_000)만` 이었다. **바로 옆 범례가 같은 값을 원 단위로
 * 정확히(`12,345,678원`) 찍는데** 중앙만 반올림해 `1,235만`(= 12,350,000) 으로
 * 올라갔다 — 같은 패널에서 중앙이 범례보다 **큰 돈**을 말했다. 10,000원 미만은
 * 단위가 아예 안 붙어 `6,998` 로 나왔다(위 ③ 과 같은 증상).
 * 그래서 축과 **같은 판정**을 쓴다: 0 쪽으로 절사하고 단위를 반드시 붙인다.
 *
 * 눈금이 하나뿐이라 '이웃과의 간격' 이 없다 — `gap` 에 값 자신을 넘겨
 * `decimalsFor` 가 한 단위 이상(=소수 0자리)으로 판정하게 한다. 억 갈래만
 * `equityAxisText` 안에서 소수 2자리가 강제된다(1.23억).
 */
export function compactMoneyText(value: number, currency: EquityAxisCurrency = 'KRW'): string {
  return equityAxisText(value, value, currency)
}
