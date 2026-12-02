/**
 * topToolbarIndex.contract.test.mjs — ★상단 툴바의 지수 두 칸★ 이 ⟪잰 적 없는 수⟫ 를
 * 적지 않고, ★하단 상태바와 같은 한 벌★ 을 본다는 계약(§178).
 *
 * 실행: node --test "__tests__/topToolbarIndex.contract.test.mjs"
 *
 * ★종전 결함★ `TopToolbar.tsx` 의 KOSPI·KOSDAQ 칸이 `{"---"}{"0.00"}` 였다 —
 *   고객 화면에 「KOSPI --- ---0.00」 으로 떴고, 그 `0.00` 은 ★잰 적 없는 수★ 다.
 *   그리고 ⟪왜 비어 있는지⟫ 를 ★0글자★ 로 두어, 하단 바가 이미 적고 있는 사유
 *   (「지수 시세를 받는 경로가 아직 없습니다 …」)를 이 자리만 말하지 않았다.
 *
 * ★무엇을 지키는가★
 *  ⑴ 화면이 손으로 적은 수(`"0.00"`·`"---"`)가 ★0건★ 이다.
 *  ⑵ 화면이 그 한 벌(`statusBarView`)을 import 해서 쓴다.
 *  ⑶ 두 자리(상단·하단)가 ★같은 한 벌·같은 꼴★ 이다 — 갈라지면 한쪽이 또 거짓을 말한다.
 *  ⑷ 모르는 회에 등락 두 칸이 ★0픽셀★ 이고 사유를 `title` 로 쥔다.
 *  ⑸ 묻는 쪽이 ★이 화면 안에 0곳★ 이다 — `useMarketIndices` 한 벌이 받아 온 수를
 *      넘기고, 하단 바와 ★같은 한 번의 조회★ 를 나눠 본다(`6020857cb`).
 *  ⑹ 컴플라이언스 — 이 자리 글자에 금지표현이 0건이다.
 */
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

import {
  INDEX_UNKNOWN_TEXT,
  INDEX_UNMEASURED_NOTE,
  NEUTRAL_COLOR,
  marketIndexView,
} from "../src/lib/statusBarView.ts";

const HERE = dirname(fileURLToPath(import.meta.url));
const read = (...p) => readFileSync(join(HERE, "..", ...p), "utf8");
const TOP = read("src", "components", "TopToolbar.tsx");
const BOTTOM = read("src", "components", "StatusBar.tsx");

/** 상단 툴바의 ⟪시장 지수⟫ 묶음만 떼어 본다. */
function indexBlock(src) {
  const i = src.indexOf("{/* 시장 지수");
  assert.ok(i > 0, "상단 툴바에 ⟪시장 지수⟫ 묶음이 있어야 한다");
  const j = src.indexOf("<div className=\"flex-1\" />", i);
  assert.ok(j > i, "그 묶음 뒤의 여백 칸을 찾아야 한다");
  return src.slice(i, j);
}

const NL = String.fromCharCode(10);

/** 상단 툴바의 ⟪지수 한 칸⟫ 을 그리는 한 벌 배선만 떼어 본다. */
function renderBlock(src) {
  const i = src.indexOf("const renderIndex = ");
  assert.ok(i > 0, "상단 툴바에 `renderIndex` 배선이 있어야 한다");
  const j = src.indexOf(NL + "  };", i);
  assert.ok(j > i);
  return src.slice(i, j);
}

// ── ⑴ 손으로 적은 수가 0건이다 ──────────────────────────────────────────

