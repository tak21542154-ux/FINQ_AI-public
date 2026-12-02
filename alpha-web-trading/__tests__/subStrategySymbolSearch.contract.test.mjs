/**
 * subStrategySymbolSearch.contract.test.mjs — 웹 트레이딩 「보조전략」 화면이
 * ★종목을 이름으로 찾아 고를 수 있다★ 는 계약(§178).
 *
 * 실행: node --test "__tests__/subStrategySymbolSearch.contract.test.mjs"
 *
 * ★종전 결함(2026-10-15 에 소스로 셌다 · 추측 0건)★
 *  `SubStrategy.tsx`(`App.tsx:249` 가 세우는 ⟪살아 있는⟫ 화면)의 「종목코드」·
 *  「종목명」 은 ★맨 입력 두 칸★ 이었다 — 찾는 자리가 0곳이고 후보도 0건이라,
 *  전략을 걸려면 ⟪6자리 코드를 외워 치고⟫ 종목명까지 손으로 적어야 했다.
 *  국내 상장종목은 약 2,900개다.
 *  (같은 병을 들고 있던 `StrategyConfigModal.tsx` 는 ★고객 화면이 0곳★ 이다 —
 *   제 머리말이 「기능을 이 페이지로 이동」 이라 적고 `App` 이 안 세운다.
 *   그래서 이 회차는 그 파일을 0줄 손댔다.)
 *
 * ★무엇을 지키는가★
 *  ⑴ 배선 — 그 화면이 ⟪한 벌⟫(`lib/stockSearch`)을 부르고, 제 손박음 목록이 0개다.
 *  ⑵ 고른 줄이 ★두 칸을 함께★ 채운다(코드·이름이 어긋난 전략이 안 만들어진다).
 *  ⑶ ★기본 종목이 0개인 화면은 「기본 종목 안에서만 찾았습니다」 를 안 적는다★
 *     — 그 문장이 거짓이 되기 때문이다(`localScope: false`).
 *  ⑷ 형제 화면(`TopToolbar`)의 글자는 ★한 글자도 안 바뀐다★(기본값 유지).
 *  ⑸ 어제 되던 것을 안 줄인다 — 손으로 적는 두 칸이 그대로 있다.
 *  ⑹ 묻는 횟수 — 디바운스·`AbortController`·닫힌 회 0회.
 *  ⑺ 컴플라이언스·실자금 — 금지표현 0건 · 주문 경로 0줄.
 */
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

import {
  SEARCH_UNREACHED_NOTE,
  SERVER_IDLE,
  stockSearchView,
} from "../src/lib/stockSearch.ts";

const HERE = dirname(fileURLToPath(import.meta.url));
const SRC = readFileSync(join(HERE, "..", "src", "components", "SubStrategy.tsx"), "utf-8");
const TOP = readFileSync(join(HERE, "..", "src", "components", "TopToolbar.tsx"), "utf-8");
const APP = readFileSync(join(HERE, "..", "src", "App.tsx"), "utf-8");
const LIB = readFileSync(join(HERE, "..", "src", "lib", "stockSearch.ts"), "utf-8");
const DEAD = readFileSync(join(HERE, "..", "src", "components", "StrategyConfigModal.tsx"), "utf-8");

// ── ⑴ 배선 ────────────────────────────────────────────────────────────────
test("⑴ 고객이 보는 화면이다 — App 이 SubStrategy 를 세운다", () => {
  assert.match(APP, /<SubStrategy\s*\/>/);
});

