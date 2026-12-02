// 폰 「주문 > 정정/취소」 탭 미체결 표 — 「이 표는 언제 받은 것인가」 한 줄.
//
// ★왜 이 파일이 생겼나(실측 — 추측 0건, 소스로 셌다)★
// 이 표는 **탭을 열 때 한 번만** 잰다(`app/order.tsx:151` — `side === 'modify'` 에서
// `loadPending()`). 그 뒤로 다시 묻는 코드가 이 화면에 0줄이다(`setInterval`·
// `useFocusEffect` grep 0건). 즉 고객이 화면에 머무는 동안 표는 **얼어 있다** —
// 그 사이 체결이 나도, 취소가 돼도, 다른 경로(HTS·MTS·전략 엔진)에서 주문이 들어와도
// 화면의 「미체결」·「주문량」은 처음 받은 그 값 그대로다.
//
// ★PC 는 다르다★ 데스크톱 미체결 표는 1초 폴링이고, 확인창이 떠 있는 동안 값이
// 달라지면 보내지 못하게 막는다(조각 ⓡ-1ᵃ′ᶜ·ⓡ-1ᵃ′ᶜ²). 폰에는 그 둘이 다 없다.
//
// ★그래서 고객이 겪는 일★ 5분 전 스냅샷의 「미체결 4」를 지금 상태로 읽는다.
// 이미 전량 체결된 주문을 「아직 안 나갔구나」로 읽고 **같은 주문을 한 번 더 낸다** —
// 이 표를 만든 파일(`pendingOrdersView.ts`) 머리말이 없애려던 바로 그 일이,
// '0건' 이 아니라 '낡은 값' 의 얼굴로 되돌아온 자리다.
//
// ★새 규칙을 짓지 않는다★ 「언제 받은 값인가」를 말하는 규약은 폰에 이미 있다
// (`syncFreshness.ts` — 「N초 전에 받은 값입니다」). 다만 그것은 1~3초마다 오는
// WS 스냅샷용이라 «경과 시간» 으로 재고, 매초 다시 그려야 뜻이 산다. 이 표는
// 스스로 갱신되지 않으므로 경과 시간을 쓰면 **1초짜리 타이머 하나를 이 화면에
// 새로 다는 셈**이다(저사양 기기에서 그 값은 화면 한 줄보다 비싸다). 그래서
// 벽시계 시각을 적는다 — 한 번 그리면 끝이고, 고객은 지금 시각을 상태바에서 본다.
//
// ★서버 시각이 아니라 «폰이 받은 시각» 으로 잰다★ `syncFreshness` 가 세운 그 규칙
// 그대로다. 서버 시계와 폰 시계가 어긋나면 그 오차가 그대로 거짓말이 된다.

import type { PendingListState } from './pendingOrdersView';
import type { CoinOpenOrdersState } from './coinOpenOrders';
import { OPEN_ORDERS_AUTO_REFRESH_HINT } from './openOrdersAutoRefresh';

/** 뒷문장. 갈래와 무관하게 늘 참인 사실이다 — 이 표는 스스로 다시 묻지 않는다. */
export const PENDING_NO_AUTO_REFRESH =
  '스스로 갱신되지 않습니다 — 그 뒤에 체결·취소가 났어도 이 표는 그대로입니다. [다시 조회] 로 새로 받으세요.';

/**
 * epoch ms → `HH:MM`. 폰 시계 기준이다.
 * 못 읽는 값이면 `null` — 지어낸 시각을 적지 않는다(§178).
 */
export function measuredClockText(measuredAt: number | null): string | null {
  if (measuredAt === null || !Number.isFinite(measuredAt) || measuredAt <= 0) return null;
  const d = new Date(measuredAt);
  const h = d.getHours();
  const m = d.getMinutes();
  if (!Number.isFinite(h) || !Number.isFinite(m)) return null;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

/**
 * 표 꼬리에 적을 한 줄. 없으면 `null`(아무 말도 하지 않는다).
 *
 * ★잰 회에만 말한다(§178)★ 조회 전·조회 중·조회 실패에는 시각을 적지 않는다 —
 * 그때 화면에 서 있는 것은 「받은 목록」이 아니고, 그 사정은 `pendingListState` 의
 * `note` 가 이미 제 말로 하고 있다. 여기서 시각을 덧붙이면 실패한 조회에
 * 「받았다」는 없는 사실이 붙는다.
 *
 * ★0건에도 말한다★ 「조회된 미체결 주문이 없습니다」야말로 낡으면 위험한 문장이다
 * (고객은 그것을 읽고 같은 주문을 다시 낸다).
 */
export function pendingMeasuredNote(
  list: PendingListState,
  measuredAt: number | null,
): string | null {
  const clock = measuredClockText(measuredAt);
  if (clock === null) return null;

  const measured =
    list.kind === 'rows' || (list.kind === 'empty' && list.queried === true);
  if (!measured) return null;

  return `${clock} 에 받은 목록입니다. ${PENDING_NO_AUTO_REFRESH}`;
}

// ── 「증권사·거래소 미체결 주문」 칸 ──────────────────────────────────────────
//
// ★왜 같은 파일인가(조각 ᶜᵖⁿ-b⁶ᵃ³)★ 앞 회차가 그 표 **바로 아래**에 「증권사·거래소에
// 걸려 있는 내 주문」 칸을 더했는데(`82d0bccd4`), 그 칸에는 「언제 받은 목록인가」가
// 한 줄도 없었다 — 위 표에는 있는데. 같은 화면에서 한 칸은 시각을 밝히고 바로 아래
// 칸은 안 밝히면, 고객은 아래 칸을 «지금» 으로 읽는다.
//
// ★그래서 고객이 겪던 일★ 「거래소에 걸려 있는 미체결 주문이 없습니다」를 10분 전
// 스냅샷으로 읽고 같은 지정가를 한 번 더 건다 — 실자금 이중주문이다.
//
// ★이제 이 칸은 스스로 다시 묻는다(2026-09-18 · 조각 ᶜᵖⁿ-b⁶ᵃ³ˣ)★ 밝히기만 해서는
// 값이 그대로다. 같은 엔드포인트를 부르는 다른 세 자리(폰 인스턴스 탭 카드 · PC 주식·
// 코인 주문 패널)가 이미 쓰는 **15초** 주기를 이 칸에도 붙였다
// (`lib/openOrdersAutoRefresh`). 위 「미체결」 표는 [취소]·[정정]·[전량] 이 고른 줄을
// 전제하므로 종전처럼 얼려 둔다 — 그래서 두 칸의 뒷문장이 서로 다르다.

/**
 * 「증권사·거래소 미체결 주문」 칸 꼬리에 적을 한 줄. 없으면 `null`.
 *
 * ★물어본 회에만 말한다(§178)★ `list` 만이 «받은 목록» 이다. `unknown`(못 물어봤다)
 * 에는 시각을 적지 않는다 — 그 사정은 `note` 가 제 말로 하고 있고, 거기에 「받았다」를
 * 덧붙이면 실패한 조회가 성공한 조회로 읽힌다. `loading` 도 마찬가지다.
 *
 * ★0건에도 말한다★ 「걸려 있는 미체결 주문이 없습니다」야말로 낡으면 위험한 문장이다.
 */
export function openOrdersMeasuredNote(
  state: CoinOpenOrdersState,
  measuredAt: number | null,
): string | null {
  const clock = measuredClockText(measuredAt);
  if (clock === null) return null;
  if (state.kind !== 'list') return null;
  return `${clock} 에 받은 목록입니다 — ${OPEN_ORDERS_AUTO_REFRESH_HINT}`;
}
