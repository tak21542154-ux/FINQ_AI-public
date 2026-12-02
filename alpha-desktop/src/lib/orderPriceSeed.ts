// 주문 패널 '가격' 칸의 씨앗값 판정 — 순수 함수 (화면에서 떼어 테스트로 못 박는다)
//
// ★왜 필요한가 (2026-08-28 실측 — BACKLOG 조각 ㊘ 의 전수 조사에서 나왔다)★
// 세 주문 패널(`OrderPanel`·`CoinOrderPanel`·`DerivativesOrderPanel`)이 모두
//   const [price, setPrice] = useState(selectedStock?.price?.toString() ?? '')
// 로 **마운트 순간 한 번만** 값을 잡았다. `useState` 의 초기값은 이후 갱신되지 않으므로
// 종목을 바꿔도 칸에는 **이전 종목의 가격**이 그대로 남는다.
//   · 삼성전자(71,900)를 보다가 LG전자를 고르면 지정가 칸은 계속 `71900` 이다.
//     그대로 [매수] 를 누르면 **다른 종목의 가격으로 지정가 주문이 접수된다.**
//   · 인스턴스 탭을 국내주식 → 업비트로 바꾸면 `CoinOrderPanel` 이 새로 마운트되며
//     `71900` 을 그대로 물고 온다. 글로벌(spot/futures) 인스턴스면 그 칸의 통화 라벨은
//     `USDT` 라 「71900 USDT」로 읽힌다.
//   · 반대로 시세를 못 받은 종목(코인은 `setSelectedStock` 어느 호출부도 틱을 안 쓴다 —
//     `price` 가 영영 `0`)에서는 `"0"` 이 박힌다. 고객이 지운 적 없는 `0` 이다.
//
// 규칙 — ★모르는 값을 채우지 않는다(§178)★
//   1) 종목이 바뀌면 칸을 **비운다**. 새 종목의 실시세가 이미 있으면 그것으로 채운다.
//   2) 같은 종목에서 **첫 실시세**가 도착하면 한 번 채운다.
//   3) 그 뒤 틱이 계속 들어와도 **건드리지 않는다** — 고객이 입력한 값을 덮으면 안 된다.
//   4) 실시세가 아닌 값(`0`·음수·NaN)은 가격이 아니다. 채우지 않는다.

/** 종목별로 '이미 한 번 채웠는지' 를 기억하는 최소 상태. */
export type PriceSeedMemo = {
  /** 마지막으로 본 종목코드(없으면 null). */
  code: string | null
  /** 그 종목에서 실시세로 이미 채웠는지. */
  seeded: boolean
}

export type PriceSeedResult = {
  memo: PriceSeedMemo
  /** 칸에 넣을 값. `null` 이면 **건드리지 않는다**(고객 입력 보존). */
  next: string | null
}

export const EMPTY_PRICE_SEED: PriceSeedMemo = { code: null, seeded: false }

function normCode(code?: string | null): string | null {
  if (typeof code !== 'string') return null
  const c = code.trim()
  return c === '' ? null : c
}

/** 실시세인가 — 유한한 양수만. `0`·음수·NaN·null 은 '아직 못 받았다' 다. */
function isRealQuote(price?: number | null): price is number {
  return typeof price === 'number' && Number.isFinite(price) && price > 0
}

/** 지수표기(1e-7)로 새지 않게 — 입력칸에 그대로 들어갈 문자열을 만든다. */
function priceText(price: number): string {
  const s = String(price)
  return s.includes('e') || s.includes('E') ? price.toFixed(12).replace(/0+$/, '').replace(/\.$/, '') : s
}

export function nextOrderPrice(
  memo: PriceSeedMemo,
  input: { code?: string | null; price?: number | null },
): PriceSeedResult {
  const code = normCode(input.code)
  const real = isRealQuote(input.price)

  if (code !== memo.code) {
    // 종목이 바뀌었다 — 이전 종목의 가격을 남기지 않는다.
    if (real) return { memo: { code, seeded: true }, next: priceText(input.price as number) }
    return { memo: { code, seeded: false }, next: '' }
  }

  // 같은 종목 — 첫 실시세일 때만 한 번 채운다.
  if (!memo.seeded && real) {
    return { memo: { code, seeded: true }, next: priceText(input.price as number) }
  }
  return { memo, next: null }
}
