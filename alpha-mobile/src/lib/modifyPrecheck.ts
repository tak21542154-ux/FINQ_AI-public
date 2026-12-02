// 폰 「주문 > 정정/취소」 탭 — [정정] 을 «묻기 직전에» 다시 재는 관문
// (2026-09-10, 조각 ⓟ¹ᶜ′)
//
// ★[취소] 는 이미 이렇게 하는데 [정정] 만 안 하고 있었다★
//   `cancelRecheck`(ⓟ¹ᶜ)는 [취소] 를 누른 즉시 다시 재서 **지금 값으로** 확인창을
//   만든다. [정정] 은 `modifyRecheck`(ⓟ¹)가 **보내기 직전**에만 잰다 — 값이 틀린 채
//   나가지는 않지만, 확인창이 든 숫자는 여전히 낡은 표에서 온다.
//
// ★실측 — 무엇이 낡았나(추측 0건, 소스로 셌다)★
//   · 이 표는 폴링을 안 한다(`app/order.tsx:161` — 정정/취소 탭을 열 때 한 번).
//   · 확인창 문구의 '전' 값은 그 표에서 온다
//     (`modifyConfirmText` — `가격 {row.price} → …` · `주문량 {row.quantity} → …`).
//   · 그래서 확인창을 다 밟고 [정정하기] 를 누른 **뒤에야** `modifyRecheck` 가
//     「그 사이 주문이 달라졌습니다」로 막는다. 고객은 값을 다시 확인하고 처음부터
//     다시 밟아야 한다 — 막힌 것이 옳은 판단이었어도, 그 사실을 **묻기 전에** 알았다면
//     헛걸음이 아니었다.
//   · 이미 전량 체결·취소된 주문이면 서버는 404 다. 그것도 확인창을 다 밟은 뒤에 본다.
//
// ★보내는 값은 이 관문 때문에 바뀌지 않는다★ `modifyDecision` 의 `body` 는
//   (주문번호·수량 칸·가격 칸)만으로 만들어진다 — 표(list)가 바뀌어도 `body` 는 그대로다.
//   여기서 달라지는 것은 **확인창이 하는 설명**과, 아예 물을 일이 아닌 회를 가려내는 것뿐이다.
//
// ★§178 — 재 보지 않은 것으로 단정하지 않는다★ 다시 재지 못했으면(`after === null`,
//   또는 이번에도 그 줄을 못 쟀으면) 막지도, 새 숫자를 지어내지도 않는다. 표가 들고
//   있던 문구를 그대로 쓰되 **그 값이 방금 잰 값이 아니라는 사실만** 앞에 적는다.

import type { PendingListState } from './pendingOrdersView';
import { pendingRowFor } from './pendingOrdersView';
import { modifyDecision, type ModifyDecisionInput } from './modifyPendingOrder';

/** 다시 재지 못했을 때 확인창 맨 위에 붙는 한 줄. 문구는 [취소] 와 한 벌이다. */
export const MODIFY_PRECHECK_UNMEASURED =
  '※ 방금 미체결 목록을 다시 받지 못했습니다. 아래 값은 마지막으로 조회한 값입니다.';

/**
 * 묻지 않기로 한 회에 사유 뒤에 붙는 한 줄. ★다시 누르라고 하지 않는다★
 * 정정할 주문이 아예 없어진 회도 여기로 오는데, 그때 「다시 눌러 주세요」는 거짓이다.
 * 문구는 `CANCEL_RECHECK_GONE` 의 마지막 줄 한 벌 그대로다.
 */
export const MODIFY_PRECHECK_TAIL = '표가 방금 다시 받은 값으로 바뀌었습니다.';

export interface ModifyPrecheckInput {
  /** 다시 재기 전 문구(`modifyDecision.confirm`). 다시 못 쟀을 때 이것을 그대로 쓴다. */
  fallbackConfirm: string;
  /** 정정 판정에 드는 화면 값들. 표(`list`)만 방금 잰 것으로 갈아 끼운다. */
  fields: Omit<ModifyDecisionInput, 'list'>;
  /** 묻기 직전에 다시 잰 목록. 다시 재지 못했으면 `null`. */
  after: PendingListState | null;
}

export type ModifyPrecheck =
  /** 물어도 된다. `confirm` 을 확인창에 그대로 띄운다. */
  | { kind: 'ask'; confirm: string }
  /** 묻지 않는다. `note` 를 그대로 띄운다(아무것도 보내지 않았다). */
  | { kind: 'stop'; note: string };

/** 낡았을 수 있다는 사실만 앞에 적고 그대로 묻는다. */
function askUnmeasured(fallbackConfirm: string): ModifyPrecheck {
  return { kind: 'ask', confirm: `${MODIFY_PRECHECK_UNMEASURED}\n\n${fallbackConfirm}` };
}

/** 물어도 되는가. 물어도 되면 무슨 값으로 물을 것인가. */
export function modifyPrecheck(input: ModifyPrecheckInput): ModifyPrecheck {
  const { fallbackConfirm, fields, after } = input;

  // 다시 재지 못했다 — 막지 않는다(§178). 낡았을 수 있다는 사실만 적는다.
  if (after === null) return askUnmeasured(fallbackConfirm);

  // `undefined` 는 '이번에도 못 쟀다'(조회 전·조회 중·조회 실패) — 위와 같다.
  // 이 갈래를 안 두면 `modifyConfirmText` 가 '전' 값을 지운 문구를 만들어,
  // 다시 재려다 오히려 **알던 값까지 잃는다.**
  const row = pendingRowFor(after, fields.orderNo.trim());
  if (row === undefined) return askUnmeasured(fallbackConfirm);

  const fresh = modifyDecision({ ...fields, list: after });
  // 방금 잰 값으로는 물을 일이 아니다 — 목록에서 사라졌거나, 이미 그보다 많이
  // 체결됐거나, 지금 값과 같아졌다. 확인창을 다 밟은 뒤에 알게 하지 않는다.
  if (fresh.kind === 'blocked') return { kind: 'stop', note: `${fresh.note}\n${MODIFY_PRECHECK_TAIL}` };

  return { kind: 'ask', confirm: fresh.confirm };
}
