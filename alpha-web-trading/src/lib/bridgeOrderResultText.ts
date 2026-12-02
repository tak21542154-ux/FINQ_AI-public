/**
 * bridgeOrderResultText.ts — 웹 「일반주문」 패널의 [매수]·[매도] ★결과 한 줄★ 을
 * 내는 한 벌. PC(`alpha-desktop`)가 ⟪같은 브리지 주문⟫ 에 쓰는 한 벌
 * (`manualOrderFailText`·`bridgeOrderAcceptedText`)을 웹으로 옮긴 것이다.
 *
 * ★왜 있는가(§178 · 2026-10-16 에 소스로 셌다 · 추측 0건)★
 *  ⑴ ★⟪접수⟫ 를 「완료」 라고 단정했다★ `OrderPanel.tsx` 의 두 단추는
 *     `alert(d.ok ? \`매수 주문 완료! ${code} ${q}주 ${p}원\` : …)` 였다. 그런데
 *     `d.ok` 는 키움 OCX `SendOrder` 의 반환이 0 이라는 뜻(= ★접수★)이다 —
 *     브리지가 `{ok: ret === 0, result: ret, …}` 를 준다(PC `manualOrderFailText`
 *     머리말이 `bridge_server.py:714`·`:741` 을 읽어 적어 둔 실측). ⇒ 지정가로
 *     한 주도 안 체결된 주문을 고객은 ⟪완료⟫ 로 읽었다.
 *  ⑵ ★실패 갈래가 ⟪날 JSON⟫ 이었다★ `"매수 실패: " + JSON.stringify(d)` —
 *     고객 화면에 `{"ok":false,"error":"not connected"}` 가 그대로 떴다. 무엇을
 *     확인해야 하는지도 ★0글자★ 다.
 *  ⑶ ★★`catch` 가 ⟪모름⟫ 을 ⟪연결 필요⟫ 로 단정했다 — 이것이 가장 비싸다★★
 *     `alert("브릿지 연결 필요")` 한 줄이었다. 그런데 이 자리에 오는 예외는
 *     ⒜ 브리지가 주문을 받은 뒤 끊김 ⒝ 200 을 주다 본문이 끊김 ⒞ 연결 거부
 *     ★셋이 글자까지 같다★(`TypeError: Failed to fetch` — PC 레인이 Electron
 *     렌더러로 실측해 `manualOrderFailText` ⓕ 에 적어 두었다). 즉 ★주문이
 *     나갔는지 알 수 없는데⟫ 「연결 필요」 라고 못박았고, 그것을 읽은 고객은
 *     ⟪안 나갔구나⟫ 로 읽어 ★한 번 더 누른다 — 실자금 이중주문★ 이다.
 *
 * ★실자금 주문 경로를 0줄 바꾼다★ 이 파일에 `fetch`·주소·주문 본문·`order_type` ·
 *  `_LIVE_ORDER_ENABLED` 가 ★0건★ 이다 — 하는 일은 ⟪결과를 적는 글자⟫ 하나다
 *  (시험이 화면의 `/order/` 가 ★정확히 2곳★ 이고 본문이 종전 그대로임을 센다).
 *
 * ★새 어휘 0단어★ 문장은 PC 한 벌의 글자 그대로이고, 가리키는 표 이름은 이 웹 앱이
 *  실제로 그리는 탭 글자(`Portfolio.tsx` 의 「체결」·「미체결」)다 — 시험이 그
 *  소스를 읽어 잠근다(탭 이름이 바뀌는 날 ★빨강★ 으로 이 문장도 같이 고치게 한다).
 */

/** 이 패널에서 브리지로 나가는 주문 둘. */
export type BridgeOrderKind = "buy" | "sell";

/** 문장 첫머리 — PC 한 벌(`MANUAL_ORDER_KIND_LABEL`)과 같은 값이다. */
export const BRIDGE_ORDER_KIND_LABEL: Record<BridgeOrderKind, string> = {
  buy: "매수",
  sell: "매도",
};

/**
 * ★표 이름을 이 파일이 짓지 않는다★ 「잔고」 패널(`Portfolio.tsx`)의 탭이 화면에
 * 그리는 그 글자다. 시험이 그 소스를 읽어 이 값과 견준다.
 */
