/**
 * orderbookCodeView.contract.test.mjs — 웹 매매화면 ⟪호가창⟫ 이
 * ★고객이 고른 종목이 아닌 종목의 값을 그 종목 것인 척 그리지 않는다★ 는 계약(§178).
 *
 * 실행: node --test "__tests__/orderbookCodeView.contract.test.mjs"
 *
 * ★무엇을 지키는가★
 *  ⑴ 판정 — 선택 코드와 데이터 코드가 ⟪같을 때만⟫ 참이다(모르면 거짓).
 *  ⑵ 빈 칸 — 종목을 고른 직후의 값은 코드 하나뿐이고 수는 ★전부 `null`★ 이다.
 *  ⑶ 머리줄 — 실시세가 아니면 수를 0글자 적고 `—` 와 사유를 적는다(형제 한 벌).
 *  ⑷ 호가 표 — 빈 회에 ⟪장 마감⟫ 이라고 단정하지 않고 브릿지 사유만 옮긴다.
 *  ⑸ 브릿지 소스 대조 — 옮기는 사유 둘이 ★브릿지에 실제로 있는 글자★ 다.
 *  ⑹ 배선 — 훅이 종목 전환에 앞 값을 버리고, 화면이 그 한 벌을 부른다.
 *  ⑺ 컴플라이언스 — 이 글자들에 수익보장·투자자문·'자동매매' 어휘가 0건이다.
 */
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

import {
  orderbookDataIsForCode,
  emptyOrderbookStock,
  orderbookQuoteView,
  orderbookRowsEmptyNote,
  ORDERBOOK_PENDING_NAME,
  ORDERBOOK_ROWS_EMPTY_NOTE,
} from "../src/lib/orderbookCodeView.ts";
import { QUOTE_UNKNOWN_TEXT, QUOTE_UNKNOWN_NOTE } from "../src/lib/multiOrderbookQuote.ts";

const HERE = dirname(fileURLToPath(import.meta.url));
const read = (...p) => readFileSync(join(HERE, "..", ...p), "utf8");
const SCREEN = read("src", "components", "OrderBook.tsx");
const HOOK = read("src", "hooks", "useLiveData.ts");
const APP = read("src", "App.tsx");
const BRIDGE = read("..", "broker_bridge", "bridge_server.py");

// ── ⑴ 판정 ────────────────────────────────────────────────────────────────

test("선택 코드와 데이터 코드가 같을 때만 ⟪내 종목⟫ 이다", () => {
  assert.equal(orderbookDataIsForCode("005930", "005930"), true);
  assert.equal(orderbookDataIsForCode(" 005930 ", "005930"), true);
  // ★이것이 고친 결함이다★ 앞 종목(삼성전자) 값을 새 종목(SK하이닉스)에 쓰지 않는다.
  assert.equal(orderbookDataIsForCode("000660", "005930"), false);
});

test("코드를 모르는 회에는 ⟪같다⟫ 고 하지 않는다", () => {
  const pairs = [
    [null, "005930"], [undefined, "005930"], ["", "005930"],
    ["005930", null], ["005930", undefined], ["005930", ""],
    [null, null], ["  ", "  "],
  ];
  for (const [sel, dat] of pairs) {
    assert.equal(orderbookDataIsForCode(sel, dat), false, `${sel}/${dat}`);
  }
});

// ── ⑵ 빈 칸 ───────────────────────────────────────────────────────────────

test("종목을 고른 직후 — 아는 것은 ⟪코드⟫ 하나이고 수는 전부 null 이다", () => {
  const s = emptyOrderbookStock("000660");
  assert.equal(s.code, "000660");
  assert.equal(s.name, ORDERBOOK_PENDING_NAME);
  const numeric = ["price", "change", "changeRate", "open", "high", "low", "base", "volume", "per", "pbr"];
  for (const k of numeric) assert.equal(s[k], null, k);
});

test("씨앗값에 `0` 이 ★한 칸도★ 없다 — 그 0 이 「0 ▲0 +0.00%」 를 적던 값이다", () => {
  const s = emptyOrderbookStock("005930");
  assert.equal(Object.values(s).includes(0), false);
});

