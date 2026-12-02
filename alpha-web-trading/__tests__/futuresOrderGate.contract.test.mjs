/**
 * futuresOrderGate.contract.test.mjs — 웹 선물 매매화면의 ★주문 자리★ 가
 * ⟪할 수 없는 일⟫ 을 할 수 있는 것처럼 세워 두지 않는다는 계약.
 *
 * 실행: node --test "__tests__/futuresOrderGate.contract.test.mjs"
 *
 * ★이 테스트가 지키는 것★
 *  ⑴ ★지금은 ⟪어느 회에도 열리지 않는다⟫★ 주문 `fetch` 가 토큰을 0건 싣고 그
 *     라우트가 `Depends(get_current_user)` 라 ⟪한 건도 나갈 수 없다⟫ —
 *     ⟪서버가 키 없음이라고 말한 회⟫ 에는 그 거래소별 사유를, 그 밖의 회
 *     (로그인 끊김·HTTP 실패·첫 응답 전)에는 ⟪로그인 정보가 안 실린다⟫ 를 적는다.
 *     (2026-10-16 — 종전에는 넷을 ⟪모르는 회⟫ 라며 열어 두어 영문
 *      「❌ Not authenticated」 가 고객 화면에 그대로 떴다.)
 *  ⑵ 닫는 회의 글자가 백엔드 `ORDER_UNAVAILABLE_REASON` 과 ★글자까지 같다★
 *     (화면과 라우트가 다른 말을 하면 그 자체가 거짓말이 된다).
 *  ⑶ 백엔드 ⟪쓰기⟫ 네 라우트가 전부 `reject_mock_write` 를 지난다 —
 *     「✅ 롱 주문 완료 (mock-order-001)」 로 가는 길이 0개다.
 *  ⑷ 배선 — 화면이 거래소를 바꾼 회에 앞 거래소의 판단을 물려 쓰지 않고,
 *     닫힌 회에 버튼을 `disabled` 로 두고 사유를 ⟪누르기 전에⟫ 적는다.
 *  ⑸ ★주문을 ⟪여는⟫ 회차가 아니다★ — 화면·새 모듈에 거래소 키가 0건이고,
 *     주문 `fetch` 는 종전 그대로다(실자금은 ⟪소유자 판단⟫ 이다).
 */
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

import {
  futuresOrderGate,
  FUTURES_ORDER_NO_LOGIN_NOTE,
  ORDER_GATE_DEFAULT,
  ORDER_GATE_NO_LOGIN,
  ORDER_GATE_OPEN,
  ORDER_UNAVAILABLE_NOTE,
  WEB_FUTURES_ORDER_SENDS_LOGIN,
} from "../src/lib/futuresOrderGate.ts";
import { accountHttpNote } from "../src/lib/futuresAccount.ts";

const HERE = dirname(fileURLToPath(import.meta.url));
const read = (...p) => readFileSync(join(HERE, "..", ...p), "utf8");
const SCREEN = read("src", "components", "FuturesTrading.tsx");
const GATE = read("src", "lib", "futuresOrderGate.ts");
const PY = read("..", "alpha-backend", "app", "api", "routes", "futures.py");

/** 서버가 ⟪키가 없다⟫ 고 답한 회의 본문(실제 응답 모양 — `9768c48a8` 규약). */
const KEYLESS_BODY = {
  exchange: "bybit",
  balance: null,
  source: "none",
  available: false,
  reason: "이 거래소에 연결된 API 키가 없어 선물 계좌를 조회할 수 없습니다.",
};

// ── ⑴ ⟪서버가 말한 회⟫ 에만 닫는다 ─────────────────────────────────────────

test("서버가 ⟪이 거래소에 키가 없다⟫ 고 답한 회에는 주문 자리를 닫는다", () => {
  const gate = futuresOrderGate(null, KEYLESS_BODY);
  assert.equal(gate.open, false);
  assert.equal(gate.note, ORDER_UNAVAILABLE_NOTE);
});

test("`available:false` 없이 `source:\"none\"` 만 와도 닫는다", () => {
  assert.equal(futuresOrderGate(null, { source: "none" }).open, false);
});

test("★잔고가 온 회에도 닫는다 — 요청에 로그인 정보가 실리지 않는다★", () => {
  const ok = { exchange: "bybit", balance: { total: 120.5 }, source: "exchange", available: true };
  assert.deepEqual(futuresOrderGate(null, ok), ORDER_GATE_NO_LOGIN);
});

