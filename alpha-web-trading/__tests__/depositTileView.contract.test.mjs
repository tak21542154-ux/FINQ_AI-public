/**
 * depositTileView.contract.test.mjs — 웹 「수익현황」 탭의 ⟪예수금⟫ 타일이
 * ★모르는 것을 모른다고, 사유와 함께, 형제 셋과 같은 글자로 적는다★ 는 계약(§178).
 *
 * 실행: node --test "__tests__/depositTileView.contract.test.mjs"
 *
 * ★무엇을 지키는가★
 *  ⑴ 판정 — ⟪기다리는 중⟫·⟪브릿지가 안 떠 있다⟫·⟪거절⟫·⟪칸이 없다⟫ 를 ★가른다★
 *    (종전에는 넷이 전부 같은 `-` 였다).
 *  ⑵ ⟪잰 0원⟫ 은 삼키지 않는다 — 브릿지가 `deposit: 0` 으로 답한 회는 `0원` 이다.
 *  ⑶ 색 — 모르는 회에 ⟪상승 빨강⟫ 이 0건이다(종전에는 고정 빨강이었다).
 *  ⑷ 글자 — ⟪모른다⟫ 는 형제 셋과 ★같은 한 글자⟫(`BALANCE_UNKNOWN_TEXT`)다.
 *  ⑸ 배선 — 화면이 그 한 벌을 부르고, 종전 손박음·고정색·빈 사유를 제가 짓지 않는다.
 *  ⑹ 컴플라이언스 — 이 글자들에 금지표현·영문 사유가 0건이다.
 *  ⑺ 실자금 주문 경로를 0줄 건드리지 않았다.
 */
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

import {
  DEPOSIT_LOADING_NOTE,
  DEPOSIT_OFFLINE_NOTE,
  DEPOSIT_REFUSED_NOTE,
  DEPOSIT_NO_FIELD_NOTE,
  depositRefusedNote,
  depositTileView,
} from "../src/lib/depositTileView.ts";
import {
  BALANCE_UNKNOWN_TEXT,
  NEUTRAL_CLASS,
  UP_CLASS,
} from "../src/lib/balanceSummaryView.ts";
import { BRIDGE_NAME } from "../src/lib/bridgeTableState.ts";

const HERE = dirname(fileURLToPath(import.meta.url));
const read = (...p) => readFileSync(join(HERE, "..", ...p), "utf8");
const SCREEN = read("src", "components", "Portfolio.tsx");
const LIB = read("src", "lib", "depositTileView.ts");

const OK = (rows = []) => ({ kind: "ok", rows });

// ── ⑴ 판정 — 네 갈래가 서로 다른 글자다 ────────────────────────────────

test("아직 기다리는 회 — 수를 적지 않고 ⟪기다린다⟫ 고 말한다", () => {
  const v = depositTileView({ kind: "loading" }, null);
  assert.equal(v.known, false);
  assert.equal(v.note, DEPOSIT_LOADING_NOTE);
});

test("브릿지에 닿지 못한 회 — ⟪연결되지 않았다⟫ 고 말한다", () => {
  const v = depositTileView({ kind: "offline" }, null);
  assert.equal(v.known, false);
  assert.equal(v.note, DEPOSIT_OFFLINE_NOTE);
});

test("브릿지가 거절한 회 — ★적어 보낸 사유가 있으면 그것을 옮긴다★", () => {
  const v = depositTileView({ kind: "refused", reason: "not connected" }, null);
  assert.equal(v.known, false);
  assert.equal(v.note, depositRefusedNote("not connected"));
  assert.ok(v.note.includes("not connected"));
});

test("거절했는데 사유가 ⟪없는⟫ 회 — 사유를 지어내지 않는다", () => {
  for (const reason of [undefined, "", "   "]) {
    const v = depositTileView({ kind: "refused", reason }, null);
    assert.equal(v.note, DEPOSIT_REFUSED_NOTE, String(reason));
  }
});

test("`ok` 인데 `deposit` 칸이 없는 회 — ⟪칸이 없다⟫ 고 말한다", () => {
  for (const d of [null, undefined, NaN, Infinity, "120000"]) {
    const v = depositTileView(OK(), d);
    assert.equal(v.known, false, String(d));
    assert.equal(v.note, DEPOSIT_NO_FIELD_NOTE, String(d));
  }
});

test("모양을 못 읽은 회(`unreadable`)도 같은 사실이라 같은 글자다", () => {
  assert.equal(depositTileView({ kind: "unreadable" }, null).note, DEPOSIT_NO_FIELD_NOTE);
});

test("네 갈래의 사유가 ★서로 다른 글자★ 다(종전엔 넷이 같은 `-` 였다)", () => {
  const notes = [
    DEPOSIT_LOADING_NOTE,
    DEPOSIT_OFFLINE_NOTE,
    DEPOSIT_REFUSED_NOTE,
    DEPOSIT_NO_FIELD_NOTE,
  ];
  assert.equal(new Set(notes).size, notes.length);
});

test("사유는 모두 ⟪0원이 아니다⟫ 를 말하고 브릿지 이름 한 벌을 쓴다", () => {
  for (const n of [DEPOSIT_LOADING_NOTE, DEPOSIT_OFFLINE_NOTE, DEPOSIT_REFUSED_NOTE, DEPOSIT_NO_FIELD_NOTE, depositRefusedNote("x")]) {
    assert.ok(n.endsWith("0원이라는 뜻이 아닙니다."), n);
  }
  for (const n of [DEPOSIT_LOADING_NOTE, DEPOSIT_OFFLINE_NOTE, DEPOSIT_REFUSED_NOTE, DEPOSIT_NO_FIELD_NOTE]) {
    assert.ok(n.includes(BRIDGE_NAME), n);
  }
});

