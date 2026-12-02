/**
 * themeWatchlist.contract.test.mjs — 「테마」 화면의 ⟪관심테마⟫ 탭이 ★실제로 관심
 * 테마만 보여 준다★ 는 계약(§178).
 *
 * 실행: node --test "__tests__/themeWatchlist.contract.test.mjs"
 *
 * ★종전 결함★ `ThemeScreen.tsx` 의 `tab` 상태는 ⟪버튼 색칠⟫ 에만 쓰였다
 * (`grep -n "\btab\b"` 가 선언 1 + 색칠 4). 「관심테마」 를 눌러 칸이 켜져도 아래 표는
 * 실시간 테마순위 그대로여서, 화면이 「관심테마」 라고 적고 ★전체 순위를 보여 줬다★.
 *
 * ★무엇을 지키는가★
 *  ⑴ 실시간 탭 — 받은 것을 그대로 낸다(기본 화면은 한 픽셀도 안 바뀐다).
 *  ⑵ 관심 탭 — 담은 번호만 거른다.
 *  ⑶ ★못 받은 회를 ⟪관심 없음⟫ 이라고 적지 않는다★ — 목록 쪽 사유를 그대로 낸다.
 *  ⑷ 담기/빼기 · 저장 글자 — 깨진 글자를 지어내지 않고 버린다.
 *  ⑸ 배선 — 화면이 그 한 벌을 부르고 종전 손박음(`list.rows`·탭 글자)이 0건이다.
 *  ⑹ 백엔드 — 관심테마를 담을 서버 칸이 ★0개★ 임을 센다(생기는 날 빨강 → 다시 보라).
 *  ⑺ 실자금·컴플라이언스 — 이 조각에 주문 경로 0줄 · 금지표현 0건.
 */
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

import {
  THEME_FAV_STORAGE_KEY,
  THEME_TABS,
  isThemeFavorited,
  loadThemeFavorites,
  parseThemeFavorites,
  saveThemeFavorites,
  serializeThemeFavorites,
  themeTabView,
  toggleThemeFavorite,
} from "../src/lib/themeWatchlist.ts";

const HERE = dirname(fileURLToPath(import.meta.url));
const read = (...p) => readFileSync(join(HERE, "..", ...p), "utf8");
const SCREEN = read("src", "components", "ThemeScreen.tsx");
const LIB = read("src", "lib", "themeWatchlist.ts");

const row = (no, name, rank) => ({
  no,
  rank,
  name,
  changeText: "+1.00%",
  changeTone: "up",
  upText: "▲1",
  flatText: "=0",
  downText: "▼0",
  highlight: rank <= 3,
});

const OK_VIEW = {
  rows: [row(11, "반도체", 1), row(22, "2차전지", 2), row(33, "조선", 3)],
  note: null,
  live: true,
};
const FAILED_NOTE = { title: "테마 순위를 가져오지 못했습니다", hint: "서버 응답 HTTP 500." };
const FAILED_VIEW = { rows: [], note: FAILED_NOTE, live: false };

// ── ⑴ 실시간 탭은 그대로 ────────────────────────────────────────────────

test("「실시간 테마순위」 탭은 ★받은 것을 그대로★ 낸다 — 관심을 담아도 안 걸러진다", () => {
  const v = themeTabView("realtime", OK_VIEW, [22]);
  assert.deepEqual(v.rows, OK_VIEW.rows);
  assert.equal(v.note, null);
  assert.equal(v.countText, "총 3개 테마");
});

test("실시간 탭도 ⟪못 받은 회⟫ 는 종전과 같은 글자다", () => {
  const v = themeTabView("realtime", FAILED_VIEW, []);
  assert.deepEqual(v.rows, []);
  assert.deepEqual(v.note, FAILED_NOTE);
  assert.equal(v.countText, "테마 수를 아직 모릅니다");
});

// ── ⑵ 관심 탭은 실제로 거른다 ───────────────────────────────────────────

test("「관심테마」 탭은 ★담은 번호만★ 낸다 — 이것이 종전에 0건이던 일이다", () => {
  const v = themeTabView("watchlist", OK_VIEW, [33, 11]);
  assert.deepEqual(v.rows.map(r => r.no), [11, 33]); // 순위 순서를 지킨다
  assert.equal(v.note, null);
  assert.equal(v.countText, "관심 2개 / 받은 순위 3개");
});

