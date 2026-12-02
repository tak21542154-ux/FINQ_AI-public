/**
 * futuresOrderGate.ts — 웹 선물 매매화면의 ⟪주문 자리⟫ 가 «할 수 없는 일» 을
 * 할 수 있는 것처럼 세워 두지 않게 한다.
 *
 * ★왜 있는가(§178 · 2026-10-15 에 소스로 셌다 · 추측 0건)★
 *  ⑴ ★이 화면의 주문은 ⟪아무 데도 가지 않는다⟫★ 백엔드 `futures.py _get_adapter` 가
 *     `CCXTAdapter(exchange_id=exchange)` 를 **키 없이** 만들어 `_mock` 이 언제나
 *     True 다. 그러면 `create_order()` 가 거래소에 닿지 않고
 *     `{"id":"mock-order-001","status":"open","mock":True}` 를 돌려줬다.
 *  ⑵ ★그리고 종전 화면은 그것을 ⟪성공⟫ 이라고 적었다★ `res.ok` 와 `data.order?.id`
 *     만 읽어 「✅ 롱 주문 완료 (mock-order-001)」 — `mock: True` 는 ★0글자★ 읽었다.
 *     이번 회차에 백엔드가 그 길을 닫았다(`reject_mock_write` → 503 + 사유).
 *  ⑶ ★그래도 고객은 ⟪누르기 전에⟫ 알 수 없었다★ 수량을 치고 [롱 ▲ 주문] 을 눌러야
 *     비로소 ⟪왜 안 되는지⟫ 를 읽는다(그 전에는 영문 「Not authenticated」 였다).
 *     이 파일이 ⟪누르기 전에⟫ 그 사실을 세운다.
 *
 * ★2026-10-16 — ⟪모르는 회⟫ 가 실은 ⟪아는 회⟫ 였다(§178 · 소스로 셌다)★
 *  종전 이 파일은 ⒜ 아직 안 물어본 회 ⒝ 401·403 ⒞ 그 밖의 HTTP 실패 ⒟ 응답을
 *  읽지 못한 회 ★넷을 열어 두었다★ — 「주문을 낼 수 없다는 ⟪증거⟫ 가 아니다」 는
 *  까닭이었다. ★그 까닭이 틀렸다★ 증거가 ⟪이 화면 소스⟫ 에 있다 ::
 *   · `FuturesTrading.tsx handleOrder` 는 `POST /api/futures/order` 를 ⟪맨몸으로⟫
 *     부른다 — `Authorization` 머리가 ★0개★ 다(같은 화면의 포지션·잔고는
 *     ⟪토큰을 싣는 헬퍼⟫ 를 지난다 ⇒ 주문만 빠뜨린 자리다).
 *   · 그런데 그 라우트는 `Depends(get_current_user)`(`futures.py:535`)고 그 가드는
 *     `HTTPBearer()`(`app/api/deps.py`) 다 ⇒ ★토큰 없는 요청은 전부 거절★ 이다.
 *  ⟹ ⒜~⒟ 넷은 ⟪될 수도 있는 회⟫ 가 아니라 ★한 건도 나갈 수 없는 회★ 다. 그래서
 *  열어 두면 고객이 수량을 치고 누른 뒤 영문 「❌ Not authenticated」 만 읽는다 —
 *  ⟪주문이 나갔는지⟫ 가 ★0글자★ 다. 코인 현물 짝(`cryptoSpotOrderGate` ·
 *  `WEB_SPOT_ORDER_SENDS_LOGIN`)이 같은 병을 같은 꼴로 이미 닫아 두었다.
 *
 * ★주문을 ⟪여는⟫ 파일이 아니다★ 이 파일에 ⟪호출⟫·토큰·거래소 키가 ★0건★ 이다 —
 *  선물 주문을 실제로 나가게 할 것인가는 실자금이 걸린 ⟪소유자 판단⟫ 이다.
 *  이 파일이 하는 일은 ⟪지금 할 수 없다는 사실을 누르기 전에 적는 것⟫ 하나다.
 */

/** ★백엔드 `futures.py ORDER_UNAVAILABLE_REASON` 과 ⟪글자까지 같다⟫★(시험이 잠근다) */
export const ORDER_UNAVAILABLE_NOTE =
  "이 거래소에 연결된 API 키가 없어 선물 주문을 낼 수 없습니다. 선물 주문은 아직 제공하지 않습니다.";

