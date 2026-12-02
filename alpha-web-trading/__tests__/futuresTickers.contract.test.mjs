/**
 * futuresTickers.contract.test.mjs — 웹 선물 매매화면의 종목 목록·현재가가
 * ★「고객이 고른 거래소」 를 따르고, 못 받은 회에는 사유를 적는다★ 는 계약.
 *
 * 실행: node --test "__tests__/futuresTickers.contract.test.mjs"
 *
 * ★이 테스트가 지키는 것★
 *  ⑴ 응답 읽기 — `source:"none"` 이면 ⟪사유⟫ 를, 값이 아닌 현재가는 ⟪버린다⟫.
 *  ⑵ 목록 순서가 ★백엔드가 묻는 순서★ 하나다(거래소마다 키 순서가 다르다).
 *  ⑶ 0 을 현재가로 적지 않는다 — 현재가를 모르는 회는 변동률·펀딩비도 `—` 다.
 *  ⑷ 사유를 가른다 — ⟪받는 중⟫·⟪못 받았다(서버 사유)⟫·⟪받은 게 없다⟫·⟪즐겨찾기 0개⟫.
 *  ⑸ 고객 화면에 ★거래소 영문 코드를 그대로 적지 않는다★.
 *  ⑹ 「공개 시세가 없는 거래소」 목록이 ★백엔드 `_PUBLIC_ID_MAP` 의 `None` 과 같다★ —
 *     탭비트 선물 어댑터가 붙는 날 이 시험이 빨강으로 알려 준다.
 *  ⑺ 배선 — 화면이 거래소 표 사본을 두지 않고, 거래소를 바꿀 때 ★앞 거래소 값을 비우고★,
 *     못 받은 회에 목록·현재가를 ⟪남기지 않는다⟫, 그리고 ⟪지어낸 인덱스가⟫ 가 없다.
 *  ⑻ 백엔드가 ★정말로★ 탭비트에 공개 시세를 못 만든다(이 결함의 뿌리).
 *  ⑼ ★「마크가」 라는 이름을 ⟪최종가⟫ 에 붙이지 않는다★ — 거래소가 마크가를 주는 회
 *     (운영 실측: bybit)에만 그 이름을 쓰고, 안 주는 회(binance·okx)는 「최종가」 다.
 */
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

import {
  FAV_EMPTY_NOTE,
  FUTURES_EXCHANGES,
  FUTURES_NO_PUBLIC_QUOTE,
  FUTURES_SYMBOL_ORDER,
  futuresAmountText,
  futuresExchangeName,
  futuresMarkView,
  futuresPriceText,
  futuresListView,
  futuresQuoteNote,
  futuresQuoteUnsupported,
  futuresQuoteView,
  localizeExchangeCode,
  LAST_LABEL,
  MARK_LABEL,
  MARK_MISSING_NOTE,
  parseFuturesTickers,
  tickersFailNote,
  TICKERS_FAIL_NOTE,
  UNKNOWN_TEXT,
} from "../src/lib/futuresTickers.ts";

const HERE = dirname(fileURLToPath(import.meta.url));
const read = (...p) => readFileSync(join(HERE, "..", ...p), "utf8");
const SCREEN = read("src", "components", "FuturesTrading.tsx");
const PY = read("..", "alpha-backend", "app", "api", "routes", "futures.py");

const ticker = (last, change, funding) => ({ last, change, fundingRate: funding });

// ── ⑴ 응답 읽기 ──────────────────────────────────────────────────────────────

test("실시세가 오면 줄로 낸다 — 비율을 퍼센트로 담는다", () => {
  const r = parseFuturesTickers({
    exchange: "bybit",
    source: "public",
    tickers: { "BTC/USDT:USDT": ticker(81558.9, 0.0123, 0.0001) },
  });
  assert.equal(r.kind, "rows");
  assert.equal(r.rows.length, 1);
  assert.equal(r.rows[0].last, 81558.9);
  assert.equal(Math.round(r.rows[0].change * 1e6) / 1e6, 1.23);
  assert.equal(Math.round(r.rows[0].fundingRate * 1e6) / 1e6, 0.01);
});

