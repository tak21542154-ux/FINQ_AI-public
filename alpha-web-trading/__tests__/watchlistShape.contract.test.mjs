/**
 * watchlistShape.contract.test.mjs — 웹 트레이딩 「관심」 탭이 ⟪못 물어본 것⟫ 을
 * ⟪없는 것⟫ 이라고 적지 않는다는 계약.
 *
 * 실행: node --test __tests__/watchlistShape.contract.test.mjs
 *
 * ★이 테스트가 지키는 것★
 *  ⑴ 응답을 못 받은 회(404·401·네트워크·읽을 수 없는 모양)는 ★「관심종목이 없습니다」
 *     라고 적지 않는다★ — 사유를 적는다.
 *  ⑵ ⟪물어봤고 0건⟫ 인 회는 ★종전과 한 글자도 같다★.
 *  ⑶ 서버 `StockItem` 의 칸 이름(`current_price`·`change_rate`)을 맞게 읽는다.
 *  ⑷ 시세가 안 실려 온 행은 `0원`·`+0.00%` 가 아니라 `-` 이고 색도 중립이다.
 *  ⑸ 배선 — `Portfolio.tsx` 가 ★실재하는 주소★ 를 ★토큰과 함께★ 부르고,
 *     옛 `/api/watchlist`·`.toFixed(2)` 자리가 사라졌다.
 */
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

import {
  WATCHLIST_ROUTE,
  WATCHLIST_EMPTY_TITLE,
  WATCHLIST_EMPTY_HINT,
  watchlistRow,
  watchlistRows,
  watchlistView,
} from "../src/lib/watchlistShape.ts";

const HERE = dirname(fileURLToPath(import.meta.url));
const read = (...p) => readFileSync(join(HERE, "..", ...p), "utf8");

// ── ⑴ 못 받은 회 ───────────────────────────────────────────────────────────
test("HTTP 404 — 「없습니다」 가 아니라 사유를 적는다", () => {
  const v = watchlistView({ kind: "failed", status: 404 });
  assert.equal(v.rows.length, 0);
  assert.notEqual(v.empty.title, WATCHLIST_EMPTY_TITLE);
  assert.match(v.empty.title, /가져오지 못했습니다/);
  assert.match(v.empty.hint, /HTTP 404/);
  assert.match(v.empty.hint, /없다는 뜻이 아닙니다/);
});

test("HTTP 401·403 — 로그인이 필요하다고 말한다", () => {
  for (const status of [401, 403]) {
    const v = watchlistView({ kind: "failed", status });
    assert.equal(v.empty.title, "로그인이 필요합니다");
    assert.match(v.empty.hint, /없다는 뜻이 아닙니다/);
  }
});

test("네트워크 실패 — 상태코드가 없으면 연결 안 됐다고 말한다", () => {
  const v = watchlistView({ kind: "failed" });
  assert.match(v.empty.hint, /연결되지 않았습니다/);
  assert.notEqual(v.empty.title, WATCHLIST_EMPTY_TITLE);
});

test("아직 응답 전 — 「없습니다」 가 아니라 기다리는 중이라고 말한다", () => {
  const v = watchlistView({ kind: "loading" });
  assert.equal(v.rows.length, 0);
  assert.match(v.empty.title, /불러오는 중/);
  assert.notEqual(v.empty.title, WATCHLIST_EMPTY_TITLE);
});

test("200 인데 배열이 아니다 — 0건으로 뭉개지 않는다", () => {
  // 옛 코드가 받던 바로 그 본문이다(`{"detail": "Not Found"}`).
  const v = watchlistView({ kind: "ok", raw: { detail: "Not Found" } });
  assert.equal(watchlistRows({ detail: "Not Found" }), null);
  assert.notEqual(v.empty.title, WATCHLIST_EMPTY_TITLE);
  assert.match(v.empty.title, /가져오지 못했습니다/);
});

// ── ⑵ 물어봤고 0건 ─────────────────────────────────────────────────────────
test("빈 배열 — 종전 글자 그대로", () => {
  const v = watchlistView({ kind: "ok", raw: [] });
  assert.equal(v.rows.length, 0);
  assert.equal(v.empty.title, "관심종목이 없습니다");
  assert.equal(v.empty.hint, "관심종목을 등록하면 실시간 시세를 한눈에 볼 수 있습니다.");
  assert.equal(v.empty.title, WATCHLIST_EMPTY_TITLE);
  assert.equal(v.empty.hint, WATCHLIST_EMPTY_HINT);
});

