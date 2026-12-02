/**
 * pendingCancelAction.contract.test.mjs — 「미체결」 탭의 [취소] 가
 * ★하지 않는 일을 할 수 있는 것처럼 서 있지 않다★ 는 계약(§178).
 *
 * 실행: node --test "__tests__/pendingCancelAction.contract.test.mjs"
 *
 * ★무엇을 지키는가★
 *  ⑴ 판정 — 보내는 자리가 없으면 ★꺼지고 사유를 쥔다★ · 있으면 종전 모양 그대로다.
 *  ⑵ 배선 — 화면이 그 한 벌을 부르고, 글자·색을 제가 짓지 않는다.
 *  ⑶ ⟪죽은 단추⟫ 0개 — 미체결 줄에 `onClick` 없는 ⟪눌릴 모양의⟫ 단추가 0건이다.
 *  ⑷ 사유의 근거 — 취소 길이 ⟪브릿지에는 있고 이 앱이 안 쓴다⟫ 가 참이다.
 *  ⑸ 실자금 — 이 한 벌에 `fetch`·주문번호·수량이 0건이고, 화면도 취소를 보내지 않는다.
 *  ⑹ 컴플라이언스 — 이 글자들에 금지표현이 0건이다.
 */
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

import {
  PENDING_CANCEL_LABEL,
  PENDING_CANCEL_UNAVAILABLE_NOTE,
  PENDING_CANCEL_LIVE_CLASS,
  PENDING_CANCEL_DEAD_CLASS,
  pendingCancelAction,
} from "../src/lib/pendingCancelAction.ts";

const HERE = dirname(fileURLToPath(import.meta.url));
const read = (...p) => readFileSync(join(HERE, "..", ...p), "utf8");
const NL = String.fromCharCode(10);
const SCREEN = read("src", "components", "Portfolio.tsx");
const LIB = read("src", "lib", "pendingCancelAction.ts");
const BRIDGE_API = read("src", "lib", "bridgeApi.ts");
const BRIDGE = read("..", "broker_bridge", "bridge_server.py");

// ── ⑴ 판정 ───────────────────────────────────────────────────────────────

test("보내는 자리가 없으면 단추가 꺼지고 사유를 쥔다", () => {
  const a = pendingCancelAction(false);
  assert.equal(a.enabled, false);
  assert.equal(a.note, PENDING_CANCEL_UNAVAILABLE_NOTE);
  assert.equal(a.className, PENDING_CANCEL_DEAD_CLASS);
  assert.equal(a.label, PENDING_CANCEL_LABEL);
});

test("보내는 자리가 생기면 종전 모양 그대로 돌아오고 사유는 빈 글자다", () => {
  const a = pendingCancelAction(true);
  assert.equal(a.enabled, true);
  assert.equal(a.note, "");
  assert.equal(a.className, PENDING_CANCEL_LIVE_CLASS);
  assert.equal(a.label, PENDING_CANCEL_LABEL);
});

test("글자는 종전과 한 글자도 같다", () => {
  assert.equal(PENDING_CANCEL_LABEL, "취소");
});

test("사유는 ⟪어디서 하면 되는지⟫ 까지 적는다", () => {
  assert.match(PENDING_CANCEL_UNAVAILABLE_NOTE, /미체결/);
  assert.match(PENDING_CANCEL_UNAVAILABLE_NOTE, /영웅문/);
});

test("꺼진 모양에 ⟪상승 빨강⟫ 이 0건이다", () => {
  // 종전 결함: 아무 것도 안 하는 단추가 `#FF231F` + hover:underline 로 ⟪눌릴 모양⟫ 이었다.
  assert.equal(PENDING_CANCEL_DEAD_CLASS.includes("#FF231F"), false);
  assert.equal(PENDING_CANCEL_DEAD_CLASS.includes("hover:underline"), false);
  assert.match(PENDING_CANCEL_DEAD_CLASS, /cursor-not-allowed/);
});

