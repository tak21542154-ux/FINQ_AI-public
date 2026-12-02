// PC 「주문」 패널 — % 버튼이 남긴 설명줄이 지금 수량의 설명인지 (2026-09-05, 조각 ㋿¹⁹⁵ᶠ′³ᶜ¹″ᵃ′²)
//
// ★고치기 전에 무엇이 틀렸나(실측 — 추측 0건)★
//   `OrderPanel.tsx` 는 % 버튼이 누른 순간의 문장을 `pctNotice` 에 담아 두고
//   (`setPctNotice(r.basisNote ?? '')`) 그 뒤로는 **수량 칸을 보지 않았다.** 지우는
//   자리는 매수/매도 토글 두 곳뿐이라(`:265`·`:271`), 수량 칸을 직접 고쳐도
//   (`onChange` → `setQty`) 줄이 그대로 서 있었다. 그래서 [100%] 로 9,970주를 채운 뒤
//   수량 칸을 3 으로 고쳐도 아래 줄은 「이 수량은 위 「증권사 잔고 (항목 미확인)」 값을
//   기준으로 계산했습니다」라고 **3주에 대해** 말한다. 채운 수와 화면의 수가 어긋난
//   순간 그 문장은 틀린 말이 된다(§178).
//
// ★같은 제품 안에 옳게 하는 짝이 이미 있었다★ 코인 패널(`CoinOrderPanel.tsx:403`)은
//   수량 칸 `onChange` 에서 `setPctNotice('')` 로 이 줄을 거둔다. 주식 패널만 안 했다 —
//   새 방식을 짓지 않고 **그 동작을 그대로** 옮긴다.
//
// ★폰과 같은 판정 한 벌★ 이 함수는 `alpha-mobile/src/lib/filledQtyNote.ts` 의 사본이다
//   (RN 은 데스크톱 소스를 import 할 수 없다). 갈라지면 같은 계좌를 PC 와 폰으로 보는
//   고객이 한쪽에서만 거짓 설명을 본다 — `scripts/check_qty_text_parity.py` 가 못박는다.
//
// ★수량 칸은 건드리지 않는다★ 고객이 고친 수는 고객 것이다. 되돌리지도, 막지도 않는다 —
//   **설명만 거둔다.**
//
// ★같은 수를 다시 치면 문장도 돌아온다★ 문장이 말하는 것은 '이 주수를 무엇으로 셌는가'
//   이므로, 채운 수와 화면의 수가 같으면 그 말은 다시 참이다. 손댄 이력을 따로 기억해
//   참인 문장을 숨기지 않는다.

/** 채우기 버튼이 남긴 것 — 채운 주수와 그때 한 말을 **함께** 쥔다. 안 눌렀으면 `null`. */
export type FilledQtyNote = { qty: string; note: string } | null

/**
 * 지금 수량 칸(`currentQty`)에 대해 그 문장이 아직 참인지.
 * 채운 수와 화면의 수가 같을 때만 문장을 낸다 — 다르면 `null` 이라 화면이 줄을 안 그린다.
 */
export function filledQtyNoteText(filled: FilledQtyNote, currentQty: string): string | null {
  if (filled === null) return null
  return filled.qty === currentQty ? filled.note : null
}
