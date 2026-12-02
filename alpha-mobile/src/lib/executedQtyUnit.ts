// 체결 내역 수량 칸에 붙는 **단위** 한 벌 (조각 ㋿¹⁹⁵ᵈ¹ᵃ²′³ᵃ¹, 2026-09-05)
//
// ★고치기 전에 무엇이 거짓이었나★ 모의투자 화면(`app/mock-trading.tsx`)의 「최근 체결」이
//   `{executedQtyText(o.executed_quantity)}주` 로 **「주」를 하드코딩**하고 있었다. 바로 앞
//   조각(㋿¹⁹⁵ᵈ¹ᵃ²′³ᵃ)이 응답 두 칸을 `float` 로 열어 코인 0.5 체결이 더는 `0` 이 아니게 된
//   직후라, 이제 그 자리가 **`0.5주 @ …`** 로 나온다. 수는 참이 됐는데 단위가 거짓이다 —
//   코인은 「개」, 선물·옵션은 「계약」이다.
//
// ★이 화면은 국내주식만 보여 주지 않는다★ 인스턴스 **선택 목록**은
//   `mock-trading.tsx:217` 이 `i.is_mock && i.asset_class === 'stock'` 으로 거르지만,
//   체결 목록은 계좌 화면과 **같은** `api.getExecuted()` 다(`:225`). 그 라우트
//   (`account.py:394~404`)는 `status == "running"` 인 인스턴스를 **자산군 구분 없이** 훑는다.
//   즉 코인·선물 인스턴스의 체결이 이 카드에 그대로 실린다.
//
// ★항목이 「★먼저 재라 — 자산군을 응답에 실을지, 종목코드로 폰이 판정할지」로 못박은
//   그것을 소스로 쟀다(추측 0건)★
//   · **종목코드로는 못 한다.** `ExecutedOrder` 가 주는 것은 `stock_code` 하나뿐이고,
//     그 값은 broker 가 적어 둔 `code` 생값이라 `005930`(국내) · `KRW-BTC`(업비트) ·
//     `AAPL`(해외) · `101W9000`(선물)이 한 칸에 섞인다. 모양으로 가르는 규칙을 여기서
//     지어내면 그것이 곧 §178 위반이다 — 새 코드 체계 하나에 국내주식이 「개」가 된다.
//   · **응답에 싣는다 — 다만 한쪽 갈래만 실을 수 있다.** 인스턴스 갈래는 라우트가 이미
//     `inst` 를 손에 쥐고 있어 `TradingInstance.asset_class`(`models.py:384`)를 그대로
//     싣는다. DB 갈래(`Order`)에는 그 컬럼이 **0개**다(`models.py:106~121` 전수) —
//     그래서 그 줄은 `null` 로 온다.
//
// ★모르는 줄에는 단위를 안 붙인다★ 「주」로 되돌리면 고치기 전과 같은 거짓이고, 「개」로
//   찍으면 반대 방향의 거짓이다. 수만 적는다 — **새 표기가 아니다.** 계좌 화면의 체결 표
//   (`app/(tabs)/account.tsx`)는 이미 단위 없이 수만 찍고 있고, 고객은 그 화면을 매일 본다.
//
// ★단위 표를 새로 짓지 않았다★ `src/api/client.ts:2337` `scheduledQtyText` 가 쓰는 그
//   표(`kr_futures`·`kr_options` → 계약 / `stock`·`us_stock` → 주 / 그 밖 → 개)를 그대로
//   옮겼다. 다만 **모를 때의 갈래가 하나 더 있다** — 예약매매는 자산군이 항상 함께 오지만
//   체결 내역은 DB 갈래가 `null` 이라, 여기서는 `''` 로 빠진다.
//
// ★`check_qty_text_parity.py` 에 쌍을 늘리지 않는다★ PC 는 `/api/account/executed` 를
//   아예 부르지 않는다(`grep executed_quantity alpha-desktop/src` → **0건**, 앞 회차
//   ㋿¹⁹⁵ᵈ¹ᵃ²′³ᵃ 실측). 짝이 없는 판정이라 쌍을 만들면 **거짓 대조**가 된다.

/** 서버가 자산군을 말했을 때 그 줄의 수량 단위. 안 말했으면 빈 문자열(§178). */
export function executedQtyUnit(assetClass?: unknown): string {
  if (typeof assetClass !== 'string') return '';
  const ac = assetClass.trim().toLowerCase();
  if (!ac) return '';
  // 아래 표는 `src/api/client.ts` `scheduledQtyText` 와 같은 표다 — 갈라지면 같은 코인이
  // 예약매매에서는 '개', 체결 내역에서는 '주' 가 된다.
  if (ac === 'kr_futures' || ac === 'kr_options') return '계약';
  if (ac === 'stock' || ac === 'us_stock') return '주';
  return '개';
}

/**
 * 수량 + 단위를 한 덩어리로 적는다. 화면이 `주` 를 직접 이어 붙이지 않게 한다 —
 * 하드코딩된 「주」가 이 조각이 없애는 거짓이다.
 *
 * ★수가 없으면 단위도 없다★ `executedQtyText` 가 빈 문자열을 내는 줄(값이 없거나 숫자가
 * 아닌 줄)에 단위만 남으면 화면에 「개」 한 글자가 떠 있게 된다.
 */
export function executedQtyWithUnit(qtyText: string, assetClass?: unknown): string {
  if (!qtyText) return '';
  return `${qtyText}${executedQtyUnit(assetClass)}`;
}