test("★로그인이 끊긴 회(401·403)에 ⟪영문⟫ 대신 ⟪한국어 사유⟫ 를 누르기 전에 적는다★", () => {
  for (const status of [401, 403]) {
    const note = accountHttpNote(status);
    assert.notEqual(note, null);
    const gate = futuresOrderGate(note, null);
    assert.equal(gate.open, false);
    assert.equal(gate.note, FUTURES_ORDER_NO_LOGIN_NOTE);
  }
});

test("그 밖의 HTTP 실패(500·503)에도 ⟪접수되지 않는다⟫ 를 적는다", () => {
  for (const status of [500, 502, 503]) {
    assert.deepEqual(futuresOrderGate(accountHttpNote(status), null), ORDER_GATE_NO_LOGIN);
  }
});

test("응답을 읽지 못한 회(`null`·배열·문자)도 닫는다 — ⟪거래소별 사유⟫ 는 지어내지 않는다", () => {
  for (const body of [null, undefined, [], [{ available: false }], "available:false", 0]) {
    const gate = futuresOrderGate(null, body);
    assert.deepEqual(gate, ORDER_GATE_NO_LOGIN);
    assert.ok(!gate.note.includes("API 키"), "답을 못 읽은 회에 거래소별 사유를 적었다");
  }
});

test("★사유는 ⟪더 구체적인 쪽⟫ 이 이긴다 — 서버가 말한 회에는 거래소별 사유다★", () => {
  assert.equal(futuresOrderGate(null, KEYLESS_BODY).note, ORDER_UNAVAILABLE_NOTE);
  assert.notEqual(ORDER_UNAVAILABLE_NOTE, FUTURES_ORDER_NO_LOGIN_NOTE);
});

test("★로그인 정보가 실리게 되는 날에는 그 회를 다시 ⟪열어 준다⟫(셋째 인자)★", () => {
  const ok = { exchange: "bybit", balance: { total: 120.5 }, source: "exchange", available: true };
  assert.deepEqual(futuresOrderGate(null, ok, true), ORDER_GATE_OPEN);
  assert.equal(futuresOrderGate(null, ok, true).note, "");
  // 그래도 ⟪서버가 키 없음이라고 말한 회⟫ 는 여전히 닫힌다.
  assert.equal(futuresOrderGate(null, KEYLESS_BODY, true).open, false);
});

test("★화면이 쓰는 ⟪첫 값⟫ 은 상수에서 끌어내 두 자리가 어긋나지 않는다★", () => {
  assert.equal(WEB_FUTURES_ORDER_SENDS_LOGIN, false);
  assert.deepEqual(ORDER_GATE_DEFAULT, ORDER_GATE_NO_LOGIN);
  assert.ok(!GATE.includes("export const ORDER_GATE_DEFAULT: FuturesOrderGate = {"),
    "첫 값을 손으로 적으면 `WEB_FUTURES_ORDER_SENDS_LOGIN` 과 어긋나는 회가 생긴다");
});

test("★닫는 두 사유에 ⟪주문이 나가지 않았다⟫ 가 적혀 있고 영문이 0건이다★", () => {
  for (const note of [ORDER_UNAVAILABLE_NOTE, FUTURES_ORDER_NO_LOGIN_NOTE]) {
    assert.ok(note.length > 10);
    assert.ok(!/authenticated|mock|error|HTTP/i.test(note),
      `고객 글자에 영문 기술용어가 있다: ${note}`);
  }
  // ⟪로그인 정보⟫ 쪽 사유는 영문이 ★한 글자도★ 없다(거래소별 사유의 「API 키」 와 다르다).
  assert.ok(!/[A-Za-z]/.test(FUTURES_ORDER_NO_LOGIN_NOTE));
  assert.ok(FUTURES_ORDER_NO_LOGIN_NOTE.includes("한 건도 나가지 않았습니다"));
  assert.ok(FUTURES_ORDER_NO_LOGIN_NOTE.includes("접수하지 못합니다"));
});

// ── ⑵ 화면과 라우트가 ★같은 글자★ 를 쓴다 ───────────────────────────────────

/** 백엔드의 `… = (\n  "a"\n  "b"\n)` 형태 상수를 한 글자로 잇는다. */
function pyConst(name) {
  // ★정규식 대신 자리로 찾는다★ 백엔드 파일은 CRLF 다.
  const at = PY.indexOf(name + " = (");
  assert.ok(at > 0, `백엔드에서 \`${name}\` 을 못 찾았다`);
  const end = PY.indexOf("\n)", at);
  assert.ok(end > at, `\`${name}\` 의 닫는 괄호를 못 찾았다`);
  return [...PY.slice(at, end).matchAll(/"([^"]*)"/g)].map(m => m[1]).join("");
}