export const WEB_ORDER_TAB_LABEL = {
  pending: "미체결",
  filled: "체결",
} as const;

const PENDING_AND_FILLED_TABLES =
  `「${WEB_ORDER_TAB_LABEL.pending}」 표와 「${WEB_ORDER_TAB_LABEL.filled}」 표`;

/** 접수된 주문을 ⟪어디서 다루는가⟫ — PC `BRIDGE_ORDER_WHERE_TEXT` 의 글자 그대로. */
export const BRIDGE_ORDER_WHERE_TEXT =
  `정정·취소는 「${WEB_ORDER_TAB_LABEL.pending}」 표에서 할 수 있습니다` +
  `(체결된 주문은 그 표에 없습니다 — 「${WEB_ORDER_TAB_LABEL.filled}」 표에서 보세요)`;

/** ⟪접수됐는지 모른다⟫ 회에 다시 누르기 전에 볼 곳 — PC `checkFirstClause` 그대로. */
const CHECK_FIRST_CLAUSE =
  `다시 누르기 전에 ${PENDING_AND_FILLED_TABLES}를 먼저 확인해주세요(이중 주문이 될 수 있습니다)`;

/**
 * 키움 OCX `SendOrder` 반환값 중 ★뜻이 확실한 것만★ 적는다 — PC 한 벌
 * (`manualOrderFailText.SEND_ORDER_REASON`)에서 그대로 옮겼다. 모르는 코드에 뜻을
 * 지어 붙이지 않는다(§178) — 번호만 그대로 보여 준다.
 */
const SEND_ORDER_REASON: Record<number, string> = {
  [-300]: "입력값 오류",
  [-301]:
    "계좌 비밀번호가 키움 OpenAPI+ 에 등록돼 있지 않습니다 — 키움 OpenAPI+ 에서 계좌비밀번호를 등록해주세요",
  [-302]: "타인 계좌로는 주문할 수 없습니다",
  [-307]: "주문 전송 실패",
  [-308]: "주문 전송 과부하 — 잠시 뒤 다시 시도해주세요",
  [-340]: "계좌 정보가 없습니다",
  [-500]: "종목코드가 없습니다",
};

/** 브리지가 200 으로 준 `error` 중 뜻이 확실한 것. 나머지는 원문을 그대로 보여 준다. */
const BRIDGE_ERROR_REASON: Record<string, string> = {
  "not connected":
    "키움 브리지는 떠 있지만 키움 OPEN API 에 로그인돼 있지 않습니다 — 브리지 창에서 로그인을 확인해주세요",
  "mock — no real order":
    "브리지가 mock 모드로 실행 중이라 실제 주문을 내지 않았습니다 — 브리지를 실계좌 모드로 다시 켜주세요",
};

/**
 * ⟪직전 동일 주문과 합쳐졌는데 그 주문이 아직 안 끝났다⟫ 는 브리지의 말.
 * ★이것도 「실패」 가 아니라 ⟪모름⟫ 이다★ — 앞 요청의 `SendOrder` 는 이미 나갔을
 * 수 있다(PC `MERGED_WITH_PENDING` 주석의 `bridge_server.py:906`·`:931` 실측).
 */
const MERGED_WITH_PENDING = "debounce timeout";

/** 브리지가 ⟪응답한⟫ 회의 본문. ★모양을 믿지 않는다★ — 칸이 없거나 딴 꼴일 수 있다. */
export interface BridgeOrderBody {
  ok?: unknown;
  result?: unknown;
  error?: unknown;
}

/** 브리지가 ⟪주문을 접수했다⟫ 고 답한 회인가. */
export function bridgeOrderAccepted(
  httpOk: boolean,
  body: BridgeOrderBody | null,
): boolean {
  return httpOk && body !== null && body.ok === true;
}

/**
 * 접수된 회의 한 줄.
 *
 * ★「완료」 라고 하지 않는다(§178)★ 우리가 아는 것은 ⟪브리지가 접수했다⟫ 까지다.
 * 앞 절(「주문 전송됨」)은 PC 한 벌이 같은 사실에 쓰는 그 글자다.
 */