// ── ⑶ 서버 칸 이름 ─────────────────────────────────────────────────────────
test("StockItem 의 current_price·change_rate 를 맞게 읽는다", () => {
  // `app/api/routes/stocks.py:48` 이 `List[StockItem]` 으로 내려보내는 모양이다.
  const raw = [
    {
      code: "005930",
      name: "삼성전자",
      market: "KOSPI",
      sector: "반도체",
      current_price: 71200,
      change: 1200,
      change_rate: 1.714,
      volume: 12345678,
    },
  ];
  const v = watchlistView({ kind: "ok", raw });
  assert.equal(v.empty, null); // 행이 있으면 아무 말도 안 한다
  assert.deepEqual(v.rows, [
    {
      code: "005930",
      name: "삼성전자",
      priceText: "71,200",
      changeText: "▲1,200",
      changeRateText: "+1.71%",
      priceTone: "up",
      rateTone: "up",
    },
  ]);
});

test("하락 행은 ▼ 와 음수 그대로", () => {
  const row = watchlistRow({ code: "000660", name: "SK하이닉스", current_price: 183500, change: -2500, change_rate: -1.344 });
  assert.equal(row.changeText, "▼2,500");
  assert.equal(row.changeRateText, "-1.34%");
  assert.equal(row.priceTone, "down");
  assert.equal(row.rateTone, "down");
});

// ── ⑷ 안 실려 온 칸 ────────────────────────────────────────────────────────
test("시세가 없는 행 — 0 을 지어내지 않고 `-` 이며 색은 중립", () => {
  const row = watchlistRow({ code: "123456", name: "어떤종목" });
  assert.equal(row.priceText, "-");
  assert.equal(row.changeText, "-");
  assert.equal(row.changeRateText, "-");
  assert.equal(row.priceTone, "unknown");
  assert.equal(row.rateTone, "unknown");
});

test("등락 0 은 ⟪잰 0⟫ 이라 적지만 색은 중립이다", () => {
  const row = watchlistRow({ code: "123456", name: "어떤종목", current_price: 1000, change: 0, change_rate: 0 });
  assert.equal(row.changeText, "▲0");
  assert.equal(row.changeRateText, "+0.00%");
  assert.equal(row.priceTone, "flat");
  assert.equal(row.rateTone, "flat");
});

test("NaN·Infinity·문자열 시세는 잰 값이 아니다", () => {
  for (const bad of [NaN, Infinity, -Infinity, "71200", null, undefined]) {
    const row = watchlistRow({ code: "A", name: "A", current_price: bad, change: bad, change_rate: bad });
    assert.equal(row.priceText, "-");
    assert.equal(row.changeRateText, "-");
  }
});

test("종목코드가 없는 행은 그릴 수 없다 — 버리고 나머지를 센다", () => {
  const rows = watchlistRows([{ name: "코드없음" }, { code: "005930", name: "삼성전자" }, null, "x"]);
  assert.equal(rows.length, 1);
  assert.equal(rows[0].code, "005930");
});

test("이름이 없으면 코드로 적는다 — 빈 칸을 만들지 않는다", () => {
  assert.equal(watchlistRow({ code: "005930" }).name, "005930");
});

// ── ⑸ 배선 ─────────────────────────────────────────────────────────────────
test("주소 — 폰과 같은 실재하는 라우트다", () => {
  assert.equal(WATCHLIST_ROUTE, "/api/stocks/watchlist");
  const mobile = read("..", "alpha-mobile", "src", "api", "client.ts");
  assert.ok(mobile.includes("'/api/stocks/watchlist'"), "폰이 읽는 주소와 같아야 한다");
});

test("Portfolio.tsx 가 그 주소를 토큰과 함께 부르고, 옛 자리는 사라졌다", () => {
  const src = read("src", "components", "Portfolio.tsx");
  assert.ok(src.includes("authFetch(WATCHLIST_ROUTE)"), "authFetch 로 불러야 한다");
  // ★2026-10-17 전제가 바뀌었다★ 그 탭에 ⟪고객이 담는 길⟫ 이 생겨(`stockWatchlist`),
  //   화면은 이제 그 한 벌을 부른다 — ⟪이 판정⟫ 은 버려진 것이 아니라 그 안에서
  //   그대로 쓰인다(바로 아래 줄이 그것을 센다). 글자·사유 한 벌은 여전히 여기다.
  assert.ok(src.includes("stockWatchView(watchlistLoad"), "판정을 실제로 써야 한다");
  const unit = read("src", "lib", "stockWatchlist.ts");
  assert.ok(unit.includes("watchlistView"), "그 한 벌이 이 판정을 그대로 쓴다");
  assert.ok(unit.includes("watchlistRow"), "행 한 줄 꼴도 이 판정이 낸다");
  assert.ok(!src.includes("/api/watchlist`"), "없는 주소가 남아 있다");
  assert.ok(!src.includes("w.changeRate.toFixed"), "undefined 에 터지던 자리가 남아 있다");
  assert.ok(!src.includes("watchlist.length === 0"), "0건으로 뭉개던 자리가 남아 있다");
});

test("백엔드에 그 라우트가 실재한다", () => {
  const routes = read("..", "alpha-backend", "app", "api", "routes", "stocks.py");
  assert.ok(routes.includes('prefix="/api/stocks"'));
  assert.ok(routes.includes('@router.get("/watchlist"'));
});
