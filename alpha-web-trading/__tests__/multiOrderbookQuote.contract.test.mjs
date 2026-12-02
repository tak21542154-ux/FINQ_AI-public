/**
 * multiOrderbookQuote.contract.test.mjs — 멀티 호가창의 ⟪현재가 줄⟫ 이
 * ★모르는 값을 수로 적지 않는다★ 는 계약(§178).
 *
 * 실행: node --test "__tests__/multiOrderbookQuote.contract.test.mjs"
 *
 * ★무엇을 지키는가★
 *  ⑴ 실시세가 아니면(없음·0·음수·NaN) 수를 0글자 적고 `—` 와 사유를 적는다.
 *  ⑵ ⟪변동⟫ 은 따로 묻는다 — 가격만 알고 등락을 모르는 회에 `▲0 (0.00%)` 가 0건이다.
 *  ⑶ 사유는 브릿지가 밝힌 것만 옮긴다(모르는 글자는 지어내지 않고 그대로 적는다).
 *  ⑷ 그 사유 둘이 ★브릿지 소스에 실제로 있는 글자★ 다 — 바뀌면 빨강이 된다.
 *  ⑸ 배선 — 화면이 그 한 벌을 부르고, 글자·색을 제가 짓지 않는다.
 *  ⑹ 컴플라이언스 — 이 줄에 수익보장·투자자문·'자동매매' 어휘가 0건이다.
 */
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

import {
  multiQuoteView,
  quoteReasonText,
  QUOTE_UNKNOWN_TEXT,
  QUOTE_UNKNOWN_NOTE,
} from "../src/lib/multiOrderbookQuote.ts";

const HERE = dirname(fileURLToPath(import.meta.url));
const read = (...p) => readFileSync(join(HERE, "..", ...p), "utf8");
const SCREEN = read("src", "components", "MultiOrderBook.tsx");
const BRIDGE = read("..", "broker_bridge", "bridge_server.py");

// ── ⑴ 실시세가 아니면 수를 적지 않는다 ─────────────────────────────────────

test("브릿지가 시세를 안 준 회에는 `0` 이 아니라 `—` 를 적는다", () => {
  // 종전 결함: 씨앗값 `0` 이 남아 화면이 ⟪현재가 0원⟫ 을 적었다.
  for (const price of [null, undefined, 0, -1, NaN, Infinity]) {
    const v = multiQuoteView({ loading: false, price, change: 0, changeRate: 0 });
    assert.equal(v.kind, "unknown", String(price));
    assert.equal(v.priceText, QUOTE_UNKNOWN_TEXT, String(price));
    assert.equal(v.changeText, "", String(price));
    assert.equal(v.up, null, String(price));
    assert.ok(v.note.startsWith(QUOTE_UNKNOWN_NOTE), v.note);
  }
});

test("수를 못 적는 회의 글자에 `0` 이 0글자다", () => {
  const v = multiQuoteView({ loading: false, price: null, change: 0, changeRate: 0, reason: "not connected" });
  assert.ok(!v.priceText.includes("0"), v.priceText);
  assert.ok(!v.changeText.includes("0"), v.changeText);
  assert.ok(!v.priceText.includes("▲") && !v.priceText.includes("▼"), v.priceText);
});

test("아직 첫 회신을 못 받은 회는 `loading` — 화면이 제 글자를 쓴다", () => {
  const v = multiQuoteView({ loading: true, price: null, change: null, changeRate: null });
  assert.equal(v.kind, "loading");
  assert.equal(v.priceText, "");
  assert.equal(v.changeText, "");
  assert.equal(v.note, "");
  assert.equal(v.up, null);
});

// ── ⑵ 변동은 따로 묻는다 ───────────────────────────────────────────────────

test("가격은 알고 등락을 모르는 회에 변동 줄이 0픽셀이다", () => {
  for (const [ch, rt] of [[null, null], [1200, null], [null, 1.21], [NaN, 1.21]]) {
    const v = multiQuoteView({ loading: false, price: 71900, change: ch, changeRate: rt });
    assert.equal(v.kind, "known", `${ch}/${rt}`);
    assert.equal(v.priceText, "71,900", `${ch}/${rt}`);
    assert.equal(v.changeText, "", `${ch}/${rt}`);
    assert.equal(v.up, null, `${ch}/${rt}`);
  }
});

test("실제로 잰 ⟪변동 없음⟫ 은 그대로 적는다 — 0 을 삼키지 않는다", () => {
  const v = multiQuoteView({ loading: false, price: 71900, change: 0, changeRate: 0 });
  assert.equal(v.kind, "known");
  assert.equal(v.changeText, "▲0 (0.00%)");
  assert.equal(v.up, true);
});

test("오르면 ▲·내리면 ▼ 이고 절대값으로 적는다", () => {
  const up = multiQuoteView({ loading: false, price: 71900, change: 1200, changeRate: 1.698 });
  assert.equal(up.changeText, "▲1,200 (1.70%)");
  assert.equal(up.up, true);
  const down = multiQuoteView({ loading: false, price: 70700, change: -1200, changeRate: -1.698 });
  assert.equal(down.changeText, "▼1,200 (1.70%)");
  assert.equal(down.up, false);
});

