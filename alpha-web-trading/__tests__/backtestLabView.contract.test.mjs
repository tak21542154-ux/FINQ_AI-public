/**
 * backtestLabView.contract.test.mjs — 백테스트 대시보드의 「최적화」·「분석」 탭이
 * ⟪지어낸 숫자⟫ 를 ⟪잰 값⟫ 으로 적지 않는다는 계약.
 *
 * 실행: node --test "__tests__/backtestLabView.contract.test.mjs"
 *
 * ★이 테스트가 지키는 것★
 *  ⑴ 워크포워드를 못 받은 회(404·401·네트워크·읽을 수 없는 모양·0개)는 사유를 적고
 *     ★막대를 그리지 않는다★ — 종전에는 시드 난수 5구간을 언제나 그렸다.
 *  ⑵ 서버가 실제로 구간을 보낸 회는 ⟪그 값 그대로⟫ 그린다.
 *  ⑶ 배선 — `BacktestDashboard.tsx` 에서 `generateWalkForward`·`generateOptimizeGrid`
 *     두 생성기와 「최적 조합」 KPI 가 사라졌다.
 *  ⑷ 백엔드에 `/api/strategy/walk-forward` 와 조합 전수 계산이 ★없다★ (= 사유가 참이다).
 */
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

import {
  OPTIMIZE_GRID_HINT,
  OPTIMIZE_GRID_REASON,
  WALK_FORWARD_REASON,
  WALK_FORWARD_ROUTE,
  walkForwardRow,
  walkForwardRows,
  walkForwardView,
} from "../src/lib/backtestLabView.ts";

const HERE = dirname(fileURLToPath(import.meta.url));
const read = (...p) => readFileSync(join(HERE, "..", ...p), "utf8");
const readRepo = (...p) => readFileSync(join(HERE, "..", "..", ...p), "utf8");

/** 서버가 라우트를 갖추면 실을 한 줄. */
const SERVER_ROW = { period: "1-2월→3월", inSample: 12.4, outSample: 8.1, overfit: false };

// ── ⑴ 못 받은 회는 사유를 적고 막대를 안 그린다 ───────────────────────────────

test("불러오는 중 — 막대 0개 · pending 이 참이다", () => {
  const v = walkForwardView({ kind: "loading" });
  assert.equal(v.rows, null);
  assert.equal(v.reason, WALK_FORWARD_REASON.loading);
  assert.equal(v.pending, true);
});

test("404 — ⟪서버에 계산이 없다⟫ 고 적고 ⟪과최적화 없음⟫ 이라고 하지 않는다", () => {
  const v = walkForwardView({ kind: "http", status: 404, body: { detail: "Not Found" } });
  assert.equal(v.rows, null);
  assert.equal(v.reason, WALK_FORWARD_REASON.absent);
  assert.equal(v.pending, false);
  assert.match(v.reason, /과최적화가 없다는 뜻이 아닙니다/);
});

test("405 도 같은 사유다", () => {
  assert.equal(walkForwardView({ kind: "http", status: 405 }).reason, WALK_FORWARD_REASON.absent);
});

test("401·403 — 로그인이 필요하다고 적는다", () => {
  for (const status of [401, 403]) {
    const v = walkForwardView({ kind: "http", status });
    assert.equal(v.rows, null);
    assert.equal(v.reason, WALK_FORWARD_REASON.unauthorized);
  }
});

test("500 — 상태번호를 숨기지 않는다", () => {
  const v = walkForwardView({ kind: "http", status: 500 });
  assert.equal(v.rows, null);
  assert.match(v.reason, /HTTP 500/);
});

test("네트워크 실패 — 못 물어봤다고 적는다", () => {
  const v = walkForwardView({ kind: "network" });
  assert.equal(v.rows, null);
  assert.equal(v.reason, WALK_FORWARD_REASON.network);
});

test("200 인데 모양을 읽을 수 없는 회 — 빈 표를 세우지 않는다", () => {
  for (const body of [undefined, null, {}, { results: "x" }, { results: [{ period: "" }] }]) {
    const v = walkForwardView({ kind: "http", status: 200, body });
    assert.equal(v.rows, null, JSON.stringify(body));
    assert.equal(v.reason, WALK_FORWARD_REASON.unreadable);
  }
});

test("200 · 0개 — ⟪읽을 수 없다⟫ 와 ⟪0개다⟫ 를 구별한다", () => {
  const v = walkForwardView({ kind: "http", status: 200, body: { results: [] } });
  assert.equal(v.rows, null);
  assert.equal(v.reason, WALK_FORWARD_REASON.empty);
});

test("한 줄이라도 깨진 회는 그 표를 통째로 믿지 않는다", () => {
  const body = { results: [SERVER_ROW, { period: "12-1월→2월", inSample: 3 }] };
  assert.equal(walkForwardView({ kind: "http", status: 200, body }).rows, null);
});

// ── ⑵ 실제로 받은 회는 그 값 그대로 ───────────────────────────────────────────

