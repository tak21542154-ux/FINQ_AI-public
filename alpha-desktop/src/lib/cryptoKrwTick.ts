/**
 * cryptoKrwTick — **원화(KRW) 마켓 코인**의 호가 단위(tick) 규칙 (순수 · PC)
 *
 * ★왜 있나 — BACKLOG ⓡ-1ᵇ¹ᵇ′ 「코인·국내선물 주문 패널은 아직 안 셌다」★
 * 세러 갔더니 `CoinOrderPanel.tsx` 안에 **네 번째 호가표**가 따로 적혀 있었고
 * (`getCryptoTick`/`snapTick`, 종전 38~57행), 그 [▲]/[▼] 가 국내주식에서 이미
 * 두 번 고친 것과 **똑같은 결함**을 그대로 갖고 있었다. 실측(추측 0건):
 *
 *   [▼] 가 대역 경계에서 호가를 여러 칸 건너뛴다 — `snapTick(cur - tick, 'up')` 은
 *   «지금 가격의 단위» 로 빼고 나서 올림하기 때문이다.
 *     100,000 → 99,950 (맞는 값 99,990 · **네 칸**)
 *      10,000 →  9,990 (맞는 값  9,999 · **아홉 칸**)
 *       1,000 →    999 (맞는 값    999.9)
 *     500,000 → 499,900 (맞는 값 499,950) · 1,000,000 → 999,500 (999,900)
 *   2,000,000 → 1,999,000 (1,999,500) · 100 → 99.9 (99.99) · 10 → 9.99 (9.999)
 *           1 → 0.999 (0.9999)
 *   매도 지정가라면 고객이 의도한 것보다 **아래**에 주문이 선다.
 *
 *   [▲] 는 어떤 가격에서 **아무 일도 안 한다** — `snapTick(cur + tick, 'down')` 이
 *   부동소수 오차로 도로 내려앉는다. 100 → **100** · 1 → **1** · 0.3 → **0.3**.
 *   고객은 버튼이 죽은 줄 안다.
 *
 * ★그게 왜 고객의 손해인가★ 이 값은 **그대로 거래소로 나간다.** 백엔드 코인
 * 어댑터(`upbit_adapter.py`·`bithumb_adapter.py`·`coinone_adapter.py`)에 호가 정렬은
 * **0건**이고, 패널도 `parseFloat(price)` 를 그대로 실어 보낸다
 * (`CoinOrderPanel.tsx` 의 `handleSubmit`). 국내주식이 겪은 「지정가 임의값이
 * 호가단위 오류로 반려」(`hantu_broker.py:341` — 2026-07 실주문 테스트에서 발견)와
 * 같은 자리다.
 *
 * ★표는 한 값도 바꾸지 않았다★ `CoinOrderPanel` 안에 있던 그 표를 **글자 그대로**
 * 옮겨 왔다(업비트 원화 마켓 기준). 어느 표가 옳은지는 이 회차가 잰 것이 아니므로
 * 판정하지 않는다 — 옮기면서 값을 손보면 잰 적 없는 것을 바꾸는 셈이다.
 *
 * ★값을 대신 고쳐 보내지 않는다(§178)★ 여기 함수는 아무것도 반올림해 주지 않는다.
 * [▲]/[▼] 는 «고객이 눌렀을 때만» 움직이고, 타이핑한 값이 호가에 안 맞으면 가까운
 * 호가를 알려 줄 뿐 몰래 바꾸지 않는다(`krxTick` 과 같은 규약).
 *
 * ★막지는 않는다 — 모르는 것이 있기 때문이다(§178)★ 이 표는 원화 마켓 기준이고
 * 거래소마다 다를 수 있다. 어긋난 값을 **경고는 하되 전송을 막지는 않는다.**
 * USDT 마켓은 이 표를 아예 쓰지 않는다(호가 체계가 다르다 — 화면에서도 안 그린다).
 */

/** (상한 미만 가격, 호가단위). 마지막 항목 위는 `CRYPTO_KRW_TICK_ABOVE`. */
export const CRYPTO_KRW_TICK_TABLE: ReadonlyArray<readonly [number, number]> = [
  [1, 0.0001],
  [10, 0.001],
  [100, 0.01],
  [1_000, 0.1],
  [10_000, 1],
  [100_000, 10],
  [500_000, 50],
  [1_000_000, 100],
  [2_000_000, 500],
]

