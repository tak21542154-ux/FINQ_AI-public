/**
 * dashboardStatTiles.contract.test.mjs — 웹 「📊 종합 대시보드」 가 ⟪잰 적 없는 수⟫ 를
 * 적지 않고, ⟪지어낸 총 투자금⟫ 을 다시 들이지 않는다는 계약.
 *
 * 실행: node --test __tests__/dashboardStatTiles.contract.test.mjs
 *
 * ★이 테스트가 지키는 것★
 *  ⑴ 못 물어본 회(401·500·네트워크·읽을 수 없는 모양)·불러오는 중·0건에는
 *     ★네 타일 전부 `—`★ 이고 사유가 선다 — 「0원」·「0개」 가 0건이다.
 *  ⑵ 「총 투자금」 은 ★언제나 `—`★ 다 — ⟪전략 수 × 500만원⟫ 이 다시 들어오면 깨진다.
 *  ⑶ 손익이 ⟪적힌⟫ 전략만 합하고, 하나도 없으면 `—` 다. 0 은 상승색이 아니다.
 *  ⑷ 승률 분모는 ⟪손익이 적힌 전략⟫ 이다 — 전체로 나누면 안 적힌 전략이 패배로 센다.
 *  ⑸ 배선 — `Dashboard.tsx` 가 그 주소를 ★토큰과 함께★ 부르고, 서버에 없는 칸과
 *     ⟪지어낸 500만원⟫·⟪실패한 회차의 업데이트 시각⟫ 이 사라졌다.
 */
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

import {
  DASHBOARD_INVESTED_UNKNOWN_SUB,
  dashboardPnlBasis,
  dashboardStatTiles,
} from "../src/lib/dashboardStatTiles.ts";
import {
  STRATEGY_TAB_UNKNOWN,
  strategyTabView,
} from "../src/lib/strategyTabRows.ts";

const HERE = dirname(fileURLToPath(import.meta.url));
const read = (...p) => readFileSync(join(HERE, "..", ...p), "utf8");

/**
 * ★주석을 걷어낸 ⟪실제로 도는 줄⟫ 만 본다★ 이 조각의 머리말은 ⟪종전에 무엇이
 * 틀렸는지⟫ 를 그 이름 그대로 적어 두었으므로, 그 글자를 세면 늘 빨강이 된다.
 */
