/**
 * stockSearch.contract.test.mjs — 웹 트레이딩 상단 ⟪종목 검색⟫ 이 ★전 종목에서
 * 찾고, 못 찾은 회에는 사유를 적는다★ 는 계약(§178).
 *
 * 실행: node --test "__tests__/stockSearch.contract.test.mjs"
 *
 * ★종전 결함★ `TopToolbar.tsx` 의 검색창이 아는 종목은 그 파일에 손으로 박은
 * `STOCK_MAP` ★24종목★ 뿐이었다. 거기 없는 이름을 치면 추천 0건이고 엔터도
 * 아무 일을 하지 않았다 — 화면은 「종목 검색」 이라고 적어 두고 사실은
 * 그 24종목 안에서만 찾았다. 국내 상장종목은 약 2,900개다.
 *
 * ★무엇을 지키는가★
 *  ⑴ 경로 — 서버에 ⟪실재하는⟫ 라우트를 두드린다(백엔드 소스를 읽어 대조).
 *  ⑵ 응답 읽기 — 코드·이름이 없는 줄을 버리고 중복을 접는다.
 *  ⑶ 판정 — 서버가 답한 회 · 못 답한 회 · 묻고 있는 회가 서로 다르다.
 *  ⑷ ★못 답한 회를 ⟪결과 없음⟫ 이라고 적지 않는다★ — 사유와 찾은 범위를 적는다.
 *  ⑸ ★어제 되던 것을 하나도 잃지 않는다★ — 손박음 목록 결과가 늘 함께 선다.
 *  ⑹ 엔터 — 6자리 코드 · 정확한 이름 · 줄이 하나뿐인 회. 아니면 아무것도 안 고른다.
 *  ⑺ 배선 — 화면이 그 한 벌을 부르고 종전 손박음 추천 갈래가 0건이다.
 *  ⑻ 컴플라이언스 — 이 한 벌의 글자에 금지표현 0건 · 실자금 주문 경로 0줄.
 */
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

import {
  KR_STOCK_SEARCH_LIMIT,
  KR_STOCK_SEARCH_MARKET,
  KR_STOCK_SEARCH_PATH,
  SEARCH_UNREACHED_NOTE,
  SERVER_IDLE,
  krStockSearchPath,
  localStockMatches,
  parseStockSearch,
  resolveStockQuery,
  stockSearchView,
} from "../src/lib/stockSearch.ts";

const HERE = dirname(fileURLToPath(import.meta.url));
const read = (...p) => readFileSync(join(HERE, "..", ...p), "utf8");
const readRepo = (...p) => readFileSync(join(HERE, "..", "..", ...p), "utf8");

const LIB = read("src", "lib", "stockSearch.ts");
const SCREEN = read("src", "components", "TopToolbar.tsx");

const MAP = {
  삼성전자: "005930",
  "lg전자": "066570",
  "LG전자": "066570",
  카카오: "035720",
};

const ok = (items, reason = "") => ({ kind: "ok", items, available: true, reason });
const hit = (code, name, extra = {}) => ({ code, name, market: "", caution: "", local: false, ...extra });

