/**
 * futuresChartSource.contract.test.mjs — 웹 선물 매매화면의 ★차트★ 가 ⟪자기가 그리는
 * 캔들이 누구 것인지⟫ 적는다는 계약(§178).
 *
 * 실행: node --test "__tests__/futuresChartSource.contract.test.mjs"
 *
 * ★무엇을 지키는가★
 *  ⑴ TradingView 가 주지 않는 거래소 탭(지금은 「탭비트⭐」)은 ⟪바이비트 기준⟫ 이라고
 *     적는다 — 종전엔 그 탭의 차트가 바이비트 캔들인데 화면이 ★0글자★ 였다.
 *  ⑵ 제 거래소 캔들을 그리는 탭(바이비트·OKX·바이낸스)은 ★한 글자도 안 적는다★ —
 *     0픽셀이다(없는 경고를 띄우지 않는다).
 *  ⑶ 거래소 코드 표가 ★한 벌★ 이다 — `TradingViewChart.tsx` 가 사본을 두지 않는다.
 *  ⑷ 배선 — 화면이 그 한 벌을 부르고, 글자를 제가 짓지 않는다.
 *  ⑸ 컴플라이언스 — 이 한 줄에 '자동매매'·수익보장·투자자문 어휘가 0건이다.
 */
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

import {
  FUTURES_CHART_TV,
  FUTURES_CHART_FALLBACK_EXCHANGE,
  FUTURES_CHART_FALLBACK_TV,
  FUTURES_EXCHANGES,
  futuresChartTv,
  futuresChartIsOwn,
  futuresChartNote,
} from "../src/lib/futuresTickers.ts";

const HERE = dirname(fileURLToPath(import.meta.url));
const read = (...p) => readFileSync(join(HERE, "..", ...p), "utf8");
const CHART = read("src", "components", "TradingViewChart.tsx");
const SCREEN = read("src", "components", "FuturesTrading.tsx");

// ── ⑴⑵ 누구에게 말하고 누구에게 침묵하는가 ──────────────────────────────────

test("제 거래소 캔들을 그리는 탭에는 한 글자도 안 적는다 — 0픽셀이다", () => {
  for (const ex of ["bybit", "okx", "binance"]) {
    assert.equal(futuresChartIsOwn(ex), true, ex);
    assert.equal(futuresChartNote(ex, "아무이름"), "", ex);
  }
});

test("TradingView 가 안 주는 탭(탭비트)에는 ⟪바이비트 기준⟫ 이라고 적는다", () => {
  assert.equal(futuresChartIsOwn("tapbit"), false);
  const note = futuresChartNote("tapbit", "탭비트⭐");
  assert.ok(note.includes("탭비트⭐"), note);
  assert.ok(note.includes("바이비트"), note);
  // ★무엇이 남의 것인지 적는다★ 「차트」·「캔들」 둘 다 적어야, 위 머리줄의 `—` 와
  //   아래 차트의 그려진 봉이 ⟪다른 출처⟫ 임을 고객이 가를 수 있다.
  assert.ok(note.includes("차트"), note);
  assert.ok(note.includes("캔들"), note);
});

test("대소문자·공백에 흔들리지 않는다", () => {
  assert.equal(futuresChartIsOwn(" BYBIT "), true);
  assert.equal(futuresChartIsOwn("Binance"), true);
  assert.notEqual(futuresChartNote(" TAPBIT ", "탭비트⭐"), "");
});

test("모르는 코드는 ⟪제 캔들이 아니다⟫ 로 보고 폴백 거래소를 적는다", () => {
  // TradingView 표에 없는 코드는 위젯이 폴백 거래소를 그린다 — 그러면 그 사실을
  // 반드시 적어야 한다(종전 `?? "BYBIT"` 은 말없이 떨어졌다).
  assert.equal(futuresChartIsOwn("gate"), false);
  assert.equal(futuresChartTv("gate"), FUTURES_CHART_FALLBACK_TV);
  assert.notEqual(futuresChartNote("gate", "게이트"), "");
});

test("이름을 지어내지 않는다 — 탭 글자가 비면 코드를, 둘 다 없으면 침묵한다", () => {
  assert.ok(futuresChartNote("tapbit", "").includes("tapbit"));
  assert.ok(futuresChartNote("tapbit", null).includes("tapbit"));
  assert.equal(futuresChartNote("", ""), "");
  assert.equal(futuresChartNote("", null), "");
});

// ── ⑶ 표가 한 벌인가 ─────────────────────────────────────────────────────────

