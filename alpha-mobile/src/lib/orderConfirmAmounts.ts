// 폰 주문 확인창이 **어느 가격을 곱할지** 를 정하는 판정 — 순수 함수
//
// ★왜 필요한가 (2026-09-05 실측 — 추측 0건)★
// `src/ui/OrderConfirmModal.tsx` 는 `isMarket` 으로 **라벨 두 개만** 갈랐고
// 수는 안 갈랐다.
//   :32 const total = qty * price          // 시장가에도 그대로 쓰인다
//   :52 label={isMarket ? '예상 가격' : '주문가'}   // 값은 둘 다 `price`
// 그런데 전송은 `app/order.tsx:217` `price: isMarket ? undefined : Number(price)` 다 —
// **시장가일 때 그 숫자는 주문에 실리지 않는다.** 즉 확인창이 보여 주던 「예상 가격」·
// 「주문 금액」·「수수료」·「총 매수금액」은 주문과 무관한 수였다.
// 게다가 시세를 못 받으면 `phoneOrderTarget.orderTarget` 이 가격 칸을 **일부러 비우므로**
// (§178) `Number('') || 0 = 0` 이 넘어와 **「주문 금액 0원」** 이 떴다. 실자금 주문을
// 누르기 직전 화면이 재 본 적 없는 0원을 단정한 것이다.
//
// 규칙 — ★재 본 값만 곱한다(§178)★
//   1) **지정가**: 곱하는 값은 고객이 친 가격이다. 그 숫자가 실제로 주문에 실리므로
//      이 갈래는 종전 그대로다(라벨·계산 한 줄도 안 바꿨다).
//   2) **시장가**: 곱하는 값은 고객이 친 숫자가 아니라 **시세 화면이 준 실시세**다.
//      친 숫자는 주문에 안 실리니 그것으로 금액을 만들면 거짓이 된다.
//   3) 곱할 값이 없으면(시세 미수신 등) **금액 줄을 통째로 내지 않는다.** 0원을
//      만들지 않고 왜 못 내는지 한 줄로 말한다.
//   4) 시장가 금액 줄에는 **「예상」**을 붙인다 — 체결가는 시장이 정하므로 단정하지 않는다.
//
// 수수료·거래세 식(0.015% / 매도 0.23%)과 매수/매도 갈래는 **그대로 두었다.**
// 이 파일이 바꾸는 것은 「어느 가격을 곱하는가」 하나뿐이다.

import { pendingNumberText } from './pendingOrdersView';

export type ConfirmAmountsInput = {
  side: 'buy' | 'sell';
  /** 주문 수량. */
  qty: number;
  /** 폼 「가격」 칸의 값. **지정가일 때만** 주문에 실린다. */
  price: number;
  isMarket: boolean;
  /** 시세 화면이 준 실시세. 시장가의 「예상」은 이것만 쓸 수 있다. */
  quote?: number | null;
  /**
   * 그 `quote` 가 **실시간 값이 아닐 때**(국내주식 호가가 막혀 일봉 오늘 행의
   * 종가로 대신 채운 회차 — `lib/stockQuoteFallback`) `true`.
   * 그때 라벨을 「현재가」라고 달면 지연된 값을 지금 값이라 말하는 것이다(§178).
   */
  quoteDelayed?: boolean;
};

export type ConfirmRow = { label: string; value: string; muted?: boolean };

export type ConfirmAmounts = {
  /** 가격 줄. 곱할 값이 없으면 `value` 가 `'-'` 다(0원을 만들지 않는다). */
  priceRow: ConfirmRow;
  /** 금액·수수료·거래세 줄. 곱할 값이 없으면 **빈 배열**이다. */
  amountRows: ConfirmRow[];
  /** 합계 줄(총 매수금액 / 실수령액). 없으면 `null`. */
  totalRow: ConfirmRow | null;
  /** 왜 이렇게 나왔는지. 할 말이 없으면 `null`. */
  note: string | null;
};

/**
 * 위탁 수수료율(매수·매도 같은 값 — 이 파일이 종전부터 둘에 같은 수를 곱해 왔다).
 * **이 앱이 고객에게 실제로 말하고 있는 수**다(확인창의 「수수료 (0.015%)」).
 * 상수로 꺼낸 이유는 매수 탭 [최대](`buyMaxQtyFill.ts`)가 **같은 값**을 읽어야 하기
 * 때문이다 — 채워 넣는 주수와 확인창의 수수료가 다른 요율로 셈해지면, 확인창에서만
 * 금액이 넘친다. 요율 자체는 종전 그대로다(2026-09-05 조각 ㋿¹⁹⁵ᶠ′² 이전과 동일).
 */
