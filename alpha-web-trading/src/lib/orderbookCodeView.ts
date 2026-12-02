/**
 * orderbookCodeView — 웹 매매화면 ⟪호가창⟫ 이 **고객이 지금 고른 종목이 아닌 종목의
 * 값**을 그 종목 것인 척 그리지 않게 한다 (순수 · 판정과 글자를 한 벌에서 낸다)
 *
 * ★★§178 — 근거는 전부 소스다(추측 0건 · 2026-10-16 에 셌다)★★
 * ⑴ ★종목을 바꿔도 앞 종목의 값이 ⟪버려지지 않았다⟫★ `hooks/useLiveData.ts` 의
 *   `useSharedLiveData(code)` 는 `[code]` 가 바뀌면 효과를 다시 걸지만, 쥐고 있던
 *   `quote`·`orderbook` 을 ★한 번도 비우지 않았다★ — 새 종목의 회신이 올 때까지
 *   ⟪앞 종목의 시세·호가⟫ 가 state 에 그대로 남았다.
 * ⑵ ★화면도 `?? prev` 로 그것을 떠받쳤다★ `components/OrderBook.tsx` 의 두 효과는
 *   `price: quote.price ?? prev.price` 꼴로만 담아, 새 종목 값이 없으면
 *   ★앞 종목 값을 계속 그렸다★. `code` 가 바뀔 때 비우는 자리가 ★0곳★ 이었다.
 * ⑶ ★그래서 ⟪올 일이 없는 회⟫ 가 있다★ 브릿지는 ⟪실패도 HTTP 200⟫ 으로 답한다 —
 *   미연결에 `{"ok": false, "error": "not connected"}`, 캐시에 없으면
 *   `{"ok": false, "error": "no data"}`(`broker_bridge/bridge_server.py`). 폴링은
 *   `q.ok && q.price` 인 회에만 담으므로, 그 회에는 ★앞 종목 값이 영영 남는다★.
 * ⑷ ★그 값이 ⟪주문 가격⟫ 으로 흘러간다★ `App.tsx:314` 가
 *   `<OrderBook code={currentCode} onPriceClick={(p) => setOrderPrice(p)} />` 이고
 *   `:318` 이 그 값을 `<OrderPanel code={currentCode} currentPrice={orderPrice} />`
 *   로 넘긴다 ⇒ ★앞 종목의 호가 줄을 눌러 ⟪새 종목⟫ 의 지정가가 정해졌다.★
 * ⑸ ★처음 열 때도 수를 지어냈다★ 씨앗값이 `price: 0, change: 0, changeRate: 0` 이라
 *   첫 회신 전 머리줄이 「0 ▲0 +0.00%」 를 ★상승 빨강★ 으로 적었다 — 같은 앱의
 *   멀티호가·상태바·상단툴바는 이미 `—` 와 사유로 바로잡혀 있었다.
 *
 * ★새 어휘를 짓지 않는다★ 글자·색 판정은 형제 한 벌 `multiOrderbookQuote` 를
 * ★그대로 부른다★(`multiQuoteView`·`quoteReasonText`·`QUOTE_UNKNOWN_TEXT`) —
 * 같은 앱의 두 호가창이 한 글자도 다르지 않다. 종목명 자리의 「로딩 중...」 은
 * 이 화면이 종전부터 쓰던 그 글자다(새 낱말 0자).
 *
 * ★모르면 말하지 않는다(§178)★ 코드를 못 읽는 회(빈 값)는 ⟪같다⟫ 고 하지 않는다 —
 * 모르면서 같다고 하면 그것이 곧 이 결함이다.
 */
import {
  multiQuoteView,
  quoteReasonText,
  QUOTE_UNKNOWN_NOTE,
  NO_REACH_REASON,
  type MultiQuoteView,
} from "./multiOrderbookQuote.ts";

