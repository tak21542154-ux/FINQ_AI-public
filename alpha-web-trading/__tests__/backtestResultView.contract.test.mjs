/**
 * backtestResultView.contract.test.mjs — 웹 트레이딩 「백테스트 결과」 패널이
 * ⟪서버가 보낸 것만⟫ 그린다는 계약.
 *
 * 실행: node --test __tests__/backtestResultView.contract.test.mjs
 *
 * ★이 테스트가 지키는 것★
 *  ⑴ `available: false` 인 회는 숫자 ★0개★ 다 — 종전처럼 `0%`·`null%` 를 적지 않는다.
 *  ⑵ 응답에 없는 칸(`sharpe_ratio`·`equity_curve`)은 ★칸을 만들지 않는다★.
 *  ⑶ 잰 값이 온 회는 ★종전과 같은 글자★ 다(표기를 바꾸지 않았다).
 *  ⑷ 빈 곡선에 「NaN%」 를 적지 않는다.
 *  ⑸ 배선 — 두 화면이 이 판정을 ★실제로★ 쓰고, 옛 `?? 0`·`String(...)` 자리가 사라졌다.
 */
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

import {
  backtestResultView,
  backtestCurvePoints,
  backtestStatusMessage,
  backtestReason,
  BACKTEST_NO_NUMBERS_REASON,
} from "../src/lib/backtestResultView.ts";

const HERE = dirname(fileURLToPath(import.meta.url));
const read = (...p) => readFileSync(join(HERE, "..", ...p), "utf8");

// ── ⑴ 서버가 못 쟀다고 한 회 ───────────────────────────────────────────────
test("서브전략 백테스트(엔진 미연동) — 숫자 0개 · 서버 사유를 그대로 적는다", () => {
  // `app/api/routes/strategy_main_sub.py` 가 실제로 내려보내는 모양이다.
  const raw = {
    ok: true,
    available: false,
    reason: "'momentum' 유형 백테스트 엔진이 아직 연동되지 않았습니다. 추정치로 대체하지 않습니다.",
    win_rate: null,
    total_return: null,
    max_drawdown: null,
    sharpe_ratio: null,
    trade_count: 0,
    note: "성과 수치를 산출할 수 없어 표시하지 않습니다(§178).",
  };
  const view = backtestResultView(raw);
  assert.equal(view.kind, "unavailable");
  assert.equal(view.reason, raw.reason);
  assert.equal(backtestStatusMessage(view), "📊 백테스트 — 성과 수치를 받지 못했습니다");
});

test("실데이터가 없는 회(available:false) — 승률 0% 를 지어내지 않는다", () => {
  const raw = {
    ok: true,
    available: false,
    data_source: "none",
    win_rate: null,
    total_return: null,
    max_drawdown: null,
    trade_count: 0,
    note: "FinanceDataReader 과거 일봉 실데이터 기반 백테스트입니다. 과거 성과는 미래 수익을 보장하지 않습니다.",
  };
  const view = backtestResultView(raw);
  assert.equal(view.kind, "unavailable");
  assert.equal(view.reason, raw.note);
});

test("사유조차 안 온 회만 우리 문장을 쓴다", () => {
  assert.equal(backtestReason({ available: false }), BACKTEST_NO_NUMBERS_REASON);
  assert.equal(backtestReason(null), BACKTEST_NO_NUMBERS_REASON);
  assert.equal(backtestResultView(null).reason, BACKTEST_NO_NUMBERS_REASON);
});

// ── ⑵⑶ 잰 값이 온 회 ─────────────────────────────────────────────────────
test("잰 값이 온 회 — 글자가 종전과 같다 · 없는 칸(샤프)은 만들지 않는다", () => {
  const view = backtestResultView({
    ok: true,
    available: true,
    win_rate: 62.5,
    total_return: 11.4,
    max_drawdown: 7.2,
    avg_return: 1.3,
    trade_count: 18,
  });
  assert.equal(view.kind, "measured");
  assert.deepEqual(view.cards, [
    { label: "승률", value: "62.5%", tone: "green" },
    { label: "수익률", value: "+11.4%", tone: "green" },
    { label: "최대낙폭", value: "-7.2%", tone: "red" },
    { label: "거래횟수", value: "18회", tone: "text" },
  ]);
  assert.equal(backtestStatusMessage(view), "📊 백테스트 완료");
});

test("손실 회차는 부호·색이 종전과 같다", () => {
  const view = backtestResultView({ available: true, total_return: -3.5, win_rate: 0 });
  assert.deepEqual(view.cards, [
    { label: "승률", value: "0%", tone: "green" },
    { label: "수익률", value: "-3.5%", tone: "red" },
  ]);
});