/** 주석을 걷어낸다 — ⟪종전 결함을 적어 둔 글⟫ 과 ⟪그리는 코드⟫ 를 섞어 세지 않는다. */
function code(block) {
  return block.replace(/\/\*[\s\S]*?\*\//g, "").replace(/\{\/\*[\s\S]*?\*\/\}/g, "");
}

test("상단 툴바가 그리는 코드에 ⟪잰 적 없는 `0.00`⟫ 이 0건이다", () => {
  // 종전 결함: `{"---"}{"0.00"}` 가 두 칸에 각 1곳씩 있었다.
  for (const block of [code(indexBlock(TOP)), code(renderBlock(TOP))]) {
    assert.equal(block.includes("0.00"), false, block);
  }
  assert.equal(code(TOP).includes('{"0.00"}'), false);
});

test("상단 툴바가 그리는 코드에 손박음 자리표시자 `---` 가 0건이다", () => {
  for (const block of [code(indexBlock(TOP)), code(renderBlock(TOP))]) {
    assert.equal(block.includes("---"), false, block);
  }
  assert.equal(code(TOP).includes('{"---"}'), false);
});

test("화면이 지수 화살표·수서식을 제가 짓지 않는다", () => {
  for (const block of [code(indexBlock(TOP)), code(renderBlock(TOP))]) {
    for (const bad of ["▲", "▼", "toFixed", "(+", "%)"]) {
      assert.equal(block.includes(bad), false, `${bad} 가 화면에 남아 있다`);
    }
  }
});

// ── ⑵ 한 벌을 본다 ─────────────────────────────────────────────────────

test("상단 툴바가 하단 바와 같은 한 벌을 import 한다", () => {
  assert.match(TOP, /from '@\/lib\/statusBarView'/);
  assert.match(TOP, /marketIndexView/);
  assert.match(TOP, /type MarketIndex/);
});

test("상단 툴바가 그 한 벌을 실제로 부른다 — import 만 해 두지 않았다", () => {
  const block = indexBlock(TOP);
  // `6020857cb` 이후 두 칸은 ★한 벌이 받아 온 수★ 를 받는다 — `null` 못박기는 끝났다.
  assert.match(block, /renderIndex\('KOSPI', marketIndices\.kospi, marketIndices\.note\)/);
  assert.match(block, /renderIndex\('KOSDAQ', marketIndices\.kosdaq, marketIndices\.note\)/);
  assert.equal(/renderIndex\('KOSPI', null\)/.test(block), false, "`null` 못박기가 되돌아왔다");
  assert.equal(/renderIndex\('KOSDAQ', null\)/.test(block), false, "`null` 못박기가 되돌아왔다");
  assert.match(TOP, /const renderIndex = \(label: string, idx: MarketIndex \| null, note\?: string\)/);
  assert.match(TOP, /const v = marketIndexView\(idx, note\);/);
});

// ── ⑶ 두 자리가 같은 꼴이다 ────────────────────────────────────────────

test("상단·하단이 ⟪같은 한 벌⟫ 의 같은 네 칸을 읽는다", () => {
  for (const src of [TOP, BOTTOM]) {
    for (const field of ["v.valueText", "v.changeText", "v.rateText", "v.color"]) {
      assert.ok(src.includes(field), `${field} 를 안 읽는다`);
    }
  }
});

test("두 자리 다 ⟪아는 회에만 흰색⟫ 이라는 같은 규칙을 쓴다", () => {
  for (const src of [TOP, BOTTOM]) {
    assert.match(src, /v\.known \? ['"]#ffffff['"] : v\.color/);
  }
});

test("두 자리 다 사유를 `title` 로 쥔다 (상단은 종전 0건이었다)", () => {
  for (const src of [TOP, BOTTOM]) {
    assert.match(src, /title=\{v\.title \|\| undefined\}/);
  }
});

// ── ⑷ 모르는 회의 꼴 ───────────────────────────────────────────────────

test("모르는 회에 등락 두 칸이 0픽셀이 되도록 조건부로 그린다", () => {
  const block = renderBlock(TOP);
  assert.match(block, /\{v\.changeText && \(/);
  assert.match(block, /\{v\.rateText && \(/);
});

test("한 벌이 내는 ⟪모르는 회⟫ 가 상단 툴바가 기대하는 꼴이다", () => {
  const v = marketIndexView(null);
  assert.equal(v.known, false);
  assert.equal(v.valueText, INDEX_UNKNOWN_TEXT);
  assert.equal(v.changeText, "");
  assert.equal(v.rateText, "");
  assert.equal(v.color, NEUTRAL_COLOR);
  assert.equal(v.title, INDEX_UNMEASURED_NOTE);
});

test("모르는 회에 ⟪상승 빨강⟫ 이 0건이다", () => {
  assert.equal(marketIndexView(null).color, NEUTRAL_COLOR);
});

test("⟪잰 0⟫(보합)은 삼키지 않는다 — 종전 그대로 수를 적는다", () => {
  const v = marketIndexView({ value: 2500, change: 0, changeRate: 0 });
  assert.equal(v.known, true);
  assert.equal(v.valueText, "2500.00");
  assert.equal(v.changeText, "▲0.00");
  assert.equal(v.rateText, "(+0.00%)");
});

// ── ⑸ 경로를 지어내지 않았다 ───────────────────────────────────────────

test("이 화면은 ★제가 묻지 않는다★ — 묻는 쪽은 앱 전체에 한 벌이다", () => {
  // `6020857cb` 가 조회를 `lib/marketIndicesStore` 한 벌로 모았다. 위·아래 두 바가
  // 제각기 물으면 ⑴ 한 화면이 ★서로 다른 수★ 를 적고 ⑵ 1분에 두 번 묻는다.
  const block = indexBlock(TOP);
  assert.equal(/fetch\(/.test(block), false, "지수 묶음에서 새 조회를 하지 않는다");
  assert.equal(TOP.includes("MARKET_INDICES_ROUTE"), false, "화면이 그 주소를 직접 쥐었다");
  assert.equal(TOP.includes('"/api/market/indices"'), false);
  assert.equal(TOP.includes("'/api/market/indices'"), false);
  // 받아 오는 길은 ★하단 바와 같은 한 벌★ 이다.
  assert.match(TOP, /from '@\/hooks\/useMarketIndices'/);
  assert.match(TOP, /const marketIndices = useMarketIndices\(\);/);
  assert.match(BOTTOM, /useMarketIndices\(\)/);
  // 백엔드 `kospi_return_pct` 는 ⟪전일 종가 등락률⟫ 이지 실시간 지수가 아니다 — 여전히 0건.
  assert.equal(TOP.includes("kospi_return_pct"), false);
});

test("두 칸이 그대로 있다 — 고객이 보던 것을 없애지 않았다", () => {
  const block = indexBlock(TOP);
  assert.ok(block.includes("'KOSPI'"));
  assert.ok(block.includes("'KOSDAQ'"));
});

// ── ⑹ 컴플라이언스 ─────────────────────────────────────────────────────

test("이 자리 글자에 금지표현이 0건이다", () => {
  const text = code(indexBlock(TOP)) + code(renderBlock(TOP)) + INDEX_UNMEASURED_NOTE;
  for (const banned of [
    "자동매매",
    "수익보장",
    "보장",
    "추천",
    "투자자문",
    "일임",
    "안전",
    "원금",
    "공증",
  ]) {
    assert.equal(text.includes(banned), false, `금지표현 「${banned}」`);
  }
});
