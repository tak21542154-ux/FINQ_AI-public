/**
 * strategyTabRows.contract.test.mjs — 웹 트레이딩 「전략」 탭이 ⟪못 물어본 것⟫ 을
 * ⟪없는 것⟫ 이라고 적지 않고, ⟪서버에 없는 칸⟫ 을 0 으로 메우지 않는다는 계약.
 *
 * 실행: node --test __tests__/strategyTabRows.contract.test.mjs
 *
 * ★이 테스트가 지키는 것★
 *  ⑴ 응답을 못 받은 회(401·500·네트워크·읽을 수 없는 모양)는 ★「등록된 전략이 없습니다」
 *     라고 적지 않는다★ — 사유를 적는다.
 *  ⑵ ⟪물어봤고 0건⟫ 인 회는 종전 글자를 쓰되 까닭을 한 줄 덧붙인다.
 *  ⑶ 서버 `StrategyOut` 의 칸 이름(`is_active`·`settings`·`performance`)을 맞게 읽고,
 *     ★`is_active` 를 「실행중」 으로 읽지 않는다★.
 *  ⑷ 손익·거래횟수가 응답에 없으면 ★`—` 다★ — 「+0원」·「0회」 로 메우지 않고
 *     ★0 을 상승색으로 칠하지도 않는다★.
 *  ⑸ 배선 — `Portfolio.tsx` 가 그 주소를 ★토큰과 함께★ 부르고, 서버에 없는 칸
 *     (`is_running`·`pnl_pct`)을 읽는 자리가 사라졌다.
 */
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

import {
  STRATEGY_TAB_ROUTE,
  STRATEGY_TAB_EMPTY_TITLE,
  STRATEGY_TAB_BASIS,
  STRATEGY_TAB_UNKNOWN,
  strategyStatusLabel,
  strategyPnlTone,
  strategyPnlText,
  strategyTradeCountText,
  strategyTabRows,
  strategyTabView,
} from "../src/lib/strategyTabRows.ts";

const HERE = dirname(fileURLToPath(import.meta.url));
const read = (...p) => readFileSync(join(HERE, "..", ...p), "utf8");

const ok = (raw) => ({ kind: "ok", raw });

// ── ⑴ 못 받은 회 ───────────────────────────────────────────────────────────
test("HTTP 401 — 「등록된 전략이 없습니다」 가 아니라 로그인 사유를 적는다", () => {
  const v = strategyTabView({ kind: "failed", status: 401 });
  assert.equal(v.rows.length, 0);
  assert.notEqual(v.notice.title, STRATEGY_TAB_EMPTY_TITLE);
  assert.match(v.notice.hint, /로그인/);
});

test("HTTP 500 — 상태코드를 남긴다(§178 — 사유를 지어내지 않는다)", () => {
  const v = strategyTabView({ kind: "failed", status: 500 });
  assert.match(v.notice.hint, /500/);
  assert.notEqual(v.notice.title, STRATEGY_TAB_EMPTY_TITLE);
});

test("네트워크 실패(상태코드 없음) — 「없다」 고 단정하지 않는다", () => {
  const v = strategyTabView({ kind: "failed" });
  assert.notEqual(v.notice.title, STRATEGY_TAB_EMPTY_TITLE);
});

test("아직 못 물어본 회(loading) — 「없다」 가 아니라 「불러오는 중」 이다", () => {
  const v = strategyTabView({ kind: "loading" });
  assert.notEqual(v.notice.title, STRATEGY_TAB_EMPTY_TITLE);
});

test("배열도 `strategies` 도 아닌 본문 — 0건이 아니라 못 읽었다고 적는다", () => {
  assert.equal(strategyTabRows({ detail: "유효하지 않은 토큰입니다." }), null);
  const v = strategyTabView(ok({ detail: "유효하지 않은 토큰입니다." }));
  assert.equal(v.rows.length, 0);
  assert.notEqual(v.notice.title, STRATEGY_TAB_EMPTY_TITLE);
});