/**
 * ★이 화면의 선물 주문 요청이 ⟪로그인 정보를 싣는가⟫★
 * 지금은 ★싣지 않는다★ — `handleOrder` 가 맨몸 호출이다. 시험이 화면 소스를 읽어
 * 이 값과 맞춘다 ⇒ 누군가 ⟪토큰을 싣는 헬퍼⟫ 로 바꾸는 날 ★빨강★ 이 되어, 이 줄과 아래
 * 사유 문장도 함께 고치라고 알려 준다(화면이 거짓을 말하는 회를 만들지 않는다).
 */
export const WEB_FUTURES_ORDER_SENDS_LOGIN = false;

/** 로그인 정보가 실리지 않는 회의 사유. ⟪주문이 접수되지 않았다⟫ 를 ★먼저★ 말한다. */
export const FUTURES_ORDER_NO_LOGIN_NOTE =
  "웹 화면에서는 선물 주문을 아직 접수하지 못합니다 — 주문 요청에 로그인 정보가 실리지 않아 서버가 거절합니다. 이 자리에서 누른 주문은 한 건도 나가지 않았습니다.";

/** 주문 자리를 ⟪열어 둘지⟫ 와, 닫는 회에 적을 사유. */
export interface FuturesOrderGate {
  open: boolean;
  /** `open` 이 참이면 빈 글자다(적을 것이 없다). */
  note: string;
}

/** ⟪열어 두는 회⟫ 의 값(요청이 로그인 정보를 싣게 되는 날에만 쓰인다). */
export const ORDER_GATE_OPEN: FuturesOrderGate = { open: true, note: "" };

/** 로그인 정보가 안 실리는 회의 값. */
export const ORDER_GATE_NO_LOGIN: FuturesOrderGate = {
  open: false,
  note: FUTURES_ORDER_NO_LOGIN_NOTE,
};

/**
 * ★화면이 ⟪아직 아무것도 못 물어본 회⟫ 에 쓸 값★ — 상수에서 ⟪끌어낸다⟫.
 * 손으로 적지 않으므로 `WEB_FUTURES_ORDER_SENDS_LOGIN` 이 참으로 바뀌는 날
 * 이 값도 함께 열린다(두 자리가 어긋나는 회가 없다).
 */
export const ORDER_GATE_DEFAULT: FuturesOrderGate = WEB_FUTURES_ORDER_SENDS_LOGIN
  ? ORDER_GATE_OPEN
  : ORDER_GATE_NO_LOGIN;

/**
 * 잔고 라우트의 답을 보고 ⟪주문 자리를 닫을지⟫ 와 ⟪어떤 사유를 적을지⟫ 를 고른다.
 *
 * ★닫는 사유는 ⟪더 구체적인 쪽⟫ 을 적는다★(코인 현물 짝과 같은 약속)
 *  ⒜ 서버가 「이 거래소에 키가 없다」 고 ★말한 회⟫ — 거래소를 바꾸면 달라지는
 *     사실이니 먼저 적는다(백엔드와 글자가 같다).
 *  ⒝ 그 밖의 회 — 요청에 로그인 정보가 안 실리는 ★화면 전체의 제약⟫ 을 적는다.
 *
 * @param httpNote `accountHttpNote(status)` 의 결과. `null` 이 아니면 ⟪잔고 답을
 *   못 얻은 회⟫ 다(로그인·HTTP 실패) — 그 회에도 ★주문은 나가지 않는다★.
 * @param body 그 회의 응답 본문(JSON). 읽지 못했으면 `null`.
 * @param sendsLogin 주문 요청이 로그인 정보를 싣는가(기본값은 ⟪지금의 사실⟫).
 */
export function futuresOrderGate(
  httpNote: string | null,
  body: unknown,
  sendsLogin: boolean = WEB_FUTURES_ORDER_SENDS_LOGIN,
): FuturesOrderGate {
  // 서버가 ⟪못 얻었다⟫ 고 말한 회다(`source:"none"`·`available:false` 규약).
  // 그 답을 받은 회에만 ⟪거래소별 사유⟫ 를 적을 수 있다.
  if (httpNote === null && body && typeof body === "object" && !Array.isArray(body)) {
    const o = body as Record<string, unknown>;
    if (o.available === false || o.source === "none") {
      return { open: false, note: ORDER_UNAVAILABLE_NOTE };
    }
  }
  if (!sendsLogin) return ORDER_GATE_NO_LOGIN;
  return ORDER_GATE_OPEN;
}

