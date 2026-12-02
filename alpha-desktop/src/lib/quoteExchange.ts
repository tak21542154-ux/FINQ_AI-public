/**
 * 글로벌 코인(현물·무기한) 시세를 **어느 거래소에서 받았는지** 다루는 순수 함수들.
 *
 * ★폰(`alpha-mobile/src/lib/quoteExchange.ts`)의 사본이다★ RN 과 Vite 는 소스를
 * 공유할 수 없어 두 벌로 둔다. 갈라지면 같은 종목을 PC 와 폰으로 보는 고객이
 * **다른 거래소 이름**을 보게 되므로 `scripts/check_qty_text_parity.py` 가
 * 두 함수(`exchangeTryOrder`·`exchangeDisplayName`)를 글자 단위로 대조한다.
 *
 * ★왜 필요한가 — 2026-08-28 09:4x KST 운영 백엔드 실측★
 * (`https://alpha-system-backend.onrender.com/api/futures/ticker/...` 직접 호출)
 *
 *   · `BTC/USDT`      `exchange=binance` → **HTTP 500** "공개 API 응답 없음"
 *   · `BTC/USDT:USDT` `exchange=binance` → **HTTP 500** (같은 사유)
 *   · `SOL/USDT:USDT` `exchange=binance` → **HTTP 500**
 *   · `BTC/USDT`      `exchange=okx`     → 200 · source `public` · last **80,402.2**
 *   · `BTC/USDT:USDT` `exchange=okx`     → 200 · source `public` · last **80,364.3**
 *   · `SOL/USDT:USDT` `exchange=okx`     → 200 · source `public` · last **109.37**
 *
 * PC 는 `exchangeIdFor(brokerType)` 의 기본값이 `binance` 하나뿐이라
 * **글로벌 종목이 통째로 '시세 연결 실패'** 다 — 값이 있는 거래소가 바로 옆에
 * 살아 있는데도. 폰은 `1969b673` 으로 이미 살아났고 PC 만 남아 있었다.
 *
 * ★그래도 조용히 OKX 로 갈아타면 안 된다★ 종목 목록은 `market: 'Binance'` ·
 * `'Binance Futures'` 라고 적어 두고 검색 목록이 그대로 보여 준다
 * (`src/data/symbols.ts` · `src/ui/StockSearchModal.tsx:199`). 라벨은 바이낸스인데
 * 값은 OKX 면 **다른 거래소의 값을 그 거래소 것이라고 말하는 것**이라, 이 백로그가
 * 계속 지워 온 §178 위반과 같은 종류다. 그래서 이 모듈은 두 가지를 같이 한다:
 *   ① 후보 거래소를 순서대로 시도한다(`GLOBAL_QUOTE_EXCHANGES`).
 *   ② **응답이 밝힌 거래소를 화면이 그대로 적는다**(`exchangeDisplayName`).
 * 값과 라벨이 늘 같은 거래소를 가리키게 하는 것이 이 모듈의 목적이다.
 */

/**
 * 글로벌 코인 시세 후보 거래소 — **순서가 곧 우선순위**다.
 *
 * 바이낸스가 먼저다. 종목 목록이 바이낸스로 적혀 있어 그쪽이 응답하면 라벨과
 * 값이 저절로 일치한다. OKX 는 바이낸스가 죽었을 때만 쓴다(그때는 화면이 OKX 라고
 * 밝힌다). ★백엔드가 `exchange` 로 받는 ccxt 거래소 id 그대로다★
 */
export const GLOBAL_QUOTE_EXCHANGES = ['binance', 'okx'] as const

export type GlobalQuoteExchange = (typeof GLOBAL_QUOTE_EXCHANGES)[number]

/**
 * 살아 있다고 알려진 거래소를 앞으로 당긴 시도 순서.
 *
 * 폴링은 5초마다 돈다. 바이낸스가 500 인 동안 매 틱마다 바이낸스부터 다시 두드리면
 * 한 틱이 **죽은 거래소의 타임아웃만큼 늦어진다** — 화면의 갱신 시각이 그만큼 밀린다.
 * 직전에 값을 준 거래소를 먼저 시도하되, 나머지 후보는 순서를 지켜 뒤에 남긴다
 * (그 거래소가 살아나면 다음 실패 때 자연히 되돌아간다).
 */
export function exchangeTryOrder(preferred?: string | null): string[] {
  const rest = GLOBAL_QUOTE_EXCHANGES.filter((e) => e !== preferred)
  return preferred && GLOBAL_QUOTE_EXCHANGES.includes(preferred as GlobalQuoteExchange)
    ? [preferred, ...rest]
    : [...rest]
}

/**
 * 거래소 id → 화면에 적을 이름.
 *
 * ★모르는 id 를 지어내지 않는다★ 아는 것만 표기를 고치고, 나머지는 백엔드가 준
 * 문자열을 그대로 보여 준다(첫 글자만 대문자). 빈 값이면 `null` 이라 화면은
 * 거래소 칸을 아예 그리지 않는다 — 모르면 말하지 않는다.
 */
export function exchangeDisplayName(id: string | null | undefined): string | null {
  if (!id) return null
  const key = id.trim().toLowerCase()
  if (!key) return null
  const known: Record<string, string> = {
    binance: 'Binance',
    binanceusdm: 'Binance',
    okx: 'OKX',
    bybit: 'Bybit',
    bitget: 'Bitget',
    upbit: 'Upbit',
  }
  return known[key] ?? key.charAt(0).toUpperCase() + key.slice(1)
}