test("코드를 모르면 빈 글자다 — 지어내지 않는다", () => {
  assert.equal(emptyOrderbookStock(null).code, "");
  assert.equal(emptyOrderbookStock(undefined).code, "");
});

// ── ⑶ 머리줄 ──────────────────────────────────────────────────────────────

test("실시세가 아니면 수가 아니라 `—` 와 사유를 적는다", () => {
  for (const price of [null, 0, -1, NaN]) {
    const v = orderbookQuoteView({ price, change: 0, changeRate: 0 }, "no data");
    assert.equal(v.priceText, QUOTE_UNKNOWN_TEXT, String(price));
    assert.equal(v.changeText, "", String(price));
    assert.equal(v.up, null, String(price)); // ★중립색★ — 종전엔 빨강이었다
    assert.match(v.note, /^시세 없음 — /);
  }
});

test("사유를 한 글자도 못 얻은 회에는 머리말만 적는다", () => {
  const v = orderbookQuoteView({ price: null, change: null, changeRate: null }, null);
  assert.equal(v.note, QUOTE_UNKNOWN_NOTE);
});

test("실제로 잰 회는 종전과 같은 글자·색이다", () => {
  const v = orderbookQuoteView({ price: 71500, change: 800, changeRate: 1.13 }, null);
  assert.equal(v.priceText, "71,500");
  assert.equal(v.changeText, "▲800 (1.13%)");
  assert.equal(v.up, true);
  assert.equal(v.note, "");
});

test("잰 「변동 없음」(change 0) 은 삼키지 않는다", () => {
  const v = orderbookQuoteView({ price: 71500, change: 0, changeRate: 0 }, null);
  assert.equal(v.changeText, "▲0 (0.00%)");
  assert.equal(v.up, true);
});

test("가격만 알고 등락을 모르면 변동 줄이 0픽셀이다", () => {
  const v = orderbookQuoteView({ price: 71500, change: null, changeRate: null }, null);
  assert.equal(v.priceText, "71,500");
  assert.equal(v.changeText, "");
});

// ── ⑷ 호가 표 ─────────────────────────────────────────────────────────────

test("호가 표가 빈 회에 ⟪장 마감⟫ 이라고 단정하지 않는다", () => {
  assert.equal(orderbookRowsEmptyNote(null), ORDERBOOK_ROWS_EMPTY_NOTE);
  assert.equal(orderbookRowsEmptyNote("not connected"), "호가 없음 — 브릿지 미연결");
  assert.equal(orderbookRowsEmptyNote("no data"), "호가 없음 — 브릿지에 아직 시세가 없음");
  for (const s of [ORDERBOOK_ROWS_EMPTY_NOTE, orderbookRowsEmptyNote("no data")]) {
    assert.equal(s.includes("장 마감"), false);
  }
});

test("모르는 사유는 지어내지 않고 그대로 옮긴다", () => {
  assert.equal(orderbookRowsEmptyNote("boom"), "호가 없음 — boom");
});

test("화면 소스에 ⟪장 마감⟫ 손박음이 0건이다", () => {
  assert.equal(SCREEN.includes("장 마감 — 호가 없음"), false);
});

// ── ⑸ 브릿지 소스 대조 ────────────────────────────────────────────────────

test("옮기는 사유 둘이 브릿지 소스에 실제로 있다", () => {
  assert.ok(BRIDGE.includes('"not connected"'));
  assert.ok(BRIDGE.includes('"no data"'));
});

test("브릿지는 ⟪실패도 HTTP 200⟫ 이다 — 그래서 `ok` 를 읽어야 한다", () => {
  assert.match(BRIDGE, /def _j\(self, d, s=200\)/);
  assert.ok(BRIDGE.includes('"/switch"'));
});

// ── ⑹ 배선 ────────────────────────────────────────────────────────────────

test("훅이 종목 전환에 앞 종목 값을 ⟪버린다⟫", () => {
  assert.ok(
    HOOK.includes("quote: null, orderbook: null, dataCode: null, quoteReason: null, obReason: null"),
    "종목 전환 시 비우는 자리가 있어야 한다(★호가 사유까지★ — 2026-10-16)",
  );
});