test("★사유를 ⟪누른 버튼의 말⟫ 로 갈라 적는다 — 넷이 서로 다른 글자다★", () => {
  // 데스크톱은 ⟪레버리지⟫ 버튼에서 같은 라우트를 부른다(`setFuturesLeverage`) —
  // 거기에 「선물 주문을 낼 수 없습니다」 가 뜨면 ⟪누른 것과 다른 말⟫ 이 된다.
  const four = ["ORDER", "LEVERAGE", "CLOSE", "CANCEL"]
    .map(n => pyConst(n + "_UNAVAILABLE_REASON"));
  assert.equal(new Set(four).size, 4, "두 자리가 같은 글자를 쓴다");
  for (const r of four) {
    assert.ok(r.includes("API 키가 없어"), `사유에 ⟪왜⟫ 가 없다: ${r}`);
    assert.ok(!/mock|authenticated/i.test(r), `고객 글자에 영문 기술용어가 있다: ${r}`);
  }
  assert.ok(pyConst("LEVERAGE_UNAVAILABLE_REASON").includes("레버리지"));
  assert.ok(pyConst("CLOSE_UNAVAILABLE_REASON").includes("청산"));
  assert.ok(pyConst("CANCEL_UNAVAILABLE_REASON").includes("취소"));
});

test("★닫는 회의 글자가 백엔드 `ORDER_UNAVAILABLE_REASON` 과 글자까지 같다★", () => {
  assert.equal(pyConst("ORDER_UNAVAILABLE_REASON"), ORDER_UNAVAILABLE_NOTE);
});

test("고객이 읽는 글자에 영문 기술용어가 없다", () => {
  assert.ok(!/mock/i.test(ORDER_UNAVAILABLE_NOTE));
  assert.ok(!/authenticated/i.test(ORDER_UNAVAILABLE_NOTE));
  assert.ok(ORDER_UNAVAILABLE_NOTE.includes("아직 제공하지 않습니다"));
});

// ── ⑶ 백엔드 ⟪쓰기⟫ 넷이 전부 그 문을 지난다 ───────────────────────────────

