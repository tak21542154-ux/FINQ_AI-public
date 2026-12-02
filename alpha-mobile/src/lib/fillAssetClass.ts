/**
 * fillAssetClass(폰) — 최근 체결 한 줄의 **자산군 판정** 한 벌 (순수).
 *
 * ★PC 의 사본이다★ `alpha-desktop/src/lib/fillAssetClass.ts` 와 **같은 규칙·같은
 * 갈래**다. 같은 체결을 PC 는 「0.003개」, 폰은 「0.003주」로 부르면 안 된다.
 *
 * ★왜 폰에도 필요한가(2026-09-18 · 소스로 셌다 · 조각 ᶜᵖⁿ-b⁶ᵃ⁴ʸ²ᵈ³³ᶜ⁴)★
 * 계좌 「체결」 탭에 세우는 «예약매매 체결» 칸이 수량·가격을 찍으려면 자산군이
 * 있어야 한다 — 이 앱의 단위 규칙(`scheduledQtyText`·`scheduledPriceText`)이
 * 자산군 하나로 갈리기 때문이다. 라우트(`/api/instances/fills/recent`)는 이미
 * `asset_class` 를 실어 준다(`instances.py:497`).
 *
 * ★모르면 지어내지 않는다(§178)★ 어느 갈래도 아니면 `null` 을 낸다 — 부르는 쪽은
 * 단위·통화 없이 숫자만 찍는다. 틀린 단위보다 없는 단위가 낫다(계좌 「체결」 표가
 * `executedQtyUnit` 에서 이미 쓰는 그 규칙과 같다).
 */

/** 서버가 실어 보내는 자산군 값 — `scheduledQtyText`/`scheduledPriceText` 가 아는 것들. */
const KNOWN = new Set([
  'stock', 'us_stock', 'crypto', 'spot', 'futures', 'kr_futures', 'kr_options',
]);

/**
 * @param assetClass 라우트가 준 `asset_class` (구 백엔드면 없거나 빈 문자열)
 * @param symbol     종목코드/마켓 — `005930` / `KRW-BTC` / `BTC/KRW` / `BTCUSDT`
 * @returns 표기에 쓸 자산군, 판단할 수 없으면 `null`
 */
export function fillAssetClass(
  assetClass: string | null | undefined,
  symbol: string | null | undefined,
): string | null {
  const ac = (assetClass || '').trim().toLowerCase();
  if (KNOWN.has(ac)) return ac;

  const s = (symbol || '').trim().toUpperCase();
  if (!s) return null;
  // 국내주식 — 6자리 숫자 종목코드
  if (/^\d{6}$/.test(s)) return 'stock';
  // 코인 원화마켓 — 업비트 `KRW-BTC` / ccxt `BTC/KRW`
  if (s.startsWith('KRW-') || s.endsWith('/KRW')) return 'crypto';
  // 글로벌 코인 — `BTCUSDT` / `BTC/USDT` / 무기한 `BTC/USDT:USDT`.
  // 현물(spot)과 무기한(futures)은 심볼로 못 가르지만 표기가 같다('개' · `$`)라
  // 여기서는 갈 필요가 없다.
  if (s.includes('USDT')) return 'spot';
  // 미국주식 티커와 국내 선물·옵션 코드는 둘 다 영문·숫자라 구분할 근거가 없다.
  return null;
}
