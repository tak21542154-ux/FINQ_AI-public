/**
 * orderInputReset.contract.test.mjs — 「일반주문」 패널의 ★세 번째 단추★ 가
 * ⟪주문 취소⟫ 로 읽히면서 아무 것도 하지 않는 일이 다시 생기지 않는다는 계약(§178).
 *
 * 실행: node --test "__tests__/orderInputReset.contract.test.mjs"
 *
 * ★무엇을 지키는가★
 *  ⑴ 판정 — 지울 것이 있으면 눌리고, 0칸이면 ★꺼지고 사유를 쥔다★.
 *  ⑵ 글자 — 단추 글자가 ⟪주문 취소⟫ 로 읽힐 수 없고, 사유가 ⟪어디서 하는지⟫ 를 적는다.
 *  ⑶ 배선 — 화면이 그 한 벌을 부르고 글자·색을 제가 짓지 않는다.
 *  ⑷ ⟪죽은 단추⟫ 0개 — 이 패널에 `onClick` 없는 ⟪눌릴 모양의⟫ 단추가 0건이다.
 *  ⑸ 사유의 근거 — ⟪이 패널에 주문번호가 0칸⟫ · ⟪브릿지 취소가 주문번호를 받는다⟫ 가 참이다.
 *  ⑹ 실자금 — 이 한 벌에 `fetch`·주문 전송이 0건이고, 매수·매도 두 단추가 0글자 그대로다.
 *  ⑺ 컴플라이언스 — 이 글자들에 금지표현이 0건이다.
 */
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

import {
  ORDER_RESET_LABEL,
  ORDER_RESET_NOTE,
  ORDER_RESET_EMPTY_NOTE,
  ORDER_RESET_LIVE_CLASS,
  ORDER_RESET_DEAD_CLASS,
  ORDER_RESET_CLEARED,
  orderInputHasValue,
  orderResetAction,
} from "../src/lib/orderInputReset.ts";

const HERE = dirname(fileURLToPath(import.meta.url));
const read = (...p) => readFileSync(join(HERE, "..", ...p), "utf8");
const SCREEN = read("src", "components", "OrderPanel.tsx");
const LIB = read("src", "lib", "orderInputReset.ts");
const BRIDGE_API = read("src", "lib", "bridgeApi.ts");

// ── ⑴ 판정 ───────────────────────────────────────────────────────────────

test("수량만 있어도 눌린다", () => {
  const a = orderResetAction("10", "");
  assert.equal(a.enabled, true);
  assert.equal(a.note, ORDER_RESET_NOTE);
  assert.equal(a.className, ORDER_RESET_LIVE_CLASS);
});

test("가격만 있어도 눌린다", () => {
  const a = orderResetAction("", "71,200");
  assert.equal(a.enabled, true);
  assert.equal(a.className, ORDER_RESET_LIVE_CLASS);
});

test("두 칸이 다 비면 꺼지고 ⟪왜 못 누르는지⟫ 를 쥔다", () => {
  const a = orderResetAction("", "");
  assert.equal(a.enabled, false);
  assert.equal(a.note, ORDER_RESET_EMPTY_NOTE);
  assert.equal(a.className, ORDER_RESET_DEAD_CLASS);
});

test("패널이 ⟪처음 뜨는 꼴⟫(수량 10 · 가격 0)은 눌린다", () => {
  // 시세를 못 받은 회의 `price` 는 `"0"` 이고 `qty` 는 `"10"` 이다(`OrderPanel.tsx`).
  const a = orderResetAction("10", "0");
  assert.equal(a.enabled, true);
});

test("가격이 0뿐인 회는 ⟪지울 것⟫ 으로 세지 않는다", () => {
  // 주문 앞문도 그 값을 0 으로 읽는다 — 고객이 보는 뜻과 같다.
  assert.equal(orderInputHasValue("0"), false);
  assert.equal(orderInputHasValue("000"), false);
  assert.equal(orderInputHasValue("0,0"), false);
  assert.equal(orderInputHasValue("  "), false);
  assert.equal(orderInputHasValue(""), false);
  assert.equal(orderInputHasValue(null), false);
  assert.equal(orderInputHasValue(undefined), false);
});

