/**
 * 예약매매 등록 폼 **진입가(1차매수가)** 칸의 단위·예시 한 벌 (폰).
 *
 * ★사이즈 단위를 그대로 쓸 수 없다★ 바로 아래 '진입 사이즈' 칸은
 * `entry_size_type`(`krw`/`usdt`/`shares`)을 보고 단위를 붙이지만
 * (`lib/sizeUnitText.ts`), 진입가는 **사이즈가 아니라 가격**이다. 국내 선물·옵션은
 * 사이즈가 '계약' 인데 가격은 지수 포인트(1pt = 승수 25만원 · 미니 5만원)라,
 * 사이즈 단위를 가격 칸에 쓰면 385.20pt 옆에 '계약' 이 찍힌다.
 *
 * ★데스크톱 `alpha-desktop/src/lib/dcaPreviewText.ts` 의 `dcaPriceUnit` 과
 * 같은 판정·같은 문구다★ 같은 전략을 PC 와 폰이 다르게 말하면 안 된다.
 * 통화 판정 자체는 백엔드 `fx_rate.detect_currency` 와 같은 구분이다 —
 * 미국주식=USD · 글로벌 현물/선물=USDT · 국내주식·코인 원화마켓=원.
 *
 * ★폰에는 그 짝이 아예 없었다★ 진입가 칸에 단위가 한 글자도 없었고,
 * 예시(placeholder)는 국내주식이 아니면 전부 `예: 91000000`(업비트 원화마켓
 * 비트코인 가격)이었다. 해외주식 AAPL(약 $185)에 그 값을 넣으면 '가격이하'
 * 진입은 **즉시 참이 돼 시장가처럼 체결되고**, '가격이상' 진입은 영영 걸리지 않는다.
 *
 * ★예시 숫자를 지어내지 않았다★ 아래 값은 전부 이 코드베이스가 이미 쓰던 것이다:
 *   · `70000`(삼성전자) · `91000000`(KRW-BTC) — `app/scheduled-new.tsx` 원래 예시
 *   · `185.32`(AAPL) — `alpha-desktop/src/lib/dcaPreviewText.ts` 머리말 실측 기록
 *   · `82150.5`(BTC/USDT) — `alpha-desktop/src/components/trading/CoinChartPanel.tsx:551`
 *   · `385.20`(KOSPI200 선물) — `alpha-desktop/src/lib/dcaPreviewText.ts` 머리말
 * 살아 있는 시세가 아니라 **자릿수를 보여 주는 예시**다(칸이 비었을 때만 보인다).
 */

/** 국내 지수 파생(선물·옵션)인가 — 가격이 통화가 아니라 지수 포인트다. */
function isKrDerivative(assetClass?: string | null): boolean {
  const ac = (assetClass || '').toLowerCase();
  return ac === 'kr_futures' || ac === 'kr_options';
}

/** 달러 정산 자산군인가 — 백엔드 `fx_rate.detect_currency` 와 같은 구분. */
function isUsdSettled(assetClass?: string | null): boolean {
  const ac = (assetClass || '').toLowerCase();
  return ac === 'us_stock' || ac === 'spot' || ac === 'futures';
}

/**
 * 진입가 입력칸 옆 단위.
 *
 * 모르는 자산군은 '원' — 국내 고객이 다수이고, 데스크톱 `dcaPriceUnit` 도 같다.
 */
export function entryPriceUnit(assetClass?: string | null): string {
  if (isKrDerivative(assetClass)) return 'pt';
  if (!isUsdSettled(assetClass)) return '원';
  return (assetClass || '').toLowerCase() === 'us_stock' ? 'USD($)' : 'USDT';
}

/**
 * 진입가 입력칸의 예시(placeholder).
 *
 * 자릿수가 자산군마다 다르다 — 원화 코인은 8자리 정수, 해외주식은 센트 2자리,
 * 글로벌 코인은 소수, 국내 파생은 지수 포인트다.
 */
export function entryPricePlaceholder(assetClass?: string | null): string {
  const ac = (assetClass || '').toLowerCase();
  if (isKrDerivative(ac)) return '예: 385.20';
  if (ac === 'us_stock') return '예: 185.32';
  if (ac === 'spot' || ac === 'futures') return '예: 82150.5';
  if (ac === 'crypto') return '예: 91000000';
  return '예: 70000';
}

/**
 * 그 진입 조건의 `entry_value` 가 **가격**인가.
 *
 * ★가격이 아닌 칸에 통화를 붙이면 안 된다★ RSI 임계(0~100)·장기 MA 기간(5~120)
 * 은 같은 입력칸을 쓰지만 지표 파라미터라 통화가 없다. '30원'·'20 USD($)' 는
 * 없는 사실이다.
 */
export function entryValueIsPrice(entryType?: string | null): boolean {
  return entryType === 'price_below' || entryType === 'price_above';
}