// ── ⑶⑷ 사유 ───────────────────────────────────────────────────────────────

test("브릿지가 밝힌 사유 둘을 한국어로 옮긴다", () => {
  assert.equal(quoteReasonText("not connected"), "브릿지 미연결");
  assert.equal(quoteReasonText("no data"), "브릿지에 아직 시세가 없음");
});

test("모르는 사유는 지어내지 않고 그대로 적는다 · 빈 값이면 머리말만 남는다", () => {
  assert.equal(quoteReasonText("timeout while reading"), "timeout while reading");
  for (const r of [null, undefined, "", "   ", 7]) assert.equal(quoteReasonText(r), "");
  const v = multiQuoteView({ loading: false, price: null, reason: null });
  assert.equal(v.note, QUOTE_UNKNOWN_NOTE);
  const w = multiQuoteView({ loading: false, price: null, reason: "no data" });
  assert.equal(w.note, `${QUOTE_UNKNOWN_NOTE} — 브릿지에 아직 시세가 없음`);
});

test("옮기는 사유 둘이 ★브릿지 소스에 실제로 있는 글자★ 다", () => {
  // 브릿지가 그 글자를 바꾸면 이 시험이 빨강이 되어 함께 고치라고 알려 준다.
  assert.ok(BRIDGE.includes('"not connected"'), "bridge: not connected");
  assert.ok(BRIDGE.includes('"no data"'), "bridge: no data");
  // ★실패도 HTTP 200 이라는 전제★ — `_j` 의 기본 status 가 200 이다.
  assert.match(BRIDGE, /def _j\(self, d, s=200\)/);
});

// ── ⑸ 배선 — 화면이 글자·색을 제가 짓지 않는다 ────────────────────────────

test("화면이 그 한 벌을 부른다", () => {
  assert.ok(SCREEN.includes('from "@/lib/multiOrderbookQuote"'), "import");
  assert.ok(SCREEN.includes("multiQuoteView({"), "call");
  assert.ok(SCREEN.includes("{quote.priceText}"), "price wired");
  assert.ok(SCREEN.includes("{quote.changeText}"), "change wired");
  assert.ok(SCREEN.includes("{quote.note}"), "note wired");
});

test("화면에 종전 손박음 글자·셈이 0건이다", () => {
  assert.ok(!SCREEN.includes("fmtPrice(data.price)"), "현재가를 수로 직접 적는 자리가 남았다");
  assert.ok(!SCREEN.includes("data.change >= 0"), "색·화살표를 화면이 직접 정하는 자리가 남았다");
  assert.ok(!SCREEN.includes("Math.abs(data.change)"), "변동을 화면이 직접 셈하는 자리가 남았다");
  assert.ok(!SCREEN.includes("data.changeRate).toFixed"), "등락률을 화면이 직접 셈하는 자리가 남았다");
});

test("씨앗값이 `0` 이 아니라 `null` 이고, `ok` 를 보고 갈라 담는다", () => {
  assert.ok(SCREEN.includes("price: null,"), "씨앗 price");
  assert.ok(SCREEN.includes("change: null,"), "씨앗 change");
  assert.ok(SCREEN.includes("changeRate: null,"), "씨앗 changeRate");
  assert.ok(SCREEN.includes("const gotQuote = quoteData?.ok === true;"), "ok 판정");
  // 종전의 ⟪실패도 담는⟫ 자리가 0건이다.
  assert.ok(!SCREEN.includes("quoteData?.price ?? prev.price"), "실패를 그대로 담는 자리가 남았다");
});

test("모르는 회에 ⟪상승 빨강⟫ 을 쓰지 않는다 — 중립색이다", () => {
  assert.ok(SCREEN.includes("quote.up === null ? SUB"), "중립색 배선");
  assert.ok(SCREEN.includes('quote.up === null\r\n                    ? "rgba(133,139,146,0.2)"')
    || SCREEN.includes('quote.up === null\n                    ? "rgba(133,139,146,0.2)"'), "구분선 중립 배경");
});

// ── ⑹ 컴플라이언스 ────────────────────────────────────────────────────────

test("이 한 벌의 글자에 금지표현이 0건이다", () => {
  const words = ["자동매매", "자동 매매", "보장", "수익", "추천", "자문", "일임", "안전", "원금"];
  const texts = [
    QUOTE_UNKNOWN_NOTE,
    quoteReasonText("not connected"),
    quoteReasonText("no data"),
    multiQuoteView({ loading: false, price: null, reason: "no data" }).note,
    multiQuoteView({ loading: false, price: 71900, change: 1200, changeRate: 1.7 }).changeText,
  ];
  for (const t of texts) for (const w of words) assert.ok(!t.includes(w), `${t} ⊃ ${w}`);
});
