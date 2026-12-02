/**
 * coinoneKrwTick — **코인원 계좌**의 원화 지정가가 실제로 어떤 값으로 접수되는지 (순수 · PC)
 *
 * ★왜 있나 — BACKLOG ⓡ-1ᵇ¹ᵇ‴ᵇᵗ 「표가 업비트 기준 하나다」★
 * 그 조각이 남긴 숙제는 「세 거래소 호가표가 같은지 재라」였다. 재러 갔더니
 * **우리 백엔드 안에 코인원 표가 이미 있었다** — 그리고 화면의 표와 다르다.
 *
 * ★실측(추측 0건 · 우리 소스로 셌다)★
 * · `alpha-backend/app/adapters/coinone_adapter.py:319 _tick_size` — 코인원 KRW 마켓
 *   호가 단위 표. `:330 _align_price` 가 그 단위로 **내림**(`//`)하고, `buy_limit`
 *   (`:343`)·`sell_limit`(`:370`)이 그 값을 주문 바디에 싣는다.
 *   즉 **코인원 지정가는 고객이 친 값 그대로 나가지 않는다.**
 * · 업비트(`upbit_adapter.py`)·빗썸(`bithumb_adapter.py`)에는 그런 정렬이 **0건**이다 —
 *   그쪽은 친 값이 그대로 나간다. 그래서 이 파일은 **코인원에만** 쓴다.
 * · 화면이 쓰던 표(`lib/cryptoKrwTick`, 업비트 원화 마켓 기준)와 **세 대역이 다르다**:
 *
 *       가격대                     화면 표(업비트)   코인원(우리 백엔드)
 *       100,000 ~   500,000            50원              100원
 *     1,000,000 ~ 2,000,000           500원            1,000원
 *    10,000,000 이상                1,000원           10,000원
 *
 *   그래서 코인원 계좌에서는 이런 일이 났다 — BTC 85,001,000원에 매도 지정가를 걸면
 *   화면은 「호가 단위 1,000원」이라 적고 아무 경고도 안 하는데, 주문은
 *   **85,000,000원**으로 내려서 접수된다. 의도보다 1,000원 싸게 판 것이고,
 *   화면 어디에도 그 말이 없었다.
 *
 * ★값을 대신 고쳐 보내지 않는다(§178)★ 여기 함수는 아무것도 반올림해 주지 않는다.
 *   [▲]/[▼] 는 «고객이 눌렀을 때만» 움직이고, 타이핑한 값은 그대로 둔 채
 *   «그 값이 코인원에 어떤 값으로 접수되는지» 를 말할 뿐이다.
 *
 * ★막지 않는다★ 코인원 표가 바뀌었을 수 있다 — 우리가 아는 것은 「우리 백엔드가
 *   지금 이 값으로 내려서 보낸다」는 사실 하나이고, 그것만 말한다.
 *
 * ★USDT 마켓·업비트·빗썸에는 쓰지 않는다★ 잰 적 없는 것을 말하지 않는다.
 */

import { cryptoKrwAmountLabel } from './cryptoKrwTick'

/**
 * (상한 미만 가격, 호가단위). 마지막 항목 위는 `COINONE_KRW_TICK_ABOVE`.
 *
 * ★백엔드 `coinone_adapter._tick_size` 의 표를 값 하나 안 바꾸고 옮겼다★
 * 여기서 값을 손보면 화면이 백엔드와 다른 말을 하게 된다 — 이 파일이 있는 이유가
 * 정확히 그 «두 표» 문제다.
 */
export const COINONE_KRW_TICK_TABLE: ReadonlyArray<readonly [number, number]> = [
  [1, 0.0001],
  [10, 0.001],
  [100, 0.01],
  [1_000, 0.1],
  [10_000, 1],
  [100_000, 10],
  [1_000_000, 100],
  [10_000_000, 1_000],
]

export const COINONE_KRW_TICK_ABOVE = 10_000

/** 가장 작은 호가 단위(0.0001원)를 정수로 다루기 위한 배율 — `cryptoKrwTick` 과 같다. */
const SCALE = 10_000

/**
 * ★부동소수로 세지 않는다★ `Math.floor(100.1 / 0.1) * 0.1` 은 100.1 이 아니라 100 이다.
 * 백엔드는 파이썬 `//` 로 세고 `round(_, 8)` 로 닦지만, 화면에서 같은 짓을 하면
 * 「코인원에 X원으로 접수됩니다」가 한 칸 아래로 새는 자리가 생긴다. 여기서는
 * 전부 «0.0001원 몇 개» 라는 정수로 바꿔 센다(8,500만원이라도 8.5e11 로 안전 정수).
 */
function toUnits(price: number): number {
  return Math.round(price * SCALE)
}

function fromUnits(units: number): number {
  return Math.round(units) / SCALE
}

/** 그 가격대에서 코인원이 쓰는 호가 단위(원). */
export function coinoneKrwTickSize(price: number): number {
  if (!Number.isFinite(price) || price <= 0) return COINONE_KRW_TICK_TABLE[0][1]
  for (const [upper, tick] of COINONE_KRW_TICK_TABLE) {
    if (price < upper) return tick
  }
  return COINONE_KRW_TICK_ABOVE
}

