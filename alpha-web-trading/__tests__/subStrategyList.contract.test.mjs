/**
 * subStrategyList.contract.test.mjs — 「서브 전략」 화면의 ★전략 목록★ 이
 * ⟪못 받아 온 회⟫ 를 ⟪0건⟫ 이라고 단정하지 않는다는 계약(§178).
 *
 * 실행: node --test "__tests__/subStrategyList.contract.test.mjs"
 *
 * ★무엇을 지키는가★
 *  ⑴ ⟪빈칸⟫ 0건 — 받는 중·못 받았다·목록 칸 없음·정말 0건이 ★서로 다른 글자★ 다.
 *  ⑵ 갈래 — 401·404·5xx·네트워크가 ⟪고객이 할 일⟫ 을 다르게 적는다.
 *  ⑶ 종전 글자 — 정말 0건인 회의 글자는 ★화면이 쓰던 그대로★(「전략 없음」) 다.
 *  ⑷ 배선 — 화면이 그 한 벌을 부르고, 빈 `catch` 로 사정을 버리지 않는다.
 *  ⑸ 근거 — 백엔드에 그 라우트가 실재하고 `strategies` 칸을 싣는다.
 *  ⑹ 실자금 — 이 한 벌에 `fetch`·주문·전략 변경이 0건이다.
 *  ⑺ 컴플라이언스 — 이 글자들에 금지표현이 0건이다.
 */
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

import {
  SUB_LIST_NOTE_LOADING,
  SUB_LIST_NOTE_EMPTY,
  SUB_LIST_NOTE_BAD_SHAPE,
  subStrategyListFailText,
  subStrategyListView,
} from "../src/lib/subStrategyList.ts";

