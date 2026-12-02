/**
 * ★[취소] 를 눌렀는데 증권사에 내 주문이 남았는가 — 서버가 준 한 문장을 꺼낸다 (PC)★
 *
 * 왜 있나(2026-09-14 실측, BACKLOG 조각 ㋐-2ᵃ⁵ᵃ′ᵃ¹ᵇ²ᵃ¹ᶜ¹):
 *   `DELETE /api/strategies/scheduled/{id}` 는 전략 상태만 `cancelled` 로 바꾼다 —
 *   증권사에 이미 나간 **지정가 주문은 그대로 살아 있다**(기본 주문이 지정가다).
 *   조각 ᶜ 가 서버에 `open_orders_note` 를 더했고 폰은 그것을 읽는데
 *   (`alpha-mobile/src/lib/openOrdersLeft.ts`), **PC 는 반환값을 받지도 않았다** —
 *   `ScheduledStrategyPanel`·`StrategyPanel`·`StrategyRunList` 세 자리 전부
 *   `await cancelScheduled(id)` 뒤 「취소됨」 한 마디였다. 전략은 껐는데 실돈 주문이
 *   증권사에 살아 있는 것을 PC 고객만 모른 채 넘어갔다.
 *
 * ★문장을 여기서 지어내지 않는다★ 몇 건이 남았는지·무엇이 미확정인지는 원장을 센
 *   서버만 안다(`scheduled_cancel_unsettled_note()`). 이 파일은 **꺼내서 띄우는**
 *   일만 한다(§178).
 *
 * ★취소해 주지 않는다 — 알린다★ 증권사 주문 취소는 실자금 경로다. 서버가 그 사실을
 *   문장 안에서 함께 말하므로 여기서 덧붙이지 않는다.
 *
 * ★한 벌이다 — 세 자리가 이 파일 하나를 쓴다★ 문장도 제목도 세 번 적지 않는다.
 *   폰의 같은 이름 파일과 **같은 칸**(`open_orders_note`)을 같은 규칙으로 읽는다.
 *
 * ★옛 서버를 쓰는 고객은 종전과 같다★ 칸이 없으면 `null` 이라 종전 「취소됨」
 *   토스트가 그대로 뜬다 — 없는 칸을 「남은 주문 0건」으로도, 「모른다」로도
 *   바꿔 읽지 않는다.
 */

import { toast } from '../components/Toast'

/** 응답에서 그 한 문장을 꺼낸다. 할 말이 없으면 `null`. */
export function openOrdersLeftNote(data: unknown): string | null {
  if (!data || typeof data !== 'object') return null
  const note = (data as { open_orders_note?: unknown }).open_orders_note
  if (typeof note !== 'string') return null
  const trimmed = note.trim()
  return trimmed ? trimmed : null
}

/**
 * 그 문장을 띄울 때의 제목. 「실패」가 아니다 — 전략 취소 자체는 됐고,
 * 증권사에 남은 주문은 고객이 증권사 앱에서 처리해야 한다.
 * (폰의 `SCHEDULED_CANCEL_ORDERS_LEFT_TITLE` 과 같은 문장이다.)
 */
export const SCHEDULED_CANCEL_ORDERS_LEFT_TITLE = '전략은 취소됐습니다'

/**
 * 남은 주문이 있으면 «행동» 줄을 갈라 경고 토스트로 띄우고 `true` 를 돌려준다.
 * 할 말이 없으면 아무것도 띄우지 않고 `false` — 부르는 쪽이 종전 성공 토스트를
 * 그대로 띄우면 된다.
 *
 * ★PC 에는 `Alert.alert` 가 없다★ 이 세 화면이 이미 쓰는 알림 수단이 토스트라
 *   토스트로 맞춘다. 본문(제목)과 **따로** 그리는 `warning` 칸에 서버 문장을 실어,
 *   가장 중요한 한 줄이 본문에 섞이지 않게 한다(`Toast.tsx` 의 ⚠️ 블록).
 *   자동닫힘은 `toastReadMs` 가 본문+경고 **글자 수**로 늘려 준다 — 이 문장은
 *   길어서 3.5초로는 다 읽히지 않는다.
 */
export function toastOpenOrdersLeft(data: unknown): boolean {
  const note = openOrdersLeftNote(data)
  if (!note) return false
  toast(SCHEDULED_CANCEL_ORDERS_LEFT_TITLE, 'warn', 4500, undefined, note)
  return true
}