test("관심 탭의 행 수는 ⟪실시간 탭과 다르다⟫ — 색칠만 하던 종전과 갈린다", () => {
  const live = themeTabView("realtime", OK_VIEW, [22]).rows.length;
  const fav = themeTabView("watchlist", OK_VIEW, [22]).rows.length;
  assert.equal(live, 3);
  assert.equal(fav, 1);
  assert.notEqual(live, fav);
});

test("관심이 ⟪0개⟫ 인 회는 ★어떻게 담는지★ 를 적는다 — 빈 표를 세워 두지 않는다", () => {
  const v = themeTabView("watchlist", OK_VIEW, []);
  assert.deepEqual(v.rows, []);
  assert.equal(v.note?.title, "관심 테마가 아직 없습니다");
  assert.match(v.note?.hint ?? "", /☆/);
  assert.match(v.note?.hint ?? "", /브라우저/); // 기기마다 따로 쌓인다고 적는다
});

test("관심은 있는데 ⟪이번 순위에 없는⟫ 회는 ★지워진 게 아니라고★ 적는다", () => {
  const v = themeTabView("watchlist", OK_VIEW, [999, 1000]);
  assert.deepEqual(v.rows, []);
  assert.match(v.note?.title ?? "", /2개/);
  assert.match(v.note?.hint ?? "", /지워졌다는 뜻이 아닙니다/);
});

// ── ⑶ 못 받은 회를 「관심 없음」 이라 적지 않는다 ────────────────────────

test("★목록을 못 받은 회★ 의 관심 탭은 ⟪관심 테마가 없다⟫ 고 단정하지 않는다", () => {
  const v = themeTabView("watchlist", FAILED_VIEW, []);
  assert.deepEqual(v.note, FAILED_NOTE); // 서버 사유를 그대로 적는다
  assert.doesNotMatch(v.note?.title ?? "", /관심 테마가 아직 없습니다/);
  assert.equal(v.countText, "테마 수를 아직 모릅니다"); // 수를 지어내지 않는다
});

test("관심을 담아 둔 채 ⟪못 받은 회⟫ 도 사유가 먼저다", () => {
  const v = themeTabView("watchlist", FAILED_VIEW, [11, 22]);
  assert.deepEqual(v.rows, []);
  assert.deepEqual(v.note, FAILED_NOTE);
});

test("서버가 ⟪정직하게 빈 배열⟫ 을 준 회(live)는 관심 탭이 제 말을 적는다", () => {
  const empty = { rows: [], note: { title: "지금은 테마 순위가 비어 있습니다", hint: "x" }, live: true };
  assert.equal(themeTabView("watchlist", empty, []).note?.title, "관심 테마가 아직 없습니다");
  assert.match(themeTabView("watchlist", empty, [11]).note?.title ?? "", /1개/);
});

// ── ⑷ 담기·빼기 · 적어 둔 글자 ──────────────────────────────────────────

test("누르면 담기고 다시 누르면 빠진다 · 넣은 순서를 지킨다", () => {
  let nos = [];
  nos = toggleThemeFavorite(nos, 22);
  nos = toggleThemeFavorite(nos, 11);
  assert.deepEqual(nos, [22, 11]);
  assert.equal(isThemeFavorited(nos, 11), true);
  nos = toggleThemeFavorite(nos, 22);
  assert.deepEqual(nos, [11]);
  assert.equal(isThemeFavorited(nos, 22), false);
});

test("★깨진 글자는 지어내지 않고 버린다★ — 화면을 멈추지 않는다", () => {
  assert.deepEqual(parseThemeFavorites(null), []);
  assert.deepEqual(parseThemeFavorites(""), []);
  assert.deepEqual(parseThemeFavorites("{뭐지"), []);
  assert.deepEqual(parseThemeFavorites('{"no":1}'), []);       // 배열이 아니다
  assert.deepEqual(parseThemeFavorites('[1,"2",null,"x",1]'), [1, 2]); // 중복·쓰레기 제거
});

test("적고 다시 읽으면 같은 목록이다 · 저장소가 없어도 안 터진다", () => {
  const box = {};
  const store = {
    getItem: k => (k in box ? box[k] : null),
    setItem: (k, v) => { box[k] = v; },
  };
  saveThemeFavorites(store, [11, 33]);
  assert.equal(box[THEME_FAV_STORAGE_KEY], serializeThemeFavorites([11, 33]));
  assert.deepEqual(loadThemeFavorites(store), [11, 33]);
  assert.deepEqual(loadThemeFavorites(null), []);
  assert.doesNotThrow(() => saveThemeFavorites(null, [1]));
});

