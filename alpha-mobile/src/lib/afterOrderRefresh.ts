// 폰 「주문」 — 주문을 낸 직후에 매수가능 금액·보유 수량을 다시 잰다 (2026-09-05, 조각 ㋿¹⁹⁵ᶠ′²ᵃ¹)
//
// ★고치기 전에 무엇이 없었나(실측 — 추측 0건)★
//   직전 조각 ㋿¹⁹⁵ᶠ′²ᵃ 는 [다시 조회] **버튼만** 놓았다. `app/order.tsx` 의 `submitOrder`
//   성공 갈래는 `Alert.alert('주문 접수', …)` 하나뿐이고 — `loadStockBalance`·`loadHoldings`
//   를 부르는 줄이 **0줄**이다. 그래서 매수 100주를 낸 직후에도 화면의 「매수가능 N원」·
//   「보유 M주」는 **주문 전 수** 그대로였고, 이어서 [최대]·[전량] 을 누르면 그 낡은 수로
//   채워 넣어 증권사가 「주문가능금액 부족」·「보유수량 초과」로 거절했다.
//   고객이 스스로 [다시 조회] 를 눌러야만 풀렸다 — 눌러야 하는 줄 모르면 못 푼다.
//
// ★백로그가 「집기 전에 정하라」한 것 — 정하고 집었다★
//   물음: 자동으로 다시 잴 것인가, 「방금 낸 주문은 아직 반영되지 않았을 수 있습니다」를
//   적을 것인가.
//   답: **둘 다 한다. 다만 섞지 않는다.**
//   · **다시 재는 것**은 지어내는 일이 아니다 — 서버에 실제로 한 번 더 묻고 받은 수를 낸다.
//   · **반영됐다고 말하는 것**은 지어내는 일이다 — 미체결 주문이 주문가능금액을 즉시 깎는지는
//     증권사·자산군마다 다르고 이 회차는 그것을 재지 못했다(이 PC 에 실계좌가 없다).
//   그래서 이 파일은 **다시 재라고만 말하고, 그 수가 방금 낸 주문을 반영했는지는 단정하지
//   않는다**(§178). 화면에 남는 문장도 「다시 쟀다」까지이고 그 뒤는 「아직 반영하지 않았을
//   수 있다」는 **유보**다 — 반영됐다는 주장도, 안 됐다는 주장도 아니다.
//
// ★접수되지 않은 주문에는 다시 재지 않는다★ 서버가 `ok:false` 로 되돌려준 갈래에서는
//   나간 주문이 없으므로 화면의 수가 **새로 낡아진 것이 아니다**. 없던 요청을 만들지 않고,
//   고객이 원하면 누를 [다시 조회] 는 그 자리에 그대로 있다.
//
// ★새 모양 0개★ 다시 재는 동작은 [다시 조회] 가 이미 하는 그것을 그대로 부른다
//   (`pressBuyReload`·`pressSellReload` — [최대]·[전량] 이 남긴 설명줄을 거두고 조회한다).
//   이 파일은 **언제 그것을 부를지와 무엇이라 적을지**만 정한다.

/** 전송이 끝난 뒤 손에 쥔 사실. 이 넷 말고는 없다. */
export type OrderOutcome =
  /** 서버가 `ok: true` 로 접수했다고 답했다. */
  | 'accepted'
  /**
   * 서버가 `ok: true` 로 답했지만 **밖으로 나간 주문이 없다**
   * (어댑터가 연동 키 없이 흉내만 낸 회 · `orderPlaceResult.isOrderMockFallbackMessage`).
   * ★`rejected` 와 뜻이 다르다★ 그쪽은 「받는 쪽이 거절했다」이고 이쪽은
   * 「**요청이 애초에 나가지 않았다**」다. 다시 재지 않는 것은 같으나, 화면·사유가
   * 갈려야 고객이 「거절당했나」로 읽지 않는다. PC 가 같은 자리에서 쓰는 낱말과
   * 한 벌이다(`filledQtyScope.OrderSendOutcome` 의 `'not_sent'`).
   */
  | 'not_sent'
  /** 서버가 `ok: false` 로 답했다 — 나간 주문이 없다. */
  | 'rejected'
  /** 예외로 끝나 접수됐는지 **알 수 없다**(타임아웃·통신 끊김 등). */
  | 'unknown';