test("수익률 0 은 잰 값이다 — 부호 없이 초록(종전과 같다)", () => {
  const view = backtestResultView({ available: true, total_return: 0 });
  assert.deepEqual(view.cards, [{ label: "수익률", value: "0%", tone: "green" }]);
});

test("샤프가 실제로 오면 그린다(종전 표기 그대로)", () => {
  const view = backtestResultView({ available: true, sharpe_ratio: 1.42 });
  assert.deepEqual(view.cards, [{ label: "샤프비율", value: "1.42", tone: "gold" }]);
});

test("수가 아닌 칸은 칸을 만들지 않는다 — 문자열·불리언·NaN", () => {
  const view = backtestResultView({
    available: true,
    win_rate: "62.5",
    total_return: true,
    max_drawdown: Number.NaN,
    trade_count: 4,
  });
  assert.deepEqual(view.cards, [{ label: "거래횟수", value: "4회", tone: "text" }]);
});

test("available 이 참인데 남는 칸이 0개면 빈 격자를 그리지 않는다", () => {
  const view = backtestResultView({ available: true, note: "서버 사유" });
  assert.equal(view.kind, "unavailable");
  assert.equal(view.reason, "서버 사유");
});

test("available 칸이 없는 구버전 응답도 잰 값은 그대로 그린다", () => {
  const view = backtestResultView({ win_rate: 50, total_return: 1 });
  assert.equal(view.kind, "measured");
  assert.equal(view.cards.length, 2);
});

// ── ⑷ 곡선 ───────────────────────────────────────────────────────────────
test("곡선이 없거나 반쪽이면 통째로 물러난다(NaN% 를 적지 않는다)", () => {
  assert.equal(backtestCurvePoints({ available: true }), null);
  assert.equal(backtestCurvePoints({ equity_curve: [] }), null);
  assert.equal(backtestCurvePoints({ equity_curve: [100] }), null);
  assert.equal(backtestCurvePoints({ equity_curve: [100, "101"] }), null);
  assert.equal(backtestCurvePoints({ equity_curve: [100, Number.NaN] }), null);
  assert.equal(backtestCurvePoints(null), null);
});

test("곡선이 실제로 오면 점을 그대로 낸다", () => {
  assert.deepEqual(backtestCurvePoints({ equity_curve: [100, 101.5, 99] }), [100, 101.5, 99]);
});

// ── ⑸ 배선 — 두 화면이 이 판정을 실제로 쓴다 ────────────────────────────
test("배선: SubStrategy 가 판정을 쓰고 옛 String(sharpe_ratio) 자리가 없다", () => {
  const src = read("src", "components", "SubStrategy.tsx");
  assert.match(src, /backtestResultView/);
  assert.match(src, /backtestStatusMessage/);
  assert.doesNotMatch(src, /String\(backtestResult\.sharpe_ratio\)/);
  assert.doesNotMatch(src, /backtestResult\.win_rate\}%/);
  assert.doesNotMatch(src, /setMsg\("📊 백테스트 완료"\)/);
});

test("배선: StrategyConfigModal 이 판정을 쓰고 옛 `?? 0` 메움이 없다", () => {
  const src = read("src", "components", "StrategyConfigModal.tsx");
  assert.match(src, /backtestResultView/);
  assert.match(src, /backtestCurvePoints/);
  assert.doesNotMatch(src, /sharpe_ratio: result\.sharpe_ratio \?\? 0/);
  assert.doesNotMatch(src, /win_rate: result\.win_rate \?\? 0/);
  assert.doesNotMatch(src, /최근 3개월/);
  assert.doesNotMatch(src, /3개월 전/);
});

test("배선: 서버가 보내지 않는 칸을 프론트 타입이 ⟪있다⟫ 고 적지 않는다", () => {
  // `/api/strategy/backtest` 응답 dict 에 sharpe_ratio·equity_curve 가 0개다.
  const route = readFileSync(
    join(HERE, "..", "..", "alpha-backend", "app", "api", "routes", "strategy.py"),
    "utf8",
  );
  const body = route.slice(route.indexOf('@router.post("/backtest"'));
  const block = body.slice(0, body.indexOf('@router.post("/run"'));
  assert.ok(!block.includes('"sharpe_ratio"'), "라우트가 샤프를 보내게 됐다면 이 계약을 다시 세라");
  assert.ok(!block.includes('"equity_curve"'), "라우트가 곡선을 보내게 됐다면 이 계약을 다시 세라");
  assert.ok(block.includes('"available"') && block.includes('"note"'));
});
