/**
 * orderSymbolField.contract.test.mjs — 「일반주문」 의 ⟪종목코드⟫ 칸이
 * ★주문이 실제로 나갈 종목과 다른 값을 쥐고 있을 수 없다★ 는 계약(§178).
 *
 * 실행: node --test "__tests__/orderSymbolField.contract.test.mjs"
 *
 * ★무엇을 지키는가★
 *  ⑴ 판정 — 못 고치는 회에는 ⟪나갈 코드⟫ 를 그대로 쥐고 사유를 적는다.
 *  ⑵ 배선 — 화면이 그 한 벌을 부르고, 손박음 `defaultValue="005930"` 가 0건이다.
 *  ⑶ ⟪어긋날 길⟫ 0개 — 칸이 보내는 값과 ★같은 출처★ 를 본다.
 *  ⑷ 실자금 — 이 조각이 주문 경로를 0글자 바꾸지 않았다.
 *  ⑸ 컴플라이언스 — 이 글자들에 금지표현이 0건이다.
 */
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

import {
  ORDER_SYMBOL_LABEL,
  ORDER_SYMBOL_READONLY_NOTE,
  ORDER_SYMBOL_UNSET_NOTE,
  ORDER_SYMBOL_READONLY_CLASS,
  orderSymbolFieldView,
} from "../src/lib/orderSymbolField.ts";

