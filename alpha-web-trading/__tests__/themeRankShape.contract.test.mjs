/**
 * themeRankShape.contract.test.mjs — 웹 트레이딩 「실시간 테마」 화면이 ⟪못 물어본 것⟫ 을
 * ⟪없는 것⟫ 이라고 적지 않고, ⟪서버가 보낸 칸⟫ 을 맞게 읽는다는 계약.
 *
 * 실행: node --test __tests__/themeRankShape.contract.test.mjs
 *
 * ★이 테스트가 지키는 것★
 *  ⑴ 응답을 못 받은 회(401·404·네트워크·읽을 수 없는 모양)는 사유를 적고 ⟪실시간⟫ 이라고
 *     말하지 않는다.
 *  ⑵ 서버 `ThemeItem` 의 칸 이름(`no`·`change_pct`·`up_count`·`flat_count`·`down_count`)을
 *     맞게 읽는다 — 종전 `strength`·`up`·`down`·`volume` 은 서버에 없는 칸이었다.
 *  ⑶ 하락 테마에 「+」·빨강을 붙이지 않는다.
 *  ⑷ 상세의 ⟪서버 실패 자리표⟫(`name=""` + `stocks=[]`)를 ⟪종목이 없다⟫ 로 읽지 않는다.
 *  ⑸ 배선 — `ThemeScreen.tsx` 가 ★실재하는 두 주소★ 를 ★토큰과 함께★ 부르고,
 *     옛 `theme-stocks`·`data.themes`·`.strength` 자리와 ★지어낸 이슈 문장★ 이 사라졌다.
 *  ⑹ 그 두 주소가 백엔드에 실재한다.
 */
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

import {
  THEME_LIST_ROUTE,
  themeDetailRoute,
  themeRankRow,
  themeRankRows,
  themeRankView,
  themeStockRow,
  themeDetailView,
} from "../src/lib/themeRankShape.ts";

const HERE = dirname(fileURLToPath(import.meta.url));
const read = (...p) => readFileSync(join(HERE, "..", ...p), "utf8");

/** 서버가 실제로 싣는 한 줄 (`app/schemas/schemas.py:388`). */
const SERVER_ITEM = {
  no: 259,
  name: "2차전지",
  change_pct: 3.21,
  up_count: 12,
  flat_count: 3,
  down_count: 5,
  rank: 1,
};

// ── ⑴ 못 받은 회 ───────────────────────────────────────────────────────────
test("HTTP 404 — 「테마가 없다」 가 아니라 사유를 적고 LIVE 가 꺼진다", () => {
  const v = themeRankView({ kind: "failed", status: 404 });
  assert.equal(v.rows.length, 0);
  assert.equal(v.live, false);
  assert.match(v.note.title, /가져오지 못했습니다/);
  assert.match(v.note.hint, /HTTP 404/);
  assert.match(v.note.hint, /없다는 뜻이 아닙니다/);
});

test("HTTP 401 — 로그인이 필요하다고 적는다(이 라우트는 get_current_user 를 요구한다)", () => {
  const v = themeRankView({ kind: "failed", status: 401 });
  assert.equal(v.live, false);
  assert.equal(v.note.title, "로그인이 필요합니다");
});

test("네트워크 실패 — status 없이도 사유가 선다", () => {
  const v = themeRankView({ kind: "failed" });
  assert.equal(v.live, false);
  assert.match(v.note.hint, /서버에 연결되지 않았습니다/);
});

test("아직 못 물어본 회 — 불러오는 중이고 LIVE 가 아니다", () => {
  const v = themeRankView({ kind: "loading" });
  assert.equal(v.live, false);
  assert.match(v.note.title, /불러오는 중/);
});

test("★종전 병★ 200 인데 `{themes: [...]}` 싸개를 기대하던 모양은 ⟪못 받았다⟫ 다", () => {
  // 서버는 맨 배열을 준다. 객체가 오면 그건 읽을 수 없는 모양이다.
  const v = themeRankView({ kind: "ok", raw: { themes: [SERVER_ITEM] } });
  assert.equal(v.rows.length, 0);
  assert.equal(v.live, false);
  assert.match(v.note.title, /가져오지 못했습니다/);
});

test("서버가 정직하게 빈 배열을 준 회 — 사유를 적지만 LIVE 는 참이다", () => {
  const v = themeRankView({ kind: "ok", raw: [] });
  assert.equal(v.rows.length, 0);
  assert.equal(v.live, true);
  assert.equal(v.note.title, "표시할 테마가 없습니다");
});

