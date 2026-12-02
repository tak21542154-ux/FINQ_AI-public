// 폰 「주문 > 정정/취소」 탭 — [취소] 를 «묻기 직전에» 다시 재는 관문
// (2026-09-10, 조각 ⓟ¹ᶜ)
//
// ★[정정] 과 무엇이 다른가★ 정정은 **보내는 값이 틀릴 수 있어** 보내기 직전에 재고
//   달라졌으면 막았다(`modifyRecheck`). 취소는 다르다 —
//   취소 몸통에는 수량 칸이 아예 없고(`OrderCancel: order_number` 하나뿐), 무엇이 얼마나
//   취소될지는 **서버가 그때 다시 잰다**(`app/api/routes/order.py:260~292` —
//   `measured_filled_qty` 로 체결분을 빼고 남은 몫만 환불·취소). 즉 «보내는 값» 은 안
//   틀린다. 틀리는 것은 **확인창이 하는 설명**이다.
//
// ★그래서 막지 않는다★ 취소를 붙들고 있으면 그 사이 남은 미체결이 더 체결된다 —
//   고객이 막으려던 바로 그 일이다. 이 관문은 **보내는 것을 막는 대신 묻기 전에 값을
//   다시 재서, 고객이 «지금» 값을 보고 누르게** 한다.
//
// ★실측 — 무엇이 낡았나(추측 0건, 소스로 셌다)★
//   · 이 표는 폴링을 안 한다(`app/order.tsx:158` — 탭을 열 때 한 번).
//   · 확인창 문구는 그 표에서 온다(`cancelConfirmText` — `주문량 {row.quantity}`).
//   · 부분체결이 나도 **주문량은 안 바뀐다.** 100주 중 80주가 체결돼도 확인창은
//     여전히 「주문량 100」이라 적고, 고객은 100주가 통째로 없어진다고 읽는다.
//     실제로는 체결된 80주는 **그대로 남고** 미체결 20주만 취소된다.
//   · 이미 전량 체결·취소된 주문이면 서버는 404(「미체결 주문을 찾을 수 없습니다」)를
//     준다 — 고객은 확인창까지 다 밟은 뒤에야 실패를 본다.
//
// ★§178 — 재 보지 않은 것으로 단정하지 않는다★ 다시 재지 못했으면(`after === null`)
//   막지도, 새 숫자를 지어내지도 않는다. 표가 들고 있던 문구를 그대로 쓰되 **그 값이
//   방금 잰 값이 아니라는 사실만** 앞에 적는다.

import type { PendingListState, PendingRow } from './pendingOrdersView';
import { pendingRowFor, pendingNumberText } from './pendingOrdersView';
import { cancelConfirmText } from './cancelPendingOrder';

/** 다시 재 보니 그 줄이 목록에서 사라졌을 때. 사라진 이유를 하나로 단정하지 않는다. */
export const CANCEL_RECHECK_GONE =
  '다시 조회해 보니 그 주문이 미체결 목록에 없습니다.\n' +
  '그 사이 전량 체결됐거나 이미 취소된 것으로 보입니다. 취소를 보내지 않았습니다.\n' +
  '표가 방금 다시 받은 값으로 바뀌었습니다.';

/** 다시 재지 못했을 때 확인창 맨 위에 붙는 한 줄. 값을 부정하지도, 보증하지도 않는다. */
export const CANCEL_RECHECK_UNMEASURED =
  '※ 방금 미체결 목록을 다시 받지 못했습니다. 아래 값은 마지막으로 조회한 값입니다.';

export interface CancelRecheckInput {
  /** 취소하려는 주문번호. */
  orderNumber: string;
  /** 다시 재기 전 문구(`cancelDecision.confirm`). 다시 못 쟀을 때 이것을 그대로 쓴다. */
  fallbackConfirm: string;
  /** 묻기 직전에 다시 잰 목록. 다시 재지 못했으면 `null`. */
  after: PendingListState | null;
}

export type CancelRecheck =
  /** 물어도 된다. `confirm` 을 확인창에 그대로 띄운다. */
  | { kind: 'ask'; confirm: string }
  /** 묻지 않는다. `note` 를 그대로 띄운다. */
  | { kind: 'stop'; note: string };

/**
 * 부분체결 주문에서만 나오는 말. ★읽은 값으로만 말한다★ 체결량을 못 읽었으면
 * 아무 말도 하지 않고(0 으로 치지 않는다), 미체결을 못 읽었으면 그 수는 안 적는다.
 */
export function cancelFilledNote(row: PendingRow): string | null {
  const executed = row.executedValue;
  if (executed === null || executed <= 0) return null;
  const executedText = pendingNumberText(executed);
  const head = `방금 다시 조회하니 이미 ${executedText}주가 체결됐습니다.`;
  if (row.unfilledValue === null) {
    return `${head}\n체결된 몫은 그대로 남고, 남은 미체결 수량만 취소됩니다.`;
  }
  const unfilledText = pendingNumberText(row.unfilledValue);
  return `${head}\n체결된 ${executedText}주는 그대로 남고, 미체결 ${unfilledText}주만 취소됩니다.`;
}

/**
 * 다시 잰 줄로 만드는 확인창 문구. ★문구 규칙을 새로 짓지 않는다★ 앞머리는
 * `cancelConfirmText` 한 벌 그대로고(표·확인창이 같은 말을 해야 한다), 여기서 더하는
 * 것은 부분체결일 때의 한 토막뿐이다.
 */
export function cancelRecheckConfirmText(orderNumber: string, row: PendingRow): string {
  const base = cancelConfirmText(orderNumber, row);
  const note = cancelFilledNote(row);
  return note === null ? base : `${base}\n\n${note}`;
}

/** 물어도 되는가. 물어도 되면 무슨 값으로 물을 것인가. */
export function cancelRecheck(input: CancelRecheckInput): CancelRecheck {
  const { orderNumber, fallbackConfirm, after } = input;

  // 다시 재지 못했다 — 막지 않는다(§178). 낡았을 수 있다는 사실만 적는다.
  if (after === null) {
    return { kind: 'ask', confirm: `${CANCEL_RECHECK_UNMEASURED}\n\n${fallbackConfirm}` };
  }

  const row = pendingRowFor(after, orderNumber);
  // `undefined` 는 '이번에도 못 쟀다'(조회 전·조회 중·조회 실패) — 위와 같다.
  if (row === undefined) {
    return { kind: 'ask', confirm: `${CANCEL_RECHECK_UNMEASURED}\n\n${fallbackConfirm}` };
  }
  // 조회에 성공했는데 그 줄이 없다 — 서버가 404 를 줄 자리다. 밟기 전에 말한다.
  if (row === null) return { kind: 'stop', note: CANCEL_RECHECK_GONE };

  return { kind: 'ask', confirm: cancelRecheckConfirmText(orderNumber, row) };
}
