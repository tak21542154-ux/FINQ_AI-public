/**
 * stockWatchlist.contract.test.mjs — 웹 「관심」 탭이 ★고객이 담은 것을 실제로 보여 준다★
 * 는 계약(§178).
 *
 * 실행: node --test "__tests__/stockWatchlist.contract.test.mjs"
 *
 * ★종전 결함★ 그 탭은 `/api/stocks/watchlist` 하나만 읽었고, 그 라우트는 `watchlist`
 * 표의 줄을 ⟪`stocks` 표와 맞은 것만⟫ 돌려준다. 그런데 `stocks` 에 쓰는 코드가 백엔드에
 * 0곳이라 응답이 언제나 `[]` 였고, 게다가 서버 `watchlist` 에 ⟪쓰는 고객 화면⟫ 도 0곳이다
 * ⇒ 화면은 영영 「관심종목이 없습니다 — 관심종목을 등록하면 …」 였다. ★등록할 자리가
 * 제품에 없는데 등록하라고 시킨 것이다.★
 *
 * ★무엇을 지키는가★
 *  ⑴ 담기/빼기·저장 글자 — 깨진 글자를 지어내지 않고 버린다.
 *  ⑵ 서버 줄이 ★먼저★ 서고 이 기기 것은 ⟪서버에 없는 코드만⟫ 뒤에 붙는다.
 *  ⑶ ★못 받은 회를 ⟪관심 없음⟫ 이라고 적지 않는다★ — 종전 사유 한 벌을 그대로 쓴다.
 *  ⑷ ★시세를 지어내지 않는다★ 담은 줄의 현재가·등락은 `0` 이 아니라 `-` 이고,
 *     그 까닭을 한 줄로 적는다.
 *  ⑸ 배선 — 도구막대에 담는 단추가 있고, 「관심」 탭이 그 한 벌을 부른다.
 *  ⑹ 백엔드 — 라우트가 아직 `stocks` 표와 맞춰 보는 꼴임을 센다(바뀌는 날 빨강).
 *  ⑺ 컴플라이언스 — 이 조각의 글자에 수익보장·자문·'자동매매' 어휘가 0건.
 */
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

import {
  STOCK_WATCH_EMPTY_HINT,
  STOCK_WATCH_EMPTY_TITLE,
  STOCK_WATCH_EVENT,
  STOCK_WATCH_QUOTE_NOTE,
  STOCK_WATCH_SERVER_FAILED_NOTE,
  STOCK_WATCH_SERVER_LOADING_NOTE,
  STOCK_WATCH_STORAGE_KEY,
  isStockWatched,
  loadStockWatchlist,
  parseStockWatchlist,
  saveStockWatchlist,
  serializeStockWatchlist,
  stockWatchStarLabel,
  stockWatchStarTitle,
  stockWatchView,
  toggleStockWatch,
} from "../src/lib/stockWatchlist.ts";

const HERE = dirname(fileURLToPath(import.meta.url));
const read = (...p) => readFileSync(join(HERE, "..", ...p), "utf8");
const TOOLBAR = read("src", "components", "TopToolbar.tsx");
const PORTFOLIO = read("src", "components", "Portfolio.tsx");

const fakeStore = (initial) => {
  const box = { v: initial ?? null };
  return {
    getItem: () => box.v,
    setItem: (_k, v) => { box.v = v; },
    _read: () => box.v,
  };
};

// ─── ⑴ 담기/빼기·저장 글자 ───────────────────────────────────────────────
test("깨진 글자·배열 아님·코드 없는 줄은 버린다(지어내지 않는다)", () => {
  assert.deepEqual(parseStockWatchlist(null), []);
  assert.deepEqual(parseStockWatchlist(""), []);
  assert.deepEqual(parseStockWatchlist("{"), []);
  assert.deepEqual(parseStockWatchlist('{"code":"005930"}'), []);
  assert.deepEqual(parseStockWatchlist('[{"name":"이름만"}]'), []);
});

test("이름이 없으면 코드를 이름으로 쓰고, 같은 코드는 한 번만 담는다", () => {
  assert.deepEqual(parseStockWatchlist('[{"code":"005930"},{"code":"005930","name":"삼성전자"}]'), [
    { code: "005930", name: "005930" },
  ]);
});

test("담기/빼기는 순서를 지킨다", () => {
  let rows = [];
  rows = toggleStockWatch(rows, { code: "005930", name: "삼성전자" });
  rows = toggleStockWatch(rows, { code: "000660", name: "SK하이닉스" });
  assert.deepEqual(rows.map((r) => r.code), ["005930", "000660"]);
  assert.equal(isStockWatched(rows, "000660"), true);
  rows = toggleStockWatch(rows, { code: "005930" });
  assert.deepEqual(rows.map((r) => r.code), ["000660"]);
  assert.equal(isStockWatched(rows, "005930"), false);
});

