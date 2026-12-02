/**
 * profitHistoryShape.contract.test.mjs — 웹 트레이딩 「수익추이」 탭이 ⟪못 물어본 것⟫ 을
 * ⟪없는 것⟫ 이라고 적지 않는다는 계약.
 *
 * 실행: node --test __tests__/profitHistoryShape.contract.test.mjs
 *
 * ★이 테스트가 지키는 것★
 *  ⑴ 응답을 못 받은 회(404·401·네트워크·읽을 수 없는 모양)는 ★「데이터 없음」 이라고
 *     적지 않는다★ — 사유를 적는다.
 *  ⑵ ⟪물어봤고 0건⟫ 인 회는 종전 글자(「데이터 없음」)를 쓰되 ★까닭을 한 줄 덧붙인다★.
 *  ⑶ 서버 `{"days","series":[{date,count,pnl}]}` 의 칸 이름을 맞게 읽고,
 *     ★날짜로 정렬한 뒤★ 누적을 낸다(라우트에 `order_by` 가 없다).
 *  ⑷ 손익이 수가 아닌 줄·날짜가 없는 줄은 ★0 으로 메우지 않고 버린다★.
 *  ⑸ 배선 — `Portfolio.tsx` 가 ★실재하는 주소★ 를 ★토큰과 함께★ 부르고,
 *     옛 `/api/profit/history` 자리가 사라졌다.
 */
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

import {
  PROFIT_HISTORY_ROUTE,
  PROFIT_HISTORY_DAYS,
  PROFIT_HISTORY_PATH,
  PROFIT_HISTORY_BASIS,
  PROFIT_HISTORY_EMPTY_TITLE,
  profitHistoryPoints,
  profitHistoryDays,
  profitHistoryView,
} from "../src/lib/profitHistoryShape.ts";

const HERE = dirname(fileURLToPath(import.meta.url));
const read = (...p) => readFileSync(join(HERE, "..", ...p), "utf8");

const ok = (raw) => ({ kind: "ok", raw });

// ── ⑴ 못 받은 회 ───────────────────────────────────────────────────────────
test("HTTP 404 — 「데이터 없음」 이 아니라 사유를 적는다", () => {
  const v = profitHistoryView({ kind: "failed", status: 404 });
  assert.equal(v.points.length, 0);
  assert.notEqual(v.notice.title, PROFIT_HISTORY_EMPTY_TITLE);
  assert.match(v.notice.title, /가져오지 못했습니다/);
  assert.match(v.notice.hint, /HTTP 404/);
  assert.match(v.notice.hint, /없다는 뜻이 아닙니다/);
});

test("HTTP 401·403 — 로그인이 필요하다고 말한다", () => {
  for (const status of [401, 403]) {
    const v = profitHistoryView({ kind: "failed", status });
    assert.equal(v.notice.title, "로그인이 필요합니다");
    assert.match(v.notice.hint, /없다는 뜻이 아닙니다/);
    assert.equal(v.points.length, 0);
  }
});

test("네트워크가 끊긴 회 — status 가 없어도 단정하지 않는다", () => {
  const v = profitHistoryView({ kind: "failed" });
  assert.match(v.notice.hint, /서버에 연결되지 않았습니다/);
  assert.doesNotMatch(v.notice.hint, /HTTP/);
});

test("아직 못 물어본 회 — 「불러오는 중」 이다", () => {
  const v = profitHistoryView({ kind: "loading" });
  assert.equal(v.points.length, 0);
  assert.match(v.notice.title, /불러오는 중/);
  assert.equal(v.headline, `${PROFIT_HISTORY_DAYS}일 누적 수익 추이`);
});

test("200 인데 읽을 수 없는 모양 — 0건으로 뭉개지 않는다", () => {
  for (const raw of [{ detail: "Not Found" }, null, [], "x", { series: null }]) {
    const v = profitHistoryView(ok(raw));
    assert.equal(v.points.length, 0);
    assert.notEqual(v.notice.title, PROFIT_HISTORY_EMPTY_TITLE);
    assert.match(v.notice.title, /가져오지 못했습니다/);
  }
});

// ── ⑵ 받았고 0건 ───────────────────────────────────────────────────────────
test("청산된 날이 0일 — 종전 글자에 까닭을 덧붙인다", () => {
  const v = profitHistoryView(ok({ days: 30, series: [] }));
  assert.deepEqual(v.points, []);
  assert.equal(v.notice.title, PROFIT_HISTORY_EMPTY_TITLE);
  assert.match(v.notice.hint, /최근 30일/);
  assert.match(v.notice.hint, /청산된 예약매매가 없습니다/);
});

test("서버가 돌려준 기간을 머리글·까닭에 그대로 쓴다", () => {
  const v = profitHistoryView(ok({ days: 90, series: [] }));
  assert.equal(v.headline, "90일 누적 수익 추이");
  assert.match(v.notice.hint, /최근 90일/);
});

// ── ⑶ 칸 이름·정렬·누적 ────────────────────────────────────────────────────
test("`pnl` 을 읽어 날짜 오름차순으로 누적한다", () => {
  const v = profitHistoryView(
    ok({
      days: 30,
      series: [
        { date: "2026-10-03", count: 1, pnl: -2000 },
        { date: "2026-10-01", count: 2, pnl: 5000 },
        { date: "2026-10-02", count: 1, pnl: 1000 },
      ],
    })
  );
  assert.equal(v.notice, null);
  assert.deepEqual(
    v.points.map((p) => [p.date, p.daily, p.cumulative, p.count]),
    [
      ["2026-10-01", 5000, 5000, 2],
      ["2026-10-02", 1000, 6000, 1],
      ["2026-10-03", -2000, 4000, 1],
    ]
  );
});