const HERE = dirname(fileURLToPath(import.meta.url));
const read = (...p) => readFileSync(join(HERE, "..", ...p), "utf8");
const NL = String.fromCharCode(10);
const SCREEN = read("src", "components", "SubStrategy.tsx");
const LIB = read("src", "lib", "subStrategyList.ts");
const BACKEND = read("..", "alpha-backend", "app", "api", "routes", "strategy_main_sub.py");
/** 주석을 뺀 ★실행되는 줄★ 만 — 머리말이 근거로 적은 글자를 결함으로 세지 않는다. */
const BLOCK = /\/\*[\s\S]*?\*\//g;
const codeOnly = (src) =>
  src
    .replace(BLOCK, "")
    .split(NL)
    .filter((l) => !/^\s*\/\//.test(l))
    .join(NL);

// ⑴ ⟪빈칸⟫ 0건 — 네 회가 서로 다른 글자다.
test("받는 중·못 받았다·목록 칸 없음·0건이 서로 다른 글자다", () => {
  const notes = [
    subStrategyListView({ kind: "loading" }).note,
    subStrategyListView({ kind: "failed", status: null }).note,
    subStrategyListView({ kind: "badShape" }).note,
    subStrategyListView({ kind: "ok", rows: 0 }).note,
  ];
  assert.equal(new Set(notes).size, 4);
  for (const n of notes) assert.ok(n.trim().length > 0);
});

test("줄이 있는 회에는 사유 글자를 적지 않는다", () => {
  const v = subStrategyListView({ kind: "ok", rows: 3 });
  assert.equal(v.kind, "rows");
  assert.equal(v.note, "");
  assert.equal(v.failed, false);
});

test("⟪0건⟫ 과 ⟪받는 중⟫ 은 고장이 아니다 — 색을 빨강으로 고르지 않는다", () => {
  assert.equal(subStrategyListView({ kind: "ok", rows: 0 }).failed, false);
  assert.equal(subStrategyListView({ kind: "loading" }).failed, false);
  assert.equal(subStrategyListView({ kind: "failed", status: 500 }).failed, true);
  assert.equal(subStrategyListView({ kind: "badShape" }).failed, true);
});

// ⑵ 갈래 — 고객이 할 일이 다르다.
test("401·403 은 다시 로그인을, 네트워크는 네트워크 확인을 적는다", () => {
  assert.match(subStrategyListFailText(401), /다시 로그인/);
  assert.match(subStrategyListFailText(403), /다시 로그인/);
  assert.match(subStrategyListFailText(null), /네트워크/);
  assert.match(subStrategyListFailText(404), /404/);
  assert.match(subStrategyListFailText(500), /HTTP 500/);
  // 네 갈래가 서로 다른 글자다.
  const texts = [401, 404, 500].map(subStrategyListFailText).concat(subStrategyListFailText(null));
  assert.equal(new Set(texts).size, 4);
});

test("응답을 못 받은 회(status null)를 ⟪0건⟫ 과 다르게 적는다", () => {
  const net = subStrategyListView({ kind: "failed", status: null });
  const empty = subStrategyListView({ kind: "ok", rows: 0 });
  assert.notEqual(net.note, empty.note);
  assert.equal(net.failed, true);
  assert.equal(empty.failed, false);
});

// ⑶ 종전 글자 — 0건 회의 글자는 화면이 쓰던 그대로다.
test("⟪정말 0건⟫ 의 글자는 종전 화면의 그 글자다", () => {
  assert.equal(SUB_LIST_NOTE_EMPTY, "전략 없음");
  assert.match(SUB_LIST_NOTE_LOADING, /불러오는 중/);
  assert.match(SUB_LIST_NOTE_BAD_SHAPE, /찾지 못했습니다/);
});

// ⑷ 배선 — 화면이 한 벌을 부르고 사정을 버리지 않는다.
test("화면이 이 한 벌을 부르고, 목록 조회의 빈 catch 가 0건이다", () => {
  const code = codeOnly(SCREEN);
  assert.match(code, /subStrategyListView\(/);
  // 상태코드를 ⟪응답에서⟫ 읽는다(지어내지 않는다).
  assert.match(code, /status: res\.status/);
  // 종전의 ⟪사정을 버리는⟫ 자리가 사라졌다.
  assert.equal(code.includes("} catch { /"), false);
  // 목록 글자를 화면이 제가 짓지 않는다 — 「전략 없음」 은 한 벌에만 있다.
  assert.equal(code.includes("전략 없음"), false);
  // 응답 자체를 못 받은 회는 `status: null` 이다.
  assert.match(code, /status: null/);
  // 탭을 바꾼 회에 앞 탭 줄을 그대로 두지 않는다.
  assert.match(code, /setListLoad\(\{ kind: "loading" \}\)/);
});

// ⑸ 근거 — 라우트가 실재하고 `strategies` 를 싣는다.
test("백엔드에 그 라우트가 실재하고 목록 칸 이름이 같다", () => {
  assert.match(BACKEND, /@router\.get\("\/api\/strategy\/sub"/);
  assert.match(BACKEND, /"strategies": result/);
  assert.match(BACKEND, /get_current_user/);
});

// ⑹ 실자금 — 이 한 벌은 아무것도 보내지 않는다.
test("이 한 벌에 fetch·주문·전략 변경이 0건이다", () => {
  for (const bad of ["fetch(", "authFetch", "POST", "order", "_LIVE_ORDER"]) {
    assert.equal(codeOnly(LIB).includes(bad), false, bad);
  }
});

// ⑺ 컴플라이언스 — 금지표현 0건.
test("금지표현이 0건이다", () => {
  const texts = [
    SUB_LIST_NOTE_LOADING,
    SUB_LIST_NOTE_EMPTY,
    SUB_LIST_NOTE_BAD_SHAPE,
    subStrategyListFailText(null),
    subStrategyListFailText(401),
    subStrategyListFailText(404),
    subStrategyListFailText(500),
  ].join(" ");
  for (const bad of ["자동매매", "수익보장", "원금보장", "일임", "투자자문"]) {
    assert.equal(texts.includes(bad), false, bad);
  }
});
