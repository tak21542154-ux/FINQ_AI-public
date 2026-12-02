/**
 * 24h 거래 지표의 표기 — ★자산군마다 재는 대상도 통화도 다르다★
 *
 * 화면(`app/(tabs)/market.tsx`)은 한 칸에 네 자산군의 값을 번갈아 그린다.
 * 그런데 그 값들은 서로 다른 것을 잰 숫자다(2026-08-28 소스로 확인):
 *
 *   · 국내주식 — 일봉의 `volume` = **거래량(주)**            (`useLivePrice.ts:184`)
 *   · 코인 KR  — 업비트 `acc_trade_price_24h` = **거래대금(원)** (`crypto.py:297`)
 *   · 코인 현물·선물 — ccxt `quoteVolume` = **거래대금(USDT)**  (`useLivePrice.ts:244,281`)
 *
 * 종전 표기는 셋 다 `조/억/만` 한 벌로 찍고 라벨은 '거래량' 하나였다.
 * ★그래서 USDT 거래대금이 원화 금액으로 읽혔다★ — 2026-08-28 KST 실측
 * (백엔드 venv 의 ccxt 로 바이낸스 공개 API 직접 호출):
 *   · 현물 `BTC/USDT` quoteVolume **1,309,181,723 USDT** → 화면은 「거래량 13.1억」
 *   · 무기한 `BTC/USDT:USDT`      **13,263,900,103 USDT** → 화면은 「거래량 132.6억」
 *   · `SOL/USDT` 549,916,024 · `PEPE/USDT` 44,545,935 도 같다
 * '억' 은 한국어 자릿수이지만 금액 옆에 홀로 붙으면 **원**으로 읽힌다.
 * 13.1억(원)과 13.1억 USDT 는 천 배 넘게 다르다. 숫자를 지어낸 것은 아니지만
 * 다른 통화의 숫자를 그 통화 것이라고 말한 것이라 결과는 같다(§178).
 *
 * ★값은 한 자리도 바꾸지 않는다★ 자릿수 규칙(조/억/만)은 종전 그대로다.
 * 이 모듈이 하는 일은 **무엇을 잰 숫자이고 어느 통화인지 밝히는 것**뿐이다.
 */

/** 이 자산군의 24h 지표가 재는 것 — 수량인가 금액인가. */
export function volumeMetricLabel(assetClass: string): string {
  if (assetClass === 'crypto' || assetClass === 'spot' || assetClass === 'futures') {
    return '거래대금';
  }
  return '거래량';
}

/**
 * 24h 지표 표기.
 *
 * `currency` 는 `coinPriceCurrency(assetClass)` 가 주는 값을 그대로 받는다
 * (`'KRW'` · `'USDT'` · 자산군을 모르면 `null`).
 *
 * ★`KRW`·`null` 은 종전과 한 글자도 다르지 않다★ 국내주식 거래량(주)과
 * 코인 KR 거래대금(원)은 화면에서 이미 옳게 읽힌다 — 바꿀 근거가 없다.
 * `USDT` 일 때만 통화를 함께 적는다.
 */
export function formatVolumeText(
  value: number | null | undefined,
  currency: 'KRW' | 'USDT' | null,
): string {
  if (value == null || !Number.isFinite(value) || value <= 0) return '-';
  const body =
    value >= 1e12 ? `${(value / 1e12).toFixed(1)}조`
    : value >= 1e8 ? `${(value / 1e8).toFixed(1)}억`
    : value >= 1e4 ? `${(value / 1e4).toFixed(1)}만`
    : Math.round(value).toLocaleString();
  return currency === 'USDT' ? `${body} USDT` : body;
}