test("쉼표가 붙은 값·공백이 섞인 값도 ⟪있다⟫ 고 센다", () => {
  assert.equal(orderInputHasValue("71,200"), true);
  assert.equal(orderInputHasValue(" 10 "), true);
  assert.equal(orderInputHasValue("01"), true);
});

test("단추 글자는 어느 회에도 같다", () => {
  assert.equal(orderResetAction("10", "0").label, ORDER_RESET_LABEL);
  assert.equal(orderResetAction("", "").label, ORDER_RESET_LABEL);
});

// ── ⑵ 글자 ───────────────────────────────────────────────────────────────

test("단추 글자가 ⟪주문 취소⟫ 로 읽힐 수 없다", () => {
  assert.equal(ORDER_RESET_LABEL, "입력 지우기");
  assert.doesNotMatch(ORDER_RESET_LABEL, /취소/);
});

test("사유가 ⟪주문 취소가 아니다⟫ 와 ⟪어디서 하는지⟫ 를 둘 다 적는다", () => {
  assert.match(ORDER_RESET_NOTE, /취소하지 않습니다/);
  assert.match(ORDER_RESET_NOTE, /영웅문/);
  assert.match(ORDER_RESET_NOTE, /수량/);
  assert.match(ORDER_RESET_NOTE, /가격/);
});

test("지운 뒤의 값은 빈 글자다 — 수량을 ⟪10⟫ 으로 되살리지 않는다", () => {
  // 되살리면 바로 옆 [매수] 가 ★그 수량으로 즉시 나갈 수 있는 꼴★ 이 된다.
  assert.equal(ORDER_RESET_CLEARED, "");
  assert.equal(orderResetAction(ORDER_RESET_CLEARED, ORDER_RESET_CLEARED).enabled, false);
});

// ── ⑶ 배선 ───────────────────────────────────────────────────────────────

test("화면이 그 한 벌을 부른다", () => {
  assert.match(SCREEN, /from "@\/lib\/orderInputReset"/);
  assert.match(SCREEN, /orderResetAction\(qty, price\)/);
});

test("단추의 글자·색·사유·잠금이 전부 그 한 벌에서 온다", () => {
  assert.match(SCREEN, /\{resetAction\.label\}/);
  assert.match(SCREEN, /\$\{resetAction\.className\}/);
  assert.match(SCREEN, /title=\{resetAction\.note\}/);
  assert.match(SCREEN, /aria-label=\{resetAction\.note\}/);
  assert.match(SCREEN, /disabled=\{!resetAction\.enabled\}/);
});

test("화면에 손박음 글자가 0건이다", () => {
  assert.equal(SCREEN.includes(ORDER_RESET_LABEL), false);
  assert.equal(SCREEN.includes(ORDER_RESET_NOTE), false);
  assert.equal(SCREEN.includes(ORDER_RESET_EMPTY_NOTE), false);
});

test("누르면 두 칸을 그 한 벌의 값으로 지운다", () => {
  assert.match(SCREEN, /setQty\(ORDER_RESET_CLEARED\)/);
  assert.match(SCREEN, /setPrice\(ORDER_RESET_CLEARED\)/);
});

// ── ⑷ ⟪죽은 단추⟫ 0개 ────────────────────────────────────────────────────

test("★주문 단추 줄★ 에 `onClick` 도 `disabled` 도 없는 단추가 0개다", () => {
  // 범위는 ⟪[매수]·[매도]·[입력 지우기] 세 단추가 서는 한 줄⟫ 이다 — 이 조각이 집은 자리.
  const from = SCREEN.indexOf("{/* Order Buttons */}");
  const to = SCREEN.indexOf("{/* Account Info */}");
  assert.ok(from > 0 && to > from, "주문 단추 줄을 찾지 못했다");
  const row = SCREEN.slice(from, to);
  const dead = [];
  const re = /<button\b([\s\S]*?)>/g;
  let m;
  while ((m = re.exec(row)) !== null) {
    if (!m[1].includes("onClick") && !m[1].includes("disabled")) dead.push(m[1]);
  }
  assert.deepEqual(dead, []);
  assert.equal((row.match(/<button\b/g) || []).length, 3);
});