// ── ⑴ 경로 — 서버에 실재하는 라우트인가 ─────────────────────────────────
test("경로 — 백엔드에 그 라우트와 market 값이 실제로 있다", () => {
  const be = readRepo("alpha-backend", "app", "api", "routes", "paper_trading.py");
  assert.match(be, /router = APIRouter\(prefix="\/api\/paper-trading"/);
  assert.match(be, /@router\.get\("\/search"/);
  // `market` 패턴 안에 우리가 보내는 값이 들어 있어야 한다.
  const pat = be.match(/pattern="\^\(([^)]*)\)\$"/);
  assert.ok(pat, "market 패턴을 백엔드에서 찾지 못했다");
  assert.ok(pat[1].split("|").includes(KR_STOCK_SEARCH_MARKET));
  assert.equal(KR_STOCK_SEARCH_PATH, "/api/paper-trading/search");
});

test("경로 — 백엔드 limit 상한(100) 안에서만 묻는다", () => {
  const be = readRepo("alpha-backend", "app", "api", "routes", "paper_trading.py");
  assert.match(be, /limit: int = Query\(30, ge=1, le=100\)/);
  assert.ok(KR_STOCK_SEARCH_LIMIT >= 1 && KR_STOCK_SEARCH_LIMIT <= 100);
  assert.equal(krStockSearchPath("삼성", 500), `${KR_STOCK_SEARCH_PATH}?market=kr_stock&q=%EC%82%BC%EC%84%B1&limit=100`);
  assert.equal(krStockSearchPath("삼성", 0), `${KR_STOCK_SEARCH_PATH}?market=kr_stock&q=%EC%82%BC%EC%84%B1&limit=1`);
});

test("경로 — 질의를 인코딩한다(`&`·공백이 든 종목명)", () => {
  assert.match(krStockSearchPath("S&T 중공업"), /q=S%26T%20%EC%A4%91%EA%B3%B5%EC%97%85/);
  assert.match(krStockSearchPath("  삼성  "), /q=%EC%82%BC%EC%84%B1&/);
});

// ── ⑵ 응답 읽기 ────────────────────────────────────────────────────────
test("응답 — 코드·이름이 없는 줄을 버리고 중복을 접는다", () => {
  const r = parseStockSearch({
    items: [
      { code: "005930", name: "삼성전자", market: "KOSPI", caution: "" },
      { code: "005930", name: "삼성전자", market: "KOSPI" },
      { code: "5930", name: "잘못된코드" },
      { code: "000660", name: "   " },
      { name: "코드없음" },
      null,
      { code: "068270", name: "셀트리온", caution: "투자주의" },
    ],
    available: true,
    reason: "",
  });
  assert.equal(r.kind, "ok");
  assert.equal(r.available, true);
  assert.deepEqual(r.items.map((i) => i.code), ["005930", "068270"]);
  assert.equal(r.items[1].caution, "투자주의");
  assert.equal(r.items[0].local, false);
});

test("응답 — 꼴이 아예 아닌 회는 ⟪못 받았다⟫ 다(0건이 아니다)", () => {
  for (const bad of [null, undefined, "", 0, "실패"]) {
    const r = parseStockSearch(bad);
    assert.equal(r.kind, "fail");
    assert.equal(r.available, false);
    assert.deepEqual(r.items, []);
  }
});

test("응답 — `available:false` 는 ok 로 읽되 ⟪답한 것⟫ 으로 보지 않는다", () => {
  const r = parseStockSearch({ items: [], available: false, reason: "상장목록을 가져오지 못했습니다." });
  assert.equal(r.kind, "ok");
  assert.equal(r.available, false);
  const v = stockSearchView({ query: "한미", local: [], server: r });
  assert.equal(v.searchedAll, false);
  assert.match(v.note, /상장목록을 가져오지 못했습니다\./);
});

// ── ⑶⑷⑸ 판정 ─────────────────────────────────────────────────────────
test("판정 — 질의가 비면 아무것도 없다(드롭다운 0픽셀)", () => {
  for (const q of ["", "   "]) {
    const v = stockSearchView({ query: q, local: localStockMatches("삼성", MAP), server: ok([hit("005930", "삼성전자")]) });
    assert.deepEqual(v.rows, []);
    assert.equal(v.note, "");
  }
});

test("판정 — 서버가 답한 회: 그 순서가 먼저고 손박음 전용 줄이 뒤에 붙는다", () => {
  const v = stockSearchView({
    query: "ㅇ",
    local: [hit("066570", "LG전자", { local: true }), hit("005930", "삼성전자", { local: true })],
    server: ok([hit("005930", "삼성전자"), hit("207940", "삼성바이오로직스")]),
  });
  assert.deepEqual(v.rows.map((r) => r.code), ["005930", "207940", "066570"]);
  assert.equal(v.rows[0].local, false);
  assert.equal(v.rows[2].local, true);
  assert.equal(v.note, "");
  assert.equal(v.searchedAll, true);
});

test("판정 — 서버가 0건이라 답한 회만 그 사유를 적는다", () => {
  const v = stockSearchView({ query: "없는종목", local: [], server: ok([], "검색 결과가 없습니다.") });
  assert.deepEqual(v.rows, []);
  assert.equal(v.note, "검색 결과가 없습니다.");
  assert.equal(v.searchedAll, true);
});

test("판정 — 서버가 0건이어도 손박음에서 걸렸으면 ⟪결과 없음⟫ 이라고 적지 않는다", () => {
  const v = stockSearchView({
    query: "삼성전자",
    local: [hit("005930", "삼성전자", { local: true })],
    server: ok([], "검색 결과가 없습니다."),
  });
  assert.equal(v.rows.length, 1);
  assert.equal(v.note, "");
});

test("판정 — ★못 받은 회는 사유와 찾은 범위를 적는다★", () => {
  const v = stockSearchView({
    query: "한미약품",
    local: [],
    server: { kind: "fail", items: [], available: false, reason: "" },
  });
  assert.equal(v.searchedAll, false);
  assert.ok(v.note.startsWith(SEARCH_UNREACHED_NOTE));
  assert.match(v.note, /기본 종목 안에서만 찾았습니다\./);
  // ★「결과가 없습니다」 라고 단정하지 않는다★
  assert.doesNotMatch(v.note, /결과가 없습니다/);
});

test("판정 — 서버 사유가 있으면 그것을 쓰고 지어낸 사유로 덮지 않는다", () => {
  const v = stockSearchView({
    query: "한미",
    local: [],
    server: { kind: "fail", items: [], available: false, reason: "서버가 응답하지 않았습니다." },
  });
  assert.ok(v.note.startsWith("서버가 응답하지 않았습니다."));
  assert.doesNotMatch(v.note, new RegExp(SEARCH_UNREACHED_NOTE));
});

test("판정 — 묻고 있는 회·아직 안 물은 회는 ★아무 말도 안 한다★", () => {
  for (const kind of ["loading", "idle"]) {
    const v = stockSearchView({
      query: "삼",
      local: [hit("005930", "삼성전자", { local: true })],
      server: { ...SERVER_IDLE, kind },
    });
    assert.equal(v.note, "");
    assert.equal(v.rows.length, 1, "타이핑 중에도 손박음 결과는 곧바로 선다");
    assert.equal(v.searchedAll, false);
  }
});

// ── ⑸ 어제 되던 것 ────────────────────────────────────────────────────
test("손박음 목록 — 어제와 같은 결과를 그대로 낸다(별칭은 한 줄로 접힌다)", () => {
  const r = localStockMatches("lg", MAP);
  assert.deepEqual(r.map((h) => h.code), ["066570"]);
  assert.equal(r[0].local, true);
  assert.deepEqual(localStockMatches("005930", MAP).map((h) => h.name), ["삼성전자"]);
  assert.deepEqual(localStockMatches("", MAP), []);
  assert.deepEqual(localStockMatches("없다", MAP), []);
});

test("손박음 목록 — 화면의 `STOCK_MAP` 이 그대로 살아 있다(고객이 잃은 것 0개)", () => {
  const block = SCREEN.match(/const STOCK_MAP: Record<string, string> = \{([\s\S]*?)\n\};/);
  assert.ok(block, "STOCK_MAP 을 화면에서 찾지 못했다");
  const codes = new Set([...block[1].matchAll(/'(\d{6})'/g)].map((m) => m[1]));
  assert.ok(codes.size >= 24, `손박음 목록이 줄었다(${codes.size}개)`);
  assert.ok(codes.has("005930"));
});

// ── ⑹ 엔터 ────────────────────────────────────────────────────────────
test("엔터 — 6자리 코드는 목록에 없어도 그 코드로 간다(어제 그대로)", () => {
  assert.equal(resolveStockQuery("005930", [])?.code, "005930");
  assert.equal(resolveStockQuery("373220", [hit("005930", "삼성전자")])?.code, "373220");
  assert.equal(resolveStockQuery("005930", [hit("005930", "삼성전자")])?.name, "삼성전자");
});

test("엔터 — 이름이 정확히 같으면 그 줄(대소문자 무시)", () => {
  const rows = [hit("066570", "LG전자"), hit("005930", "삼성전자")];
  assert.equal(resolveStockQuery("lg전자", rows)?.code, "066570");
});

test("엔터 — 줄이 하나뿐이면 그 줄 · 여럿이면 ★아무것도 안 고른다★", () => {
  assert.equal(resolveStockQuery("한미약품", [hit("128940", "한미약품")])?.code, "128940");
  assert.equal(resolveStockQuery("삼성", [hit("005930", "삼성전자"), hit("207940", "삼성바이오로직스")]), null);
  assert.equal(resolveStockQuery("없는것", []), null);
  assert.equal(resolveStockQuery("", [hit("005930", "삼성전자")]), null);
});

// ── ⑺ 배선 ────────────────────────────────────────────────────────────
test("배선 — 화면이 그 한 벌을 부르고 종전 손박음 추천 갈래가 0건이다", () => {
  for (const fn of ["stockSearchView", "localStockMatches", "resolveStockQuery", "krStockSearchPath", "parseStockSearch"]) {
    assert.ok(SCREEN.includes(fn), `화면이 ${fn} 을 안 부른다`);
  }
  assert.match(SCREEN, /from '@\/lib\/stockSearch'/);
  // 종전 갈래: `suggestions` 상태와 `STOCK_MAP[searchQuery]` 직접 조회
  assert.equal(SCREEN.includes("setSuggestions"), false, "종전 추천 상태가 남아 있다");
  assert.equal(SCREEN.includes("STOCK_MAP[searchQuery]"), false, "엔터가 아직 손박음 목록만 본다");
  // 화면이 판정을 제가 짓지 않는다
  assert.equal(SCREEN.includes("searchView.rows.length > 0 || searchView.note"), true);
});

test("배선 — 서버에 묻는 길이 인증 헬퍼를 지난다(토큰을 손으로 붙이지 않는다)", () => {
  assert.match(SCREEN, /import \{ authFetch \} from '@\/lib\/auth'/);
  assert.match(SCREEN, /authFetch\(krStockSearchPath\(q\)/);
  assert.equal(/Authorization/.test(SCREEN), false, "화면이 토큰을 손으로 붙인다");
});

test("배선 — 타이핑마다 묻지 않는다(디바운스) · 떠난 요청은 끊는다", () => {
  assert.match(SCREEN, /setTimeout\(/);
  assert.match(SCREEN, /new AbortController\(\)/);
  assert.match(SCREEN, /ctl\.abort\(\)/);
});

// ── ⑻ 컴플라이언스·실자금 ──────────────────────────────────────────────
test("컴플라이언스 — 이 한 벌의 글자에 금지표현 0건", () => {
  for (const word of ["자동매매", "수익보장", "보장", "추천", "자문", "일임", "원금", "안전", "공증"]) {
    assert.equal(LIB.includes(word), false, `금지표현 '${word}' 가 들어 있다`);
  }
});

test("실자금 주문 경로 0줄 — 이 한 벌은 읽어서 적는 일만 한다", () => {
  for (const word of ["_LIVE_ORDER_ENABLED", "order/buy", "order/sell", "/order"]) {
    assert.equal(LIB.includes(word), false, `주문 경로(${word})를 건드렸다`);
  }
});