test("종목코드가 없으면 아무 것도 담지 않는다", () => {
  assert.deepEqual(toggleStockWatch([], { code: "  " }), []);
  assert.equal(isStockWatched([{ code: "005930", name: "삼성전자" }], "   "), false);
});

test("적고 다시 읽으면 같은 목록이다", () => {
  const store = fakeStore();
  const rows = [{ code: "005930", name: "삼성전자" }];
  saveStockWatchlist(store, rows);
  assert.equal(store._read(), serializeStockWatchlist(rows));
  assert.deepEqual(loadStockWatchlist(store), rows);
  assert.deepEqual(loadStockWatchlist(null), []);
});

test("적을 수 없는 브라우저에서도 화면을 멈추지 않는다", () => {
  const broken = {
    getItem: () => { throw new Error("blocked"); },
    setItem: () => { throw new Error("blocked"); },
  };
  assert.deepEqual(loadStockWatchlist(broken), []);
  saveStockWatchlist(broken, [{ code: "005930", name: "삼성전자" }]);
});

test("단추 글자·설명은 한 벌에서만 낸다", () => {
  assert.equal(stockWatchStarLabel(false), "☆");
  assert.equal(stockWatchStarLabel(true), "★");
  assert.equal(stockWatchStarTitle(false, "삼성전자"), "삼성전자 관심종목에 담기");
  assert.equal(stockWatchStarTitle(true, "삼성전자"), "삼성전자 관심종목에서 빼기");
  assert.equal(stockWatchStarTitle(false, "  "), "이 종목 관심종목에 담기");
});

// ─── ⑵⑷ 담은 것이 실제로 선다 · 시세는 지어내지 않는다 ────────────────────
test("서버가 0건이어도 이 기기에 담은 줄이 선다", () => {
  const v = stockWatchView({ kind: "ok", raw: [] }, [{ code: "005930", name: "삼성전자" }]);
  assert.equal(v.rows.length, 1);
  assert.equal(v.rows[0].code, "005930");
  assert.equal(v.rows[0].name, "삼성전자");
  assert.equal(v.empty, null);
  // ★0원·+0.00% 를 찍지 않는다★
  assert.equal(v.rows[0].priceText, "-");
  assert.equal(v.rows[0].changeText, "-");
  assert.equal(v.rows[0].changeRateText, "-");
  assert.equal(v.rows[0].priceTone, "unknown");
  assert.equal(v.quoteNote, STOCK_WATCH_QUOTE_NOTE);
  assert.equal(v.serverNote, null);
});

test("서버 줄이 먼저 서고, 같은 코드는 두 번 서지 않는다", () => {
  const v = stockWatchView(
    {
      kind: "ok",
      raw: [{ code: "000660", name: "SK하이닉스", current_price: 190000, change: 1000, change_rate: 0.53 }],
    },
    [{ code: "000660", name: "SK하이닉스" }, { code: "005930", name: "삼성전자" }],
  );
  assert.deepEqual(v.rows.map((r) => r.code), ["000660", "005930"]);
  // 서버가 준 줄은 ★서버 값★ 을 그대로 쓴다(이 기기 것으로 덮지 않는다).
  assert.equal(v.rows[0].priceText, "190,000");
  assert.equal(v.rows[0].changeRateText, "+0.53%");
  assert.equal(v.quoteNote, STOCK_WATCH_QUOTE_NOTE); // 둘째 줄이 `-` 라서
});

test("서버가 다 주면 사유 줄이 0픽셀이다", () => {
  const v = stockWatchView(
    { kind: "ok", raw: [{ code: "000660", name: "SK하이닉스", current_price: 190000, change: 0, change_rate: 0 }] },
    [],
  );
  assert.equal(v.serverNote, null);
  assert.equal(v.quoteNote, null);
  assert.equal(v.empty, null);
});

// ─── ⑶ 못 받은 회를 「없다」 고 단정하지 않는다 ──────────────────────────
test("서버 0건 + 담은 것 0개 → ⟪담는 법⟫ 을 적는다", () => {
  const v = stockWatchView({ kind: "ok", raw: [] }, []);
  assert.equal(v.rows.length, 0);
  assert.equal(v.empty?.title, STOCK_WATCH_EMPTY_TITLE);
  assert.equal(v.empty?.hint, STOCK_WATCH_EMPTY_HINT);
  assert.match(v.empty.hint, /☆/);
  assert.match(v.empty.hint, /브라우저/);
});

test("못 받은 회는 종전 사유 그대로 — 「없습니다」 라고 적지 않는다", () => {
  const v = stockWatchView({ kind: "failed", status: 401 }, []);
  assert.equal(v.rows.length, 0);
  assert.equal(v.empty?.title, "로그인이 필요합니다");
  const v500 = stockWatchView({ kind: "failed", status: 500 }, []);
  assert.match(v500.empty.hint, /등록된 종목이 없다는 뜻이 아닙니다/);
});

