/**
 * 체결 알림 토스트가 쓸 **자산군 판정** 한 벌.
 *
 * ★왜 있나★ `FillToast` 는 최근 체결(`/api/instances/fills/recent`)을 그리면서
 * 수량에 `주` 를 **하드코딩**하고 가격에는 단위를 아예 안 붙였다. 같은 DB 컬럼
 * (`entry_fill_qty`·`entry_fill_price`)을 예약매매 패널은 `scheduledQtyText` /
 * `scheduledPriceText` 로 **자산군을 보고** 찍는다 — 0.0031 BTC 가 '0.003주',
 * KOSPI200 선물 385.20pt 가 그냥 '385.2', $185.32 가 '185.32' 였다.
 *
 * 라우트가 이제 `asset_class` 를 실어 보낸다. 이 함수는 **서버 값이 우선**이고,
 * 그 값이 없을 때(구 백엔드가 붙어 있는 경우)만 심볼 모양으로 가른다.
 *
 * ★모르면 지어내지 않는다(§178)★ 어느 갈래도 아니면 `null` 을 낸다 —
 * 부르는 쪽은 단위·통화 없이 숫자만 찍는다. 틀린 단위보다 없는 단위가 낫다.
 */

/** 서버가 실어 보내는 자산군 값 — `scheduledQtyText`/`scheduledPriceText` 가 아는 것들. */
const KNOWN = new Set([
  'stock', 'us_stock', 'crypto', 'spot', 'futures', 'kr_futures', 'kr_options',
])

/**
 * @param assetClass 라우트가 준 `asset_class` (구 백엔드면 없음)
 * @param symbol     종목코드/마켓 — `005930` / `KRW-BTC` / `BTC/KRW` / `BTCUSDT`
 * @returns 표기에 쓸 자산군, 판단할 수 없으면 `null`
 */
export function fillAssetClass(
  assetClass: string | null | undefined,
  symbol: string | null | undefined,
): string | null {
  const ac = (assetClass || '').trim().toLowerCase()
  if (KNOWN.has(ac)) return ac

  const s = (symbol || '').trim().toUpperCase()
  if (!s) return null
  // 국내주식 — 6자리 숫자 종목코드
  if (/^\d{6}$/.test(s)) return 'stock'
  // 코인 원화마켓 — 업비트 `KRW-BTC` / ccxt `BTC/KRW`
  if (s.startsWith('KRW-') || s.endsWith('/KRW')) return 'crypto'
  // 글로벌 코인 — `BTCUSDT` / `BTC/USDT` / 무기한 `BTC/USDT:USDT`.
  // 현물(spot)과 무기한(futures)은 심볼로 못 가르지만 표기가 같다('개' · `$`)라
  // 여기서는 갈 필요가 없다.
  if (s.includes('USDT')) return 'spot'
  // 미국주식 티커와 국내 선물·옵션 코드는 둘 다 영문·숫자라 구분할 근거가 없다.
  return null
}