// ── ⑵ 칸 이름 ──────────────────────────────────────────────────────────────
test("서버 `ThemeItem` 의 칸 이름을 맞게 읽는다", () => {
  const r = themeRankRow(SERVER_ITEM);
  assert.equal(r.no, 259);
  assert.equal(r.rank, 1);
  assert.equal(r.name, "2차전지");
  assert.equal(r.changeText, "+3.21%");
  assert.equal(r.changeTone, "up");
  assert.equal(r.upText, "▲12");
  assert.equal(r.flatText, "=3");
  assert.equal(r.downText, "▼5");
  assert.equal(r.highlight, true);
});

test("종전 칸 이름(`strength`·`up`·`down`)만 온 줄은 수를 지어내지 않는다", () => {
  const r = themeRankRow({ no: 1, name: "반도체", strength: 2.5, up: 4, down: 1, rank: 9 });
  assert.equal(r.changeText, "-");
  assert.equal(r.changeTone, "unknown");
  assert.equal(r.upText, "-");
  assert.equal(r.downText, "-");
  assert.equal(r.highlight, false);
});

test("`no` 가 없는 줄은 그릴 수 없다 — 눌러도 부를 주소가 없다", () => {
  assert.equal(themeRankRow({ name: "반도체", rank: 2, change_pct: 1 }), null);
  assert.equal(themeRankRow({ no: 3, rank: 2 }), null); // 이름 없음
  assert.equal(themeRankRow(null), null);
  const rows = themeRankRows([SERVER_ITEM, { name: "이름만" }]);
  assert.equal(rows.length, 1);
});

test("배열이 아니면 `null` 이다(= 못 받았다) — 0건으로 뭉개지 않는다", () => {
  assert.equal(themeRankRows({ detail: "Not Found" }), null);
  assert.equal(themeRankRows(null), null);
  assert.deepEqual(themeRankRows([]), []);
});

// ── ⑶ 하락 테마 ────────────────────────────────────────────────────────────
test("★하락 테마에 「+」·빨강을 붙이지 않는다★", () => {
  const r = themeRankRow({ ...SERVER_ITEM, change_pct: -1.4, rank: 45 });
  assert.equal(r.changeText, "-1.40%");
  assert.equal(r.changeTone, "down");
  assert.equal(r.highlight, false);
});

test("보합(0.00%)은 잰 값이라 그대로 적고 색은 중립이다", () => {
  const r = themeRankRow({ ...SERVER_ITEM, change_pct: 0 });
  assert.equal(r.changeText, "0.00%");
  assert.equal(r.changeTone, "flat");
});

// ── ⑷ 상세 ─────────────────────────────────────────────────────────────────
test("상세 — 서버 `ThemeStock` 칸을 맞게 읽는다", () => {
  const v = themeDetailView({
    kind: "ok",
    raw: {
      no: 259,
      name: "2차전지",
      change_pct: 3.21,
      stocks: [{ code: "373220", name: "LG에너지솔루션", price: 412000, change_pct: -2.5, volume: 1204330 }],
    },
  });
  assert.equal(v.name, "2차전지");
  assert.equal(v.changeText, "+3.21%");
  assert.equal(v.rows.length, 1);
  assert.equal(v.rows[0].priceText, "412,000");
  assert.equal(v.rows[0].changeText, "-2.50%");
  assert.equal(v.rows[0].changeTone, "down");
  assert.equal(v.rows[0].volumeText, "1,204,330");
  assert.equal(v.note, null);
});

test("★상세 — 서버의 실패 자리표(`name=\"\"` + `stocks=[]`)를 ⟪종목이 없다⟫ 로 읽지 않는다★", () => {
  const v = themeDetailView({ kind: "ok", raw: { no: 259, name: "", change_pct: 0.0, stocks: [] } });
  assert.equal(v.rows.length, 0);
  assert.match(v.note.title, /가져오지 못했습니다/);
  assert.match(v.note.hint, /없다는 뜻이 아닙니다/);
  assert.equal(v.changeText, "-"); // 자리표 0.0 을 「0.00%」 로 적지 않는다
});

test("상세 — 이름이 실려 온 채 0건이면 ⟪0건⟫ 이라고 적어도 참이다", () => {
  const v = themeDetailView({ kind: "ok", raw: { no: 1, name: "반도체", change_pct: 0.0, stocks: [] } });
  assert.equal(v.note.title, "소속 종목이 없습니다");
  assert.equal(v.changeText, "0.00%");
});