test("운영이 실제로 돌려준 탭비트 응답 — 사유를 들고 나온다", () => {
  // 2026-10-15 `GET /api/futures/tickers?exchange=tapbit` 응답 그대로.
  const r = parseFuturesTickers({
    exchange: "tapbit",
    tickers: {},
    source: "none",
    available: false,
    reason: "tapbit 공개 시세 클라이언트를 만들 수 없습니다.",
  });
  assert.equal(r.kind, "none");
  assert.match(r.reason, /탭비트 공개 시세 클라이언트를 만들 수 없습니다\./);
  assert.ok(!r.reason.includes("tapbit"), "고객 화면에 영문 코드를 적지 않는다");
});

test("값이 아닌 현재가는 시세가 아니다 — 버린다", () => {
  for (const bad of [0, -1, NaN, Infinity, null, "x", undefined]) {
    const r = parseFuturesTickers({ source: "public", tickers: { "BTC/USDT:USDT": ticker(bad, 0.01, 0) } });
    assert.equal(r.kind, "none", `last=${String(bad)} 은 시세가 아니다`);
  }
});

test("변동률·펀딩비가 없으면 0 으로 담는다 — 현재가는 실값이다", () => {
  const r = parseFuturesTickers({ source: "public", tickers: { "BTC/USDT:USDT": { last: 100 } } });
  assert.equal(r.kind, "rows");
  assert.equal(r.rows[0].change, 0);
  assert.equal(r.rows[0].fundingRate, 0);
});

test("모양이 아닌 응답에도 ⟪지어내지 않는다⟫", () => {
  for (const bad of [null, undefined, 0, "x", [], { tickers: null }, { tickers: 3 }]) {
    const r = parseFuturesTickers(bad);
    assert.equal(r.kind, "none");
    assert.equal(r.reason, "", "source 를 모르는 회는 사유를 지어내지 않는다");
  }
});

test("available:false 도 사유 갈래다", () => {
  const r = parseFuturesTickers({ tickers: {}, available: false, reason: "okx 공개 시세 조회 실패: timeout" });
  assert.equal(r.kind, "none");
  assert.equal(r.reason, "OKX 공개 시세 조회 실패: timeout");
});

// ── ⑵ 목록 순서 ──────────────────────────────────────────────────────────────

test("목록 순서는 ★백엔드가 묻는 순서★ 하나다 — 거래소 키 순서를 따르지 않는다", () => {
  // 2026-10-15 운영 응답의 키 순서를 그대로 적었다(okx 는 ETH 가 먼저 온다).
  const okx = parseFuturesTickers({
    source: "public",
    tickers: {
      "ETH/USDT:USDT": ticker(2430.07, 0, 0),
      "SOL/USDT:USDT": ticker(104.23, 0, 0),
      "BNB/USDT:USDT": ticker(728.2, 0, 0),
      "BTC/USDT:USDT": ticker(81555.6, 0, 0),
      "XRP/USDT:USDT": ticker(1.3271, 0, 0),
    },
  });
  const bybit = parseFuturesTickers({
    source: "public",
    tickers: {
      "BNB/USDT:USDT": ticker(727.98, 0, 0),
      "BTC/USDT:USDT": ticker(81558.9, 0, 0),
      "ETH/USDT:USDT": ticker(2429.79, 0, 0),
      "SOL/USDT:USDT": ticker(104.24, 0, 0),
      "XRP/USDT:USDT": ticker(1.3271, 0, 0),
    },
  });
  assert.deepEqual(okx.rows.map(r => r.symbol), [...FUTURES_SYMBOL_ORDER]);
  assert.deepEqual(bybit.rows.map(r => r.symbol), [...FUTURES_SYMBOL_ORDER]);
  assert.equal(okx.rows[0].symbol, "BTC/USDT:USDT", "두 거래소 모두 첫 줄(자동 선택)이 BTC 다");
});