test("못 받았는데 담은 줄이 있으면 ★그 사실을 따로 적는다★", () => {
  const v = stockWatchView({ kind: "failed", status: 500 }, [{ code: "005930", name: "삼성전자" }]);
  assert.equal(v.rows.length, 1);
  assert.equal(v.empty, null);
  assert.equal(v.serverNote, STOCK_WATCH_SERVER_FAILED_NOTE);
});

test("200 인데 배열이 아니면 ⟪못 받았다⟫ 로 센다", () => {
  const v = stockWatchView({ kind: "ok", raw: { detail: "Not Found" } }, [{ code: "005930", name: "삼성전자" }]);
  assert.equal(v.serverNote, STOCK_WATCH_SERVER_FAILED_NOTE);
});

test("아직 묻는 중인 회는 ⟪못 받았다⟫ 와 다르게 적는다", () => {
  const v = stockWatchView({ kind: "loading" }, [{ code: "005930", name: "삼성전자" }]);
  assert.equal(v.serverNote, STOCK_WATCH_SERVER_LOADING_NOTE);
  const none = stockWatchView({ kind: "loading" }, []);
  assert.equal(none.empty?.title, "관심종목을 불러오는 중입니다");
});

// ─── ⑸ 배선 ─────────────────────────────────────────────────────────────
test("도구막대에 ⟪담는 단추⟫ 가 있고 한 벌을 부른다", () => {
  assert.match(TOOLBAR, /lib\/stockWatchlist/);
  assert.match(TOOLBAR, /toggleStockWatch\(watched, currentStock\)/);
  assert.match(TOOLBAR, /stockWatchStarLabel\(currentWatched\)/);
  assert.match(TOOLBAR, /saveStockWatchlist\(window\.localStorage, next\)/);
  // 손박음 ☆/★ 글자가 화면에 0건이다(글자는 한 벌이 낸다).
  assert.equal(/>\s*[☆★]\s*</.test(TOOLBAR), false);
});

test("「관심」 탭이 ⟪서버+이 기기⟫ 한 벌을 부른다(종전 한 벌 호출 0건)", () => {
  assert.match(PORTFOLIO, /stockWatchView\(watchlistLoad, localWatch\)/);
  assert.equal(/watchlistView\(/.test(PORTFOLIO), false);
  // 빼는 길이 있다
  assert.match(PORTFOLIO, /unwatch\(w\.code, w\.name\)/);
  // 사유 줄을 화면이 적는다(손박음 문장 0건)
  assert.match(PORTFOLIO, /watchlistBox\.serverNote/);
  assert.match(PORTFOLIO, /watchlistBox\.quoteNote/);
  assert.equal(PORTFOLIO.includes(STOCK_WATCH_EMPTY_HINT), false);
});

test("두 화면이 ⟪같은 칸·같은 신호⟫ 를 쓴다", () => {
  assert.equal(STOCK_WATCH_STORAGE_KEY, "alpha_stock_watchlist");
  assert.equal(STOCK_WATCH_EVENT, "alpha:stock-watchlist-changed");
  for (const src of [TOOLBAR, PORTFOLIO]) {
    assert.match(src, /STOCK_WATCH_EVENT/);
    assert.equal(src.includes("alpha_stock_watchlist"), false); // 칸 이름 손박음 0건
  }
});

// ─── ⑹ 백엔드 전제 ───────────────────────────────────────────────────────
test("라우트가 아직 `stocks` 표와 맞춰 보는 꼴이다(바뀌는 날 이 시험이 빨강)", () => {
  const route = read("..", "alpha-backend", "app", "api", "routes", "stocks.py");
  assert.match(route, /Stock\.code\.in_\(codes\)/);
  assert.match(route, /prefix="\/api\/stocks"/);
});

// ─── ⑺ 컴플라이언스 ─────────────────────────────────────────────────────
test("이 조각의 글자에 금지표현이 0건이다", () => {
  const texts = [
    STOCK_WATCH_EMPTY_TITLE,
    STOCK_WATCH_EMPTY_HINT,
    STOCK_WATCH_QUOTE_NOTE,
    STOCK_WATCH_SERVER_FAILED_NOTE,
    STOCK_WATCH_SERVER_LOADING_NOTE,
    stockWatchStarTitle(true, "삼성전자"),
    stockWatchStarTitle(false, "삼성전자"),
  ].join(" ");
  for (const bad of ["자동매매", "자동 매매", "수익보장", "원금보장", "추천", "자문", "일임", "안전"]) {
    assert.equal(texts.includes(bad), false, `금지표현: ${bad}`);
  }
});
