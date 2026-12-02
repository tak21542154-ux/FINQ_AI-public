/**
 * cryptoSpotOrderGate.ts — 웹 코인(현물) 매매화면의 ⟪주문 자리⟫ 가 «할 수 없는 일» 을
 * 할 수 있는 것처럼 세워 두지 않게 한다. 선물의 짝(`futuresOrderGate.ts`)과 같은 꼴이다.
 *
 * ★왜 있는가(§178 · 2026-10-15 에 소스로 셌다 · 추측 0건)★
 *  ⑴ ★이 화면의 코인 주문은 ⟪100% 거절된다⟫★ `CryptoTrading.tsx handleOrder` 가
 *     `POST /api/crypto/order` 를 ⟪맨 `fetch`⟫ 로 부른다 — `Authorization` 머리가
 *     ★0개★ 다. 그런데 그 라우트는 `Depends(get_current_user)`(`crypto.py:834`)고
 *     그 가드는 `HTTPBearer()`(`app/api/deps.py:12`) 다 ⇒ 토큰 없는 요청은
 *     ★전부 거절★ 이다(같은 병의 형제 `/api/crypto/balance` 는 운영에서 ★HTTP 403★
 *     으로 실측됐다 — 이 화면 `fetchBalance` 머리말).
 *  ⑵ ★그 거절이 고객에게 영문으로 떨어졌다★ 종전 화면은 `data.detail` 을 그대로
 *     적어 「❌ Not authenticated」 였다 — ⟪주문이 안 나갔다⟫ 는 말이 ★0글자★ 라,
 *     돈이 움직였는지 아닌지 고객이 알 길이 없었다.
 *  ⑶ ★그리고 ⟪누르기 전에⟫ 는 알 수 없었다★ 수량을 치고 비율 버튼을 누르고
 *     [매수] 를 눌러야 비로소 그 영문을 읽는다. 이 파일이 그 사실을 ⟪누르기 전에⟫ 세운다.
 *  ⑷ ★첫 화면의 탭은 주문을 받는 거래소조차 아니다★ 화면 기본값이 「탭비트⭐」
 *     (`useState<Exchange>("탭비트⭐")`)인데 백엔드 `crypto_factory.get_crypto_exchange`
 *     는 `upbit`·`bithumb`·`coinone` ★셋만★ 알고 그 밖에는 `ValueError` 다.
 *
 * ★열림(2026-10-18 · 토니 승인 · 실자금)★ 토니가 웹 코인 주문을 열라고 승인했다.
 *  `WEB_SPOT_ORDER_SENDS_LOGIN` 을 `true` 로 바꾸고 `CryptoTrading.tsx handleOrder` 가
 *  `authFetch` 를 쓰게 됐다 — `Authorization` 머리가 실린다(위 ⑴~⑶ 은 ⟪왜 닫혀
 *  있었는지⟫ 의 기록으로 그대로 남긴다). ★⑷ 는 그대로 닫혀 있다★ 「탭비트⭐」 는
 *  여전히 백엔드가 모르는 거래소다(`spotOrderAdapterExists`). ★지정가 가격 0 주문★
 *  은 이 파일이 아니라 `limitPriceField.ts limitPriceSubmitError` 가 ⟪누르기 전에⟫
 *  막는다 — 이 변경으로 함께 열었다(종전에는 로그인 가드가 모든 요청을 막아 가격
 *  검증의 구멍이 드러나지 않았을 뿐이다).
 *
 * ★그래도 ⟪여는⟫ 파일은 아니다★ 이 파일에 `fetch`·토큰·거래소 키가 ★0건★ 이다 —
 *  이 파일이 하는 일은 지금 이 화면이 어떤 자리를 열고 닫을지 ⟪판단·서술⟫ 하는
 *  것 하나다. 실제로 토큰을 싣고 안 싣고는 화면(`handleOrder`)의 선택이다.
 */

/**
 * ★백엔드 `crypto_factory.get_crypto_exchange` 가 ⟪아는⟫ 거래소★(시험이 그 파일을
 * 읽어 잠근다 — 어댑터가 늘면 빨강으로 이 줄도 같이 고치라고 알려 준다).
 * 그 밖의 코드는 `ValueError` 로 떨어져 주문 라우트가 500 을 낸다.
 */
export const SPOT_ORDER_ADAPTER_EXCHANGES = ["upbit", "bithumb", "coinone"] as const;

/**
 * ★이 화면의 주문 요청이 ⟪로그인 정보를 싣는가⟫★
 * ★2026-10-18 — 토니 승인으로 참이 됐다★ `handleOrder` 가 `authFetch` 로 바뀌어
 * `Authorization` 머리가 실린다. 시험이 화면 소스를 읽어 이 값과 맞춘다 ⇒ 누군가
 * 맨 `fetch` 로 되돌리는 날 ★빨강★ 이 되어, 이 줄과 아래 사유 문장도 함께 고치라고
 * 알려 준다(화면이 거짓을 말하는 회를 만들지 않는다).
 */
