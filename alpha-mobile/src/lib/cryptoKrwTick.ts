/**
 * cryptoKrwTick(폰) — **원화(KRW) 마켓 코인**의 호가 단위(tick) 규칙 (순수)
 *
 * ★왜 있나 — BACKLOG ⓡ-1ᵇ¹ᵇ‴ᵇ 「모의 코인(원화)은 호가를 안 맞추는데 실전
 * 거래소는 맞춘다」★ 그 조각이 남긴 물음은 「PC 에만 있는 이 표를 폰으로 옮길
 * 것인가, 옮긴다면 모의 화면에서 «실전에서는 반려된다» 를 말할 것인가」였다.
 * 근거를 다시 재고 옮긴다:
 *
 *   · 폰에서 **원화 코인 지정가를 칠 수 있는 칸은 내장 모의투자 하나뿐**이다
 *     (`app/paper-account.tsx`. 실주문 `app/order.tsx` 는 국내주식 전용이고,
 *     예약매매 등록 폼에는 지정가 입력칸 자체가 없다 — 소스로 셌다).
 *   · 그 모의는 **호가를 맞추지 않는다.** 백엔드
 *     `paper_trading_service.MARKETS['crypto']['tick_rule'] = no_tick`
 *     (주석까지 그대로: 「거래소마다 달라 임의 반올림하지 않는다」).
 *     즉 4,321.5원 매수도 모의에서는 그 값 그대로 체결 판정된다.
 *   · 그런데 **실전 거래소는 맞춘다.** 그리고 우리 백엔드 코인 어댑터
 *     (`upbit_adapter.py`·`bithumb_adapter.py`·`coinone_adapter.py`)에는 호가
 *     정렬이 **0건**이라, 고객이 친 값이 그대로 거래소로 나가 반려된다.
 *   → 모의에서 몸에 익힌 지정가가 실계좌에서 반려되는데, 모의 화면은 그 사실을
 *     한 마디도 하지 않았다(§178 — 되는 것처럼 보이게 두는 것).
 *
 * ★표는 한 값도 바꾸지 않았다★ `alpha-desktop/src/lib/cryptoKrwTick.ts` 의 표를
 * **글자 그대로** 옮겨 왔다(업비트 원화 마켓 기준). 어느 표가 옳은지는 이 회차가
 * 잰 것이 아니므로 판정하지 않는다 — 옮기면서 값을 손보면 잰 적 없는 것을 바꾸는
 * 셈이고, 같은 사실을 기기마다 다르게 말하게 된다.
 *
 * ★값을 대신 고쳐 보내지 않는다(§178)★ 여기 함수는 아무것도 반올림해 주지 않는다.
 * 모의 주문으로 나가는 값은 고객이 칸에 둔 그대로고, 주문을 막지도 않는다.
 *
 * ★막지 않는 이유 — 모르는 것이 있다(§178)★ 이 표는 원화 마켓 기준이고 거래소마다
 * 다를 수 있다. 어긋난 값을 **경고는 하되 전송을 막지는 않는다.** 글로벌 현물·선물
 * (USDT 마켓)은 호가 체계가 달라 이 표를 아예 쓰지 않는다.
 *
 * ★PC 에만 있고 폰에 없는 것 — `stepCryptoKrwPrice`★ PC 코인 주문 패널의 [▲]/[▼]
 * 규칙이다. 폰에는 그 버튼이 없어(모의 가격칸은 TextInput 하나) 옮기지 않았다 —
 * 쓰지 않는 코드를 옮기면 두 벌이 갈릴 자리만 늘어난다.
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
];

export const CRYPTO_KRW_TICK_ABOVE = 1_000;

/** 가장 작은 호가 단위(0.0001원)를 정수로 다루기 위한 배율. */
const SCALE = 10_000;

/**
 * ★부동소수로 세지 않는다★ 0.1 원 단위에서 `Math.floor(100.1 / 0.1) * 0.1` 은
 * 100.1 이 아니라 **100** 이다(1000.9999… 로 계산된다). 전부 «0.0001원 몇 개» 라는
 * 정수로 바꿔 센다. 원화 코인 최고가(8,500만원)라도 8.5e11 로 안전 정수 범위 안이다.
 */
function toUnits(price: number): number {
  return Math.round(price * SCALE);
}

function fromUnits(units: number): number {
  return Math.round(units) / SCALE;
}

/** 해당 가격대의 호가 단위(원). 가격이 말이 안 되면 가장 작은 단위를 돌려준다. */
export function cryptoKrwTickSize(price: number): number {
  if (!Number.isFinite(price) || price <= 0) return CRYPTO_KRW_TICK_TABLE[0][1];
  for (const [upper, tick] of CRYPTO_KRW_TICK_TABLE) {
    if (price < upper) return tick;
  }
  return CRYPTO_KRW_TICK_ABOVE;
}

/** 그 가격이 호가 단위 위에 올라 있는가. */
export function isOnCryptoKrwTick(price: number): boolean {
  if (!Number.isFinite(price) || price <= 0) return false;
  const units = toUnits(price);
  // 0.0001 원보다 잘게 친 값(0.00005 등)은 표의 어느 칸에도 못 올라간다.
  // ★허용오차를 크기에 맞춘다★ 8,500만원을 1만 배 하면 곱셈 자체에 오차가 생긴다 —
  // 고정 오차만 쓰면 멀쩡한 정수 가격을 «호가에 안 맞다» 고 말하게 된다.
  const scaled = price * SCALE;
  if (Math.abs(scaled - units) > Math.max(1e-6, Math.abs(scaled) * 1e-9)) return false;
  return units % toUnits(cryptoKrwTickSize(price)) === 0;
}

/**
 * 「몇 칸째인가」를 셀 때의 허용오차. 1.001 을 1만 배 하면 10009.999999999998 이고,
 * 한 칸(10)으로 나누면 1000.9999… 다 — 그냥 내리면 **한 칸 아래로 샌다.**
 */
function tickIndexEps(quotient: number): number {
  return Math.max(1e-9, Math.abs(quotient) * 1e-12);
}

/** 호가 단위로 내림. 대역 시작값은 그 대역 모든 tick 의 배수라 대역 아래로 새지 않는다. */
export function floorToCryptoKrwTick(price: number): number {
  if (!Number.isFinite(price) || price <= 0) return 0;
  const t = toUnits(cryptoKrwTickSize(price));
  const q = (price * SCALE) / t;
  return fromUnits(Math.floor(q + tickIndexEps(q)) * t);
}

/** 호가 단위로 올림. */
export function ceilToCryptoKrwTick(price: number): number {
  if (!Number.isFinite(price) || price <= 0) return 0;
  const t = toUnits(cryptoKrwTickSize(price));
  const q = (price * SCALE) / t;
  return fromUnits(Math.ceil(q - tickIndexEps(q)) * t);
}

/**
 * 원 단위 금액을 화면 문구로. 소수부는 **친 그대로** 붙인다.
 * `toLocaleString()` 은 소수 셋째 자리에서 반올림해 0.0001 을 「0」으로 되읽는다.
 */
export function cryptoKrwAmountLabel(value: number): string {
  const s = String(value);
  if (s.includes('e') || s.includes('E')) return s;
  const dot = s.indexOf('.');
  if (dot === -1) return value.toLocaleString();
  return `${Number(s.slice(0, dot)).toLocaleString()}${s.slice(dot)}`;
}