// ── ⑵ 물어봤고 0건 ─────────────────────────────────────────────────────────
test("빈 배열 — 종전 글자를 쓰고 까닭을 덧붙인다", () => {
  const v = strategyTabView(ok([]));
  assert.equal(v.notice.title, STRATEGY_TAB_EMPTY_TITLE);
  assert.ok(v.notice.hint.length > 0);
});

// ── ⑶ 칸 이름 ──────────────────────────────────────────────────────────────
test("`StrategyOut` 맨 배열을 읽는다 — `settings`·`performance` 는 한 겹 안이다", () => {
  const rows = strategyTabRows([
    {
      id: 7,
      name: "변동성 돌파",
      is_active: true,
      settings: { status: "running", stock_code: "005930", stock_name: "삼성전자" },
      performance: { pnl: 123456, trade_count: 12, win_rate: 0, total_return: 0 },
    },
  ]);
  assert.equal(rows.length, 1);
  assert.deepEqual(rows[0], {
    key: "7",
    name: "변동성 돌파",
    running: true,
    statusLabel: "실행중",
    symbolText: "삼성전자",
    pnl: 123456,
    tradeCount: 12,
  });
});

test("★`is_active: true` 만으로 「실행중」 이 되지 않는다★ — 상태는 `settings.status` 다", () => {
  const rows = strategyTabRows([{ id: 1, name: "A", is_active: true, settings: {} }]);
  assert.equal(rows[0].running, false);
  assert.equal(rows[0].statusLabel, "활성");
  assert.equal(strategyStatusLabel(undefined, true), "활성");
  assert.equal(strategyStatusLabel("running", false), "실행중");
});

test("일시정지는 「실행중」 이 아니다 (`strategy.py:63` 이 쓰는 낱말)", () => {
  const rows = strategyTabRows([{ id: 2, name: "B", is_active: true, settings: { status: "paused" } }]);
  assert.equal(rows[0].running, false);
  assert.equal(rows[0].statusLabel, "일시정지");
});

test("모르는 상태 낱말은 지어내지 않고 그대로 적는다", () => {
  assert.equal(strategyStatusLabel("liquidating", true), "liquidating");
});

test("`stockName` 캐멀 꼴·`/api/strategy/list` 싸개도 받는다", () => {
  const rows = strategyTabRows({
    ok: true,
    strategies: [{ id: 3, name: "C", status: "stopped", stockName: "카카오" }],
  });
  assert.equal(rows[0].symbolText, "카카오");
  assert.equal(rows[0].statusLabel, "중지");
});

test("종목명이 없으면 코드로, 둘 다 없으면 `null` — 0 으로 메우지 않는다", () => {
  const rows = strategyTabRows([
    { id: 4, name: "D", settings: { stock_code: "035720" } },
    { id: 5, name: "E", settings: {} },
  ]);
  assert.equal(rows[0].symbolText, "035720");
  assert.equal(rows[1].symbolText, null);
});

// ── ⑷ 없는 값을 0 으로 메우지 않는다 ───────────────────────────────────────
test("손익이 응답에 없으면 `—` 다 — 「+0」 이라고 적지 않는다", () => {
  const rows = strategyTabRows([{ id: 6, name: "F", settings: {}, performance: { win_rate: 0, total_return: 0 } }]);
  assert.equal(rows[0].pnl, null);
  assert.equal(rows[0].tradeCount, null);
  assert.equal(strategyPnlText(null), STRATEGY_TAB_UNKNOWN);
  assert.equal(strategyTradeCountText(null), STRATEGY_TAB_UNKNOWN);
});

test("★0 은 상승색이 아니다★ 못 읽은 것도 색으로 말하지 않는다", () => {
  assert.equal(strategyPnlTone(0), "flat");
  assert.equal(strategyPnlTone(null), "flat");
  assert.equal(strategyPnlTone(1), "up");
  assert.equal(strategyPnlTone(-1), "down");
});

test("잰 0 은 적는다 — `—` 가 아니라 「0」 이다", () => {
  const rows = strategyTabRows([{ id: 8, name: "G", performance: { pnl: 0, trade_count: 0 } }]);
  assert.equal(rows[0].pnl, 0);
  assert.equal(strategyPnlText(0), "0");
  assert.equal(strategyTradeCountText(0), "0회");
});