/** 종목명을 아직 못 받은 회에 쓰는 글자 — 이 화면이 종전부터 쓰던 그대로다. */
export const ORDERBOOK_PENDING_NAME = "로딩 중...";

/** 호가 표가 빈 회의 머리말 — 뒤에 ⟪브릿지가 밝힌⟫ 사유가 붙는다. */
export const ORDERBOOK_ROWS_EMPTY_NOTE = "호가 없음";

/**
 * 손에 든 데이터가 **고객이 고른 그 종목** 것인가.
 *
 * ★모르면 `false`★ 선택 코드나 데이터 코드 중 하나라도 비면 ⟪같다⟫ 고 하지 않는다.
 */
export function orderbookDataIsForCode(
  selectedCode?: string | null,
  dataCode?: string | null,
): boolean {
  const s = String(selectedCode ?? "").trim();
  const d = String(dataCode ?? "").trim();
  if (s === "" || d === "") return false;
  return s === d;
}

/** 화면이 쥐는 한 종목의 칸. ★모르는 칸은 `null` 이다 — `0` 으로 메우지 않는다.★ */
export interface OrderbookStock {
  code: string;
  name: string;
  price: number | null;
  change: number | null;
  changeRate: number | null;
  open: number | null;
  high: number | null;
  low: number | null;
  base: number | null;
  volume: number | null;
  per: number | null;
  pbr: number | null;
}

/**
 * 종목을 고른 직후의 **빈 칸**. 화면이 씨앗값을 제가 짓지 않게 여기서 낸다.
 *
 * ★코드만 아는 것은 사실이다★ 고객이 고른 코드는 화면이 ⟪안다⟫ — 그것만 적고
 * 나머지는 전부 `null` 로 둔다.
 */
export function emptyOrderbookStock(code?: string | null): OrderbookStock {
  return {
    code: String(code ?? "").trim(),
    name: ORDERBOOK_PENDING_NAME,
    price: null,
    change: null,
    changeRate: null,
    open: null,
    high: null,
    low: null,
    base: null,
    volume: null,
    per: null,
    pbr: null,
  };
}

/**
 * 머리줄(현재가·변동·색)의 글자. ★형제 한 벌을 그대로 부른다★ —
 * 수를 적을 수 없으면 `—` 와 사유이고, 변동은 따로 묻는다.
 *
 * `loading` 을 쓰지 않는다 — 이 화면은 ⟪첫 회신 전⟫ 에도 빈 칸이 아니라
 * `—` 와 사유를 적어야 한다(종전엔 그 자리에 `0 ▲0 +0.00%` 가 섰다).
 */
export function orderbookQuoteView(
  stock: Pick<OrderbookStock, "price" | "change" | "changeRate">,
  reason?: string | null,
): MultiQuoteView {
  return multiQuoteView({
    loading: false,
    price: stock.price,
    change: stock.change,
    changeRate: stock.changeRate,
    reason,
  });
}

/**
 * 호가 표가 빈 회에 적을 한 줄.
 *
 * ★종전엔 ⟪장 마감⟫ 이라고 단정했다★ 그 글자는 ★어디서도 잰 값이 아니다★ —
 * 브릿지 미연결·종목 전환 직후·휴장이 모두 같은 자리로 떨어지는데 화면은 늘
 * 「장 마감」 하나만 말했다. 이제 ⟪브릿지가 밝힌 사유⟫ 만 옮긴다.
 */
export function orderbookRowsEmptyNote(reason?: string | null): string {
  const why = quoteReasonText(reason);
  return why === "" ? ORDERBOOK_ROWS_EMPTY_NOTE : `${ORDERBOOK_ROWS_EMPTY_NOTE} — ${why}`;
}

/** 사유를 한 글자도 못 얻은 회의 머리말 — 형제 한 벌의 그 글자다. */
export { QUOTE_UNKNOWN_NOTE };

/** 응답 자체가 안 온 회의 사유 — 형제 한 벌의 그 글자다(새 낱말 0자). */
export { NO_REACH_REASON };
