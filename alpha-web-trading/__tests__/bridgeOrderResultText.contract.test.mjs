/**
 * bridgeOrderResultText.contract.test.mjs — 웹 「일반주문」 의 [매수]·[매도] 결과 한 줄이
 * ★접수를 「완료」 라고 단정하지 않고, ⟪모름⟫ 을 「연결 필요」 로 못박지 않는다★ 는 계약(§178).
 *
 * 실행: node --test "__tests__/bridgeOrderResultText.contract.test.mjs"
 *
 * ★이 테스트가 지키는 것★
 *  ⑴ 접수 — 「완료」 가 한 글자도 없고, ⟪어느 표에서 정정·취소하는가⟫ 를 적는다.
 *  ⑵ 모름 — `catch`(연결 끊김)·디바운스 합쳐짐 두 갈래가 ⟪실패라고 단정하지 않고⟫
 *     ★다시 누르기 전에 볼 표★ 를 가리킨다(실자금 이중주문을 막는 한 줄).
 *  ⑶ 실패 — 갈래별 한국어 사유. ★날 JSON·영문이 고객에게 0글자 샌다★.
 *  ⑷ 표 이름 대조 — 가리키는 표가 ⟪이 웹 앱이 실제로 그리는 탭 글자⟫ 와 같다
 *     (`Portfolio.tsx` 소스를 읽어 잠근다 — 탭 이름이 바뀌는 날 빨강이 된다).
 *  ⑸ PC 한 벌 대조 — 사유 사전이 PC(`manualOrderFailText.ts`)와 ⟪같은 말⟫ 이다
 *     (새 어휘를 지어내지 않았음을 소스로 센다).
 *  ⑹ 배선 — 화면이 이 한 벌을 쓰고, 손박음 결과 문장이 0건이다.
 *  ⑺ ★실자금 주문 경로 0줄★ — 한 벌에 `fetch`·주문 본문이 0건이고, 화면의 `/order/` 가
 *     정확히 2곳이며 요청 본문이 종전 그대로다.
 *  ⑻ 컴플라이언스 — 새 글자에 금지표현이 0건이다.
 */
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

import {
  bridgeOrderAccepted,
  bridgeOrderAcceptedText,
  bridgeOrderFailText,
  bridgeOrderNetworkText,
  BRIDGE_ORDER_KIND_LABEL,
  BRIDGE_ORDER_WHERE_TEXT,
  WEB_ORDER_TAB_LABEL,
} from "../src/lib/bridgeOrderResultText.ts";

const HERE = dirname(fileURLToPath(import.meta.url));
const read = (...p) => readFileSync(join(HERE, "..", ...p), "utf8");
const SET = read("src", "lib", "bridgeOrderResultText.ts");
const SCREEN = read("src", "components", "OrderPanel.tsx");
const PORTFOLIO = read("src", "components", "Portfolio.tsx");
const PC_FAIL = read("..", "alpha-desktop", "src", "lib", "manualOrderFailText.ts");
/** ★도는 줄만 센다★ — 주석(사정을 적은 머리말)에는 종전 코드의 글자가 그대로 인용돼 있다. */
const strip = (src) => src.replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "");
const SET_CODE = strip(SET);

const ACCEPTED = bridgeOrderAcceptedText({ kind: "buy", code: "005930", qty: 10, price: 70000 });

// ── ⑴ 접수 ──────────────────────────────────────────────────────────────────

test("접수를 「완료」 라고 단정하지 않는다", () => {
  for (const kind of ["buy", "sell"]) {
    const t = bridgeOrderAcceptedText({ kind, code: "005930", qty: 3, price: 1000 });
    assert.ok(!t.includes("완료"), `「완료」 가 남았다: ${t}`);
    assert.ok(!t.includes("체결됐"), `체결을 단정했다: ${t}`);
    assert.ok(t.startsWith(`${BRIDGE_ORDER_KIND_LABEL[kind]} 주문 전송됨`), t);
  }
});

