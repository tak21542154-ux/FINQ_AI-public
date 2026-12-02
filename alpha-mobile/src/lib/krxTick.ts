/**
 * krxTick(폰) — 국내주식 **호가 단위**(tick) 규칙 (순수)
 *
 * ★왜 있나 — BACKLOG ⓡ-1ᵇ¹ᵃ 「폰의 [-]/[+] 는 호가 한 칸이 아니라 ±10원 고정이다」★
 * 폰 주문 화면(`app/order.tsx`)의 가격 칸 좌우 [-]/[+] 는 `stepPrice(cur, ±10)` 이라
 * **가격대와 무관하게 언제나 10원**을 움직였다(종전 `order.tsx:858`).
 *   · 1,500원짜리(호가 단위 1원) → 한 번 누르면 **호가 열 칸**을 뛴다.
 *   · 70,000원짜리(호가 단위 100원) → 한 칸의 **1/10** 이라 눌러도 호가가 안 바뀐다.
 *     그렇게 만들어진 70,010원은 **호가에 맞지 않는 값**이다.
 *
 * ★그게 왜 고객의 손해인가 — 추측이 아니라 이 저장소가 겪은 일이다★
 *   `alpha-backend/app/adapters/hantu_broker.py:341` 주석:
 *     「지정가 임의값이 'KIS 호가단위 오류'로 반려되는 것 방지.
 *       2023 KRX 개정 호가단위 기준(단일 체계). **2026-07 실주문 테스트에서 발견·수정**」
 *   → 호가 단위에 안 맞는 지정가는 증권사에서 **반려된다.** 실제로 겪었다.
 *
 * ★표를 새로 만들지 않았다★ PC `alpha-desktop/src/lib/krxTick.ts` 와 **같은 표·같은
 * 문장**이고, 그 표는 백엔드 모의체결이 쓰는 것과 같은 사실 표다
 * (`alpha-backend/app/engine/paper_fill.py:55 TICK_TABLE` — KRX 2023-01 개편).
 * 세 곳이 다른 호가 단위를 말하면 모의와 실전이, 그리고 기기끼리 어긋난다.
 *
 * ★값을 대신 고쳐 보내지 않는다(§178)★ 여기 함수는 아무것도 반올림해 주지 않는다.
 * [-]/[+] 를 «고객이 눌렀을 때만» 움직이고, 타이핑한 값이 호가에 안 맞으면 가까운
 * 호가를 알려 줄 뿐 몰래 바꾸지 않는다. 전송되는 값은 고객이 칸에 둔 값 그대로다.
 *
 * ★막지는 않는다 — 모르는 것이 있기 때문이다(§178)★ 이 표는 **일반 주식** 기준이다.
 * ETF·ETN·ELW 는 호가 단위 체계가 다르다. 우리가 그것까지 안다고 말할 근거가 없으므로
 * 어긋난 값을 **경고는 하되 전송을 막지는 않는다.**
 */

/** (상한 미만 가격, 호가단위). 마지막 항목 위는 `KRX_TICK_ABOVE`. */
export const KRX_TICK_TABLE: ReadonlyArray<readonly [number, number]> = [
  [2_000, 1],
  [5_000, 5],
  [20_000, 10],
  [50_000, 50],
  [200_000, 100],
  [500_000, 500],
];

export const KRX_TICK_ABOVE = 1_000;

/** 해당 가격대의 호가 단위(원). 가격이 말이 안 되면 가장 작은 단위를 돌려준다. */
export function krxTickSize(price: number): number {
  if (!Number.isFinite(price) || price <= 0) return 1;
  for (const [upper, tick] of KRX_TICK_TABLE) {
    if (price < upper) return tick;
  }
  return KRX_TICK_ABOVE;
}

/** 그 가격이 호가 단위 위에 올라 있는가. 정수가 아니면 false(주문가는 원 단위 정수다). */
export function isOnKrxTick(price: number): boolean {
  if (!Number.isFinite(price) || price <= 0 || !Number.isInteger(price)) return false;
  return price % krxTickSize(price) === 0;
}

/** 호가 단위로 내림. 대역 시작값은 그 대역의 모든 tick 의 배수라 대역 아래로 새지 않는다. */
export function floorToKrxTick(price: number): number {
  if (!Number.isFinite(price) || price <= 0) return 0;
  const t = krxTickSize(price);
  return Math.floor(price / t) * t;
}

/** 호가 단위로 올림. */
export function ceilToKrxTick(price: number): number {
  if (!Number.isFinite(price) || price <= 0) return 0;
  const t = krxTickSize(price);
  return Math.ceil(price / t) * t;
}

/**
 * [-]/[+] 한 번에 움직이는 값 = **호가 한 칸**.
 *
 * ★대역 경계에서 칸을 건너뛰지 않는다★ 20,000원에서 한 칸 내리면 19,990원이다
 * (그 아래 대역의 호가 단위는 10원). 지금 가격의 단위(50원)로 빼면 19,950 —
 * 호가 네 칸을 한 번에 뛰어 고객이 의도한 것보다 훨씬 아래에 주문이 선다.
 *
 * ★어긋난 값은 먼저 «맞추기만» 한다★ 70,155(호가 단위 100원)에서 [+] 는 70,300 이
 * 아니라 **70,200** 이다 — 가는 방향의 가장 가까운 호가에 붙이는 것이 한 걸음이다.
 * 한 번에 두 걸음 가지 않는다.
 */
