/**
 * futuresPositionCloseGate.contract.test.mjs — 웹 선물 화면의 ★포지션 청산 자리★ 가
 * ⟪안 나간 청산⟫ 을 ⟪청산됐다⟫ 로 보이게 하지 않는다는 계약.
 *
 * 실행: node --test "__tests__/futuresPositionCloseGate.contract.test.mjs"
 *
 * ★이 테스트가 지키는 것★
 *  ⑴ 청산 문은 ⟪주문 문⟫ 과 언제나 같이 열리고 같이 닫힌다(한쪽만 열리는 회 0개).
 *  ⑵ 닫는 회의 사유에 ★「포지션은 거래소에 그대로 남아 있습니다」★ 가 반드시 있다.
 *  ⑶ 배선 — 버튼이 닫힌 회에 `disabled` 고, 목록에서 줄을 빼는 일이
 *     ★서버가 ok 로 답한 회에만★ 일어난다.
 *  ⑷ 청산을 ⟪여는⟫ 회차가 아니다 — 한 벌에 `fetch`·토큰·거래소 키가 0건이다.
 */
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

import {
  futuresOrderGate,
  positionCloseGate,
  ORDER_GATE_DEFAULT,
  ORDER_GATE_OPEN,
  ORDER_UNAVAILABLE_NOTE,
  POSITION_CLOSE_NO_LOGIN_NOTE,
  POSITION_CLOSE_UNAVAILABLE_NOTE,
  WEB_FUTURES_ORDER_SENDS_LOGIN,
} from "../src/lib/futuresOrderGate.ts";

const HERE = dirname(fileURLToPath(import.meta.url));
const read = (...p) => readFileSync(join(HERE, "..", ...p), "utf8");
const SCREEN = read("src", "components", "FuturesTrading.tsx");
const GATE = read("src", "lib", "futuresOrderGate.ts");
const PY = read("..", "alpha-backend", "app", "api", "routes", "futures.py");

const KEYLESS_BODY = {
  exchange: "bybit",
  balance: null,
  source: "none",
  available: false,
  reason: "이 거래소에 연결된 API 키가 없어 선물 계좌를 조회할 수 없습니다.",
};
const STILL_OPEN = "포지션은 거래소에 그대로 남아 있습니다";

// ── ⑴ 두 문이 어긋나지 않는다 ────────────────────────────────────────────────

test("지금은 어느 회에도 청산 자리가 열리지 않는다", () => {
  assert.equal(WEB_FUTURES_ORDER_SENDS_LOGIN, false);
  assert.equal(positionCloseGate(ORDER_GATE_DEFAULT).open, false);
  assert.equal(positionCloseGate(futuresOrderGate(null, KEYLESS_BODY)).open, false);
  assert.equal(positionCloseGate(futuresOrderGate("로그인이 필요합니다.", null)).open, false);
  assert.equal(positionCloseGate(futuresOrderGate(null, null)).open, false);
});

test("주문 문이 열리는 날에는 청산 문도 같이 열린다(사유는 0글자)", () => {
  const g = positionCloseGate(ORDER_GATE_OPEN);
  assert.equal(g.open, true);
  assert.equal(g.note, "");
});

// ── ⑵ 닫는 회의 글자 ────────────────────────────────────────────────────────

test("서버가 ⟪키가 없다⟫ 고 답한 회에는 그 사유를 적되 ⟪포지션이 남아 있다⟫ 를 덧붙인다", () => {
  const g = positionCloseGate(futuresOrderGate(null, KEYLESS_BODY));
  assert.equal(g.note, POSITION_CLOSE_UNAVAILABLE_NOTE);
  assert.ok(g.note.startsWith(ORDER_UNAVAILABLE_NOTE));
  assert.ok(g.note.includes(STILL_OPEN));
});

test("그 밖의 회에는 ⟪로그인 정보가 안 실린다⟫ 를 적는다", () => {
  assert.equal(positionCloseGate(ORDER_GATE_DEFAULT).note, POSITION_CLOSE_NO_LOGIN_NOTE);
  assert.ok(POSITION_CLOSE_NO_LOGIN_NOTE.includes(STILL_OPEN));
});

test("닫는 두 사유 모두 ⟪포지션이 남아 있다⟫ 를 빠뜨리지 않는다", () => {
  for (const note of [POSITION_CLOSE_NO_LOGIN_NOTE, POSITION_CLOSE_UNAVAILABLE_NOTE]) {
    assert.ok(note.includes(STILL_OPEN), note);
  }
});

test("고객 글자에 영문 사유가 섞이지 않는다", () => {
  for (const note of [POSITION_CLOSE_NO_LOGIN_NOTE, POSITION_CLOSE_UNAVAILABLE_NOTE]) {
    assert.ok(!/Not authenticated|Unauthorized|HTTP \d/i.test(note), note);
  }
});

// ── ⑶ 배선 ──────────────────────────────────────────────────────────────────

test("화면이 청산 문을 ⟪주문 문⟫ 에서 끌어낸다", () => {
  assert.match(SCREEN, /const closeGate = positionCloseGate\(orderGate\);/);
});

test("닫힌 회에 청산 버튼이 disabled 고 사유를 ⟪누르기 전에⟫ 적는다", () => {
  assert.match(SCREEN, /disabled=\{!closeGate\.open\}/);
  assert.match(SCREEN, /\{!closeGate\.open && \([\s\S]{0,400}\{closeGate\.note\}/);
});

test("★서버가 ok 로 답한 회에만★ 포지션 줄을 목록에서 뺀다", () => {
  // 종전에는 응답을 0번 읽고 무조건 뺐다.
  assert.match(SCREEN, /closed = res\.ok;/);
  assert.match(SCREEN, /if \(!closed\) return;/);
  // `filter` 로 줄을 빼는 자리는 그 `return` 뒤에만 있다.
  const idxGuard = SCREEN.indexOf("if (!closed) return;");
  const idxFilter = SCREEN.indexOf("prev.value.filter((_, idx) => idx !== i)");
  assert.ok(idxGuard > 0 && idxFilter > idxGuard);
});

test("청산 라우트가 로그인을 요구한다 — 그래서 맨몸 호출은 한 건도 못 나간다", () => {
  assert.match(
    PY,
    /@router\.delete\("\/position\/\{symbol:path\}"\)\s*\nasync def close_position\([\s\S]{0,400}?current_user: User = Depends\(get_current_user\)/,
  );
  // 화면의 청산 호출에는 여전히 토큰이 0건이다(이 회차는 ⟪열지⟫ 않았다).
  const call = SCREEN.slice(
    SCREEN.indexOf("/api/futures/position/"),
    SCREEN.indexOf("/api/futures/position/") + 220,
  );
  assert.ok(!/Authorization|authFetch/.test(call), call);
});

// ── ⑷ 여는 회차가 아니다 ────────────────────────────────────────────────────

test("한 벌에 호출·토큰·거래소 키가 0건이다", () => {
  // ★주석은 걷어내고 ⟪코드⟫ 만 센다★ 머리말은 「`Authorization` 머리가 0개다」 라는
  //   ⟪사실을 적은 글⟫ 이지 그 머리를 싣는 코드가 아니다.
  const code = GATE.replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "");
  assert.ok(!/\bfetch\(/.test(code), code);
  assert.ok(!/Authorization|apiKey|api_key|secret/i.test(code), code);
});