test("상세 — 404/401 은 사유를 적는다", () => {
  assert.match(themeDetailView({ kind: "failed", status: 404 }).note.title, /가져오지 못했습니다/);
  assert.equal(themeDetailView({ kind: "failed", status: 401 }).note.title, "로그인이 필요합니다");
  assert.match(themeDetailView({ kind: "ok", raw: [1, 2] }).note.title, /가져오지 못했습니다/);
});

test("상세 — 종목코드 없는 줄은 버리고, 안 실려 온 칸은 0 이 아니라 `-` 다", () => {
  assert.equal(themeStockRow({ name: "코드없음", price: 100 }), null);
  const r = themeStockRow({ code: "005930", name: "삼성전자" });
  assert.equal(r.priceText, "-");
  assert.equal(r.changeText, "-");
  assert.equal(r.volumeText, "-");
  assert.equal(r.changeTone, "unknown");
});

// ── ⑸ 배선 ─────────────────────────────────────────────────────────────────
test("주소 — 목록은 맨 배열 라우트, 상세는 ★번호★ 로 부른다", () => {
  assert.equal(THEME_LIST_ROUTE, "/api/market/themes");
  assert.equal(themeDetailRoute(259), "/api/market/themes/259");
});

test("ThemeScreen.tsx 가 두 주소를 토큰과 함께 부르고, 옛 자리는 사라졌다", () => {
  const src = read("src", "components", "ThemeScreen.tsx");
  assert.ok(src.includes("authFetch(THEME_LIST_ROUTE"), "목록을 authFetch 로 불러야 한다");
  assert.ok(src.includes("authFetch(themeDetailRoute(selected.no)"), "상세를 번호로 불러야 한다");
  assert.ok(src.includes("themeRankView(listLoad)"), "판정을 실제로 써야 한다");
  assert.ok(src.includes("themeDetailView(detailLoad)"), "상세 판정을 실제로 써야 한다");
  assert.ok(!src.includes("theme-stocks"), "백엔드에 0개인 주소가 남아 있다");
  assert.ok(!src.includes("data.themes"), "없는 싸개를 읽던 자리가 남아 있다");
  assert.ok(!src.includes(".strength"), "서버에 없는 칸을 읽던 자리가 남아 있다");
  assert.ok(!src.includes("theme.up}"), "서버에 없는 칸을 읽던 자리가 남아 있다");
});

test("★지어낸 「이슈」 문장이 사라졌다(§178 · 수익전망 금지)★", () => {
  const src = read("src", "components", "ThemeScreen.tsx");
  assert.ok(!src.includes("긍정적 흐름 예상"), "지어낸 전망 문장이 남아 있다");
  assert.ok(!src.includes("정책 지원"), "지어낸 전망 문장이 남아 있다");
  assert.ok(!src.includes("📌 이슈"), "근거 없는 이슈 박스가 남아 있다");
});

test("못 받은 회에 「실시간 업데이트 중」·「LIVE」 라고 적지 않는다", () => {
  const src = read("src", "components", "ThemeScreen.tsx");
  assert.ok(src.includes('list.live ? "🟢 실시간 업데이트 중"'), "LIVE 를 판정에 묶어야 한다");
  assert.ok(src.includes('list.live ? "🔴 LIVE"'), "LIVE 배지를 판정에 묶어야 한다");
  assert.ok(!src.includes("총 {themes.length}개"), "0건을 「총 0개」 로 단정하던 자리가 남아 있다");
});

// ── ⑹ 백엔드 실재 확인 ─────────────────────────────────────────────────────
test("백엔드에 그 두 라우트가 실재하고, 목록은 맨 배열을 준다", () => {
  const routes = read("..", "alpha-backend", "app", "api", "routes", "market.py");
  assert.ok(routes.includes('prefix="/api/market"'));
  assert.ok(routes.includes('@router.get("/themes", response_model=List[ThemeItem]'),
    "목록은 싸개 없는 List[ThemeItem] 여야 한다");
  assert.ok(routes.includes('@router.get("/themes/{no}"'), "상세는 번호 경로여야 한다");
  assert.ok(!routes.includes("theme-stocks"), "옛 주소는 백엔드에 없다");
});

test("서버 스키마의 칸 이름이 이 판정이 읽는 그 이름이다", () => {
  const schemas = read("..", "alpha-backend", "app", "schemas", "schemas.py");
  for (const f of ["change_pct", "up_count", "flat_count", "down_count"]) {
    assert.ok(schemas.includes(f), `ThemeItem.${f} 가 있어야 한다`);
  }
  assert.ok(schemas.includes("stocks: List[ThemeStock]"), "ThemeDetailResponse.stocks");
});