test("훅이 쥔 값에 ⟪어느 종목 것인지⟫ 를 함께 적는다", () => {
  assert.ok(HOOK.includes("dataCode: string | null;"));
  assert.ok(HOOK.includes("quoteReason: string | null;"));
  // 담는 자리마다 코드를 찍는다(REST 시세·REST 호가·WS 시세·WS 호가 넷).
  assert.ok((HOOK.match(/dataCode: code[,} ]/g) || []).length >= 4);
});

test("훅이 브릿지 사유(`error`)를 버리지 않는다", () => {
  // 2026-10-16 — 사유를 ⟪라우트마다⟫ 쥔다(`/quote`·`/orderbook` 을 따로 두드린다).
  //   `: null` 이던 꼬리는 ⟪응답 자체가 안 온 회⟫ 를 가리느라 갈래가 늘었다.
  assert.ok(HOOK.includes('typeof q?.error === "string"'), "시세 사유를 담는다");
  assert.ok(HOOK.includes('typeof ob?.error === "string"'), "호가 사유를 담는다");
});

test("화면이 그 판정을 불러 ⟪남의 값⟫ 을 담지 않는다", () => {
  assert.ok(SCREEN.includes("orderbookDataIsForCode(code, dataCode)"));
  assert.ok(SCREEN.includes("if (!quote || !mine) return;"));
  assert.ok(SCREEN.includes("if (!orderbook || !mine) return;"));
});

test("화면이 종목 전환에 제 state 도 비운다", () => {
  assert.ok(SCREEN.includes("setStock(emptyOrderbookStock(code));"));
  assert.ok(SCREEN.includes("setOrderBook({ asks: [], bids: [], currentPrice: null });"));
});

test("화면이 글자·색·수서식을 제가 짓지 않는다", () => {
  assert.ok(SCREEN.includes("orderbookQuoteView(stock, quoteReason)"));
  // 머리줄·구분선의 손박음 ▲▼·toFixed 가 0건이다.
  assert.equal(SCREEN.includes("isUp ? '▲' : '▼'"), false);
  assert.equal(SCREEN.includes("stock.changeRate?.toFixed(2)"), false);
  assert.equal(SCREEN.includes("formatNumber(orderBook.currentPrice || stock.price)"), false);
});

test("호가 줄을 눌러 지정가가 정해지는 길은 ⟪종전과 같다⟫", () => {
  // 이 조각은 ⟪적는 일⟫ 만 했다 — 꽂는 값을 0글자 바꾸지 않았다.
  assert.ok(SCREEN.includes("onClick={() => onPriceClick?.(ask.price)}"));
  assert.ok(SCREEN.includes("onClick={() => onPriceClick?.(bid.price)}"));
  // 그 값이 주문패널의 지정가로 간다는 사실(이 결함이 돈에 닿는 까닭).
  assert.ok(APP.includes("onPriceClick={(p) => setOrderPrice(p)}"));
  assert.ok(APP.includes("currentPrice={orderPrice}"));
});

test("실자금 주문 경로를 한 줄도 안 건드렸다", () => {
  for (const src of [SCREEN, HOOK]) {
    assert.equal(src.includes("_LIVE_ORDER_ENABLED"), false);
    assert.equal(/\/order\b/.test(src), false);
  }
});

// ── ⑺ 컴플라이언스 ────────────────────────────────────────────────────────

test("이 글자들에 금지표현이 0건이다", () => {
  const words = ["자동매매", "수익보장", "수익 보장", "원금", "투자자문", "일임", "추천", "안전", "공증"];
  const texts = [
    ORDERBOOK_PENDING_NAME,
    ORDERBOOK_ROWS_EMPTY_NOTE,
    orderbookRowsEmptyNote("not connected"),
    orderbookRowsEmptyNote("no data"),
    orderbookQuoteView({ price: null, change: null, changeRate: null }, "no data").note,
  ];
  for (const t of texts) {
    for (const w of words) assert.equal(t.includes(w), false, `${w} in ${t}`);
  }
});