export function stepKrxPrice(price: number, dir: 1 | -1): number {
  if (!Number.isFinite(price) || price <= 0) return price;

  if (!isOnKrxTick(price)) {
    // 어긋나 있으면(소수도 포함) «가는 방향의» 가장 가까운 호가로 붙이는 것이 한 걸음이다.
    // ★종전에는 여기서 먼저 `Math.floor(price)` 를 했다(BACKLOG ⓡ-1ᵇ¹ᵃ′)★ 그러면
    // 1,500.5 가 1,500(호가 위)으로 바뀐 뒤 «위에 올라 있는 값» 취급을 받아 한 칸 더
    // 내려가 **1,499** 가 됐다 — 이 함수가 스스로 적어 둔 규칙(가는 방향의 가장 가까운
    // 호가에 붙이기만 한다)과 어긋났다. 소수는 자르지 않고 그대로 재야 한다.
    return dir > 0 ? ceilToKrxTick(price) : Math.max(floorToKrxTick(price), 1);
  }

  const p = price;
  if (dir > 0) return p + krxTickSize(p);

  // 내릴 때는 **한 칸 아래 대역**의 단위를 쓴다(경계에서 칸을 건너뛰지 않으려고).
  const below = krxTickSize(p - 1);
  const next = p - below;
  return next > 0 ? next : p;
}

/** 입력칸 아래에 적는 한 줄. 「이 가격대의 호가 단위」를 말한다. */
export function krxTickHintText(price: number): string | null {
  if (!Number.isFinite(price) || price <= 0) return null;
  return `이 가격대의 호가 단위: ${krxTickSize(price).toLocaleString()}원`;
}

/**
 * 타이핑한 값이 호가에 안 맞을 때의 경고. 맞으면 `null`(아무 말도 하지 않는다).
 *
 * ★가까운 호가를 «둘 다» 적는다★ 하나만 적으면 우리가 고른 쪽으로 유도하는 것이
 * 된다. 매수·매도 어느 쪽이 유리한지는 고객이 정할 일이다.
 */
function krxPriceLabel(price: number): string {
  const s = String(price);
  if (s.includes('e') || s.includes('E')) return s;
  const dot = s.indexOf('.');
  if (dot === -1) return price.toLocaleString();
  // 소수부는 **친 그대로** 붙인다 — `toLocaleString()` 은 소수 셋째 자리에서 반올림해
  // 고객이 넣지 않은 숫자를 되읽어 준다(70,150.7891 → 「70,150.789」).
  return `${Number(s.slice(0, dot)).toLocaleString()}${s.slice(dot)}`;
}

export function krxOffTickWarningText(price: number): string | null {
  if (!Number.isFinite(price) || price <= 0) return null;
  if (isOnKrxTick(price)) return null;
  const t = krxTickSize(price);
  const lo = floorToKrxTick(price);
  const hi = ceilToKrxTick(price);
  // 아래쪽 호가가 0 이면(1원 미만) 적을 것이 위쪽 하나뿐이다 — 0원은 주문가가 아니다.
  const near =
    lo > 0
      ? `${lo.toLocaleString()}원 또는 ${hi.toLocaleString()}원이 가까운 호가입니다. `
      : `${hi.toLocaleString()}원이 가장 가까운 호가입니다. `;
  const tail = `증권사에서 반려될 수 있습니다(ETF·ETN 등은 호가 단위가 달라 전송을 막지는 않습니다).`;

  // ★소수는 호가 이전에 «주문가» 가 아니다(BACKLOG ⓡ-1ᵇ¹ᵃ′)★ 종전에는 정수가 아니면
  // 그냥 `null` — 즉 **아무 말도 하지 않았다.** 그런데 가격 칸은 소수를 받는다
  // (PC `parseOrderPriceInput`, 폰 `sanitizePriceInput` 은 소수점 한 개를 허용한다 —
  // 폰은 시세를 그대로 칸에 채우기 때문이다). 그래서 1,500.5 를 넣은 고객은 화면에서
  // 한 마디도 못 듣고, 폰은 그 값을 그대로 보낸다(`app/order.tsx` 의 `Number(price)`).
  // 국내주식 주문가는 원 단위 정수다 — 모르는 것이 아니라 **아는 사실**이므로 말한다.
  if (!Number.isInteger(price)) {
    return (
      `${krxPriceLabel(price)}원은 국내주식 주문가가 될 수 없습니다 — 주문가는 원 단위 ` +
      `정수입니다(이 가격대의 호가 단위: ${t.toLocaleString()}원). ` +
      near +
      tail
    );
  }

  return (
    `${price.toLocaleString()}원은 국내주식 호가 단위(${t.toLocaleString()}원)에 맞지 않습니다 — ` +
    near +
    tail
  );
}
