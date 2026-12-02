/**
 * 모의투자 주문 «수량 입력» 판정 — ★PC·폰이 한 벌을 쓴다★
 *
 * ★왜 한 벌인가★ 같은 판정이 두 앱에 손으로 적혀 있었고, **갈려 있었다**:
 *   · PC `PaperTradingPanel.submit` 은 `parseInt(qty, 10)` 으로 받아 `1.9` 를
 *     **말없이 1주로 잘라** 주문했다 — 고객은 1.9주를 냈다고 믿는데 1주가 나간다.
 *   · 폰 `paper-account.submit` 은 `Number(qty)` 라 자르지도 막지도 않아
 *     **1.9주가 그대로 백엔드로 나갔다.**
 * 그리고 백엔드 모의 엔진은 `integer_qty` 를 «깎을 수량을 고를 때» 만 써서,
 * 고객이 넣은 수량은 어디서도 안 잘렸다 — 실측으로 **삼성전자 1.9주가 체결돼
 * 보유로 남았다**(시장가·지정가 둘 다). 실전 증권사가 받지 않는 수량이라,
 * 모의로 익힌 수량 감각과 성과가 실전과 어긋난다.
 * 엔진(`PaperAccount.place_order`)이 이제 거절하고, 두 화면은 **누르기 전에**
 * 같은 말로 막는다.
 *
 * ★자르지 않고 말한다(§178)★ 소수점을 조용히 버리면 고객은 자기가 낸 수량과
 * 다른 주문이 나간 것을 알 길이 없다.
 */

export type PaperQtyInput =
  | { ok: true; qty: number }
  | { ok: false; reason: string };

/** 수량 칸이 비었거나 0 이하일 때. 자산군에 따라 소수 허용 여부를 말한다. */
export const PAPER_QTY_EMPTY_INT = '수량을 1주 이상 입력해 주세요.';
export const PAPER_QTY_EMPTY_FRAC = '수량을 입력해 주세요 (0.001 처럼 소수도 가능합니다).';
/** 주식처럼 1주 단위인 자산군에 소수를 넣었을 때. */
export const PAPER_QTY_NOT_WHOLE =
  '주식은 1주 단위로만 주문할 수 있습니다 — 소수점 없이 입력해 주세요.';

/**
 * @param raw  입력칸의 글자 그대로.
 * @param integerQty  1주 단위 자산군인가(주식 true / 코인·선물 false).
 */
export function paperQtyInput(raw: string, integerQty: boolean): PaperQtyInput {
  // ★`parseInt`·`parseFloat` 를 쓰지 않는다★ 둘은 `1.9주` 나 `1abc` 처럼 뒤에
  //   글자가 붙어도 앞만 떼어 «통과» 시킨다. 칸 전체가 수인지 본다.
  const q = Number(raw.trim());
  if (!Number.isFinite(q) || q <= 0) {
    return { ok: false, reason: integerQty ? PAPER_QTY_EMPTY_INT : PAPER_QTY_EMPTY_FRAC };
  }
  if (integerQty && !Number.isInteger(q)) {
    return { ok: false, reason: PAPER_QTY_NOT_WHOLE };
  }
  return { ok: true, qty: q };
}