// ──────────────────────────────────────────────────────────────────────────────
// 포지션 청산 자리 — ⟪누르면 줄이 사라지는데 포지션은 그대로 남아 있던⟫ 자리
// ──────────────────────────────────────────────────────────────────────────────
/**
 * ★왜 있는가(§178 · 2026-10-17 에 소스로 셌다 · 추측 0건)★
 *  ⑴ ★그 청산도 ⟪한 건도 나갈 수 없다⟫★ `FuturesTrading.tsx` 의 「포지션 청산」 은
 *     `DELETE /api/futures/position/{symbol}` 을 ⟪맨몸 `fetch`⟫ 로 부른다 —
 *     `Authorization` 머리가 ★0개★ 다. 그런데 그 라우트는
 *     `Depends(get_current_user)`(`futures.py close_position:611`)고 그 가드는
 *     `HTTPBearer()`(`app/api/deps.py`) 다 ⇒ ★전부 거절★ 이다(같은 병의 형제
 *     `/api/futures/positions`·`/balance` 는 운영에서 ★HTTP 403★ 으로 실측됐다 —
 *     `futuresAccount.ts` 머리말).
 *  ⑵ ★그런데 화면은 그 줄을 ⟪지웠다⟫★ 종전 코드는 `res.ok` 를 ★0번★ 읽고
 *     `catch { }` 로 전부 삼킨 뒤, ⟪성공·실패와 무관하게⟫ 포지션 줄을 목록에서
 *     빼 버렸다(`prev.value.filter((_, idx) => idx !== i)`).
 *     ⇒ 고객은 ⟪청산됐다⟫ 고 읽는데 ★레버리지가 걸린 실포지션은 거래소에
 *     그대로 열려 있었다★. 이것이 §178 이 금하는 ⟪성공 위장⟫ 이다.
 *  ⑶ 바로 옆 [롱 ▲ 주문] 은 2026-10-16 에 이 꼴을 이미 닫아 두었다
 *     (`ORDER_GATE_DEFAULT`) — ★청산만 빠져 있던 자리★ 다.
 *
 * ★청산을 ⟪여는⟫ 쪽이 아니다★ 이 파일에 ⟪호출⟫·토큰·거래소 키는 여전히 ★0건★ 이다.
 */

/** 로그인 정보가 안 실리는 회의 사유. ⟪포지션이 남아 있다⟫ 를 ★반드시⟫ 적는다. */
export const POSITION_CLOSE_NO_LOGIN_NOTE =
  "웹 화면에서는 포지션 청산을 아직 접수하지 못합니다 — 청산 요청에 로그인 정보가 실리지 않아 서버가 거절합니다. 이 자리에서 누른 청산은 한 건도 나가지 않았고, 포지션은 거래소에 그대로 남아 있습니다.";

/** 서버가 ⟪이 거래소에 키가 없다⟫ 고 말한 회의 사유. 앞토막은 백엔드와 글자가 같다. */
export const POSITION_CLOSE_UNAVAILABLE_NOTE =
  `${ORDER_UNAVAILABLE_NOTE} 포지션은 거래소에 그대로 남아 있습니다.`;

/**
 * 청산 자리의 문. ⟪주문 자리의 문⟫ 과 ★같은 판단⟫ 을 쓰되 글자만 청산의 것으로 바꾼다 —
 * 두 자리가 ⟪같은 `_get_adapter(exchange)`·같은 `get_current_user`⟫ 를 지나므로
 * 한쪽만 열리거나 한쪽만 닫히는 회가 ★0개★ 다.
 */
export function positionCloseGate(gate: FuturesOrderGate): FuturesOrderGate {
  if (gate.open) return ORDER_GATE_OPEN;
  return {
    open: false,
    note: gate.note === ORDER_UNAVAILABLE_NOTE
      ? POSITION_CLOSE_UNAVAILABLE_NOTE
      : POSITION_CLOSE_NO_LOGIN_NOTE,
  };
}