export interface AfterOrderInput {
  outcome: OrderOutcome;
  /** 방금 누른 탭. 이 화면의 두 수는 탭마다 다른 라우트에서 온다. */
  side: 'buy' | 'sell' | 'modify';
  /** 주문이 나간 인스턴스. 없으면 매수 라우트가 성립하지 않는다. */
  instanceId: number | null;
}

export type AfterOrderAction =
  /** 다시 재지 않는다. `why` 는 사람이 읽는 사유(테스트·리뷰용, 화면에 안 쓴다). */
  | { kind: 'skip'; why: string }
  /** 그 탭의 수를 다시 재고, 화면에 `note` 한 줄을 남긴다. */
  | { kind: 'remeasure'; target: 'buy' | 'sell'; note: string };

export const AFTER_ORDER_SKIP_REJECTED =
  '서버가 접수하지 않았습니다 — 나간 주문이 없으니 이 화면의 수가 새로 낡지 않았습니다.';
/**
 * ★접수라고 답했어도 «나가지 않은» 회에는 다시 재지 않는다★ 연동 키가 없어 어댑터가
 * 흉내만 낸 회는 증권사·거래소에 아무것도 남지 않았으므로 이 화면의 매수가능·보유가
 * 새로 낡은 것이 아니다. 「주문 접수 뒤 다시 쟀습니다」라는 설명줄을 남기면 그 자체가
 * **나간 주문이 있다는 말**이 된다(§178).
 */
export const AFTER_ORDER_SKIP_NOT_SENT =
  '주문이 밖으로 나가지 않았습니다 — 나간 주문이 없으니 이 화면의 수가 새로 낡지 않았습니다.';
export const AFTER_ORDER_SKIP_MODIFY =
  '정정/취소 탭에는 매수가능·보유 줄이 없습니다(미체결 표는 자기 [다시 조회] 를 씁니다).';
export const AFTER_ORDER_SKIP_NO_INSTANCE =
  '계좌가 없어 다시 물어볼 곳이 없습니다.';

/** 탭마다 다시 재는 값의 이름. 화면이 이미 쓰는 말 그대로다. */
const MEASURED_NAME = { buy: '매수가능 금액', sell: '보유 수량' } as const;

/**
 * ★단정하지 않는 뒷문장★ 「반영했다」도 「반영하지 않았다」도 말하지 않는다.
 * 미체결 주문이 주문가능금액·보유를 즉시 깎는지는 증권사마다 달라, 이 앱은 그것을 재지 못했다.
 */
export const AFTER_ORDER_UNSETTLED_TAIL =
  '증권사가 방금 낸 주문을 아직 반영하지 않았을 수 있습니다.';

export function afterOrderNote(outcome: 'accepted' | 'unknown', target: 'buy' | 'sell'): string {
  const name = MEASURED_NAME[target];
  if (outcome === 'accepted') {
    return `주문 접수 뒤 ${name}을 다시 쟀습니다. ${AFTER_ORDER_UNSETTLED_TAIL}`;
  }
  // 접수됐는지조차 모르는 갈래다. 다시 잰 것은 사실이므로 재고, 무엇을 모르는지 함께 적는다.
  return (
    `주문이 접수됐는지 알 수 없어 ${name}을 다시 쟀습니다. ` +
    `이 수가 방금 낸 주문을 반영했는지도 알 수 없습니다.`
  );
}

/**
 * 전송이 끝난 직후 무엇을 할지 정한다.
 *
 * 매수·매도 탭에서만 뜻이 있다 — 정정/취소 탭에는 이 두 줄이 애초에 그려지지 않는다.
 */
export function afterOrderRefresh(input: AfterOrderInput): AfterOrderAction {
  if (input.side === 'modify') return { kind: 'skip', why: AFTER_ORDER_SKIP_MODIFY };
  if (input.outcome === 'rejected') return { kind: 'skip', why: AFTER_ORDER_SKIP_REJECTED };
  if (input.outcome === 'not_sent') return { kind: 'skip', why: AFTER_ORDER_SKIP_NOT_SENT };
  if (input.instanceId == null) return { kind: 'skip', why: AFTER_ORDER_SKIP_NO_INSTANCE };
  return {
    kind: 'remeasure',
    target: input.side,
    note: afterOrderNote(input.outcome, input.side),
  };
}