test("★흉내 성공을 내보내던 네 ⟪쓰기⟫ 가 전부 `reject_mock_write` 를 지난다★", () => {
  assert.ok(/def reject_mock_write\(/.test(PY));
  assert.ok(/raise HTTPException\(status_code=503, detail=reason\)/.test(PY));
  const calls = [...PY.matchAll(/reject_mock_write\(result[,)]/g)];
  assert.equal(calls.length, 4, `쓰기 네 자리 중 ${calls.length} 곳만 지난다`);
});

test("네 ⟪쓰기⟫ 가 ⟪어댑터 응답⟫ 을 그대로 성공으로 돌려주지 않는다", () => {
  // 각 라우트의 `return` 보다 **앞**에 잣대가 있어야 한다.
  for (const [fn, ret] of [
    ["create_futures_order", '{"exchange": req.exchange, "order": result}'],
    ["set_leverage", '"result": result}'],
    ["close_position", '{"exchange": exchange, "symbol": symbol, "result": result}'],
    ["cancel_futures_order", '{"exchange": req.exchange, "canceled": result}'],
  ]) {
    const from = PY.indexOf(`async def ${fn}(`);
    assert.ok(from > 0, `${fn} 를 못 찾았다`);
    const retAt = PY.indexOf(ret, from);
    const gateAt = PY.slice(from).search(/reject_mock_write\(result[,)]/) + from;
    assert.ok(gateAt > from && gateAt < retAt, `${fn} 가 잣대를 지나지 않고 돌려준다`);
  }
});

test("`mock` 이 참인 응답만 막는다 — 진짜 거래소 응답은 통과한다(백엔드 잣대)", () => {
  assert.ok(/result\.get\("mock"\) is True/.test(PY),
    "★`is True` 로 봐야 한다★ `mock: False` 를 흉내로 읽으면 실주문을 막는다");
});

// ── ⑷ 배선 ──────────────────────────────────────────────────────────────────

test("화면이 잔고 응답 ⟪한 벌⟫ 로 게이트를 세운다", () => {
  assert.ok(SCREEN.includes('from "@/lib/futuresOrderGate"'));
  assert.ok(SCREEN.includes("setOrderGate(futuresOrderGate(balHttp, balBody))"));
  // 응답 본문을 두 번 읽지 않는다(`.json()` 은 한 번만 쓸 수 있다).
  assert.equal([...SCREEN.matchAll(/balRes\.json\(\)/g)].length, 1);
});

test("★거래소를 바꾼 회에 앞 거래소의 판단을 물려 쓰지 않는다★", () => {
  assert.ok(SCREEN.includes("setOrderGate(ORDER_GATE_DEFAULT);"));
});

test("★첫 응답 전에도 자리가 열려 있지 않다 — 화면에 `ORDER_GATE_OPEN` 이 0건이다★", () => {
  assert.ok(SCREEN.includes("useState<FuturesOrderGate>(ORDER_GATE_DEFAULT)"));
  assert.ok(!SCREEN.includes("ORDER_GATE_OPEN"),
    "화면이 ⟪열린 값⟫ 을 직접 쓰면 첫 5초 창에서 영문 거절이 다시 샌다");
});

test("닫힌 회에 버튼이 `disabled` 이고 사유가 ⟪누르기 전에⟫ 선다", () => {
  assert.ok(SCREEN.includes("disabled={!orderGate.open}"));
  assert.ok(SCREEN.includes("{orderGate.note}"));
  assert.ok(SCREEN.includes("cursor-not-allowed"));
});

test("눌러도 헛걸음을 보내지 않는다 — 닫힌 회에는 `fetch` 전에 돌아선다", () => {
  const h = SCREEN.slice(SCREEN.indexOf("const handleOrder"), SCREEN.indexOf("const toggleFav"));
  const guardAt = h.indexOf("if (!orderGate.open)");
  const fetchAt = h.indexOf("/api/futures/order");
  assert.ok(guardAt > 0 && guardAt < fetchAt, "게이트 검사가 주문 호출보다 앞에 없다");
  assert.ok(h.includes("orderGate]"), "`useCallback` 의 의존 목록에 게이트가 없다");
});

// ── ⑸ 주문을 ⟪여는⟫ 회차가 아니다 ──────────────────────────────────────────

test("★새 모듈에 `fetch`·토큰·거래소 키가 0건이다★", () => {
  for (const banned of ["fetch(", "authFetch", "apiKey", "api_key", "secret"]) {
    assert.ok(!GATE.includes(banned), `새 모듈에 ${banned} 가 들어왔다`);
  }
});

test("주문 호출은 종전 그대로다 — 토큰을 싣지 않는다(⟪소유자 판단⟫)", () => {
  const h = SCREEN.slice(SCREEN.indexOf("const handleOrder"), SCREEN.indexOf("const toggleFav"));
  assert.ok(h.includes("${API_BASE}/api/futures/order"));
  assert.ok(!h.includes("authFetch"));
  assert.ok(!h.includes("Authorization"));
  // ★`WEB_FUTURES_ORDER_SENDS_LOGIN` 이 ⟪지금의 사실⟫ 과 같아야 한다★
  assert.equal(WEB_FUTURES_ORDER_SENDS_LOGIN, h.includes("authFetch"));
});

test("★그 라우트가 로그인을 ⟪요구한다⟫ — 토큰 없는 요청은 전부 거절이다(백엔드 소스)★", () => {
  const from = PY.indexOf("async def create_futures_order(");
  assert.ok(from > 0);
  const head = PY.slice(from, PY.indexOf(")", PY.indexOf("-> ", from)) + 1);
  assert.ok(head.includes("Depends(get_current_user)"),
    "라우트가 로그인을 안 요구하면 이 조각의 사유 문장이 거짓이 된다");
  assert.ok(PY.includes("from app.api.deps import get_current_user"));
});

test("★같은 화면의 ⟪읽기⟫ 는 토큰을 싣는다 — 주문만 빠뜨린 자리다(근거)★", () => {
  assert.ok(SCREEN.includes("authFetch(`/api/futures/positions"));
  assert.ok(SCREEN.includes("authFetch(`/api/futures/balance"));
});

test("흉내 주문번호가 ★화면 소스에 0건★ 이다", () => {
  // 고객 화면에 그려지는 파일이다. (새 모듈의 머리글은 ⟪무엇을 닫았는지⟫ 를
  //  적어야 하므로 그 글자를 금지하지 않는다 — 그린 적이 없는 글자다.)
  assert.ok(!SCREEN.includes("mock-order-001"));
});