test("표에 없는 심볼은 뒤로 — 이름순으로만 갈라선다(순서를 지어내지 않는다)", () => {
  const r = parseFuturesTickers({
    source: "public",
    tickers: {
      "ZZZ/USDT:USDT": ticker(1, 0, 0),
      "AAA/USDT:USDT": ticker(1, 0, 0),
      "ETH/USDT:USDT": ticker(1, 0, 0),
    },
  });
  assert.deepEqual(r.rows.map(r2 => r2.symbol), ["ETH/USDT:USDT", "AAA/USDT:USDT", "ZZZ/USDT:USDT"]);
});

test("목록 순서 표가 ★백엔드가 묻는 심볼 목록★ 과 같다", () => {
  const block = PY.slice(PY.indexOf("async def get_tickers"));
  const body = block.slice(0, block.indexOf("reason = \"\""));
  const asked = [...body.matchAll(/"([A-Z]+\/USDT:USDT)"/g)].map(m => m[1]);
  assert.deepEqual(asked, [...FUTURES_SYMBOL_ORDER],
    "백엔드가 묻는 심볼·순서가 바뀌었다 — 이 표를 같이 고쳐라");
});

// ── ⑶ 0 을 현재가로 적지 않는다 ───────────────────────────────────────────────

test("현재가를 모르면 세 칸 모두 `—` 다 — 0 도, 0.00% 도 적지 않는다", () => {
  for (const bad of [0, -3, NaN, Infinity, null, undefined, "x"]) {
    const q = futuresQuoteView({ last: bad, change: 0, fundingRate: 0 });
    assert.equal(q.known, false);
    assert.equal(q.priceText, UNKNOWN_TEXT);
    assert.equal(q.changeText, UNKNOWN_TEXT);
    assert.equal(q.fundingText, UNKNOWN_TEXT);
    assert.equal(q.changeUp, null, "모르는 회는 빨강·파랑 어느 쪽도 아니다");
    assert.equal(q.fundingUp, null);
  }
  assert.equal(futuresQuoteView(null).known, false);
});

test("현재가를 받은 회는 ★종전과 같은 글자★ 다 — 0% 는 실값이라 적는다", () => {
  const q = futuresQuoteView({ last: 81558.9, change: 0, fundingRate: 0 });
  assert.equal(q.known, true);
  assert.equal(q.priceText, (81558.9).toLocaleString("en-US", { maximumFractionDigits: 4 }));
  assert.equal(q.changeText, "▲0.00%");
  assert.equal(q.fundingText, "+0.0000%");
  assert.equal(q.changeUp, true);
});

test("내린 회는 ▼ 와 파랑이다", () => {
  const q = futuresQuoteView({ last: 100, change: -1.234, fundingRate: -0.01 });
  assert.equal(q.changeText, "▼1.23%");
  assert.equal(q.changeUp, false);
  assert.equal(q.fundingText, "-0.0100%");
  assert.equal(q.fundingUp, false);
});

test("정보바의 금액 칸 — 값이 아니면 `—`", () => {
  assert.equal(futuresAmountText(81558.9), "81558.90");
  for (const bad of [0, -1, NaN, null, undefined, "x"]) {
    assert.equal(futuresAmountText(bad), UNKNOWN_TEXT);
  }
});

// ── ⑷ 사유를 가른다 ──────────────────────────────────────────────────────────