export const TRADE_FEE_RATE = 0.00015;
/** 화면에 적는 요율 표기. 확인창 라벨과 같은 글자다. */
export const TRADE_FEE_LABEL = '0.015%';

/** 주문 금액에 붙는 매수 수수료(원 단위 반올림). 확인창과 [최대] 가 이 식 하나를 쓴다. */
export function tradeFee(amount: number): number {
  return Math.round(amount * TRADE_FEE_RATE);
}

/** 실제로 곱해도 되는 수인가 — 유한한 양수만. `0`·음수·NaN 은 '아직 못 쟀다' 다. */
function usable(v: unknown): v is number {
  return typeof v === 'number' && Number.isFinite(v) && v > 0;
}

/** 표가 쓰는 숫자 포맷 그대로(`pendingNumberText`). 새 포맷을 만들지 않는다. */
function won(n: number): string {
  return `${pendingNumberText(n)}원`;
}

export function orderConfirmAmounts(input: ConfirmAmountsInput): ConfirmAmounts {
  const { side, isMarket } = input;
  // 시장가는 친 숫자를 쓰지 않는다 — 그 숫자는 주문에 안 실린다.
  const basis = isMarket ? input.quote : input.price;
  // 곱한 값이 실시간이 아니면 그렇게 적는다 — 라벨이 값의 출처를 말한다.
  const marketBasisLabel = input.quoteDelayed ? '예상 가격 (일봉 종가)' : '예상 가격 (현재가)';
  const priceLabel = isMarket ? (usable(basis) ? marketBasisLabel : '예상 가격') : '주문가';

  if (!usable(basis)) {
    return {
      priceRow: { label: priceLabel, value: '-' },
      amountRows: [],
      totalRow: null,
      note: isMarket
        ? // 앞 문장은 `phoneOrderTarget` 이 가격 칸을 비울 때 쓰는 말 그대로다(어휘 한 벌).
          '현재가를 아직 받지 못했습니다. 시장가 주문은 체결 가격이 시장에서 정해지며, 예상 주문 금액을 미리 계산할 수 없습니다.'
        : '주문가를 아직 입력하지 않아 주문 금액을 계산할 수 없습니다.',
    };
  }

  if (!usable(input.qty)) {
    return {
      priceRow: { label: priceLabel, value: won(basis) },
      amountRows: [],
      totalRow: null,
      note: '수량을 아직 정하지 않아 주문 금액을 계산할 수 없습니다.',
    };
  }

  const total = input.qty * basis;
  const fee = tradeFee(total); // 수수료 0.015% — 매수 탭 [최대] 와 같은 식 한 벌
  const tax = side === 'sell' ? Math.round(total * 0.0023) : 0; // 매도 시 0.23% 거래세
  const net = side === 'buy' ? total + fee : total - fee - tax;
  // 시장가에서는 곱한 값이 체결가가 아니다 — 라벨에 「예상」을 붙여 단정을 피한다.
  const p = isMarket ? '예상 ' : '';

  const amountRows: ConfirmRow[] = [
    { label: `${p}주문 금액`, value: won(total) },
    { label: `${p}수수료 (0.015%)`, value: won(fee), muted: true },
  ];
  if (tax > 0) amountRows.push({ label: `${p}거래세 (0.23%)`, value: won(tax), muted: true });

  return {
    priceRow: { label: priceLabel, value: won(basis) },
    amountRows,
    totalRow: {
      label: `${p}${side === 'buy' ? '총 매수금액' : '실수령액'}`,
      value: won(net),
    },
    note: isMarket
      ? input.quoteDelayed
        ? // 지연된 값을 곱했다는 것을 금액 밑에서도 한 번 더 말한다 — 라벨 한 줄은
          //   빠르게 스칠 수 있고, 이 아래 숫자가 실자금 주문을 누르기 직전의 근거다.
          '시장가는 체결 가격이 시장에서 정해집니다. 위 금액은 실시간 값이 아닌 일봉 종가를 곱한 예상이라, 실제 체결 금액과 크게 다를 수 있습니다.'
        : '시장가는 체결 가격이 시장에서 정해집니다. 위 금액은 현재가 기준 예상이며 실제 체결 금액과 다를 수 있습니다.'
      : null,
  };
}