test("서버가 보낸 구간은 사유 없이 그대로 그린다", () => {
  const v = walkForwardView({ kind: "http", status: 200, body: { results: [SERVER_ROW] } });
  assert.deepEqual(v.rows, [SERVER_ROW]);
  assert.equal(v.reason, null);
  assert.equal(v.pending, false);
});

test("맨 배열로 와도 읽는다", () => {
  assert.deepEqual(walkForwardRows([SERVER_ROW]), [SERVER_ROW]);
});

test("snake_case 칸 이름도 읽는다", () => {
  const row = walkForwardRow({ period: "9-10월→11월", in_sample: 20, out_sample: -1.5 });
  assert.deepEqual(row, { period: "9-10월→11월", inSample: 20, outSample: -1.5, overfit: true });
});

test("음수 OOS 는 잰 값이다 — 버리지 않는다", () => {
  const row = walkForwardRow({ period: "p", inSample: -4, outSample: -9, overfit: false });
  assert.deepEqual(row, { period: "p", inSample: -4, outSample: -9, overfit: false });
});

test("overfit 를 서버가 보내면 그 판정을 쓴다 (화면이 다시 세지 않는다)", () => {
  const row = walkForwardRow({ period: "p", inSample: 20, outSample: 1, overfit: false });
  assert.equal(row.overfit, false);
});

test("NaN·Infinity·문자열 숫자는 값이 아니다", () => {
  for (const bad of [NaN, Infinity, "12.4", null]) {
    assert.equal(walkForwardRow({ period: "p", inSample: bad, outSample: 1 }), null, String(bad));
  }
});

// ── ⑶ 배선 — 생성기와 지어낸 추천이 사라졌다 ──────────────────────────────────

const DASH = read("src", "components", "BacktestDashboard.tsx");

test("두 생성기가 소스에서 사라졌다", () => {
  assert.equal(/function generateWalkForward/.test(DASH), false);
  assert.equal(/function generateOptimizeGrid/.test(DASH), false);
  assert.equal(/seededRandom\(\) \* 25/.test(DASH), false);
});

test("지어낸 「최적 조합」·「최악 조합」 KPI 가 사라졌다", () => {
  assert.equal(DASH.includes('label="최적 조합"'), false);
  assert.equal(DASH.includes('label="최악 조합"'), false);
});

test("워크포워드 막대는 실제 구간이 있을 때만 그린다", () => {
  assert.match(DASH, /walkForward\.rows\s*\n?\s*\?\s*<WalkForwardChart data=\{walkForward\.rows\}/);
  assert.equal(DASH.includes("data={walkForwardData}"), false);
});

test("「빨간 막대 = 과최적화」 범례도 막대가 있을 때만 뜬다", () => {
  assert.match(DASH, /\{walkForward\.rows && <div[^>]*>⚠️ 빨간 막대 = 과최적화<\/div>\}/);
});

test("주소는 lib 상수 한 자리에서만 나온다", () => {
  assert.equal(DASH.includes("/api/strategy/walk-forward"), false);
  assert.match(DASH, /\$\{API_BASE\}\$\{WALK_FORWARD_ROUTE\}/);
  assert.equal(WALK_FORWARD_ROUTE, "/api/strategy/walk-forward");
});

test("최적화 탭이 사유와 다음 행동을 적는다", () => {
  assert.match(DASH, /\{OPTIMIZE_GRID_REASON\}/);
  assert.match(DASH, /\{OPTIMIZE_GRID_HINT\}/);
  assert.match(OPTIMIZE_GRID_REASON, /지어내지 않고 비웁니다/);
  // 힌트는 ★실재하는 단추★ 를 가리켜야 한다
  assert.match(OPTIMIZE_GRID_HINT, /새 백테스트/);
  assert.ok(DASH.includes("▶ 새 백테스트"));
});

test("없어진 히트맵을 가리키던 안내 두 줄도 사라졌다", () => {
  assert.equal(DASH.includes("히트맵에서"), false);
  assert.equal(DASH.includes("분할횟수를 변경하면"), false);
});

// ── ⑷ 사유가 참인가 — 백엔드를 직접 센다 ──────────────────────────────────────

test("백엔드에 walk-forward 라우트가 없다 (= 404 사유가 참이다)", () => {
  const files = ["strategy.py", "backtest.py", "market.py", "ai.py"];
  for (const f of files) {
    let src;
    try { src = readRepo("alpha-backend", "app", "api", "routes", f); } catch { continue; }
    assert.equal(/walk[-_]forward/i.test(src), false, `${f} 에 walk-forward 가 생겼다면 이 조각을 다시 보라`);
  }
});

test("백엔드에 손절×목표수익 조합 전수 계산이 없다 (= 최적화 사유가 참이다)", () => {
  const ai = readRepo("alpha-backend", "app", "api", "routes", "ai.py");
  // 있는 것은 ⟪파라미터 하나를 돌리는⟫ /optimization/run 뿐이고 그리드가 아니다
  assert.ok(ai.includes("/optimization/run"));
  assert.equal(/grid[-_]?search/i.test(ai), false);
});