test("수가 아닌 손익(`NaN`·문자열·null)은 버린다", () => {
  for (const bad of [NaN, Infinity, "123", null, undefined, {}]) {
    const rows = strategyTabRows([{ id: 9, name: "H", performance: { pnl: bad } }]);
    assert.equal(rows[0].pnl, null, `pnl=${String(bad)}`);
  }
});

test("`settings.pnl` 사본도 읽는다 (`coin_strategy_engine.py:1255` 가 두 곳에 쓴다)", () => {
  const rows = strategyTabRows([{ id: 10, name: "I", settings: { pnl: -500, trade_count: 3 } }]);
  assert.equal(rows[0].pnl, -500);
  assert.equal(rows[0].tradeCount, 3);
  assert.equal(strategyPnlText(-500), "-500");
});

test("이름이 없으면 전략 종류, 그것도 없으면 지어내지 않고 못박은 글자다", () => {
  const rows = strategyTabRows([{ id: 11, strategy_type: "grid" }, {}]);
  assert.equal(rows[0].name, "grid");
  assert.equal(rows[1].name, "이름 없는 전략");
  assert.equal(rows[1].key, "row-1");
});

// ── ⑸ 배선 ─────────────────────────────────────────────────────────────────
test("배선 — `Portfolio.tsx` 가 그 주소를 ★토큰과 함께★ 부른다", () => {
  const src = read("src", "components", "Portfolio.tsx");
  assert.match(src, /authFetch\(STRATEGY_TAB_ROUTE\)/);
  assert.ok(
    !/fetch\(`\$\{API_BASE\}\/api\/strategy`\)/.test(src),
    "토큰 없는 생 fetch 가 남아 있다",
  );
});

test("배선 — 서버에 없는 칸(`is_running`·`pnl_pct`)을 읽는 자리가 0곳이다", () => {
  const src = read("src", "components", "Portfolio.tsx");
  assert.ok(!src.includes("is_running"), "`is_running` 이 남아 있다");
  assert.ok(!src.includes("pnl_pct"), "`pnl_pct` 가 남아 있다");
  // ★「전략」 탭 안에만 겨눈다★ 잔고 요약줄의 「수익률」 은 `balanceSummaryView` 가
  //   잰 값이라 그대로 산다(그것까지 지우면 멀쩡한 칸이 사라진다).
  const tab = src.slice(src.indexOf("strategyBox.rows.map"), src.indexOf("Watchlist Tab"));
  assert.ok(!tab.includes("수익률"), "잰 값이 0개인 「수익률」 열이 남아 있다");
  assert.ok(!tab.includes("종목수"), "`stock_code ? 1 : 0` 로 셈하던 「종목수」 가 남아 있다");
});

test("배선 — 「전략」 탭이 ⟪판정 모듈⟫ 을 그대로 그린다", () => {
  const src = read("src", "components", "Portfolio.tsx");
  assert.match(src, /strategyTabView\(strategyLoad\)/);
  assert.match(src, /strategyBox\.notice/);
  assert.match(src, /strategyPnlText\(s\.pnl\)/);
  assert.match(src, /strategyTradeCountText\(s\.tradeCount\)/);
  assert.match(src, /STRATEGY_TAB_BASIS/);
});

test("배선 — 긴 전략 이름이 상태 글자를 밀어내지 않는다(형제 조각이 잰 세 칸)", () => {
  const src = read("src", "components", "Portfolio.tsx");
  const tab = src.slice(src.indexOf("strategyBox.rows.map"));
  assert.match(tab, /min-w-0/);
  assert.match(tab, /break-words/);
  assert.match(tab, /shrink-0/);
});

test("§178 — 기준 한 줄이 ⟪0 으로 메우지 않는다⟫ 는 것을 말한다", () => {
  assert.match(STRATEGY_TAB_BASIS, /0 으로 메우지 않는다/);
  assert.equal(STRATEGY_TAB_ROUTE, "/api/strategy");
});
