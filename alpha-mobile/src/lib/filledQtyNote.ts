// 폰 「주문」 탭 — 채우기 버튼이 남긴 설명줄이 지금 수량의 설명인지 (2026-09-05, 조각 ㋿¹⁹⁵ᶠ′³ᶜ¹″ᵃ′)
//
// ★고치기 전에 무엇이 틀렸나(실측 — 추측 0건)★
//   `app/order.tsx` 는 채우기 버튼이 누른 순간의 문장을 state 에 담아 두고
//   (`setBuyMaxQtyNoteText(buyMaxQty.note)` 등) 그 뒤로는 **수량 칸을 보지 않았다.**
//   그런데 수량 칸을 바꾸는 자리는 그 버튼 말고도 여럿이다 — 손으로 치는 칸
//   (`onChangeText`), [-]/[+] 스텝 버튼 둘, 미체결 줄을 눌러 정정값을 끌어오는 자리.
//   그래서 [최대] 로 7주를 채운 뒤 [-] 를 눌러 3주로 만들어도 아래 줄은
//   「이 수량은 위 「…」 값을 기준으로 계산했습니다」라고 **3주에 대해** 말한다.
//   채운 수와 화면의 수가 어긋난 순간 그 문장은 틀린 말이 된다(§178).
//
// ★수량 칸은 건드리지 않는다★ 고객이 고친 수는 고객 것이다. 되돌리지도, 막지도 않는다 —
//   **설명만 거둔다.** 기존 effect 들이 가격·탭·종목·계좌가 바뀔 때 이미 같은 방식으로
//   거두고 있고(주수의 근거가 달라지므로), 이 판정은 거기에 '수량 자체가 바뀐 회' 를 더한다.
//
// ★같은 수를 다시 치면 문장도 돌아온다★ 문장이 말하는 것은 '이 주수를 무엇으로 셌는가'
//   이므로, 채운 수와 화면의 수가 같으면 그 말은 다시 참이다. 손댄 이력을 따로 기억해
//   참인 문장을 숨기지 않는다.

/** 채우기 버튼이 남긴 것 — 채운 주수와 그때 한 말을 **함께** 쥔다. 안 눌렀으면 `null`. */
export type FilledQtyNote = { qty: string; note: string } | null;

/**
 * 지금 수량 칸(`currentQty`)에 대해 그 문장이 아직 참인지.
 * 채운 수와 화면의 수가 같을 때만 문장을 낸다 — 다르면 `null` 이라 화면이 줄을 안 그린다.
 */
export function filledQtyNoteText(filled: FilledQtyNote, currentQty: string): string | null {
  if (filled === null) return null;
  return filled.qty === currentQty ? filled.note : null;
}

/**
 * 정정/취소 탭 것 — **어느 주문에 대해 채운 말인지**까지 함께 쥔다 (조각 ⓐ-3ᵖ³⁸ᵈ³ˣ¹ᶜ⁷).
 *
 * ★왜 여기만 다른가★ 이 탭에서는 수량을 채우는 자리가 둘이고(그중 하나인 표 줄
 * `onPress` 는 **주문번호도 함께** 갈아끼운다), 종전에는 「주문번호가 바뀌면 지운다」를
 * `useEffect` 로 했다. 그래서 줄을 눌러 «주문번호와 설명줄을 같이» 세우면 그 effect 가
 * 방금 세운 설명을 곧바로 도로 지웠다 — 판정을 렌더 뒤 부수효과에 맡긴 탓이다.
 * 담아 둘 때의 주문번호를 함께 쥐고 **그릴 때 견주면** 그 순서 문제가 없다.
 *
 * ★되돌리면 문장도 돌아온다★ `filledQtyNoteText` 와 같은 규칙이다 — 주문번호와 수량이
 * 채웠을 때와 같으면 그 말은 다시 참이다. 손댄 이력을 따로 기억해 참인 문장을 숨기지 않는다.
 */
export type FilledQtyNoteFor = { qty: string; note: string; orderNo: string } | null;

export function filledQtyNoteTextFor(
  filled: FilledQtyNoteFor,
  currentQty: string,
  currentOrderNo: string,
): string | null {
  if (filled === null) return null;
  // 주문번호 칸은 고객이 직접 치기도 한다 — 담아 둘 때와 **같은 잣대**로 다듬어 견준다.
  if (filled.orderNo !== currentOrderNo.trim()) return null;
  return filled.qty === currentQty ? filled.note : null;
}
