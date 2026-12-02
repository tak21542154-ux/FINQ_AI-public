/**
 * mockTradingDeadScope(폰) — 「모의투자 매매」 화면이 **주문이 나가지 않는 계좌**를
 * 고르게 두지 않는다 (순수)
 *
 * ★왜 있나 — 2026-09-19 실측(BACKLOG ᶜᵖⁿ-b⁶ᵃ⁴ʸ²ᵇ¹ᵃ²ᵅ⁴²). 추측 0건, 소스로 셌다★
 * 직전 조각(`de311d9e9`)이 **주문 화면**의 계좌 고르개를 닫았다. 같은 항목이 「주문
 * 화면 말고 손으로 계좌를 고르는 화면은 안 셌다」고 남겨 두었고, 이 회차가 그 셋을
 * 세었다:
 *   · `app/scheduled-new.tsx`(예약매매 등록) — **이미 닫혀 있다.** `deadInstanceNotice`
 *     로 ⛔ 를 붙이고, 누르면 사유를 펼치고, 전부 죽은 회에는 따로 적는다.
 *   · `app/rule-builder.tsx` — 계좌를 **고르는 자리가 0곳**이다(닿지 않는 갈래).
 *   · `app/mock-trading.tsx`(모의투자 매매) — ★여기만 열려 있었다.★
 *
 * 그 화면은 `splitMockTradingScope` 로 **모의 + 국내주식**만 담는데, 그 필터는 계좌의
 * **증권사를 보지 않는다.** 그래서 백엔드에 붙을 어댑터가 없는 증권사로 만들어진
 * 모의 계좌(유안타·KB·넥스트레이드·삼성·미래에셋·대신·NH)는 여느 계좌와 똑같이
 * 칩으로 서고, 첫 칸이면 **자동으로 골라지기까지** 했다(`mocks[0]`).
 *
 * 눌러서 주문하면 고객이 받는 답은 이렇다 — 백엔드까지 따라가 셌다:
 *   `POST /api/instances/{id}/order` → `place_order_on_instance`
 *     → `UnifiedRegistry.get_adapter(...)` 가 `STOCK_NO_ENDPOINT` 갈래에서 `None`
 *       (`unified_registry.py` — ★`is_mock` 도 함께 막는다★ 고 그 자리가 적어 두었다)
 *     → `get_adapter_async` 도 `None`
 *     → `HTTPException(500, "{broker} 어댑터 생성 실패 — API 키/Secret 확인 필요")`
 * 즉 고객이 읽는 것은 **「API 키/Secret 를 확인하라」** 다. 모의투자 계좌에는 확인할
 * 키가 없고, 키를 아무리 고쳐도 그 증권사로는 한 건도 나가지 않는다. 계좌 탭은 같은
 * 계좌를 두고 이미 ⛔ 「이 증권사로는 …」 라고 적고 있었다 — 한 앱이 같은 계좌를 두고
 * 두 가지로 말했다(§178).
 *
 * ★판정도 문장도 새로 짓지 않는다★ 「붙을 수 있는가」는 `brokerSupport` 한 벌이고,
 * 사유 문장은 계좌 탭·예약매매 등록과 **같은 `deadInstanceNotice`** 다. 어댑터가
 * 생겨 그 표에서 빠지면 이 문도 같이 열린다.
 *
 * ★모르는 증권사는 막지 않는다(§178)★ `deadInstanceNotice` 가 모르는 id 에 `null` 을
 * 주므로, 못 읽은 계좌를 폰이 혼자 거절하는 일은 없다.
 *
 * ★목록에서 지우지 않는다★ 가려 버리면 「계좌가 없다」가 되어 **있는 것을 없다고**
 * 말하게 된다(그 자리는 `mockTradingScopeNote` 가 이미 고친 병이다). 세워 두되
 * 고를 수 없게 하고, 누르면 왜인지 말한다.
 */

import { deadInstanceNotice, DEAD_INSTANCE_MARK } from './deadInstanceNotice';

/** 이 판정에 필요한 계좌의 칸만. */
export interface DeadScopedInstance {
  id: number;
  broker_type?: string | null;
}

export interface DeadAccountAlert {
  title: string;
  text: string;
}

/**
 * 계좌 하나를 누르거나 그 계좌로 주문을 내려 할 때 낼 말. 주문이 나가는 계좌면 `null`.
 *
 * 제목은 예약매매 등록 화면과 **한 글자도 다르지 않다**(`app/scheduled-new.tsx`) —
 * 같은 계좌를 두고 두 화면이 다른 제목을 달면 고객은 다른 일인 줄 안다.
 */
export function mockDeadAccountAlert(
  inst: DeadScopedInstance | null | undefined,
): DeadAccountAlert | null {
  const dead = deadInstanceNotice(inst);
  if (!dead) return null;
  return { title: `${dead.mark} 이 계좌로는 주문이 나가지 않습니다`, text: dead.text };
}

/**
 * 화면이 **자동으로 골라 둘** 계좌의 id — 주문이 나가는 첫 계좌다.
 * 하나도 없으면 `null`(그때는 아무것도 고르지 않은 채로 둔다).
 *
 * ★종전에는 `mocks[0]` 이었다★ 죽은 계좌가 첫 칸이면 고객이 아무것도 안 골랐는데도
 * 그 계좌가 파랗게 선택되어 있었다 — 고르지도 않은 계좌로 [매수] 를 누르게 된다.
 */
export function firstLiveMockInstanceId(
  list: readonly DeadScopedInstance[] | null | undefined,
): number | null {
  for (const i of list ?? []) {
    if (!i) continue;
    if (deadInstanceNotice(i) === null) return i.id;
  }
  return null;
}

/**
 * 담긴 계좌가 **하나도 못 고르는** 회에 「인스턴스」 카드 아래 적을 말.
 * 고를 수 있는 계좌가 하나라도 있거나, 담긴 계좌가 아예 없으면 `null`.
 *
 * ★「계좌가 없다」와 다른 사실이다(§178)★ 계좌는 있다 — 그 증권사가 아직 안 붙었을
 * 뿐이다. 없다고 말하면 이미 만들어 둔 계좌를 **또 만들라고** 시키게 된다.
 */
export function allMockDeadNote(
  shown: readonly DeadScopedInstance[] | null | undefined,
): string | null {
  const list = (shown ?? []).filter(Boolean);
  if (list.length === 0) return null;
  if (list.some((i) => deadInstanceNotice(i) === null)) return null;
  const n = list.length;
  return (
    `${DEAD_INSTANCE_MARK} 이 화면에 담긴 국내주식 모의 계좌 ${n}개가 모두 아직 연동되지 않은 ` +
    `증권사로 만들어져 있어, 지금은 연습 주문을 낼 수 없습니다. 계좌를 눌러 사유를 확인하시고, ` +
    `«시스템 › 인스턴스» 에서 연동된 증권사로 모의 계좌를 만들어 주세요.`
  );
}
