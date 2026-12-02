// 매매화면 맨 위 종목 바(`StockInfoBar`)에 **코인 시세를 채우는** 한 벌.
//
// ★왜 필요한가(백로그 '호가 빈 상태' 항목 조각 ㊙ 의 근거를 그대로 이어받는다)★
// `a19c785c` 는 이 바가 받지도 않은 시세를 `0 KRW`·`0.00%`·「관망」으로 그리던
// 거짓말을 지웠다. 하지만 **시세를 붙이지는 않았다** — 코인은
// `setSelectedStock` 8개 호출부 어디에도 틱 경로가 없어(그래서 `price` 가 영영 `0`
// 이다) 바로 아래 호가창이 110,997,000 을 그리는 동안 머리에는
// "시세를 아직 받지 못했습니다" 만 떠 있었다. **머리와 몸이 여전히 다른 말을 한다.**
//
// ★없는 값을 지어내지 않는다★ 여기서 쓰는 것은 백엔드가 이미 내주는 실시세
// (`GET /api/crypto/ticker/{market}` → 업비트/빗썸/코인원 공개 API)뿐이다.
// 그 라우트는 공개 API 가 죽으면 가짜 가격 대신 **503** 을 낸다
// (`app/api/routes/crypto.py:315`) — 못 받으면 이 함수도 `null` 을 내고
// 화면은 예전 그대로 사유 한 줄을 유지한다.
//
// ★스토어(`selectedStock`)에는 쓰지 않는다★ `CoinOrderPanel` 이
// `selectedStock?.price` 를 주문 입력 기본값으로 읽는다(`:280·:288·:319`).
// 표시를 고치자고 **주문 경로의 숫자**를 바꾸지 않는다. 이 값은 바가 그리는 데만 쓴다.

/** 바가 그릴 코인 시세. 지어낸 값은 담지 않는다 — 모르는 칸은 `null` 이다. */
export interface CoinHeadQuoteView {
  /** 현재가. 0·비수치는 애초에 이 객체가 만들어지지 않는다. 단위는 `currency` 다. */
  price: number
  /** 24시간 등락률(%). 응답에 없으면 `null` — 0% 라고 말하지 않는다. */
  changeRate: number | null
  /** 24시간 누적 거래대금(`currency` 단위). **거래량(수량)이 아니다** — 화면 라벨도 그렇게 쓴다. */
  tradeValue24h: number | null
  /**
   * 값의 통화. ★이 필드가 없으면 화면이 거짓말을 한다★ 바는 예전에 코인이면
   * 무조건 `KRW` 를 찍었다 — 글로벌 인스턴스(spot·futures)의 시세는 **USDT** 라
   * `112,000` 이 원화 11만원으로 읽혔다. 값을 만든 쪽이 통화를 같이 낸다.
   */
  currency: 'KRW' | 'USDT'
}

/**
 * 종목코드 → 업비트/빗썸/코인원 KRW 마켓 심볼.
 *
 * ★확실한 것만 통과시킨다★ `KRW-BTC` · `BTC/KRW` · `BTCKRW` 세 모양만이다.
 * 맨 심볼(`BTC`)을 받아 주면 KRX 종목·해외주식 티커가 코인으로 오인된다.
 * USDT 계열(글로벌 코인)은 KRW 시세 라우트의 대상이 아니라 여기서 걸러진다.
 */
export function krCoinSymbol(code?: string | null): string | null {
  if (!code) return null
  const c = code.trim().toUpperCase()
  if (!c) return null
  if (c.includes('USDT')) return null
  if (c.startsWith('KRW-')) return c.slice(4) || null
  if (c.includes('/')) {
    const [base, quote] = c.split('/')
    return base && quote === 'KRW' ? base : null
  }
  if (c.endsWith('KRW') && c.length > 3) return c.slice(0, -3)
  return null
}

/** 값 한 벌을 만드는 공통 규칙 — KRW·USDT 두 경로가 **같은 잣대**를 쓰게 한다. */
function build(
  price: number | null | undefined,
  rate: number | null | undefined,
  value: number | null | undefined,
  currency: 'KRW' | 'USDT',
): CoinHeadQuoteView | null {
  // ★`0` 은 시세가 아니다★ 상장 코인의 체결가는 0 이 될 수 없다(가장 싼 BTT 도 0.0004).
  if (typeof price !== 'number' || !Number.isFinite(price) || price <= 0) return null
  return {
    price,
    changeRate: typeof rate === 'number' && Number.isFinite(rate) ? rate : null,
    // 거래대금 0 은 '거래가 없었다' 는 사실이므로 그대로 낸다. 음수·비수치만 모른다고 한다.
    tradeValue24h: typeof value === 'number' && Number.isFinite(value) && value >= 0 ? value : null,
    currency,
  }
}