test("새 색을 짓지 않았다 — 두 클래스의 색이 화면에 이미 있는 것이다", () => {
  for (const hex of ["#FF231F", "#555577"]) {
    assert.ok(SCREEN.includes(hex), `화면에 ${hex} 가 0건이다`);
  }
  assert.match(PENDING_CANCEL_LIVE_CLASS, /#FF231F/);
  assert.match(PENDING_CANCEL_DEAD_CLASS, /#555577/);
});

// ── ⑵ 배선 — 화면이 한 벌을 부른다 ──────────────────────────────────────

test("화면이 그 한 벌을 import 해서 부른다", () => {
  assert.match(SCREEN, /from "@\/lib\/pendingCancelAction"/);
  assert.match(SCREEN, /pendingCancelAction\(PENDING_CANCEL_WIRED\)/);
});

test("지금은 꺼짐이다 — 보내는 자리가 0건이므로 거짓을 넘긴다", () => {
  assert.match(SCREEN, /const PENDING_CANCEL_WIRED = false;/);
});

test("단추의 글자·색·잠금이 전부 그 한 벌에서 온다", () => {
  const btn = SCREEN.match(/<button\r?\n\s+type="button"[\s\S]{0,420}?<\/button>/);
  assert.ok(btn, "미체결 줄의 단추를 찾지 못했다");
  const s = btn[0];
  assert.match(s, /disabled=\{!cancel\.enabled\}/);
  assert.match(s, /title=\{cancel\.note \|\| undefined\}/);
  assert.match(s, /\$\{cancel\.className\}/);
  assert.match(s, /\{cancel\.label\}<\/button>/);
  // 화면이 글자를 제가 짓지 않는다 — 단추 안에 날글자 「취소」 가 0건이다.
  assert.equal(s.includes(">취소<"), false);
});

test("사유를 보조기기도 읽는다", () => {
  assert.match(SCREEN, /aria-label=\{cancel\.note \?/);
});

// ── ⑶ ⟪죽은 단추⟫ 0개 ──────────────────────────────────────────────────

test("미체결 탭에 ⟪onClick 없는 빨간 취소 단추⟫ 가 0건이다", () => {
  // 종전 원문 그대로가 남아 있으면 빨강이다.
  assert.equal(
    SCREEN.includes('<button className="ml-1 text-[#FF231F] text-[9px] hover:underline">취소</button>'),
    false,
  );
});

test("미체결 줄의 단추는 꺼져 있지 않으면 눌릴 수 없다(type 이 submit 으로 새지 않는다)", () => {
  assert.match(SCREEN, /type="button"/);
});

// ── ⑷ 사유의 근거 — 길은 있고 이 앱이 안 쓴다 ───────────────────────────

test("브릿지에 `POST /order/cancel` 이 실재한다", () => {
  assert.match(BRIDGE, /\/order\/cancel/);
});

test("앱에도 `orderCancel()` 이 이미 있다", () => {
  assert.match(BRIDGE_API, /export async function orderCancel\(/);
  assert.match(BRIDGE_API, /\$\{BRIDGE_URL\}\/order\/cancel/);
});

test("그런데 화면은 그것을 부르지 않는다 — ⟪사유가 참⟫ 이다", () => {
  // 주석(머리말이 근거로 이름을 적는다)은 빼고 ★실행되는 줄★ 만 센다.
  const code = SCREEN.split(NL)
    .filter((l) => !/^\s*(\/\/|\*|\/\*)/.test(l))
    .join(" ");
  assert.equal(code.includes("orderCancel"), false);
  assert.equal(/import[^;]*orderCancel/.test(SCREEN), false);
});

// ── ⑸ 실자금 — 이 조각은 주문 길을 열지 않는다 ─────────────────────────

test("한 벌에 `fetch`·주문번호·수량이 0건이다", () => {
  for (const banned of ["fetch(", "order_no", "orig_order_no", "BRIDGE_URL"]) {
    assert.equal(LIB.includes(banned), false, `한 벌에 ${banned} 가 있다`);
  }
});

test("화면이 미체결 줄에서 보내는 요청이 0건이다", () => {
  const seg = SCREEN.slice(SCREEN.indexOf("{/* Pending Tab */}"), SCREEN.indexOf("{/* Strategy Tab */}"));
  assert.ok(seg.length > 400);
  for (const banned of ["fetch(", "orderCancel", "method: \"POST\""]) {
    assert.equal(seg.includes(banned), false, `미체결 탭에 ${banned} 가 있다`);
  }
});

// ── ⑹ 컴플라이언스 ─────────────────────────────────────────────────────

test("금지표현이 0건이다", () => {
  const texts = [PENDING_CANCEL_LABEL, PENDING_CANCEL_UNAVAILABLE_NOTE];
  for (const t of texts) {
    for (const banned of ["자동매매", "수익보장", "원금보장", "투자자문", "일임"]) {
      assert.equal(t.includes(banned), false, `「${t}」 에 ${banned} 가 있다`);
    }
  }
});
