/**
 * multiOrderbookQuote.ts — 멀티 호가창의 ⟪현재가 줄⟫ 이 ★모르는 값을 수로 적지
 * 않게⟫ 한 벌로 판단한다(§178).
 *
 * ★이 한 벌이 막는 것(2026-10-15 소스 실측 · 추측 0건)★
 *   `MultiOrderBook.tsx` 는 패널을 `price: 0, change: 0, changeRate: 0` 으로 세우고
 *   폴링에서 `price: quoteData?.price ?? prev.price` 로만 채웠다. 그런데 브릿지
 *   (`broker_bridge/bridge_server.py`)는 ⟪실패도 HTTP 200⟫ 으로 답한다 —
 *   `/quote` 가 `{"ok": false, "error": "not connected"}`(:1068) 또는
 *   `{"ok": false, "error": "no data"}`(:771) 를 준다. 그래서 `quoteData.price` 가
 *   `undefined` 라 칸에는 ★`0` 이 그대로 남았고★, 화면은 그 `0` 을
 *   `fmtPrice(data.price)` 로 ⟪현재가⟫ 라고 적었다.
 *   변동 줄은 더 나아갔다 — `data.change >= 0 ? "▲" : "▼"` 라 `0` 은 ★빨간 ▲★ 로
 *   떨어지고 `▲0 (0.00%)` 가 되어, ⟪잰 적도 없는 것⟫ 을 ★「변동 없음」 이라고 단정★ 했다.
 *   호가 표 가운데 구분선도 같은 `0` 을 적었다.
 *
 * ★특히 조용했던 회★ 화면의 경고(`error`)는 `!quoteData?.ok && !obData?.ok` 라
 *   ⟪둘 다⟫ 실패한 회에만 떴다. 호가는 왔고 시세만 못 온 회에는 ⚠ 가 ★0픽셀★ 인데
 *   현재가는 `0` 이었다 — 고객 눈에는 ⟪0원짜리 종목⟫ 으로 멀쩡히 보이는 패널이다.
 *
 * ★규칙 — 모르면 말하지 않는다★
 *   · 아직 한 번도 받지 못했으면 `loading` 이다(화면이 종전 글자를 그대로 쓴다).
 *   · 실시세가 아니면(없음·0·음수·NaN) 수를 ★0글자★ 적고 `—` 와 ⟪사유⟫ 를 적는다.
 *   · 수를 적는 회에도 ⟪변동⟫ 을 따로 묻는다 — 가격만 알고 등락을 모르는 회에는
 *     변동 줄이 0픽셀이다. ★`0` 을 「변동 없음」 으로 바꿔 적지 않는다.★
 *   · 사유는 브릿지가 밝힌 것만 옮긴다. 모르는 사유는 ★지어내지 않고★ 그대로 적는다.
 */

/** 수를 적을 수 없는 회의 글자. 화면과 시험이 같은 글자를 쓴다. */
export const QUOTE_UNKNOWN_TEXT = "—";

/** 수를 적을 수 없는 회의 머리말 — 뒤에 사유가 붙는다. */
export const QUOTE_UNKNOWN_NOTE = "시세 없음";

/**
 * 응답 **자체가 오지 않은** 회의 사유(HTTP 실패·시간초과·끊김).
 *
 * ★브릿지가 밝힌 사유가 아니다★ 그래서 그 말을 지어내지 않는다 — ⟪닿지 못했다⟫ 는
 * 우리가 ⟪확인한 사실⟫ 이라 그것만 적는다. 브릿지는 ⟪실패도 HTTP 200⟫ 이므로
 * 이 사유가 서는 회는 ★브릿지가 아예 안 떠 있거나 끊긴 회★ 다.
 *
 * ★한 벌에 둔다★ 종전에는 `MultiOrderBook.tsx` 안의 지역 상수였다 — 같은 앱의
 * 다른 화면(`hooks/useLiveData`→`OrderBook`)이 그 사유를 쓸 수 없어 ⟪아무 말도
 * 못 하는⟫ 자리가 남았다.
 */
export const NO_REACH_REASON = "브릿지에 닿지 못했음";

/**
 * 브릿지가 밝힌 사유 → 화면에 적을 한국어.
 *
 * ★모르는 사유를 지어내지 않는다★ 아는 둘만 옮기고, 나머지는 받은 글자를 그대로
 * 적는다(빈 값이면 아무 말도 안 한다 — 머리말만 남는다).
 */
export function quoteReasonText(reason?: string | null): string {
  if (typeof reason !== "string") return "";
  const r = reason.trim();
  if (r === "") return "";
  if (r === "not connected") return "브릿지 미연결";
  if (r === "no data") return "브릿지에 아직 시세가 없음";
  return r;
}

/** 실시세인가 — 유한한 양수만. 국내주식 현재가는 `0`·음수가 되지 않는다. */
function isRealPrice(price?: number | null): price is number {
  return typeof price === "number" && Number.isFinite(price) && price > 0;
}

function isRealNumber(n?: number | null): n is number {
  return typeof n === "number" && Number.isFinite(n);
}

export type MultiQuoteKind = "loading" | "known" | "unknown";

export interface MultiQuoteInput {
  /** 아직 첫 회신을 못 받았는가. */
  loading: boolean;
  price?: number | null;
  change?: number | null;
  changeRate?: number | null;
  /** 브릿지가 밝힌 사유(`error` 필드). 없으면 빈 값. */
  reason?: string | null;
}

export interface MultiQuoteView {
  kind: MultiQuoteKind;
  /** 현재가 칸의 글자. `loading` 이면 빈 글자다(화면이 제 글자를 쓴다). */
  priceText: string;
  /** 변동 줄의 글자. ★모르는 회에는 빈 글자다 — 0픽셀이다.★ */
  changeText: string;
  /** 수를 못 적는 사유. 적을 수 있는 회에는 빈 글자다. */
  note: string;
  /** 색을 정하는 값 — ★모르면 `null` 이라 화면이 중립색을 쓴다.★ */
  up: boolean | null;
}

const LOADING_VIEW: MultiQuoteView = {
  kind: "loading",
  priceText: "",
  changeText: "",
  note: "",
  up: null,
};

export function multiQuoteView(input: MultiQuoteInput): MultiQuoteView {
  if (input.loading) return LOADING_VIEW;

  if (!isRealPrice(input.price)) {
    const why = quoteReasonText(input.reason);
    return {
      kind: "unknown",
      priceText: QUOTE_UNKNOWN_TEXT,
      changeText: "",
      note: why === "" ? QUOTE_UNKNOWN_NOTE : `${QUOTE_UNKNOWN_NOTE} — ${why}`,
      up: null,
    };
  }

  const price = input.price;
  const change = input.change;
  const rate = input.changeRate;
  // ★가격을 알아도 등락은 따로 묻는다★ 둘 다 실수일 때만 변동 줄을 적는다.
  if (!isRealNumber(change) || !isRealNumber(rate)) {
    return {
      kind: "known",
      priceText: price.toLocaleString("ko-KR"),
      changeText: "",
      note: "",
      up: null,
    };
  }

  const up = change >= 0;
  return {
    kind: "known",
    priceText: price.toLocaleString("ko-KR"),
    changeText: `${up ? "▲" : "▼"}${Math.abs(change).toLocaleString("ko-KR")} (${Math.abs(rate).toFixed(2)}%)`,
    note: "",
    up,
  };
}