const HERE = dirname(fileURLToPath(import.meta.url));
const read = (...p) => readFileSync(join(HERE, "..", ...p), "utf8");
const PANEL = read("src", "components", "OrderPanel.tsx");
const LIB = read("src", "lib", "orderSymbolField.ts");
/** ⟪그리는 코드⟫ 만 센다 — 주석은 ⟪왜 고쳤는지⟫ 를 적는 자리라 종전 원문을 인용한다. */
const PANEL_DRAWN = PANEL.replace(/\/\*[\s\S]*?\*\//g, "");

/* ───────────────────────── ⑴ 판정 ───────────────────────── */

test("못 고치는 회 — ⟪나갈 코드⟫ 를 그대로 쥐고 readOnly 이고 사유를 적는다", () => {
  const v = orderSymbolFieldView("000660", false);
  assert.equal(v.value, "000660");
  assert.equal(v.editable, false);
  assert.equal(v.readOnly, true);
  assert.equal(v.known, true);
  assert.equal(v.note, ORDER_SYMBOL_READONLY_NOTE);
  assert.equal(v.className, ORDER_SYMBOL_READONLY_CLASS);
});

test("★손박음 코드가 0건★ — 넘긴 코드가 아닌 값을 스스로 지어내지 않는다", () => {
  for (const code of ["000660", "035720", "005930"]) {
    assert.equal(orderSymbolFieldView(code, false).value, code);
  }
  assert.doesNotMatch(LIB.replace(/\/\*[\s\S]*?\*\//g, ""), /005930/);
});

test("종목이 비면 ⟪수를 지어내지 않고⟫ 왜 비었는지 적는다", () => {
  for (const empty of ["", "   ", null, undefined, 42]) {
    const v = orderSymbolFieldView(empty, false);
    assert.equal(v.value, "");
    assert.equal(v.known, false);
    assert.equal(v.note, ORDER_SYMBOL_UNSET_NOTE);
  }
});

test("앞뒤 공백은 다듬는다 — 보내는 코드와 ⟪보이는 코드⟫ 가 눈으로 같다", () => {
  assert.equal(orderSymbolFieldView(" 000660 ", false).value, "000660");
});

test("여는 날(canEdit=참)에는 ★종전처럼★ 고칠 수 있게 돌아온다", () => {
  const v = orderSymbolFieldView("000660", true);
  assert.equal(v.editable, true);
  assert.equal(v.readOnly, false);
  assert.equal(v.note, "", "고칠 수 있는 회에 사유를 적을 것이 없다");
  assert.equal(v.className, "", "새 색·손모양 0개");
});

test("사유는 ⟪어디서 바꾸면 되는지⟫ 까지 적는다", () => {
  for (const note of [ORDER_SYMBOL_READONLY_NOTE, ORDER_SYMBOL_UNSET_NOTE]) {
    assert.match(note, /종목 검색/, "그 길이 실재한다 — 아래 시험이 다시 센다");
  }
});

/* ───────────────────────── ⑵ 배선 ───────────────────────── */

test("화면이 그 한 벌을 부른다", () => {
  assert.match(PANEL, /from "@\/lib\/orderSymbolField"/);
  assert.match(PANEL, /orderSymbolFieldView\(code, ORDER_SYMBOL_INPUT_WIRED\)/);
});

test("★종전 손박음 `defaultValue=\"005930\"` 가 0건이다★", () => {
  assert.doesNotMatch(PANEL_DRAWN, /defaultValue="005930"/);
});

test("칸이 `value`·`readOnly`·`title`·`aria-label` 넷을 그 한 벌에서 받는다", () => {
  for (const wire of [
    /value=\{symbolField\.value\}/,
    /readOnly=\{symbolField\.readOnly\}/,
    /title=\{symbolField\.note \|\| undefined\}/,
    /aria-label=\{symbolField\.note \|\| undefined\}/,
  ]) {
    assert.match(PANEL, wire);
  }
});

test("칸 이름표도 그 한 벌이 낸다 — 화면이 글자를 제가 짓지 않는다", () => {
  assert.match(PANEL, /\{ORDER_SYMBOL_LABEL\}<\/label>/);
  assert.equal(ORDER_SYMBOL_LABEL, "종목코드", "★종전과 한 글자도 같다★");
});

test("사유 문장이 화면 소스에 손박음으로 0건이다", () => {
  assert.doesNotMatch(PANEL, /여기서는 바꾸지 못합니다/);
  assert.doesNotMatch(PANEL, /아직 정해지지 않았습니다/);
});

test("여는 칸이 ⟪한 칸⟫ 이다 — 거짓으로 서 있다", () => {
  assert.match(PANEL, /const ORDER_SYMBOL_INPUT_WIRED = false;/);
});

/* ────────────────── ⑶ ⟪어긋날 길⟫ 0개 ────────────────── */

test("★칸이 보는 값과 주문이 보내는 값이 같은 출처(`code`)다★", () => {
  // [매수]·[매도] 가 보내는 본문
  const sends = PANEL.match(/body: JSON\.stringify\(\{code, qty: q, price: p\}\)/g) || [];
  assert.equal(sends.length, 2, "매수·매도 둘 다 `code` 를 보낸다");
  // 칸이 보는 값
  assert.match(PANEL, /orderSymbolFieldView\(code,/);
});

test("칸을 고쳐 ⟪다른 코드⟫ 가 생길 상태가 0개다", () => {
  // 종목코드를 담는 별도 상태를 만들지 않았다 — 만들면 또 어긋난다.
  assert.doesNotMatch(PANEL, /useState[^\n]*symbolCode/i);
  assert.doesNotMatch(PANEL, /setSymbolCode/);
});

/* ───────────────────── ⑷ 실자금 0줄 ───────────────────── */

test("이 한 벌에 `fetch`·수량·가격이 0건이다", () => {
  // ⟪그리는 코드⟫ 만 센다 — 주석은 ⟪왜 있는지⟫ 를 적는 자리다(형제 시험들과 같은 꼴).
  const drawn = LIB.replace(/\/\*[\s\S]*?\*\//g, "");
  for (const forbidden of [/fetch\(/, /\bqty\b/, /\bprice\b/, /order\/buy/, /order\/sell/]) {
    assert.doesNotMatch(drawn, forbidden);
  }
});

test("주문 전송 줄이 ⟪종전 그대로⟫ 다", () => {
  assert.match(PANEL, /\$\{BRIDGE_URL\}\/order\/buy/);
  assert.match(PANEL, /\$\{BRIDGE_URL\}\/order\/sell/);
  assert.doesNotMatch(PANEL, /_LIVE_ORDER_ENABLED/);
  assert.match(PANEL, /if \(!p \|\| !q\) \{ alert\("가격과 수량을 입력하세요"\); return; \}/);
});

/* ─────────────────── ⑸ 컴플라이언스 ─────────────────── */

test("금지표현이 0건이다", () => {
  const words = ["자동매매", "수익보장", "원금보장", "보장", "추천", "투자자문", "일임", "공증", "안전"];
  const text = [ORDER_SYMBOL_LABEL, ORDER_SYMBOL_READONLY_NOTE, ORDER_SYMBOL_UNSET_NOTE].join(" ");
  for (const w of words) {
    assert.equal(text.includes(w), false, `금지표현: ${w}`);
  }
});