test("접수 문구가 종목·수량·가격을 그대로 적고 ⟪어디서 정정·취소하는가⟫ 를 말한다", () => {
  assert.ok(ACCEPTED.includes("코드 005930"), ACCEPTED);
  assert.ok(ACCEPTED.includes("10주"), ACCEPTED);
  // 금액은 읽을 수 있게 세 자리로 끊는다(이 패널이 이미 쓰는 `toLocaleString("ko-KR")`).
  assert.ok(ACCEPTED.includes("70,000원"), ACCEPTED);
  assert.ok(ACCEPTED.includes(BRIDGE_ORDER_WHERE_TEXT), ACCEPTED);
  assert.ok(BRIDGE_ORDER_WHERE_TEXT.includes("정정·취소"), BRIDGE_ORDER_WHERE_TEXT);
});

test("⟪접수했다⟫ 는 판정은 HTTP 와 본문 둘 다 참일 때만이다", () => {
  assert.equal(bridgeOrderAccepted(true, { ok: true }), true);
  // 종전 화면은 `d.ok` 만 보고 HTTP 상태를 ★안 봤다★.
  assert.equal(bridgeOrderAccepted(false, { ok: true }), false);
  assert.equal(bridgeOrderAccepted(true, { ok: false }), false);
  assert.equal(bridgeOrderAccepted(true, null), false);
  // 모양을 믿지 않는다 — 참 같은 값(`"true"`·1)을 ⟪접수⟫ 로 읽지 않는다.
  assert.equal(bridgeOrderAccepted(true, { ok: "true" }), false);
  assert.equal(bridgeOrderAccepted(true, { ok: 1 }), false);
  assert.equal(bridgeOrderAccepted(true, {}), false);
});

// ── ⑵ 모름 ──────────────────────────────────────────────────────────────────

const UNKNOWN_CASES = [
  ["연결 끊김(catch)", bridgeOrderNetworkText("buy")],
  [
    "직전 주문과 합쳐짐",
    bridgeOrderFailText({ kind: "buy", httpStatus: 200, body: { ok: false, error: "debounce timeout" } }),
  ],
];

test("⟪모름⟫ 두 갈래가 「실패」 라고 단정하지 않는다", () => {
  for (const [name, t] of UNKNOWN_CASES) {
    assert.ok(t.includes("알 수 없습니다"), `${name}: ${t}`);
    assert.ok(!t.includes("실패 —"), `${name} 가 실패로 단정했다: ${t}`);
    // 종전 `catch` 의 글자 — ⟪안 나갔다⟫ 로 읽히는 말이 남아 있지 않다.
    assert.ok(!t.includes("브릿지 연결 필요"), `${name}: ${t}`);
  }
});

test("⟪모름⟫ 갈래는 ★다시 누르기 전에 볼 표★ 를 가리킨다(이중 주문을 막는 한 줄)", () => {
  for (const [name, t] of UNKNOWN_CASES) {
    assert.ok(t.includes("다시 누르기 전에"), `${name}: ${t}`);
    assert.ok(t.includes("이중 주문이 될 수 있습니다"), `${name}: ${t}`);
    assert.ok(t.includes(`「${WEB_ORDER_TAB_LABEL.pending}」 표`), `${name}: ${t}`);
    assert.ok(t.includes(`「${WEB_ORDER_TAB_LABEL.filled}」 표`), `${name}: ${t}`);
  }
});

test("연결 끊김 갈래는 ⟪브리지가 꺼져 있었을 수 있다⟫ 를 ★괄호로만★ 말한다(단정 0건)", () => {
  const t = bridgeOrderNetworkText("sell");
  assert.ok(t.includes("(브리지가 꺼져 있었을 수 있습니다)"), t);
  assert.ok(!t.includes("브리지가 꺼져 있습니다"), t);
  assert.ok(t.startsWith("매도 주문을 보내다"), t);
});

// ── ⑶ 실패 갈래 ─────────────────────────────────────────────────────────────

test("브리지가 요청을 거절한 회는 ⟪연결 문제가 아니다⟫ 를 적는다", () => {
  const bad = bridgeOrderFailText({ kind: "buy", httpStatus: 400, body: { detail: "code, qty 필수" } });
  assert.ok(bad.includes("주문 요청을 거절했습니다(HTTP 400)"), bad);
  assert.ok(bad.includes("연결 문제가 아닙니다"), bad);
  const oops = bridgeOrderFailText({ kind: "buy", httpStatus: 500, body: null });
  assert.ok(oops.includes("브리지 내부 오류(HTTP 500)"), oops);
});