export const WEB_SPOT_ORDER_SENDS_LOGIN = true;

/** 로그인 정보가 실리지 않는 회(다른 화면·명시적으로 닫은 회)에 적을 사유. ⟪주문이
 *  접수되지 않았다⟫ 를 ★먼저★ 말한다. */
export const SPOT_ORDER_NO_LOGIN_NOTE =
  "웹 화면에서는 코인 주문을 아직 접수하지 못합니다 — 주문 요청에 로그인 정보가 실리지 않아 서버가 거절합니다. 이 자리에서 누른 주문은 한 건도 나가지 않았습니다.";

/** 주문 자리를 ⟪열어 둘지⟫ 와, 닫는 회에 적을 사유. */
export interface SpotOrderGate {
  open: boolean;
  /** `open` 이 참이면 빈 글자다(적을 것이 없다). */
  note: string;
}

/** ⟪열어 두는 회⟫ 의 값. */
export const SPOT_ORDER_GATE_OPEN: SpotOrderGate = { open: true, note: "" };

/** 백엔드가 그 거래소의 주문 어댑터를 아는가. */
export function spotOrderAdapterExists(exchangeKey: string): boolean {
  const ex = (exchangeKey || "").toLowerCase().trim();
  return (SPOT_ORDER_ADAPTER_EXCHANGES as readonly string[]).includes(ex);
}

/**
 * 주문 자리를 닫을지 고른다. ★닫는 사유는 ⟪더 구체적인 쪽⟫ 을 적는다★
 *  ⒜ 그 거래소의 주문 어댑터가 ★없는⟫ 회 — 거래소를 바꾸면 달라지는 사실이니 먼저 적는다.
 *  ⒝ 어댑터는 있으나 요청에 로그인 정보가 ★안 실리는⟫ 회 — 화면 전체의 제약이다.
 *
 * @param exchangeKey 백엔드에 싣는 거래소 코드(`exchangeKey(exchange)` 의 답).
 * @param exchangeLabel 고객이 화면에서 읽는 이름표(「탭비트⭐」 따위). 비면 코드를 적는다.
 * @param sendsLogin 요청이 로그인 정보를 싣는가(기본값은 ⟪지금의 사실⟫).
 */
export function spotOrderGate(
  exchangeKey: string,
  exchangeLabel?: string | null,
  sendsLogin: boolean = WEB_SPOT_ORDER_SENDS_LOGIN,
): SpotOrderGate {
  if (!spotOrderAdapterExists(exchangeKey)) {
    const name = String(exchangeLabel ?? "").trim() || String(exchangeKey ?? "").trim();
    // ★이름을 지어내지 않는다★ 이름표도 코드도 없으면 거래소를 특정하지 않고 말한다.
    const who = name ? `「${name}」 은(는) ` : "";
    return {
      open: false,
      note: `${who}현물 주문을 받는 거래소 연결이 아직 없어 이 탭에서는 주문이 접수되지 않습니다. 가격·호가·캔들만 볼 수 있습니다.`,
    };
  }
  if (!sendsLogin) return { open: false, note: SPOT_ORDER_NO_LOGIN_NOTE };
  return SPOT_ORDER_GATE_OPEN;
}

/**
 * 주문 요청이 실패한 회에 적을 글자. ★영문 응답을 그대로 흘리지 않는다★
 * 종전에는 `data.detail || "주문 실패"` 라 서버의 「Not authenticated」 가 그대로 떴다.
 *
 * ★서버가 ⟪한국어로⟫ 말한 사유는 그대로 옮긴다★ `_no_exchange_key_detail`·
 * `_connect_failed_detail`·`order_error_message` 는 이미 고객용 한국어다 — 그 글자를
 * 고쳐 적으면 라우트와 화면이 다른 말을 한다. 다만 ⟪로그인 가드가 낸 영문⟫ 은
 * 사유가 되지 못하므로 위 `SPOT_ORDER_NO_LOGIN_NOTE` 로 바꿔 적는다.
 */
export function spotOrderFailText(status: number, detail?: unknown): string {
  if (status === 401 || status === 403) return SPOT_ORDER_NO_LOGIN_NOTE;
  const text = typeof detail === "string" ? detail.trim() : "";
  if (text && !/^not authenticated$/i.test(text)) return text;
  if (status === 404) return "주문 경로를 찾지 못했습니다 — 주문이 접수되지 않았습니다.";
  if (status >= 500) return `서버에서 주문을 처리하지 못했습니다(HTTP ${status}) — 접수 여부를 주문내역에서 확인하세요.`;
  return `주문이 접수되지 않았습니다(HTTP ${status}).`;
}

/** 응답 자체가 오지 않은 회(네트워크). ⟪나갔는지 모른다⟫ 를 숨기지 않는다. */
export const SPOT_ORDER_NETWORK_NOTE =
  "서버에 닿지 못해 주문 접수 여부를 알 수 없습니다 — 주문내역에서 확인하세요.";
