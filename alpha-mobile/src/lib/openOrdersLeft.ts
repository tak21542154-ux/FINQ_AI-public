/**
 * ★[중지]·[취소] 를 눌렀는데 주문이 남았는가 — 서버가 준 한 문장을 꺼낸다★
 *
 * ★한 벌이다★ 서버의 두 자리가 같은 칸(`open_orders_note`)으로 말한다 —
 *   코인 그리드 [중지](`coin_stop_cancel_note`)와 예약매매 [취소]
 *   (`scheduled_cancel_unsettled_note`, 조각 ㋐-2ᵃ⁵ᵃ′ᵃ¹ᵇ²ᵃ¹ᶜ). 꺼내는 규칙을
 *   화면마다 다시 적으면 두 화면이 같은 응답을 다르게 읽는다.
 *
 * 왜 필요한가(2026-09-13 실측, BACKLOG ㋐-2ᵃ⁵ᵃ′ᵃ¹ᵇ²ᵃ¹):
 *   그리드 [중지] 는 거래소의 미체결을 전부 취소한다. 그 취소가 **실패해도**
 *   서버는 늘 「중지 완료」였고(`crypto.py` stop 라우트), 폰은 그 응답을
 *   **본문째 버렸다**(`crypto-home.tsx` 의 `await api.post(...)` — 반환값을
 *   받지도 않았다). 전략은 꺼졌는데 거래소에는 실돈 주문이 살아 있고, 고객은
 *   화면 어디에서도 그 사실을 볼 수 없었다.
 *
 *   이제 서버가 `open_orders_note` 로 **할 말이 있을 때만** 한 문장을 준다
 *   (`coin_stop_cancel_note()`). 이 함수는 그 문장을 꺼내는 일만 한다 —
 *   문장을 **여기서 지어내지 않는다.** 무엇이 참말인지는 실제로 취소를 시도한
 *   서버만 안다(§178).
 *
 * ★[시작] 에는 이 칸이 없다★ start 라우트는 `open_orders_note` 를 주지 않으므로
 *   같은 자리에서 불러도 `null` 이다. 부르는 쪽이 갈래를 나눌 필요가 없다.
 *
 * ★옛 서버를 쓰는 고객은 종전과 같다★ 칸이 없으면 `null` 이다 — 없는 칸을
 *   「남은 주문 0건」으로도, 「모른다」로도 바꿔 읽지 않는다.
 */
export function openOrdersLeftNote(data: unknown): string | null {
  if (!data || typeof data !== 'object') return null;
  const note = (data as { open_orders_note?: unknown }).open_orders_note;
  if (typeof note !== 'string') return null;
  const trimmed = note.trim();
  return trimmed ? trimmed : null;
}

/** 그 문장을 띄울 때의 제목. 「실패」가 아니다 — 중지 자체는 됐다. */
export const CRYPTO_STOP_ORDERS_LEFT_TITLE = '전략은 중지됐습니다';

/**
 * 예약매매 [취소] 쪽 제목. 여기도 「실패」가 아니다 — 전략 취소 자체는 됐고,
 * 증권사에 남은 주문은 고객이 증권사 앱에서 처리해야 한다(서버가 취소하지 않는다).
 */
export const SCHEDULED_CANCEL_ORDERS_LEFT_TITLE = '전략은 취소됐습니다';