test("목록이 비면 ⟪왜 비었는지⟫ 를 갈라 말한다", () => {
  const loading = futuresListView("loading", []);
  assert.equal(loading.kind, "empty");
  assert.match(loading.reason, /불러오는 중/);

  const failed = futuresListView("failed", [], "탭비트 공개 시세 클라이언트를 만들 수 없습니다.");
  assert.equal(failed.reason, "탭비트 공개 시세 클라이언트를 만들 수 없습니다.");

  const unknown = futuresListView("failed", [], "");
  assert.equal(unknown.reason, TICKERS_FAIL_NOTE, "사유를 모르는 회는 지어내지 않는다");

  const none = futuresListView("ready", []);
  assert.match(none.reason, /받은 선물 시세가 없습니다/);
});

test("줄이 있으면 사유를 적지 않는다 — 줄을 그대로 낸다(모양을 잃지 않는다)", () => {
  const rows = [{ symbol: "BTC/USDT:USDT", last: 1, change: 0, fundingRate: 0, display: "BTC-USDT", favorited: true }];
  const v = futuresListView("failed", rows, "무슨 사유");
  assert.equal(v.kind, "rows");
  assert.equal(v.rows[0].display, "BTC-USDT");
  assert.equal(v.rows[0].favorited, true);
});

test("즐겨찾기 0개는 ⟪시세를 못 받은 것⟫ 과 다른 말이다", () => {
  assert.match(FAV_EMPTY_NOTE, /즐겨찾기한 선물 종목이 없습니다/);
  assert.ok(!FAV_EMPTY_NOTE.includes("시세"), "시세 탓으로 돌리지 않는다");
});

test("공개 시세가 ⟪구조적으로⟫ 없는 탭에는 기다릴 일이 아니라고 밝힌다", () => {
  const note = futuresQuoteNote("tapbit", "tapbit 공개 시세 클라이언트를 만들 수 없습니다.");
  assert.match(note, /탭비트 선물 시세는 아직 연결되지 않았습니다/);
  assert.match(note, /다른 거래소 탭을 눌러 주세요/);
  // 되는 거래소에는 그 말을 붙이지 않는다 — 잠깐의 장애일 수 있다.
  const okx = futuresQuoteNote("okx", "okx 공개 시세 조회 실패: timeout");
  assert.equal(okx, "OKX 공개 시세 조회 실패: timeout");
});

test("사유를 못 얻은 회에도 기본 문구 하나다", () => {
  assert.equal(tickersFailNote(undefined), TICKERS_FAIL_NOTE);
  assert.equal(tickersFailNote("   "), TICKERS_FAIL_NOTE);
  assert.equal(tickersFailNote(42), TICKERS_FAIL_NOTE);
});

// ── ⑸ 영문 코드를 고객 화면에 적지 않는다 ────────────────────────────────────

test("거래소 코드를 한글 이름으로 바꿔 적는다 — 나머지 말은 서버 것 그대로", () => {
  assert.equal(localizeExchangeCode("bybit 공개 시세 조회 실패: x"), "바이비트 공개 시세 조회 실패: x");
  assert.equal(localizeExchangeCode("binance 가 거절했다"), "바이낸스 가 거절했다");
  assert.equal(localizeExchangeCode("아무 코드도 없는 문장"), "아무 코드도 없는 문장");
});

test("이름 표에 없는 코드는 ★그대로 둔다★(지어내지 않는다)", () => {
  assert.equal(futuresExchangeName("kucoin"), "kucoin");
  assert.equal(futuresExchangeName("tapbit"), "탭비트");
  assert.equal(futuresExchangeName("TAPBIT"), "탭비트");
  assert.equal(futuresExchangeName(""), "");
});

// ── ⑹ 백엔드와 같은 목록인가 ─────────────────────────────────────────────────

test("「공개 시세가 없는 거래소」 가 백엔드 `_PUBLIC_ID_MAP` 의 `None` 과 같다", () => {
  const map = PY.slice(PY.indexOf("_PUBLIC_ID_MAP = {"));
  const body = map.slice(0, map.indexOf("}"));
  const nones = [...body.matchAll(/"([a-z_]+)":\s*None/g)].map(m => m[1]).sort();
  assert.deepEqual(nones, [...FUTURES_NO_PUBLIC_QUOTE].sort(),
    "백엔드가 선물 공개 시세를 만들 수 있게/없게 바뀌었다 — 화면 쪽 목록을 같이 고쳐라");
  assert.equal(futuresQuoteUnsupported("tapbit"), true);
  assert.equal(futuresQuoteUnsupported("bybit"), false);
});