export const CRYPTO_KRW_TICK_ABOVE = 1_000

/** 가장 작은 호가 단위(0.0001원)를 정수로 다루기 위한 배율. */
const SCALE = 10_000

/**
 * ★부동소수로 세지 않는다★ 0.1 원 단위에서 `Math.floor(100.1 / 0.1) * 0.1` 은
 * 100.1 이 아니라 **100** 이다(1000.9999… 로 계산된다). 종전 [▲] 가 죽어 있던 이유가
 * 정확히 이것이라, 여기서는 전부 «0.0001원 몇 개» 라는 정수로 바꿔 센다.
 * 원화 코인 최고가(8,500만원)라도 8.5e11 로 안전 정수 범위 안이다.
 */
function toUnits(price: number): number {
  return Math.round(price * SCALE)
}

function fromUnits(units: number): number {
  return Math.round(units) / SCALE
}

/** 해당 가격대의 호가 단위(원). 가격이 말이 안 되면 가장 작은 단위를 돌려준다. */
export function cryptoKrwTickSize(price: number): number {
  if (!Number.isFinite(price) || price <= 0) return CRYPTO_KRW_TICK_TABLE[0][1]
  for (const [upper, tick] of CRYPTO_KRW_TICK_TABLE) {
    if (price < upper) return tick
  }
  return CRYPTO_KRW_TICK_ABOVE
}

/** 그 가격이 호가 단위 위에 올라 있는가. */
export function isOnCryptoKrwTick(price: number): boolean {
  if (!Number.isFinite(price) || price <= 0) return false
  const units = toUnits(price)
  // 0.0001 원보다 잘게 친 값(0.00005 등)은 표의 어느 칸에도 못 올라간다.
  // ★허용오차를 크기에 맞춘다★ 8,500만원을 1만 배 하면 곱셈 자체에 오차가 생긴다 —
  // 고정 오차만 쓰면 멀쩡한 정수 가격을 «호가에 안 맞다» 고 말하게 된다.
  const scaled = price * SCALE
  if (Math.abs(scaled - units) > Math.max(1e-6, Math.abs(scaled) * 1e-9)) return false
  return units % toUnits(cryptoKrwTickSize(price)) === 0
}

/**
 * 「몇 칸째인가」를 셀 때의 허용오차.
 *
 * ★여기에도 오차가 낀다★ 1.001 을 1만 배 하면 10009.999999999998 이고, 이것을
 * 한 칸(10)으로 나누면 1000.9999… 다. 그냥 내리면 **한 칸 아래로 샌다** — 종전
 * [▲] 가 죽어 있던 이유가 정확히 이것이다. 칸 수는 정수여야 하므로, 정수에
 * 머리카락만큼 못 미친 값은 그 정수로 본다.
 */
function tickIndexEps(quotient: number): number {
  return Math.max(1e-9, Math.abs(quotient) * 1e-12)
}

/** 호가 단위로 내림. 대역 시작값은 그 대역 모든 tick 의 배수라 대역 아래로 새지 않는다. */
export function floorToCryptoKrwTick(price: number): number {
  if (!Number.isFinite(price) || price <= 0) return 0
  const t = toUnits(cryptoKrwTickSize(price))
  const q = (price * SCALE) / t
  return fromUnits(Math.floor(q + tickIndexEps(q)) * t)
}

/** 호가 단위로 올림. */
export function ceilToCryptoKrwTick(price: number): number {
  if (!Number.isFinite(price) || price <= 0) return 0
  const t = toUnits(cryptoKrwTickSize(price))
  const q = (price * SCALE) / t
  return fromUnits(Math.ceil(q - tickIndexEps(q)) * t)
}