test("브리지가 말해 준 사유는 ★한국어로★ 옮긴다 — 영문이 새지 않는다", () => {
  const t = bridgeOrderFailText({ kind: "sell", httpStatus: 200, body: { ok: false, error: "not connected" } });
  assert.ok(!t.includes("not connected"), t);
  assert.ok(t.includes("키움 OPEN API 에 로그인돼 있지 않습니다"), t);
  const mock = bridgeOrderFailText({
    kind: "buy",
    httpStatus: 200,
    body: { ok: false, error: "mock — no real order" },
  });
  assert.ok(mock.includes("mock 모드"), mock);
  assert.ok(mock.includes("실제 주문을 내지 않았습니다"), mock);
});

test("모르는 사유는 ⟪원문을 그대로⟫ 보여 주되 지어내지 않는다", () => {
  const t = bridgeOrderFailText({ kind: "buy", httpStatus: 200, body: { ok: false, error: "weird-thing" } });
  assert.equal(t, "매수 실패 — weird-thing");
});

test("키움이 거절한 코드는 ⟪뜻이 확실한 것만⟫ 풀어 적는다", () => {
  const known = bridgeOrderFailText({ kind: "buy", httpStatus: 200, body: { ok: false, result: -302 } });
  assert.ok(known.includes("키움이 주문을 거절했습니다: 타인 계좌로는 주문할 수 없습니다 (코드 -302)"), known);
  const unknown = bridgeOrderFailText({ kind: "buy", httpStatus: 200, body: { ok: false, result: -999 } });
  assert.ok(unknown.includes("(코드 -999)"), unknown);
  assert.ok(unknown.includes("연결 문제가 아닙니다"), unknown);
});

test("사유가 비어 있으면 ⟪사유를 주지 않았다⟫ 고 적고 볼 곳을 가리킨다", () => {
  const t = bridgeOrderFailText({ kind: "sell", httpStatus: 200, body: { ok: false } });
  assert.ok(t.includes("브리지가 사유를 주지 않았습니다"), t);
  assert.ok(t.includes(`「${WEB_ORDER_TAB_LABEL.pending}」 표`), t);
});

test("어느 갈래도 ⟪날 JSON⟫ 을 고객에게 내지 않는다", () => {
  const all = [
    ACCEPTED,
    bridgeOrderNetworkText("buy"),
    bridgeOrderFailText({ kind: "buy", httpStatus: 400, body: { ok: false, detail: "x" } }),
    bridgeOrderFailText({ kind: "buy", httpStatus: 200, body: { ok: false, error: "not connected" } }),
    bridgeOrderFailText({ kind: "buy", httpStatus: 200, body: { ok: false, result: -301 } }),
    bridgeOrderFailText({ kind: "buy", httpStatus: 200, body: { ok: false } }),
  ];
  for (const t of all) {
    assert.ok(!t.includes('{"'), `JSON 이 샜다: ${t}`);
    assert.ok(!t.includes('":'), `JSON 이 샜다: ${t}`);
  }
  // 한 벌에도 `JSON.stringify` 가 0건이다.
  assert.equal(SET_CODE.includes("JSON.stringify"), false);
});

// ── ⑷ 표 이름 대조 ──────────────────────────────────────────────────────────

test("가리키는 표가 ⟪이 앱이 실제로 그리는 탭 글자⟫ 와 같다", () => {
  assert.match(PORTFOLIO, new RegExp(`key:\\s*"executed",\\s*label:\\s*"${WEB_ORDER_TAB_LABEL.filled}"`));
  assert.match(PORTFOLIO, new RegExp(`key:\\s*"pending",\\s*label:\\s*"${WEB_ORDER_TAB_LABEL.pending}"`));
});

// ── ⑸ PC 한 벌 대조 ────────────────────────────────────────────────────────

test("사유 사전이 PC 한 벌과 ⟪같은 말⟫ 이다(새 어휘 0단어)", () => {
  // 같은 브리지 갈래를 PC 가 먼저 닫았다 — 그 글자를 옮겨 왔음을 소스로 센다.
  assert.ok(PC_FAIL.includes("'not connected'"), "PC 한 벌의 사유 열쇠가 바뀌었다");
  assert.ok(PC_FAIL.includes("debounce timeout"), "PC 한 벌의 디바운스 열쇠가 바뀌었다");
  assert.ok(PC_FAIL.includes("이중 주문이 될 수 있습니다"), "PC 한 벌의 이중주문 문장이 바뀌었다");
  assert.ok(PC_FAIL.includes("실패인지 접수인지 알 수 없습니다"), "PC 한 벌의 ⟪모름⟫ 문장이 바뀌었다");
  for (const ret of [-300, -301, -302, -307, -308, -340, -500]) {
    assert.ok(PC_FAIL.includes(`[${ret}]:`), `PC 한 벌에 ${ret} 이 없다`);
    assert.ok(SET.includes(`[${ret}]:`), `이 한 벌에 ${ret} 이 없다`);
  }
});