/** 국내(KRW) 시세 응답 → 바가 그릴 값. 가격이 없으면 `null`(빈 상태를 유지한다). */
export function coinHeadQuote(
  t: { price?: number | null; change24h?: number | null; volume24h?: number | null } | null | undefined,
): CoinHeadQuoteView | null {
  if (!t) return null
  return build(t.price, t.change24h, t.volume24h, 'KRW')
}

/**
 * 글로벌(USDT) 시세 응답(ccxt ticker) → 바가 그릴 값.
 *
 * ★소스를 새로 만들지 않았다★ `FinancePanel.tsx:105` 이 같은 종목에서 이미
 * `fetchFuturesTicker(toCcxtSymbol(code, 'spot'|'futures'), exchangeIdFor(...))` 를
 * 부르고 있다. 그 한 벌을 바가 같이 쓴다 — 두 벌로 두면 같은 화면의 위아래가
 * 다른 값을 그린다.
 *
 * ★가짜 시세는 여기까지 오지 않는다(실측)★ `fetchFuturesTicker` 가
 * `data.source !== 'public'` 이면 `null` 을 낸다(`api/coinmarket.ts:176`) —
 * 키 미등록 시 백엔드가 내리는 mock 폴백은 프론트 경계에서 이미 잘린다.
 *
 * 필드 대응은 `FinancePanel` 의 `coinInfo` 와 **같게** 맞춘다:
 * `last`→현재가 · `percentage`→24h 등락률(%) · `quoteVolume`→24h 거래대금(USDT).
 * `quoteVolume` 이 없으면 **`baseVolume` 으로 대신하지 않는다** — 그건 수량이라
 * 거래대금 칸에 넣으면 단위가 다른 값을 같은 라벨로 말하게 된다(§178).
 */
export function coinHeadQuoteFromCcxt(
  t: { last?: number | null; percentage?: number | null; quoteVolume?: number | null } | null | undefined,
): CoinHeadQuoteView | null {
  if (!t) return null
  return build(t.last, t.percentage, ccxtTradeValue24h(t), 'USDT')
}

/**
 * ccxt 티커의 24h **거래대금**(quote 통화, 즉 USDT). 모르면 `null`.
 *
 * ★`quoteVolume` 한 필드만 읽는다 — `baseVolume` 으로 대신하지 않는다★
 * `baseVolume` 은 **수량**(현물은 코인 개수, 무기한은 계약 수)이라 거래대금 칸에
 * 넣으면 단위가 다른 값을 같은 라벨로 말하게 된다(§178).
 * 실측(2026-08-28 KST, 백엔드 venv 의 ccxt 로 공개 API 직접 호출):
 *   · okx 현물 `BTC/USDT`      quoteVolume **533,112,707** / baseVolume 6,665.8
 *   · okx 무기한 `BTC/USDT:USDT` quoteVolume **없음(null)** / baseVolume 9,187,058.99
 *   · okx 현물 `PEPE/USDT`     quoteVolume 22,259,685 / baseVolume 5,694,155,497,553
 * 즉 **무기한에서는 실제로 `quoteVolume` 이 안 온다** — 그때 `baseVolume` 으로
 * 떨어지면 계약 수 9,187,059 가 「24h 거래대금 (USDT)」로 찍힌다.
 *
 * ★이 문(門)을 따로 내보내는 이유★ 종목 바 말고 **시세정보 패널**
 * (`FinancePanel` 의 `coinInfo`)도 같은 티커에서 이 값을 뽑는다. 규칙을 두 벌로
 * 두면 한 화면의 위아래가 서로 다른 말을 한다 — 실제로 그랬다.
 */
export function ccxtTradeValue24h(
  t: { quoteVolume?: number | null } | null | undefined,
): number | null {
  if (!t) return null
  const v = t.quoteVolume
  // 거래대금 0 은 '거래가 없었다' 는 사실이므로 그대로 낸다. 음수·비수치만 모른다고 한다.
  return typeof v === 'number' && Number.isFinite(v) && v >= 0 ? v : null
}