/**
 * [▲]/[▼] 한 번에 움직이는 값 = **호가 한 칸**.
 *
 * ★대역 경계에서 칸을 건너뛰지 않는다★ 100,000원에서 한 칸 내리면 99,990원이다
 * (그 아래 대역의 호가 단위는 10원). 지금 가격의 단위(50원)로 빼면 99,950 —
 * 호가 네 칸을 한 번에 뛴다. `stepKrxPrice` 와 같은 규칙이다.
 *
 * ★어긋난 값은 먼저 «맞추기만» 한다★ 100,005 에서 [▼] 는 99,950 이 아니라
 * **100,000** 이다 — 가는 방향의 가장 가까운 호가에 붙이는 것이 한 걸음이다.
 */
export function stepCryptoKrwPrice(price: number, dir: 1 | -1): number {
  if (!Number.isFinite(price) || price <= 0) return price

  if (!isOnCryptoKrwTick(price)) {
    if (dir > 0) return ceilToCryptoKrwTick(price)
    const lo = floorToCryptoKrwTick(price)
    // 0원은 주문가가 아니다 — 더 내려갈 곳이 없으면 그대로 둔다.
    return lo > 0 ? lo : price
  }

  if (dir > 0) return fromUnits(toUnits(price) + toUnits(cryptoKrwTickSize(price)))

  // 내릴 때는 **한 칸 아래 대역**의 단위를 쓴다(경계에서 칸을 건너뛰지 않으려고).
  const below = cryptoKrwTickSize(fromUnits(toUnits(price) - 1))
  const next = fromUnits(toUnits(price) - toUnits(below))
  return next > 0 ? next : price
}

/**
 * 원 단위 금액을 화면 문구로. 소수부는 **친 그대로** 붙인다.
 *
 * ★내보내는 이유 — BACKLOG ⓡ-1ᵇ¹ᵇ‴ᵇᵈ★ 모의투자 화면(`lib/paperLimitTick`)도 이
 * 표를 말하게 됐다. 그쪽에서 같은 규칙을 다시 적으면 0.0001 을 「0」으로 되읽는
 * 자리가 화면마다 갈린다. 폰 `alpha-mobile/src/lib/cryptoKrwTick.ts` 도 같은
 * 이름으로 내보낸다.
 */
export function cryptoKrwAmountLabel(value: number): string {
  const s = String(value)
  // `toLocaleString()` 은 소수 셋째 자리에서 반올림해 0.0001 을 「0」으로 되읽는다.
  if (s.includes('e') || s.includes('E')) return s
  const dot = s.indexOf('.')
  if (dot === -1) return value.toLocaleString()
  return `${Number(s.slice(0, dot)).toLocaleString()}${s.slice(dot)}`
}

/** 입력칸 아래에 적는 한 줄. 「이 가격대의 호가 단위」를 말한다. */
export function cryptoKrwTickHintText(price: number): string | null {
  if (!Number.isFinite(price) || price <= 0) return null
  return `이 가격대의 호가 단위: ${cryptoKrwAmountLabel(cryptoKrwTickSize(price))}원`
}

/**
 * 타이핑한 값이 호가에 안 맞을 때의 경고. 맞으면 `null`(아무 말도 하지 않는다).
 *
 * ★가까운 호가를 «둘 다» 적는다★ 하나만 적으면 우리가 고른 쪽으로 유도하는 것이
 * 된다. 매수·매도 어느 쪽이 유리한지는 고객이 정할 일이다.
 */
export function cryptoKrwOffTickWarningText(price: number): string | null {
  if (!Number.isFinite(price) || price <= 0) return null
  if (isOnCryptoKrwTick(price)) return null
  const t = cryptoKrwTickSize(price)
  const lo = floorToCryptoKrwTick(price)
  const hi = ceilToCryptoKrwTick(price)
  const near =
    lo > 0
      ? `${cryptoKrwAmountLabel(lo)}원 또는 ${cryptoKrwAmountLabel(hi)}원이 가까운 호가입니다. `
      : `${cryptoKrwAmountLabel(hi)}원이 가장 가까운 호가입니다. `
  return (
    `${cryptoKrwAmountLabel(price)}원은 원화 마켓 호가 단위(${cryptoKrwAmountLabel(t)}원)에 맞지 않습니다 — ` +
    near +
    `거래소에서 반려될 수 있습니다(거래소마다 호가 단위가 달라 전송을 막지는 않습니다).`
  )
}
