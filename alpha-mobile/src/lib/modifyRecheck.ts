// 폰 「주문 > 정정/취소」 탭 — [정정] 을 «보내기 직전에» 다시 재는 관문
// (2026-09-10, 조각 ⓟ¹)
//
// ★왜 필요한가 — PC 에서 고친 것과 같은 결함의 폰 쪽이다★
//   PC 는 확인창(`confirm`)이 렌더러를 멈춰 세워 1초 폴링이 죽는 것이 원인이었고,
//   확인을 창의 두 번째 화면으로 올려 고쳤다(`7d7dc59e9`).
//   폰은 원인이 반대다 — `Alert.alert` 는 아무것도 멈추지 않지만, 이 표는 **애초에
//   폴링을 안 한다**(`app/order.tsx:151` — 탭을 열 때 한 번). 그래서 확인창을 몇 단으로
//   쌓아도 «달라졌다» 를 알 길이 없다. 폰에서 성립하는 유일한 방법은 **보내기 직전에
//   한 번 더 묻는 것**이다.
//
// ★무엇이 위험한가★ 백엔드 정정은 `order_quantity` 를 **통째로 갈아끼운다**
//   (`app/api/routes/order.py:164`) — 체결량과 대조하지 않는다. 확인창을 보는 사이
//   일부가 체결됐는데 옛 주문량으로 보내면 '주문량보다 많이 체결된' 줄이 남고, BUY 면
//   예수금 차액까지 그 옛 값 기준으로 조정된다(`order.py:154~162`).
//
// ★§178 — 재 보지 않은 것으로 막지 않는다★ 다시 재는 데 실패하면(`after === null`)
//   막지 않고 서버가 판정하게 둔다. 서버는 남의 주문·이미 체결된 주문을 404 로 되돌린다.
//
// ★달라졌을 때 «새 값으로 대신 고쳐 보내지» 않는다★ 고객이 확인창에서 본 것과 다른
//   주문이 실계좌로 나가면 안 된다. 보내지 않고, 무엇이 달라졌는지만 적는다.

import type { PendingListState, PendingRow } from './pendingOrdersView';
import { pendingRowFor, pendingNumberText } from './pendingOrdersView';
import type { ModifyBody } from './modifyPendingOrder';

/** 다시 재 보니 그 줄이 목록에서 사라졌을 때. 사라진 이유를 하나로 단정하지 않는다. */
export const MODIFY_RECHECK_GONE =
  '보내기 직전에 다시 조회해 보니 그 주문이 미체결 목록에 없습니다.\n' +
  '그 사이 전량 체결됐거나 취소된 것으로 보입니다. 정정을 보내지 않았습니다.';

/** 달라진 것을 적은 뒤 붙이는 꼬리. «왜 안 보냈는가» 와 «다음에 무엇을 하는가» 를 준다. */
export const MODIFY_RECHECK_TAIL =
  '확인창에서 보신 것과 다른 주문이 나가지 않도록 정정을 보내지 않았습니다.\n' +
  '표가 방금 다시 받은 값으로 바뀌었습니다. 값을 확인한 뒤 [정정] 을 다시 눌러 주세요.';

export interface ModifyRecheckInput {
  /** 확인창을 그릴 때 든 그 줄. 그때 못 찾았으면 `null`(견줄 '전' 이 없다). */
  before: PendingRow | null;
  /** 고객이 [정정하기] 로 확정한 값. 이 조각은 이 값을 **한 글자도 바꾸지 않는다.** */
  body: ModifyBody;
  /** 보내기 직전에 다시 잰 목록. 다시 재지 못했으면 `null`. */
  after: PendingListState | null;
}

export type ModifyRecheck =
  /** 그대로 보낸다. */
  | { kind: 'send' }
  /** 보내지 않는다. `note` 를 그대로 띄운다. */
  | { kind: 'stop'; note: string };

/** `a → b` 한 줄. 양쪽을 **다 읽었을 때만** 만든다(모르는 값을 '-' 로 견주지 않는다). */
function changedLine(label: string, a: number | null, b: number | null): string | null {
  if (a === null || b === null) return null;
  if (a === b) return null;
  return `${label} ${pendingNumberText(a)} → ${pendingNumberText(b)}`;
}

/** 보내도 되는가. 안 되면 왜 안 되는지. */
export function modifyRecheck(input: ModifyRecheckInput): ModifyRecheck {
  const { before, body, after } = input;

  // 다시 재지 못했다 — 막지 않는다(§178).
  if (after === null) return { kind: 'send' };

  const row = pendingRowFor(after, body.order_number);
  // `undefined` 는 '이번에도 못 쟀다'(조회 전·조회 중·조회 실패) — 막지 않는다.
  if (row === undefined) return { kind: 'send' };
  if (row === null) return { kind: 'stop', note: MODIFY_RECHECK_GONE };

  // ★'전' 이 없어도 이것만은 막는다★ 이미 체결된 양보다 적은 주문량은 보낼 수 없다
  // (서버가 대조하지 않는다). **체결량을 실제로 읽었을 때만** 막는다.
  if (row.executedValue !== null && body.new_quantity < row.executedValue) {
    return {
      kind: 'stop',
      note:
        `보내기 직전에 다시 조회해 보니 이미 ${pendingNumberText(row.executedValue)}주가 체결됐습니다.\n` +
        `그보다 적은 ${pendingNumberText(body.new_quantity)}주로는 정정할 수 없습니다. 정정을 보내지 않았습니다.\n` +
        MODIFY_RECHECK_TAIL,
    };
  }

  // 견줄 '전' 이 없으면 달라졌는지 말할 수 없다 — 지어내지 않는다.
  if (before === null) return { kind: 'send' };

  const lines = [
    changedLine('체결량', before.executedValue, row.executedValue),
    changedLine('미체결', before.unfilledValue, row.unfilledValue),
    changedLine('주문량', before.quantityValue, row.quantityValue),
    changedLine('가격', before.priceValue, row.priceValue),
  ].filter((l): l is string => l !== null);

  if (lines.length === 0) return { kind: 'send' };

  return {
    kind: 'stop',
    note:
      '보내기 직전에 다시 조회해 보니 그 사이 주문이 달라졌습니다.\n' +
      `${lines.join('\n')}\n` +
      MODIFY_RECHECK_TAIL,
  };
}