// ── ⑹ 배선 ──────────────────────────────────────────────────────────────────

test("화면이 이 한 벌을 쓰고, 손박음 결과 문장이 0건이다", () => {
  assert.ok(SCREEN.includes('from "@/lib/bridgeOrderResultText"'), "화면이 한 벌을 안 쓴다");
  for (const fn of [
    "bridgeOrderAccepted(",
    "bridgeOrderAcceptedText(",
    "bridgeOrderFailText(",
    "bridgeOrderNetworkText(",
  ]) {
    assert.ok(SCREEN.includes(fn), `화면이 ${fn} 을 안 부른다`);
  }
  // 종전 손박음 글자가 한 곳도 남지 않았다.
  for (const gone of ["주문 완료!", "매수 실패: ", "매도 실패: ", "브릿지 연결 필요"]) {
    assert.ok(!SCREEN.includes(gone), `종전 글자가 남았다: ${gone}`);
  }
  // 두 단추가 ★같은 한 벌★ 을 지난다(갈라지면 화면이 두 말을 한다).
  assert.equal((SCREEN.match(/orderResultLine\(/g) || []).length, 3); // 선언 1 + 호출 2
  assert.equal((SCREEN.match(/bridgeOrderNetworkText\("/g) || []).length, 2);
});

// ── ⑺ 실자금 주문 경로 0줄 ─────────────────────────────────────────────────

test("한 벌에 `fetch`·주문 본문·주소가 0건이다", () => {
  for (const word of ["fetch(", "BRIDGE_URL", "order_type", "_LIVE_ORDER_ENABLED", "/order/"]) {
    assert.ok(!SET_CODE.includes(word), `한 벌에 ${word} 가 있다`);
  }
});

test("화면의 주문 요청이 ★종전 그대로★ 다", () => {
  // `/order/` 는 정확히 둘(매수·매도)이고 그 본문·주소가 한 글자도 안 바뀌었다.
  assert.equal((SCREEN.match(/\/order\//g) || []).length, 2);
  assert.ok(SCREEN.includes("`${BRIDGE_URL}/order/buy`"), "매수 주소가 바뀌었다");
  assert.ok(SCREEN.includes("`${BRIDGE_URL}/order/sell`"), "매도 주소가 바뀌었다");
  assert.equal((SCREEN.match(/JSON\.stringify\(\{code, qty: q, price: p\}\)/g) || []).length, 2);
  assert.equal(SCREEN.includes("_LIVE_ORDER_ENABLED"), false);
});

// ── ⑻ 컴플라이언스 ─────────────────────────────────────────────────────────

test("새 글자에 금지표현이 0건이다", () => {
  const BANNED = ["자동매매", "수익보장", "원금보장", "일임", "투자자문", "추천", "안전", "확실한 수익"];
  const texts = [
    ACCEPTED,
    bridgeOrderAcceptedText({ kind: "sell", code: "000660", qty: 1, price: 1 }),
    bridgeOrderNetworkText("buy"),
    bridgeOrderNetworkText("sell"),
    bridgeOrderFailText({ kind: "buy", httpStatus: 400, body: {} }),
    bridgeOrderFailText({ kind: "buy", httpStatus: 500, body: null }),
    bridgeOrderFailText({ kind: "buy", httpStatus: 200, body: { ok: false, error: "not connected" } }),
    bridgeOrderFailText({ kind: "buy", httpStatus: 200, body: { ok: false, error: "debounce timeout" } }),
    bridgeOrderFailText({ kind: "buy", httpStatus: 200, body: { ok: false, result: -301 } }),
    bridgeOrderFailText({ kind: "buy", httpStatus: 200, body: { ok: false } }),
  ];
  for (const t of texts) {
    for (const w of BANNED) assert.ok(!t.includes(w), `금지표현 「${w}」: ${t}`);
  }
});