const code = (...p) =>
  read(...p)
    .replace(/\/\*[\s\S]*?\*\//g, "")
    .split(/\r?\n/)
    .filter((l) => !l.trim().startsWith("//"))
    .join("\n");

/** 서버 `StrategyOut` 꼴 한 줄. */
const out = (over = {}) => ({
  id: 1,
  name: "삼전 분할매수",
  description: null,
  strategy_type: "dca",
  is_active: true,
  settings: { status: "running", stock_name: "삼성전자" },
  performance: {},
  created_at: "2026-10-01T00:00:00Z",
  ...over,
});

const tilesOf = (load) => dashboardStatTiles(strategyTabView(load));

// ── ⑴ 못 물어본 회·불러오는 중·0건 ─────────────────────────────────
for (const [name, load] of [
  ["401", { kind: "failed", status: 401 }],
  ["500", { kind: "failed", status: 500 }],
  ["네트워크", { kind: "failed" }],
  ["불러오는 중", { kind: "loading" }],
  ["읽을 수 없는 모양", { kind: "ok", raw: { detail: "Not authenticated" } }],
  ["0건", { kind: "ok", raw: [] }],
]) {
  test(`⑴ ${name} — 네 타일이 모두 — 이고 수가 0글자다`, () => {
    const t = tilesOf(load);
    assert.equal(t.pnlText, STRATEGY_TAB_UNKNOWN);
    assert.equal(t.runningText, STRATEGY_TAB_UNKNOWN);
    assert.equal(t.winningText, STRATEGY_TAB_UNKNOWN);
    assert.equal(t.investedText, STRATEGY_TAB_UNKNOWN);
    assert.equal(t.pnl, null);
    assert.equal(t.running, null);
    assert.equal(t.winning, null);
    // ★0 을 상승색으로 칠하지 않는다★
    assert.equal(t.pnlTone, "flat");
    // ★사유가 선다★ — 종전엔 「전략 합산」·「전체 0개」 가 섰다.
    for (const sub of [t.pnlSub, t.runningSub, t.winningSub]) {
      assert.ok(sub.length > 0);
      assert.ok(!/0원|0개/.test(sub), `사유에 0 이 수로 섰다: ${sub}`);
    }
  });
}

test("⑴′ 못 물어본 회에 「+0원」·「0개」 가 0건이다", () => {
  const t = tilesOf({ kind: "failed", status: 401 });
  const all = [t.pnlText, t.runningText, t.winningText, t.investedText].join(" ");
  assert.ok(!all.includes("0"), all);
});

// ── ⑵ 「총 투자금」 — 언제나 `—` ────────────────────────────────────
test("⑵ 총 투자금은 줄이 있어도 — 다(이 라우트엔 그 칸이 0개)", () => {
  const t = tilesOf({ kind: "ok", raw: [out(), out({ id: 2 }), out({ id: 3 })] });
  assert.equal(t.investedText, STRATEGY_TAB_UNKNOWN);
  assert.equal(t.investedSub, DASHBOARD_INVESTED_UNKNOWN_SUB);
  // ★전략 3개 × 500만원 = 15,000,000 이 다시 들어오면 깨진다★
  assert.ok(!t.investedText.includes("15,000,000"));
  assert.ok(!t.investedText.includes("5,000,000"));
});

test("⑵′ 도는 줄에 ⟪전략 수 × 500만원⟫ 이 0건이다", () => {
  for (const f of ["src/lib/dashboardStatTiles.ts", "src/components/Dashboard.tsx"]) {
    const src = code(f);
    assert.ok(!src.includes("5000000"), `${f} 에 지어낸 분모가 살아 있다`);
  }
});

// ── ⑶ 손익 — 적힌 것만 합한다 ───────────────────────────────────────
test("⑶ 손익이 하나도 안 적힌 회는 — 다(0원이 아니다)", () => {
  const t = tilesOf({ kind: "ok", raw: [out(), out({ id: 2 })] });
  assert.equal(t.pnl, null);
  assert.equal(t.pnlText, STRATEGY_TAB_UNKNOWN);
  assert.equal(t.winning, null);
  assert.equal(t.winningText, STRATEGY_TAB_UNKNOWN);
});

test("⑶′ 적힌 손익만 합하고 적힌 개수를 밝힌다", () => {
  const t = tilesOf({
    kind: "ok",
    raw: [
      out({ id: 1, performance: { pnl: 120000 } }),
      out({ id: 2, performance: { pnl: -30000 } }),
      out({ id: 3 }), // 적힌 적 없다
    ],
  });
  assert.equal(t.pnl, 90000);
  assert.equal(t.pnlText, "+90,000원");
  assert.equal(t.pnlTone, "up");
  assert.ok(t.pnlSub.includes("2/3"), t.pnlSub);
});

test("⑶″ 합이 정확히 0인 회는 ⟪적힌 0⟫ 이라 수를 적되 상승색이 아니다", () => {
  const t = tilesOf({
    kind: "ok",
    raw: [out({ id: 1, performance: { pnl: 5000 } }), out({ id: 2, performance: { pnl: -5000 } })],
  });
  assert.equal(t.pnl, 0);
  assert.equal(t.pnlText, "0원");
  assert.equal(t.pnlTone, "flat");
});

// ── ⑷ 승률 분모 ─────────────────────────────────────────────────────
test("⑷ 승률 분모는 ⟪손익이 적힌 전략⟫ 이다", () => {
  const t = tilesOf({
    kind: "ok",
    raw: [
      out({ id: 1, performance: { pnl: 10 } }),
      out({ id: 2, performance: { pnl: -10 } }),
      out({ id: 3 }),
      out({ id: 4 }),
    ],
  });
  assert.equal(t.winning, 1);
  // 전체 4개로 나누면 25% 다 — 적힌 2개 기준이면 50% 다.
  assert.ok(t.winningSub.includes("50%"), t.winningSub);
  assert.ok(t.winningSub.includes("2"), t.winningSub);
});

test("⑷′ 실행중은 settings.status 가 말한다 — is_active 가 아니다", () => {
  const t = tilesOf({
    kind: "ok",
    raw: [
      out({ id: 1, is_active: true, settings: { status: "paused" } }),
      out({ id: 2, is_active: false, settings: { status: "running" } }),
    ],
  });
  assert.equal(t.running, 1);
  assert.equal(t.runningText, "1개");
  assert.equal(t.runningSub, "전체 2개");
});

test("⑷″ dashboardPnlBasis 네 갈래", () => {
  assert.equal(dashboardPnlBasis(0, 0), "집계할 전략이 없다");
  assert.equal(dashboardPnlBasis(0, 3), "손익이 적힌 전략이 없다");
  assert.equal(dashboardPnlBasis(3, 3), "전략 3개 합산");
  assert.ok(dashboardPnlBasis(1, 3).includes("1/3"));
});

// ── ⑸ 배선 ──────────────────────────────────────────────────────────
test("⑸ Dashboard.tsx 가 토큰과 함께 묻는다(생 fetch 0건)", () => {
  const src = code("src/components/Dashboard.tsx");
  assert.ok(src.includes("authFetch(STRATEGY_TAB_ROUTE)"), "authFetch 배선이 없다");
  assert.ok(!/await fetch\(/.test(src), "생 fetch 가 살아 있다");
  assert.ok(!src.includes("API_BASE"), "주소를 손으로 짓는 자리가 남았다");
});

test("⑸′ 서버에 없는 칸을 읽는 자리가 사라졌다", () => {
  const src = code("src/components/Dashboard.tsx");
  for (const dead of [
    "is_running",
    "pnl_pct",
    "total_invested",
    "today_pnl",
    "computeStats",
    "StrategyStatus",
    "DashboardStats",
  ]) {
    assert.ok(!src.includes(dead), `${dead} 를 아직 읽는다`);
  }
});

test("⑸″ 실패한 회차에는 업데이트 시각을 찍지 않는다", () => {
  const src = code("src/components/Dashboard.tsx");
  // 시각을 찍기 전에 ⟪ok 가 아니면 돌아선다⟫ 는 문이 서 있어야 한다.
  const gate = src.indexOf('if (next.kind !== "ok") return;');
  const stamp = src.indexOf("setLastUpdated(");
  assert.ok(gate > 0, "ok 가 아닌 회차를 막는 문이 없다");
  assert.ok(gate < stamp, "시각을 먼저 찍는다");
  assert.ok(!src.includes("} finally {"), "finally 가 다시 모든 회차에 시각을 찍는다");
});

test("⑸‴ 네 타일의 수를 화면이 짓지 않는다(한 벌만 부른다)", () => {
  const src = code("src/components/Dashboard.tsx");
  assert.ok(src.includes("dashboardStatTiles(view)"), "한 벌 배선이 없다");
  assert.ok(src.includes("tiles.investedText"), "총 투자금이 한 벌을 안 쓴다");
  assert.ok(!/toLocaleString\("ko-KR"\)/.test(src), "화면이 수를 제 손으로 꾸민다");
});

// ── 컴플라이언스 ────────────────────────────────────────────────────
test("금지표현 0건", () => {
  const src = read("src/lib/dashboardStatTiles.ts");
  for (const bad of ["자동매매", "수익보장", "수익 보장", "원금보장", "일임", "투자자문", "추천", "안전"]) {
    assert.ok(!src.includes(bad), `금지표현: ${bad}`);
  }
});