export function bridgeOrderAcceptedText(p: {
  kind: BridgeOrderKind;
  code: string;
  qty: number;
  price: number;
}): string {
  const label = BRIDGE_ORDER_KIND_LABEL[p.kind];
  const won = `${p.price.toLocaleString("ko-KR")}원`;
  return `${label} 주문 전송됨 (코드 ${p.code}, ${p.qty}주 ${won}) — ${BRIDGE_ORDER_WHERE_TEXT}`;
}

/** ⟪접수됐는지 모른다⟫ 회의 한 줄 — PC `unknownOutcomeText` 와 같은 꼴이다. */
function unknownOutcomeText(kind: BridgeOrderKind, what: string): string {
  const label = BRIDGE_ORDER_KIND_LABEL[kind];
  return `${label} 주문${what} — 실패인지 접수인지 알 수 없습니다. ${CHECK_FIRST_CLAUSE}`;
}

/** 요청을 보내다 응답을 ⟪온전히 못 받은⟫ 회(`catch`). ★실패라고 단정하지 않는다★ */
export function bridgeOrderNetworkText(kind: BridgeOrderKind): string {
  return unknownOutcomeText(
    kind,
    "을 보내다 키움 브리지와 연결이 끊겼습니다(브리지가 꺼져 있었을 수 있습니다)",
  );
}

/**
 * 접수되지 ⟪않은⟫ 회의 한 줄 — 갈래를 가려 사유를 적는다.
 *
 * @param httpStatus 응답이 온 회의 상태코드.
 * @param body 응답 본문. JSON 이 아니었으면 `null`.
 */
export function bridgeOrderFailText(p: {
  kind: BridgeOrderKind;
  httpStatus: number;
  body: BridgeOrderBody | null;
}): string {
  const label = BRIDGE_ORDER_KIND_LABEL[p.kind];

  // ⓒ 브리지가 요청 자체를 거절/오류로 끝냈다 — ★연결 문제가 아니다★
  if (!(p.httpStatus >= 200 && p.httpStatus < 300)) {
    const what =
      p.httpStatus >= 500 ? "브리지 내부 오류" : "브리지가 주문 요청을 거절했습니다";
    return `${label} 실패 — ${what}(HTTP ${p.httpStatus}). 연결 문제가 아닙니다`;
  }

  // 200 인데 본문이 JSON 이 아니었다 — 지어내지 않는다(§178).
  if (p.body === null) {
    return `${label} 실패 — 브리지가 사유를 주지 않았습니다. ${PENDING_AND_FILLED_TABLES}를 확인해주세요`;
  }

  const raw = typeof p.body.error === "string" ? p.body.error.trim() : "";

  // ⓔ 직전 동일 주문과 합쳐졌고 그 주문이 아직 안 끝났다 — ⟪모름⟫ 이다.
  if (raw === MERGED_WITH_PENDING) {
    return (
      `${label} 요청이 직전 동일 주문과 하나로 합쳐졌는데 그 주문이 아직 끝나지 않았습니다 — ` +
      `접수됐는지 알 수 없습니다. ${CHECK_FIRST_CLAUSE}`
    );
  }

  // ⓐ 브리지가 사유를 말해 줬다.
  if (raw) {
    return `${label} 실패 — ${BRIDGE_ERROR_REASON[raw] ?? raw}`;
  }

  // ⓑ 키움 OCX 가 거절했다.
  const ret = p.body.result;
  if (typeof ret === "number" && Number.isFinite(ret) && ret !== 0) {
    const why = SEND_ORDER_REASON[ret];
    return why
      ? `${label} 실패 — 키움이 주문을 거절했습니다: ${why} (코드 ${ret})`
      : `${label} 실패 — 키움이 주문을 거절했습니다(코드 ${ret}). 연결 문제가 아닙니다`;
  }

  // 응답은 왔는데 사유가 비어 있다 — 지어내지 않는다(§178).
  return `${label} 실패 — 브리지가 사유를 주지 않았습니다. ${PENDING_AND_FILLED_TABLES}를 확인해주세요`;
}