test("⑴ 그 화면이 ⟪한 벌⟫ 을 부른다 — 제 판정·제 글자를 따로 만들지 않는다", () => {
  assert.match(SRC, /from\s+["']@\/lib\/stockSearch["']/);
  for (const fn of ["krStockSearchPath", "parseStockSearch", "stockSearchView", "resolveStockQuery"]) {
    assert.ok(SRC.includes(fn), `${fn} 을 안 부른다`);
  }
});

test("⑴ 그 화면에 손박음 종목 목록이 0개다 — 상장목록만 본다", () => {
  // 6자리 코드를 문자열로 박아 둔 자리가 0곳이어야 한다(placeholder 는 예시다).
  const hardCoded = SRC.match(/["'](\d{6})["']\s*:/g) || [];
  assert.equal(hardCoded.length, 0, `손박음 코드표가 남았다: ${hardCoded}`);
  assert.match(SRC, /local:\s*\[\]/);
});

test("⑴ 토큰을 손으로 붙이지 않는다 — authFetch 를 쓴다", () => {
  assert.match(SRC, /from\s+["']@\/lib\/auth["']/);
  assert.match(SRC, /authFetch\(krStockSearchPath\(/);
});

// ── ⑵ 고른 줄이 두 칸을 함께 채운다 ──────────────────────────────────────
test("⑵ 고른 줄이 shcode·hname 을 ★함께★ 채운다", () => {
  const pick = SRC.match(/const pickSymbol[\s\S]{0,400}?\}, \[\]\);/);
  assert.ok(pick, "pickSymbol 이 없다");
  assert.match(pick[0], /shcode:\s*hit\.code/);
  assert.match(pick[0], /hname:\s*hit\.name/);
});

test("⑵ 고른 뒤 드롭다운이 닫히고 앞 응답이 안 남는다", () => {
  const pick = SRC.match(/const pickSymbol[\s\S]{0,400}?\}, \[\]\);/)[0];
  assert.match(pick, /setSymOpen\(false\)/);
  assert.match(pick, /setSymServer\(SERVER_IDLE\)/);
});

// ── ⑶ 기본 종목 0개인 화면의 사유 ───────────────────────────────────────
test("⑶ localScope:false 면 「기본 종목 안에서만」 을 ★안 적는다★ · 사유만 적는다", () => {
  const fail = { kind: "fail", items: [], available: false, reason: "" };
  const v = stockSearchView({ query: "한미약품", local: [], server: fail, localScope: false });
  assert.equal(v.note, SEARCH_UNREACHED_NOTE);
  assert.ok(!v.note.includes("기본 종목"), "기본 종목이 0개인데 그렇게 적었다");
  assert.equal(v.searchedAll, false);
  assert.equal(v.rows.length, 0);
});

test("⑶ 서버가 준 사유가 있으면 ★그 글자★ 를 쓴다(지어낸 사유로 덮지 않는다)", () => {
  const fail = { kind: "fail", items: [], available: false, reason: "상장목록 갱신 중입니다." };
  const v = stockSearchView({ query: "삼성", local: [], server: fail, localScope: false });
  assert.equal(v.note, "상장목록 갱신 중입니다.");
});

test("⑶ 그 화면이 localScope:false 로 부른다", () => {
  // ★주석이 아니라 ⟪실제 호출⟫ 을 본다★ 이 파일 머리말에도 같은 글자가 있어
  //   파일 전체를 훑으면 주석만으로 초록이 된다(그 자를 한 번 썼다가 고쳤다).
  const call = SRC.match(/stockSearchView\(\{[\s\S]{0,300}?\}\);/);
  assert.ok(call, "stockSearchView 호출이 없다");
  assert.match(call[0], /localScope:\s*false/);
  assert.match(call[0], /local:\s*\[\]/);
});

// ── ⑷ 형제 화면은 한 글자도 안 바뀐다 ──────────────────────────────────
test("⑷ 기본값(localScope 미지정)은 종전 글자 그대로다", () => {
  const fail = { kind: "fail", items: [], available: false, reason: "" };
  const v = stockSearchView({ query: "한미약품", local: [], server: fail });
  assert.equal(v.note, `${SEARCH_UNREACHED_NOTE} 지금은 이 화면에 들어 있는 기본 종목 안에서만 찾았습니다.`);
});

test("⑷ TopToolbar 는 localScope 를 안 넘긴다 — 24종목을 들고 있어 그 문장이 참이다", () => {
  assert.ok(!TOP.includes("localScope"), "형제 화면이 바뀌었다");
  assert.match(TOP, /localStockMatches\(query,\s*STOCK_MAP\)/);
});

test("⑷ 한 벌의 기본값이 true 다(명시적으로 false 일 때만 갈린다)", () => {
  assert.match(LIB, /input\.localScope\s*!==\s*false/);
});

// ── ⑸ 어제 되던 것 ─────────────────────────────────────────────────────
test("⑸ 손으로 적는 두 칸이 그대로 있다 — 코드를 직접 쳐도 된다", () => {
  assert.match(SRC, /updateField\("shcode",\s*e\.target\.value\)/);
  assert.match(SRC, /updateField\("hname",\s*e\.target\.value\)/);
});

test("⑸ 죽은 화면(StrategyConfigModal)은 0줄 손대지 않았다", () => {
  assert.ok(!DEAD.includes("stockSearch"), "고객 화면이 0곳인 파일을 건드렸다");
  assert.ok(!APP.includes("StrategyConfigModal"), "그 파일이 화면에 섰다 — 계약을 다시 세워야 한다");
});

// ── ⑹ 묻는 횟수 ────────────────────────────────────────────────────────
test("⑹ 타이핑마다 묻지 않는다 — 디바운스 + 떠난 요청 끊기", () => {
  assert.match(SRC, /setTimeout\(/);
  assert.match(SRC, /new AbortController\(\)/);
  assert.match(SRC, /ctl\.abort\(\)/);
});

test("⑹ 드롭다운이 닫힌 회는 ★0회★ 묻는다 — 목록에서 전략을 고를 때 안 묻는다", () => {
  const eff = SRC.match(/useEffect\(\(\) => \{\s*\n\s*if \(!symOpen\) return;[\s\S]{0,900}?\}, \[symQuery, symOpen\]\);/);
  assert.ok(eff, "symOpen 게이트가 없다");
});

test("⑹ 묻고 있는 회에는 아무 말도 안 한다 — 타이핑 중 경고 0픽셀", () => {
  const loading = { ...SERVER_IDLE, kind: "loading" };
  const v = stockSearchView({ query: "삼성", local: [], server: loading, localScope: false });
  assert.equal(v.note, "");
  assert.equal(v.rows.length, 0);
});

test("⑹ 질의가 비면 드롭다운이 0픽셀이다", () => {
  const v = stockSearchView({ query: "", local: [], server: SERVER_IDLE, localScope: false });
  assert.equal(v.rows.length, 0);
  assert.equal(v.note, "");
});

// ── ⑺ 컴플라이언스·실자금 ──────────────────────────────────────────────
test("⑺ 이 회차가 넣은 글자에 금지표현 0건", () => {
  for (const bad of ["자동매매", "수익보장", "원금보장", "투자자문", "일임", "수익공증", "절대", "확실히"]) {
    const added = SRC.split("\n").filter(l => l.includes("종목명 (이름으로 찾기)") || l.includes("기본 종목"));
    for (const l of added) assert.ok(!l.includes(bad), `${bad} 가 들어 있다: ${l}`);
  }
  assert.ok(!LIB.includes("자동매매"));
});

test("⑺ 실자금 주문 경로를 0줄 건드렸다", () => {
  assert.ok(!SRC.includes("_LIVE_ORDER_ENABLED"));
  // 검색이 쓰는 호출은 ⟪읽기⟫ 하나다.
  assert.match(SRC, /krStockSearchPath/);
  assert.ok(!LIB.includes("order"), "한 벌에 주문 낱말이 들어갔다");
});