/** 그 가격이 코인원 호가 단위 위에 올라 있는가. */
export function isOnCoinoneKrwTick(price: number): boolean {
  if (!Number.isFinite(price) || price <= 0) return false
  const units = toUnits(price)
  // 0.0001 원보다 잘게 친 값은 표의 어느 칸에도 못 올라간다.
  // ★허용오차를 크기에 맞춘다★ 8,500만원을 1만 배 하면 곱셈 자체에 오차가 생긴다.
  const scaled = price * SCALE
  if (Math.abs(scaled - units) > Math.max(1e-6, Math.abs(scaled) * 1e-9)) return false
  return units % toUnits(coinoneKrwTickSize(price)) === 0
}

/** 「몇 칸째인가」를 셀 때의 허용오차 — `cryptoKrwTick` 과 같은 규약. */
function tickIndexEps(quotient: number): number {
  return Math.max(1e-9, Math.abs(quotient) * 1e-12)
}

/**
 * **백엔드가 코인원에 실제로 실어 보내는 값.**
 * `coinone_adapter._align_price` 와 같은 판단 — 호가 단위로 **내림**한다.
 *
 * ★올림이 아니다★ 백엔드 주석이 「올리면 의도보다 비싸게 산다」로 매수만 보고 정한
 * 방향이라, 매도 지정가는 의도보다 **싸게** 선다. 그 사실을 아래 경고문이 적는다.
 */
export function coinoneOrderPrice(price: number): number {
  if (!Number.isFinite(price) || price <= 0) return 0
  const t = toUnits(coinoneKrwTickSize(price))
  const q = (price * SCALE) / t
  return fromUnits(Math.floor(q + tickIndexEps(q)) * t)
}

/** 코인원 호가 단위로 올림 — [▲] 가 어긋난 값을 위쪽 호가에 붙일 때 쓴다. */
function ceilToCoinoneKrwTick(price: number): number {
  if (!Number.isFinite(price) || price <= 0) return 0
  const t = toUnits(coinoneKrwTickSize(price))
  const q = (price * SCALE) / t
  return fromUnits(Math.ceil(q - tickIndexEps(q)) * t)
}

/**
 * [▲]/[▼] 한 번에 움직이는 값 = **코인원 호가 한 칸**.
 * 규칙은 `stepCryptoKrwPrice` 와 같고 표만 코인원 것이다 —
 * 대역 경계에서 칸을 건너뛰지 않고, 어긋난 값은 먼저 «맞추기만» 한다.
 */
export function stepCoinoneKrwPrice(price: number, dir: 1 | -1): number {
  if (!Number.isFinite(price) || price <= 0) return price

  if (!isOnCoinoneKrwTick(price)) {
    if (dir > 0) return ceilToCoinoneKrwTick(price)
    const lo = coinoneOrderPrice(price)
    // 0원은 주문가가 아니다 — 더 내려갈 곳이 없으면 그대로 둔다.
    return lo > 0 ? lo : price
  }

  if (dir > 0) return fromUnits(toUnits(price) + toUnits(coinoneKrwTickSize(price)))

  const below = coinoneKrwTickSize(fromUnits(toUnits(price) - 1))
  const next = fromUnits(toUnits(price) - toUnits(below))
  return next > 0 ? next : price
}

/** 입력칸 아래에 적는 한 줄. **코인원 기준**이라고 밝힌다(화면의 다른 표와 다르다). */
export function coinoneKrwTickHintText(price: number): string | null {
  if (!Number.isFinite(price) || price <= 0) return null
  return `이 가격대의 코인원 호가 단위: ${cryptoKrwAmountLabel(coinoneKrwTickSize(price))}원`
}

/**
 * 친 값이 코인원 호가에 안 맞을 때의 경고. 맞으면 `null`(아무 말도 하지 않는다).
 *
 * ★「반려될 수 있다」가 아니다★ 업비트·빗썸은 친 값이 그대로 나가니 반려를 말하는
 * 것이 맞지만, 코인원은 **우리 백엔드가 값을 내려서 접수시킨다.** 일어나는 일이
 * 다르므로 같은 문장을 재활용하지 않는다.
 *
 * ★매수·매도를 갈라 적는다★ 내림은 매도에서 «의도보다 싸게 파는» 일이다.
 * 방향이 다르면 손해도 다르므로 뭉뚱그리지 않는다(§178).
 */
export function coinoneKrwAlignWarningText(price: number, side: 'buy' | 'sell'): string | null {
  if (!Number.isFinite(price) || price <= 0) return null
  if (isOnCoinoneKrwTick(price)) return null

  const tick = cryptoKrwAmountLabel(coinoneKrwTickSize(price))
  const typed = cryptoKrwAmountLabel(price)
  const sent = coinoneOrderPrice(price)

  // 호가 단위보다 잘게 친 값은 내리면 0원이 된다 — 그건 접수가 아니라 반려다.
  if (sent <= 0) {
    return (
      `${typed}원은 코인원 호가 단위(${tick}원)보다 작습니다 — ` +
      `내림하면 0원이라 코인원이 주문을 받지 않습니다.`
    )
  }

  const gap = cryptoKrwAmountLabel(Math.round((price - sent) * SCALE) / SCALE)
  const tail =
    side === 'sell'
      ? `의도보다 ${gap}원 싸게 팔립니다.`
      : `의도보다 ${gap}원 낮은 값이라 체결이 늦어질 수 있습니다.`

  return (
    `${typed}원은 코인원 호가 단위(${tick}원)에 맞지 않습니다 — ` +
    `주문은 ${cryptoKrwAmountLabel(sent)}원으로 내려서 접수됩니다. ${tail}`
  )
}