test("백엔드가 ⟪정말로⟫ 그 코드에서 곧바로 물러난다(이 결함의 뿌리)", () => {
  assert.match(PY, /"tapbit":\s*None/);
  assert.match(PY, /공개 시세 클라이언트를 만들 수 없습니다/);
});

test("탭 표의 `id` 는 백엔드 라우트가 받는 `exchange` 값이다", () => {
  for (const ex of FUTURES_EXCHANGES) {
    assert.equal(ex.id, ex.id.toLowerCase());
    assert.ok(ex.name.length > 0);
    assert.ok(ex.label.length > 0);
  }
  assert.equal(FUTURES_EXCHANGES[0].id, "tapbit", "기본 탭이 탭비트다(화면 초기값과 같다)");
  assert.match(SCREEN, /useState\("tapbit"\)/);
});

// ── ⑺ 배선 — 화면이 이 한 벌을 실제로 쓴다 ───────────────────────────────────

test("화면이 거래소 표 사본을 두지 않는다", () => {
  assert.ok(!/const EXCHANGES\s*=/.test(SCREEN), "표는 lib 한 벌이다");
  assert.match(SCREEN, /FUTURES_EXCHANGES\.map\(ex =>/);
});

test("거래소를 바꾸는 순간 ★앞 거래소 값을 비운다★", () => {
  const click = SCREEN.slice(SCREEN.indexOf("FUTURES_EXCHANGES.map(ex =>"));
  const handler = click.slice(0, click.indexOf("setSelectedExchange(ex.id);"));
  // 포지션·잔고는 ⟪답⟫ 을 담는 칸이 됐다(`lib/futuresAccount.ts`) — 비우는 약속은 그대로다.
  for (const must of ["setSymbols([])", "setSelectedSymbol(DEFAULT_FUTURES_TICKER)", "setPositionsAns(null)", "setBalanceAns(null)"]) {
    assert.ok(handler.includes(must), `탭을 바꿀 때 ${must} 를 해야 한다`);
  }
  assert.ok(handler.includes('setTickerState("loading")'));
});

test("못 받은 회에 목록·현재가를 ⟪남기지 않는다⟫ — 옛 `if (!t) return s` 가 없다", () => {
  assert.ok(!SCREEN.includes("if (!t) return s;"), "못 온 종목을 남기면 그 값은 앞 거래소 것이다");
  assert.ok(!SCREEN.includes("if (!t) return prev;"));
  assert.match(SCREEN, /parseFuturesTickers\(/);
  assert.match(SCREEN, /setTickerNote\(futuresQuoteNote\(selectedExchange, parsed\.reason\)\)/);
  assert.match(SCREEN, /setSymbols\(\[\]\);/);
});

test("목록이 비면 사유를 그린다 — `map` 하나만 두지 않는다", () => {
  assert.match(SCREEN, /futuresListView\(tickerState, symbols, tickerNote\)/);
  assert.match(SCREEN, /listView\.kind === "empty" && \(/);
  assert.match(SCREEN, /\{listView\.reason\}/);
  assert.match(SCREEN, /listView\.kind === "rows" && listView\.rows\.map\(sym =>/);
  assert.ok(!SCREEN.includes("filteredSymbols.map("), "옛 무조건 map 이 남아 있다");
});

test("머리줄·정보바가 0 을 현재가로 적지 않는다", () => {
  assert.match(SCREEN, /const headQuote = futuresQuoteView\(selectedSymbol\)/);
  assert.match(SCREEN, /\{headQuote\.priceText\}/);
  assert.match(SCREEN, /\{headQuote\.changeText\}/);
  assert.match(SCREEN, /펀딩비 \{headQuote\.fundingText\}/);
  // ★정보바의 그 칸은 `futuresMarkView` 로 옮겼다★ 종전에는 ⟪최종가⟫ 에 「마크가」 라는 이름을
  //  붙여 적었다(아래 ⑹ 묶음). 0 을 적지 않는 성질은 그 함수가 이어받는다.
  assert.match(SCREEN, /value: markInfo\.value/);
  assert.ok(
    !SCREEN.includes('selectedSymbol.last.toLocaleString("en-US"'),
    "머리줄이 아직 0 을 그대로 적는다",
  );
});

test("★지어낸 인덱스가★ 가 없다(§178)", () => {
  assert.ok(!SCREEN.includes("0.9998"), "어디서도 받은 적 없는 상수로 인덱스가를 만들던 자리다");
});

test("즐겨찾기만 보기도 사유를 적는다", () => {
  assert.match(SCREEN, /FAV_EMPTY_NOTE/);
});

// ── ⑼ 마크가 — ⟪최종가⟫ 에 그 이름을 붙이지 않는다 ─────────────────────────

test("운영이 실제로 돌려준 bybit 응답 — 마크가·인덱스가가 ★최종가와 다른 실값★ 이다", () => {
  // 2026-10-15 `GET /api/futures/tickers?exchange=bybit` 의 BNB 줄 그대로.
  const r = parseFuturesTickers({
    exchange: "bybit",
    source: "public",
    tickers: {
      "BNB/USDT:USDT": { last: 728.8, change: 0.001, fundingRate: 0.0001,
                         markPrice: 728.87, indexPrice: 729.4 },
    },
  });
  assert.equal(r.kind, "rows");
  assert.equal(r.rows[0].markPrice, 728.87);
  assert.equal(r.rows[0].indexPrice, 729.4);
  assert.notEqual(r.rows[0].markPrice, r.rows[0].last);
});

test("운영이 실제로 돌려준 binance·okx 응답 — 두 칸이 `null` 이다(최종가로 메우지 않는다)", () => {
  // 2026-10-15 두 거래소 모두 ccxt 통일 dict 에 키는 있고 값이 `null` 이었다.
  const r = parseFuturesTickers({
    exchange: "binance",
    source: "public",
    tickers: {
      "ETH/USDT:USDT": { last: 2430.41, change: 0.002, fundingRate: 0.0001,
                         markPrice: null, indexPrice: null },
    },
  });
  assert.equal(r.rows[0].markPrice, null);
  assert.equal(r.rows[0].indexPrice, null);
  assert.equal(r.rows[0].last, 2430.41, "최종가는 그대로 온다");
});

test("값이 아닌 마크가는 마크가가 아니다", () => {
  for (const bad of [0, -1, NaN, Infinity, null, undefined, "", "x", {}]) {
    const r = parseFuturesTickers({
      tickers: { "BTC/USDT:USDT": { last: 81766.7, markPrice: bad, indexPrice: bad } },
    });
    assert.equal(r.rows[0].markPrice, null, `markPrice=${String(bad)}`);
    assert.equal(r.rows[0].indexPrice, null, `indexPrice=${String(bad)}`);
  }
});

test("마크가를 받은 회에만 「마크가」 라고 적는다", () => {
  const v = futuresMarkView({ last: 728.8, markPrice: 728.87 });
  assert.equal(v.label, MARK_LABEL);
  assert.equal(v.marked, true);
  assert.equal(v.value, "728.87");
  assert.equal(v.note, "", "받은 회에는 설명이 붙지 않는다");
});

test("★마크가를 못 받은 회는 라벨이 「최종가」 다★ — 최종가에 「마크가」 를 붙이지 않는다", () => {
  const v = futuresMarkView({ last: 2430.41, markPrice: null });
  assert.equal(v.label, LAST_LABEL);
  assert.equal(v.marked, false);
  assert.equal(v.value, "2,430.41");
  assert.equal(v.note, MARK_MISSING_NOTE);
  assert.ok(!v.label.includes(MARK_LABEL), "그 이름을 쓰면 청산까지 남은 거리를 잘못 읽는다");
});

test("최종가마저 없는 회는 `—` 다 — 0 을 가격으로 적지 않는다", () => {
  const v = futuresMarkView({ last: 0, markPrice: null });
  assert.equal(v.value, UNKNOWN_TEXT);
  assert.equal(futuresMarkView(null).value, UNKNOWN_TEXT);
  assert.equal(futuresMarkView(undefined).value, UNKNOWN_TEXT);
});

test("가격 한 칸은 머리줄 현재가와 ★같은 잣대★ 다(자릿수를 잘라 버리지 않는다)", () => {
  assert.equal(futuresPriceText(81766.7), "81,766.7");
  assert.equal(futuresPriceText(1.3285), "1.3285", "소수 넷째 자리를 잘라 버리면 안 된다");
  // 종전 정보바가 쓰던 `futuresAmountText` 는 이 값을 「1.33」 으로 잘랐다.
  assert.equal(futuresAmountText(1.3285), "1.33");
  for (const bad of [0, -1, NaN, Infinity, null, undefined, "x"]) {
    assert.equal(futuresPriceText(bad), UNKNOWN_TEXT, String(bad));
  }
});

test("배선 — 정보바가 ⟪최종가에 「마크가」 를 붙이던 자리⟫ 를 떠났다", () => {
  assert.ok(
    !SCREEN.includes('{ label: "마크가", value: futuresAmountText(selectedSymbol.last)'),
    "최종가를 「마크가」 라고 적던 그 줄이 그대로 있다",
  );
  assert.match(SCREEN, /const markInfo = futuresMarkView\(selectedSymbol\);/);
  assert.match(SCREEN, /label: markInfo\.label, value: markInfo\.value/);
  // 인덱스가도 ★받은 회에만★ 적는다(종전에는 늘 `—` 였다).
  assert.match(SCREEN, /label: "인덱스가", value: futuresPriceText\(selectedSymbol\.indexPrice\)/);
  // 두 칸이 화면 상태를 지나 흐른다 — 여기서 끊기면 늘 `null` 이 된다.
  assert.match(SCREEN, /markPrice: r\.markPrice/);
  assert.match(SCREEN, /indexPrice: r\.indexPrice/);
});

test("실자금 주문 경로는 ⟪한 글자도⟫ 안 건드렸다", () => {
  // 주문 본문·버튼 잠금은 종전 그대로여야 한다(이 회차가 손댄 자리가 아니다).
  assert.match(SCREEN, /\/api\/futures\/order/);
  assert.match(SCREEN, /order_type: orderType/);
  assert.match(SCREEN, /price: orderType === "limit" \? parseFloat\(price\) : null/);
  /* ★2026-10-17 — 이 줄의 모양이 바뀌었다(`futuresLimitPriceField.contract.test.mjs`)★
     종전 `setPrice(selectedSymbol.last.toFixed(2))` 는 폴링(5초)마다 돌면서
     ⟪고객이 적은 지정가⟫ 까지 덮었다. 이제 ⟪주인⟫ 을 보고 따라간다 —
     ★숫자 꼴은 `FUTURES_PRICE_FORMAT`(= `toFixed(2)`)로 그대로다★.
     이 줄이 잠그는 것(= 화면이 지정가 칸을 채운다)은 바뀌지 않았다. */
  assert.match(SCREEN, /setPriceField\(f => tickLimitPrice\(f, selectedSymbol\.last, FUTURES_PRICE_FORMAT\)\)/);
  assert.match(SCREEN, /const FUTURES_PRICE_FORMAT = \(price: number\) => price\.toFixed\(2\)/);
});
