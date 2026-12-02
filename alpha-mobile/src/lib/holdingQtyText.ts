// 계좌 「보유종목」 표의 수량 한 줄 (조각 ㋿¹⁹⁵ᵈ¹ᵃ²′³ᵃ¹‴, 2026-09-05)
//
// ★고치기 전에 무엇이 거짓이었나★ `app/(tabs)/account.tsx:258` 이
//   `<Text style={styles.cellSub}>{row.quantity}주</Text>` — 수는 생값, 단위는 **하드코딩**
//   이었다. 그리고 그 자리에 **코인 보유는 애초에 도달하지 못했다** — 라우트
//   (`alpha-backend/app/api/routes/account.py:340`)가 `int()` 로 0.5 를 0 으로 깎고
//   바로 다음 줄 `qty <= 0` 이 그 줄을 버렸기 때문이다. 같은 조각이 그것을 열었고,
//   열자마자 이 자리가 `0.5주` 라는 **새 거짓**을 낼 참이었다(코인은 「개」, 선물·옵션은
//   「계약」).
//
// ★새 표기 규칙 0개★ 수를 적는 규칙은 `executedFillTag.executedQtyText`, 단위 표는
//   `executedQtyUnit` — 둘 다 앞 조각(㋿¹⁹⁵ᵈ¹ᵃ²′³ᵃ·ᵃ¹)이 이미 만든 한 벌이고 이 파일은
//   그것을 **부르기만** 한다. 갈라지면 같은 코인이 체결 내역에서는 「개」, 보유종목에서는
//   「주」가 된다.
//
// ★모르는 줄에는 단위를 안 붙인다(§178)★ 자산군은 **인스턴스 갈래에만** 실린다 —
//   DB 장부(`Holding`)에는 그 컬럼이 0개다. 그 줄에 「주」를 되돌리면 고치기 전과 같은
//   거짓이고(그 줄을 쌓는 `order_engine._apply_fill_to_holding` 는 자산군을 보지 않는다),
//   「개」로 찍으면 반대 방향의 거짓이다. 수만 적는다 — **이 화면이 이미 쓰는 방식**이다:
//   같은 화면 「체결」 탭의 수량 칸(`account.tsx:330`)이 단위 없이 수만 찍고 있고 고객은
//   그것을 매일 본다.
//
// ★수가 없으면 줄 자체를 그리지 않는다★ 종전에는 `{undefined}주` 로 「주」 한 글자가
//   떠 있었다. 빈 문자열을 내면 화면이 그 줄을 안 그린다.

import { executedQtyText } from './executedFillTag';
import { executedQtyUnit } from './executedQtyUnit';

/** 보유 한 줄에서 이 함수가 보는 것만. */
export interface HoldingQtyRowLike {
  quantity?: unknown;
  asset_class?: unknown;
}

/**
 * 보유 수량 한 줄. 수를 못 읽으면 빈 문자열(그리지 않는다).
 *
 * ★정수 줄은 글자 한 자도 안 바뀐다★ 자산군이 `'stock'` 이거나 인스턴스 갈래가 아닌
 * 국내주식 3주는 종전과 같은 `3주`·`3` 이다 — 달라지는 것은 소수가 오는 줄과
 * 자산군이 실린 코인·파생 줄뿐이다.
 */
export function holdingQtyText(row: unknown): string {
  const r = (row ?? {}) as HoldingQtyRowLike;
  const qty = executedQtyText(r.quantity);
  if (!qty) return '';
  return `${qty}${executedQtyUnit(r.asset_class)}`;
}