// ── ⑵ ⟪잰 0원⟫ 은 삼키지 않는다 ────────────────────────────────────────

test("브릿지가 `deposit: 0` 으로 ⟪답한⟫ 회는 참으로 `0원` 이다", () => {
  const v = depositTileView(OK(), 0);
  assert.equal(v.known, true);
  assert.equal(v.text, "0원");
  assert.equal(v.note, "");
});

test("받은 수는 천단위로 끊어 적는다(화면 `fmt` 와 같은 꼴)", () => {
  assert.equal(depositTileView(OK(), 4645500000).text, "4,645,500,000원");
  assert.equal(depositTileView(OK(), -1200).text, "-1,200원");
});

// ── ⑶⑷ 색과 글자 — 형제 셋과 같다 ─────────────────────────────────────

test("모르는 회에 ⟪상승 빨강⟫ 이 0건이다", () => {
  const loads = [
    { kind: "loading" },
    { kind: "offline" },
    { kind: "refused" },
    { kind: "unreadable" },
    OK(),
  ];
  for (const l of loads) {
    const v = depositTileView(l, null);
    assert.equal(v.known, false, l.kind);
    assert.equal(v.cls, NEUTRAL_CLASS, l.kind);
    assert.notEqual(v.cls, UP_CLASS, l.kind);
  }
});

test("아는 회의 색은 ⟪종전 그대로⟫ 다(새 색 0개)", () => {
  assert.equal(depositTileView(OK(), 1).cls, UP_CLASS);
  assert.equal(UP_CLASS, "text-[#FF231F]");
});

test("⟪모른다⟫ 글자는 형제 셋과 같은 한 벌이다(종전 `-` 가 아니다)", () => {
  assert.equal(depositTileView({ kind: "offline" }, null).text, BALANCE_UNKNOWN_TEXT);
  assert.notEqual(BALANCE_UNKNOWN_TEXT, "-");
});

test("아는 회는 사유를 쥐지 않는다(형제 셋과 같은 규약)", () => {
  assert.equal(depositTileView(OK(), 123).note, "");
});

// ── ⑸ 배선 — 화면이 그 한 벌을 부른다 ──────────────────────────────────

test("화면이 종전 손박음을 ★0건★ 으로 지웠다", () => {
  assert.ok(!/bridgeDeposit != null \?/.test(SCREEN));
  assert.ok(!SCREEN.includes('cls: "text-[#FF231F]", note: ""'));
});

test("화면이 한 벌을 부르고 네 칸을 그대로 그린다", () => {
  assert.match(SCREEN, /import \{ depositTileView \} from "@\/lib\/depositTileView";/);
  assert.match(SCREEN, /const depositTile = depositTileView\(balanceLoad, bridgeDeposit\);/);
  assert.match(
    SCREEN,
    /label: "예수금", value: depositTile\.text, cls: depositTile\.cls, note: depositTile\.note/,
  );
});

test("타일 상자는 종전처럼 사유를 `title` 로 쥔다(새 JSX 0줄)", () => {
  assert.match(SCREEN, /title=\{note \|\| undefined\}/);
});

test("사유의 ⟪왜⟫ 는 잔고와 ★같은 응답⟫ 에서 온다 — 따로 묻지 않는다", () => {
  // 새 `fetch` 가 0건이다(이 한 벌은 이미 손에 쥔 상태를 읽을 뿐이다).
  assert.ok(!LIB.includes("fetch("));
  assert.equal((SCREEN.match(/\$\{BRIDGE_URL\}\/balance/g) || []).length, 1);
});

// ── ⑹ 컴플라이언스 ─────────────────────────────────────────────────────

test("고객이 읽는 글자에 금지표현이 0건이다", () => {
  const all = [DEPOSIT_LOADING_NOTE, DEPOSIT_OFFLINE_NOTE, DEPOSIT_REFUSED_NOTE, DEPOSIT_NO_FIELD_NOTE].join(" ");
  for (const banned of ["자동매매", "수익보장", "원금보장", "투자자문", "일임"]) {
    assert.ok(!all.includes(banned), banned);
  }
});

test("이 파일이 ⟪지은⟫ 글자에 영문이 ★한 글자도 없다★", () => {
  // ★브릿지 이름(`키움 OCX 브리지(고객 PC)`)은 ⟪형제 한 벌의 고유명⟫ 이라 센 뒤 뺀다★
  //   — 이 파일이 지은 말이 아니고, 표 셋이 이미 그 이름으로 적고 있다.
  assert.ok(/[A-Za-z]/.test(BRIDGE_NAME));
  for (const n of [DEPOSIT_LOADING_NOTE, DEPOSIT_OFFLINE_NOTE, DEPOSIT_REFUSED_NOTE, DEPOSIT_NO_FIELD_NOTE]) {
    assert.ok(!/[A-Za-z]/.test(n.split(BRIDGE_NAME).join("")), n);
  }
  // ★브릿지가 적어 보낸 사유만 예외다★ 그것은 ⟪옮긴 말⟫ 이지 이 파일이 지은 말이 아니다.
  assert.ok(depositRefusedNote("not connected").includes("not connected"));
});

// ── ⑺ 실자금 주문 경로 ─────────────────────────────────────────────────

test("실자금 주문 경로를 0줄 건드리지 않았다", () => {
  for (const k of ["_LIVE_ORDER_ENABLED", "order/buy", "order/sell", "Authorization"]) {
    assert.ok(!LIB.includes(k), k);
  }
});