test("첫 점의 누적은 그날 손익과 같다 — 기간 밖 과거를 더하지 않는다", () => {
  const pts = profitHistoryPoints({
    series: [
      { date: "2026-10-01", pnl: -1234.5 },
      { date: "2026-10-02", pnl: 1234.5 },
    ],
  });
  assert.equal(pts[0].cumulative, -1234.5);
  assert.equal(pts[1].cumulative, 0);
});

test("누적이 0 인 날도 ⟪잰 0⟫ 이라 그대로 적는다", () => {
  const v = profitHistoryView(
    ok({ series: [{ date: "2026-10-01", pnl: 0 }, { date: "2026-10-02", pnl: 0 }] })
  );
  assert.equal(v.notice, null);
  assert.deepEqual(v.points.map((p) => p.cumulative), [0, 0]);
});

test("`days` 가 없거나 꼴이 틀리면 요청한 값으로 적는다", () => {
  for (const raw of [{ series: [] }, { days: "30", series: [] }, { days: 0, series: [] }]) {
    assert.equal(profitHistoryDays(raw), null);
    assert.equal(profitHistoryView(ok(raw)).headline, "30일 누적 수익 추이");
  }
});

// ── ⑷ 못 읽는 줄은 0 으로 메우지 않는다 ────────────────────────────────────
test("날짜가 없거나 손익이 수가 아닌 줄은 버린다 — 0 으로 세지 않는다", () => {
  const pts = profitHistoryPoints({
    series: [
      { date: "2026-10-01", pnl: 1000 },
      { date: "", pnl: 9999 },
      { date: "2026-10-02", pnl: null },
      { date: "2026-10-03", pnl: "500" },
      { pnl: 777 },
      null,
      "x",
      { date: "2026-10-04", pnl: 2000 },
    ],
  });
  assert.deepEqual(
    pts.map((p) => [p.date, p.cumulative]),
    [
      ["2026-10-01", 1000],
      ["2026-10-04", 3000],
    ]
  );
});

test("`count` 가 안 실려 오면 0 이 아니라 null 이다", () => {
  const pts = profitHistoryPoints({ series: [{ date: "2026-10-01", pnl: 100 }] });
  assert.equal(pts[0].count, null);
});

test("하루치뿐이면 선을 못 그린다고 말한다 — 막대는 그린다", () => {
  const v = profitHistoryView(ok({ days: 30, series: [{ date: "2026-10-07", pnl: 300 }] }));
  assert.equal(v.points.length, 1);
  assert.notEqual(v.notice, null);
  assert.match(v.notice.title, /이틀이 필요합니다/);
  assert.match(v.notice.hint, /2026-10-07/);
});

test("이틀 이상이면 아무 말도 하지 않는다", () => {
  const v = profitHistoryView(
    ok({ series: [{ date: "2026-10-01", pnl: 1 }, { date: "2026-10-02", pnl: 2 }] })
  );
  assert.equal(v.notice, null);
});

// ── ⑸ 배선 ─────────────────────────────────────────────────────────────────
test("주소는 실재하는 라우트다 — 백엔드 소스와 대조", () => {
  assert.equal(PROFIT_HISTORY_ROUTE, "/api/stats/daily/by-day");
  assert.equal(PROFIT_HISTORY_PATH, "/api/stats/daily/by-day?days=30");
  const be = read("..", "alpha-backend", "app", "api", "routes", "daily_stats.py");
  assert.match(be, /APIRouter\(prefix="\/api\/stats"/);
  assert.match(be, /@router\.get\("\/daily\/by-day"/);
  // 라우트가 허용하는 기간 안이다(ge=7, le=180).
  assert.ok(PROFIT_HISTORY_DAYS >= 7 && PROFIT_HISTORY_DAYS <= 180);
});

test("Portfolio.tsx — 옛 주소가 0곳이고 토큰과 함께 부른다", () => {
  const src = read("src", "components", "Portfolio.tsx");
  assert.equal(src.includes("/api/profit/history"), false);
  assert.match(src, /authFetch\(PROFIT_HISTORY_PATH\)/);
  assert.match(src, /setProfitLoad/);
  assert.match(src, /profitHistoryView\(profitLoad\)/);
  // 종전 `profitHistory` 상태는 사라졌다 — 그릴 것은 판정이 낸 점뿐이다.
  assert.equal(src.includes("setProfitHistory"), false);
});

test("Portfolio.tsx — 기준 한 줄을 화면에 적는다", () => {
  const src = read("src", "components", "Portfolio.tsx");
  assert.match(src, /\{PROFIT_HISTORY_BASIS\}/);
  assert.match(PROFIT_HISTORY_BASIS, /예약매매 청산일 기준/);
  // 머리글은 하드코딩 「30일」 이 아니라 서버가 돌려준 기간이다.
  assert.match(src, /\{profitTrend\.headline\}/);
  assert.equal(src.includes(">30일 누적 수익 추이<"), false);
});

test("Portfolio.tsx — 못 그린 회의 사유를 그 자리에 적는다", () => {
  const src = read("src", "components", "Portfolio.tsx");
  assert.match(src, /\{profitTrend\.notice\?\.title\}/);
  assert.match(src, /\{profitTrend\.notice\.hint\}/);
});