test("저장소가 ★던지는★ 브라우저(사생활 보호)에서도 화면을 멈추지 않는다", () => {
  const angry = {
    getItem() { throw new Error("denied"); },
    setItem() { throw new Error("denied"); },
  };
  assert.deepEqual(loadThemeFavorites(angry), []);
  assert.doesNotThrow(() => saveThemeFavorites(angry, [1]));
});

// ── ⑸ 배선 — 화면이 그 한 벌을 쓴다 ─────────────────────────────────────

test("화면이 `themeTabView` 를 부르고 ★거른 행★ 을 그린다", () => {
  assert.match(SCREEN, /themeTabView\(tab, list, favNos\)/);
  assert.match(SCREEN, /shown\.rows\.map\(theme =>/);
  assert.match(SCREEN, /\{shown\.note && noteBlock\(shown\.note\)\}/);
  assert.match(SCREEN, /\{shown\.countText\}/);
});

test("★종전 손박음이 0건★ — 표·하단이 `list.rows` 를 직접 읽지 않는다", () => {
  assert.equal(SCREEN.includes("list.rows.map"), false);
  assert.equal(SCREEN.includes("{list.note &&"), false);
  assert.equal(SCREEN.includes("총 ${list.rows.length}개 테마"), false);
});

test("탭 글자는 ⟪한 벌⟫ 에서만 나온다 — 화면에 손박음 0건", () => {
  assert.deepEqual(THEME_TABS.map(t => t.key), ["realtime", "watchlist"]);
  assert.deepEqual(THEME_TABS.map(t => t.label), ["실시간 테마순위", "관심테마"]);
  assert.match(SCREEN, /THEME_TABS\.map/);
  assert.equal(SCREEN.includes('"실시간 테마순위"'), false);
});

test("☆ 를 누르면 담기고, 행 선택과 ★겹치지 않는다★(`stopPropagation`)", () => {
  assert.match(SCREEN, /toggleFav\(theme\.no, e\)/);
  assert.match(SCREEN, /e\.stopPropagation\(\)/);
  assert.match(SCREEN, /toggleThemeFavorite\(prev, no\)/);
  assert.match(SCREEN, /saveThemeFavorites\(/);
  assert.match(SCREEN, /favNos\.includes\(theme\.no\) \? "★" : "☆"/);
});

test("머리글에 ★ 열이 서고 ⟪테마명⟫ 만 왼쪽 정렬이다(열이 하나 밀렸다)", () => {
  assert.match(SCREEN, /\["★", "순위", "테마명", "등락률", "▲", "=", "▼"\]/);
  assert.match(SCREEN, /cellStyle\(i === 2 \? "left" : "center"\)/);
});

// ── ⑹ 백엔드에 관심테마 칸이 0개다 ──────────────────────────────────────

test("★서버에 관심테마를 담을 칸이 0개★ 임을 센다 — 생기면 이 줄이 빨개진다", () => {
  const api = read("..", "alpha-backend", "app", "api", "routes", "market.py");
  assert.equal(/favorit/i.test(api), false);
  assert.equal(api.includes("관심테마"), false);
  // 그래서 이 한 벌은 ⟪이 브라우저⟫ 에 적는다고 머리에 적어 두었다.
  assert.match(LIB, /이 브라우저/);
});

// ── ⑺ 실자금·컴플라이언스 ───────────────────────────────────────────────

test("이 조각에 ★주문 경로 0줄★ 이다", () => {
  for (const banned of ["_LIVE_ORDER_ENABLED", "sendOrder", "placeOrder"]) {
    assert.equal(LIB.includes(banned), false, banned);
  }
});

test("새 글자에 ★금지표현 0건★ 이다", () => {
  const texts = [
    themeTabView("watchlist", OK_VIEW, []).note?.hint ?? "",
    themeTabView("watchlist", OK_VIEW, []).note?.title ?? "",
    themeTabView("watchlist", OK_VIEW, [999]).note?.hint ?? "",
    themeTabView("watchlist", OK_VIEW, [999]).note?.title ?? "",
    themeTabView("watchlist", OK_VIEW, [11]).countText,
  ].join(" ");
  for (const banned of ["자동매매", "수익", "보장", "추천", "자문", "일임", "안전", "원금"]) {
    assert.equal(texts.includes(banned), false, banned);
  }
});