test("★이 패널의 ⟪전략⟫ 탭에도 죽은 단추가 0개다 — 2026-10-15 에 닫혔다(§178)★", () => {
  // 종전: 전략 탭의 [설정]·[중지/시작]·[+ 전략 추가] 셋이 `onClick` 0건이었고,
  // 그 목록 자체가 ★손박음 가짜 데이터★(`strategies = [{ name: "RSI 역추세", … }]`)로
  // 「● 실행중」 이라고 적었다. 조각 `ᵈʳᵛ-ᵒᵖˢᵗʳᵃᵗᵉᵍʸᵐᵏ` 가 그 목록을 ⟪서버 실목록⟫ 으로
  // 바꾸고 단추 셋을 ⟪꺼짐 + 사유⟫ 로 닫았다(`src/lib/scheduledStrategyList.ts`).
  // 전략을 실제로 멈추거나 시작하는 길은 ★실자금 소유자 판단★ 이라 열지 않았다.
  const tail = SCREEN.slice(SCREEN.indexOf("{/* Account Info */}"));
  const dead = [];
  const re = /<button\b([\s\S]*?)>/g;
  let m;
  while ((m = re.exec(tail)) !== null) {
    if (!m[1].includes("onClick") && !m[1].includes("disabled")) dead.push(m[1]);
  }
  assert.deepEqual(dead, []);
  // 손박음 목록이 0건이다.
  assert.equal(/const strategies = \[/.test(SCREEN), false);
});

test("종전 원문(글자 「취소」 · `onClick` 0건)이 0건이다", () => {
  assert.equal(/>\s*취소\s*</.test(SCREEN), false);
});

// ── ⑸ 사유의 근거 ────────────────────────────────────────────────────────

test("이 패널은 주문번호를 ⟪한 칸도 쥐지 않는다⟫ — 그래서 주문 취소가 불가능하다", () => {
  assert.equal(SCREEN.includes("order_no"), false);
  assert.equal(SCREEN.includes("orderCancel"), false);
  assert.equal(SCREEN.includes("/order/cancel"), false);
});

test("브릿지 취소는 ⟪주문번호를 받는다⟫ — 넘길 값이 없다는 사유가 참이다", () => {
  assert.match(BRIDGE_API, /orig_order_no/);
  assert.match(BRIDGE_API, /order\/cancel/);
});

// ── ⑹ 실자금 ─────────────────────────────────────────────────────────────

test("이 한 벌에 `fetch`·주문 전송·주문번호가 0건이다", () => {
  // ★주석을 걷고 ⟪도는 줄⟫ 만 센다★ — 주석은 ⟪왜 못 하는가⟫ 의 근거로 그 말을 적는다.
  const code = LIB.replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "");
  for (const banned of ["fetch(", "order_no", "/order/", "BRIDGE_URL"]) {
    assert.equal(code.includes(banned), false, `한 벌의 도는 줄에 ${banned} 가 있다`);
  }
});

test("매수·매도 두 단추는 0글자 바뀌지 않았다", () => {
  assert.match(SCREEN, /\$\{BRIDGE_URL\}\/order\/buy/);
  assert.match(SCREEN, /\$\{BRIDGE_URL\}\/order\/sell/);
  assert.match(SCREEN, />\s*매수\s*</);
  assert.match(SCREEN, />\s*매도\s*</);
  // 주문 전송 자리는 ★그 둘뿐★ 이다.
  assert.equal((SCREEN.match(/\/order\//g) || []).length, 2);
});

test("세 단추가 여전히 같은 한 줄에 선다", () => {
  assert.match(SCREEN, /grid grid-cols-3 gap-1\.5/);
  assert.equal((SCREEN.match(/col-span-1/g) || []).length, 3);
});

// ── ⑺ 컴플라이언스 ───────────────────────────────────────────────────────

test("이 글자들에 금지표현이 0건이다", () => {
  const banned = ["자동매매", "수익보장", "보장", "일임", "자문", "추천", "원금", "안전"];
  for (const text of [ORDER_RESET_LABEL, ORDER_RESET_NOTE, ORDER_RESET_EMPTY_NOTE]) {
    for (const w of banned) {
      assert.equal(text.includes(w), false, `「${text}」 에 ${w} 가 있다`);
    }
  }
});