test("TradingView 코드 표의 사본이 `TradingViewChart.tsx` 에 0개다", () => {
  assert.ok(!/const TV_EXCHANGE/.test(CHART), "사본 `TV_EXCHANGE` 가 되살아났다");
  assert.ok(CHART.includes("futuresChartTv"), "한 벌을 부르지 않는다");
  // ★말없이 떨어지는 폴백이 0개★ 종전 `?? "BYBIT"` 가 그 자리였다.
  assert.ok(!/\?\?\s*"BYBIT"/.test(CHART), '말없는 `?? "BYBIT"` 폴백이 남았다');
});

test("폴백 거래소는 표 안에 있고, TradingView 코드가 표에서 나온다", () => {
  assert.equal(typeof FUTURES_CHART_TV[FUTURES_CHART_FALLBACK_EXCHANGE], "string");
  assert.equal(FUTURES_CHART_FALLBACK_TV, FUTURES_CHART_TV[FUTURES_CHART_FALLBACK_EXCHANGE]);
});

test("화면의 거래소 탭 넷이 전부 표에 적혀 있다 — 모르는 탭이 0개다", () => {
  for (const ex of FUTURES_EXCHANGES) {
    assert.ok(ex.id in FUTURES_CHART_TV, `${ex.id} 가 표에 없다`);
  }
});

test("표의 `null` 은 ⟪어댑터 대기⟫ 와 같은 탭이다 — 지금은 탭비트 하나다", () => {
  const unsupported = Object.keys(FUTURES_CHART_TV).filter(k => FUTURES_CHART_TV[k] === null);
  assert.deepEqual(unsupported, ["tapbit"]);
});

// ── ⑷ 배선 — 화면이 한 벌을 부르는가 ────────────────────────────────────────

test("화면이 `futuresChartNote` 를 부르고 선택된 탭의 글자를 넘긴다", () => {
  assert.ok(SCREEN.includes("futuresChartNote("), "한 벌을 부르지 않는다");
  assert.ok(/futuresChartNote\(\s*\r?\n?\s*selectedExchange/.test(SCREEN), "선택된 거래소를 안 넘긴다");
  assert.ok(SCREEN.includes("{chartNote && ("), "조건부 렌더가 없다 — 0픽셀이 깨진다");
});

test("그 줄은 ★차트 바로 위★ 에 선다 — 위젯보다 앞에 있다", () => {
  const noteAt = SCREEN.indexOf("{chartNote && (");
  const chartAt = SCREEN.indexOf("<TradingViewChart");
  assert.ok(noteAt > 0 && chartAt > 0);
  assert.ok(noteAt < chartAt, "줄이 차트 뒤에 있다 — 고객이 봉을 먼저 읽는다");
});

test("화면이 제 문장을 짓지 않는다 — 손박음 글자가 0건이다", () => {
  assert.ok(!SCREEN.includes("아래 차트의 캔들은"), "화면에 손박음 문장이 생겼다");
  assert.ok(!SCREEN.includes("선물 차트를 아직"), "화면에 손박음 문장이 생겼다");
});

test("형제(현물)와 같은 꼴로 그린다 — 같은 className", () => {
  const SPOT = read("src", "components", "CryptoTrading.tsx");
  const CLS = 'className="flex-shrink-0 px-3 py-1 bg-[#1a1408] border-b border-[#f59e0b]/40 text-[9px] text-[#f59e0b] leading-snug"';
  assert.ok(SPOT.includes(CLS), "형제 줄의 className 이 바뀌었다 — 둘을 같이 고쳐라");
  assert.ok(SCREEN.includes(CLS), "선물 줄이 형제와 다른 꼴로 그려진다");
});

// ── ⑸ 컴플라이언스 ──────────────────────────────────────────────────────────

test("이 한 줄에 금지표현이 0건이다", () => {
  const note = futuresChartNote("tapbit", "탭비트⭐");
  for (const bad of ["자동매매", "수익보장", "보장", "투자자문", "일임", "추천", "안전", "원금"]) {
    assert.ok(!note.includes(bad), `${bad} 가 들어 있다: ${note}`);
  }
});

// ── 탭을 내리지도 · 어댑터를 지어내지도 않았다 ───────────────────────────────

test("고객이 고를 수 있던 탭이 하나도 안 줄었다", () => {
  assert.deepEqual(
    FUTURES_EXCHANGES.map(e => e.label),
    ["탭비트⭐", "바이비트", "OKX", "바이낸스"],
  );
  assert.ok(SCREEN.includes('useState("tapbit")'), "기본 탭이 바뀌었다");
});
