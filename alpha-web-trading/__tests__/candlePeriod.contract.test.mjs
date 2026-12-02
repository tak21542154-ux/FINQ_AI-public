/**
 * candlePeriod.contract.test.mjs — 캔들차트의 ⟪주봉·월봉⟫ 버튼이 ★실제로 그 구간을
 * 그린다★ 는 계약(§178).
 *
 * 실행: node --test "__tests__/candlePeriod.contract.test.mjs"
 *
 * ★종전 결함★ `CandleChart.tsx` 의 `range` 상태는 ⟪버튼 색칠⟫ 에만 쓰였다. 그릴
 * 자료는 늘 브릿지 `/history` 의 일봉이어서, 「월봉」 을 눌러 그 칸이 켜져도 화면의
 * 캔들은 일봉 그대로였다 ⇒ 화면이 ⟪월봉⟫ 이라 적고 일봉을 보여 줬다.
 *
 * ★무엇을 지키는가★
 *  ⑴ 일봉 — 받은 것을 그대로 그린다(기본 화면은 한 픽셀도 안 바뀐다).
 *  ⑵ 구간 — 주봉은 ISO 월요일, 월봉은 달로 묶고 OHLCV 가 정본 계산이다.
 *  ⑶ 잘린 구간 — ⟪가장 오래된 구간⟫ 은 창 밖에 앞쪽 일봉이 있어 버린다.
 *  ⑷ 더러운 행 — 읽을 수 없는 날짜·숫자는 건너뛴다(지어내지 않는다).
 *  ⑸ 사유 — 무엇으로 만든 값인지 적고, 그릴 것이 0개인 회를 셋으로 가른다.
 *  ⑹ 배선 — 화면이 그 한 벌을 부르고 종전 손박음이 0건이다.
 *  ⑺ 브릿지 — 일봉 TR 하나·60개 상한임을 센다(주봉 TR 이 생기면 빨강 → 다시 보라).
 *  ⑻ 실자금·컴플라이언스 — 이 조각에 주문 경로 0줄 · 금지표현 0건.
 */
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

import {
  aggregateCandles,
  candleBucketKey,
  candleEmptyView,
  candleLoadFailed,
  candleSourceNote,
  CANDLE_PERIODS,
} from "../src/lib/candlePeriod.ts";

const HERE = dirname(fileURLToPath(import.meta.url));
const read = (...p) => readFileSync(join(HERE, "..", ...p), "utf8");
const CHART = read("src", "components", "CandleChart.tsx");
const LIB = read("src", "lib", "candlePeriod.ts");
const BRIDGE = read("..", "broker_bridge", "bridge_server.py");

const c = (date, open, high, low, close, volume) => ({ date, open, high, low, close, volume });

// 2026-10-05(월) ~ 2026-10-16(금) — 두 주, 한 달
const TWO_WEEKS = [
  c("2026-10-05", 100, 110, 95, 105, 10),
  c("2026-10-06", 105, 120, 100, 118, 20),
  c("2026-10-09", 118, 125, 90, 92, 30),
  c("2026-10-12", 92, 99, 91, 98, 40),
  c("2026-10-13", 98, 130, 97, 129, 50),
  c("2026-10-16", 129, 131, 120, 121, 60),
];

// ── ⑴ 일봉은 그대로 ─────────────────────────────────────────────────────

test("일봉은 ★받은 것을 그대로★ 돌려준다 — 기본 화면이 한 픽셀도 안 바뀐다", () => {
  assert.deepEqual(aggregateCandles(TWO_WEEKS, "일봉"), TWO_WEEKS);
  assert.deepEqual(aggregateCandles([], "일봉"), []);
});

test("세그먼트 목록은 ⟪한 벌⟫ 이다", () => {
  assert.deepEqual([...CANDLE_PERIODS], ["일봉", "주봉", "월봉"]);
});

// ── ⑵⑶ 구간 묶기 ───────────────────────────────────────────────────────

test("주봉은 그 주의 ★월요일★ 로 묶는다(ISO · 연 경계 포함)", () => {
  assert.equal(candleBucketKey("2026-10-05", "주봉"), "2026-10-05"); // 월
  assert.equal(candleBucketKey("2026-10-09", "주봉"), "2026-10-05"); // 금
  assert.equal(candleBucketKey("2026-10-11", "주봉"), "2026-10-05"); // 일
  assert.equal(candleBucketKey("2026-10-12", "주봉"), "2026-10-12"); // 다음 월
  // 연 경계 — 2027-01-01 은 금요일이라 그 주 월요일이 전년 12월이다
  assert.equal(candleBucketKey("2027-01-01", "주봉"), "2026-12-28");
});

test("월봉은 달로 묶는다", () => {
  assert.equal(candleBucketKey("2026-10-01", "월봉"), "2026-10");
  assert.equal(candleBucketKey("2026-10-31", "월봉"), "2026-10");
  assert.equal(candleBucketKey("2026-11-02", "월봉"), "2026-11");
});

test("주봉 OHLCV 는 ★정본 계산★ 이다 — 시가=첫 시가 · 종가=마지막 종가 · 고저=최대·최소 · 거래량=합", () => {
  const w = aggregateCandles(TWO_WEEKS, "주봉");
  // ★첫 주(10-05)는 버린다★ 창 시작이 구간 중간일 수 있어 그 주의 시·고·저가를 모른다.
  assert.equal(w.length, 1);
  assert.deepEqual(w[0], {
    date: "2026-10-12",
    open: 92,
    close: 121,
    high: 131,
    low: 91,
    volume: 150,
  });
});

test("가장 오래된 구간은 ★버린다★ — 창 밖의 앞쪽 일봉 때문에 그 구간의 값이 아니다", () => {
  const three = [
    ...TWO_WEEKS,
    c("2026-10-19", 121, 140, 121, 139, 70),
    c("2026-10-20", 139, 141, 130, 131, 80),
  ];
  const w = aggregateCandles(three, "주봉");
  assert.deepEqual(w.map((x) => x.date), ["2026-10-12", "2026-10-19"]);
  assert.equal(w[1].high, 141);
  assert.equal(w[1].low, 121);
  assert.equal(w[1].volume, 150);
});

test("완결된 구간이 0개면 ★빈 배열★ 이다 — 반쪼가리 구간을 그리지 않는다", () => {
  assert.deepEqual(aggregateCandles(TWO_WEEKS, "월봉"), []); // 10월 한 달뿐
  assert.deepEqual(aggregateCandles(TWO_WEEKS.slice(0, 2), "주봉"), []); // 한 주뿐
  assert.deepEqual(aggregateCandles([], "주봉"), []);
});

test("두 달이면 ⟪뒤 달⟫ 하나가 남는다", () => {
  const m = aggregateCandles([...TWO_WEEKS, c("2026-11-02", 121, 150, 118, 149, 90)], "월봉");
  assert.equal(m.length, 1);
  assert.deepEqual(m[0], { date: "2026-11-02", open: 121, close: 149, high: 150, low: 118, volume: 90 });
});

// ── ⑷ 더러운 행 ────────────────────────────────────────────────────────

test("읽을 수 없는 날짜·숫자는 ★건너뛴다★(지어내지 않는다)", () => {
  assert.equal(candleBucketKey("2026-13-01", "월봉"), null);
  assert.equal(candleBucketKey("2026-02-30", "주봉"), null);
  assert.equal(candleBucketKey("20261005", "주봉"), null);
  assert.equal(candleBucketKey("", "주봉"), null);
  const dirty = [
    c("2026-10-05", 100, 110, 95, 105, 10),
    c("not-a-date", 1, 1, 1, 1, 1),
    c("2026-10-12", 92, 99, 91, 98, 40),
    { date: "2026-10-13", open: NaN, high: 1, low: 1, close: 1, volume: 1 },
    c("2026-10-14", 98, 130, 97, 129, 50),
  ];
  const w = aggregateCandles(dirty, "주봉");
  assert.equal(w.length, 1);
  assert.deepEqual(w[0], { date: "2026-10-12", open: 92, close: 129, high: 130, low: 91, volume: 90 });
});

test("거래량이 숫자가 아닌 행은 ★0으로 더한다★ — 합계가 NaN 이 되어 거래량 축이 통째로 사라지지 않는다", () => {
  const rows = [
    c("2026-10-05", 100, 110, 95, 105, 10),
    c("2026-10-12", 92, 99, 91, 98, undefined),
    c("2026-10-13", 98, 130, 97, 129, 50),
  ];
  assert.equal(aggregateCandles(rows, "주봉")[0].volume, 50);
});

// ── ⑸ 사유 ─────────────────────────────────────────────────────────────

test("무엇으로 만든 값인지 ★적는다★ — 일봉이면 적을 것이 없다", () => {
  assert.equal(candleSourceNote(60, 60, "일봉"), null);
  assert.equal(candleSourceNote(60, 11, "주봉"), "일봉 60개 합산 · 주봉 11개");
  assert.equal(candleSourceNote(60, 2, "월봉"), "일봉 60개 합산 · 월봉 2개");
  // 그릴 것이 0개면 빈 상태가 사유를 말한다 — 머리글에 두 번 적지 않는다.
  assert.equal(candleSourceNote(6, 0, "월봉"), null);
  assert.equal(candleSourceNote(0, 0, "주봉"), null);
});

test("그릴 것이 0개인 회를 ★셋으로 가른다★", () => {
  const noCode = candleEmptyView(false, 0, "일봉");
  assert.equal(noCode.title, "종목을 선택하세요");

  const loading = candleEmptyView(true, 0, "주봉");
  assert.equal(loading.title, "차트 데이터를 불러오는 중");

  // ★여기가 종전에 거짓이던 자리★ 자료는 다 와 있는데 「불러오는 중」 이라 적었다.
  const short = candleEmptyView(true, 6, "월봉");
  assert.equal(short.title, "월봉을 만들 자료가 모자랍니다");
  assert.match(short.hint, /일봉이 6개/);
  assert.match(short.hint, /일봉으로 보세요/);
  assert.notEqual(short.title, loading.title);

  // 일봉인데 0개면 그것은 ⟪아직 못 받은 것⟫ 이다(합산이 아니다).
  assert.equal(candleEmptyView(true, 0, "일봉").title, "차트 데이터를 불러오는 중");
});

// ── ⑸ⁿ 사유 — ★못 물어본 회와 물어봤더니 0개인 회★ ─────────────────────

test("실패한 회를 ⟪기다리는 중⟫ 과 가른다", () => {
  assert.equal(candleLoadFailed({ kind: "loading" }), false);
  assert.equal(candleLoadFailed({ kind: "ready" }), false);
  for (const load of [
    { kind: "bridge-down" },
    { kind: "not-connected" },
    { kind: "http", status: 502 },
    { kind: "no-data" },
  ]) {
    assert.equal(candleLoadFailed(load), true, `⟪${load.kind}⟫ 를 실패로 안 센다`);
  }
});

test("★브릿지가 안 떠 있는 회★ 는 「불러오는 중」 이 아니다", () => {
  const down = candleEmptyView(true, 0, "일봉", { kind: "bridge-down" });
  assert.notEqual(down.title, "차트 데이터를 불러오는 중");
  assert.match(down.title, /브릿지에 연결할 수 없습니다/);
  // ★고칠 방법을 적는다★ — 사유만 적고 할 일을 안 적으면 고객이 할 수 있는 것이 0개다.
  assert.match(down.hint, /브릿지 프로그램이 실행 중인지/);
  // 장 시간 안내는 이 회의 사유가 아니다.
  assert.equal(down.hint.includes("장 시간"), false);
});

test("★브릿지는 떴고 키움 로그인만 안 된 회★ 를 따로 적는다", () => {
  const nc = candleEmptyView(true, 0, "일봉", { kind: "not-connected" });
  assert.match(nc.title, /키움에 로그인되지 않았습니다/);
  assert.match(nc.hint, /브릿지는 실행 중/);
  // ⟪브릿지가 죽은 회⟫ 와 ★다른 문장★ 이어야 한다 — 둘을 같이 적으면 고객이 엉뚱한
  //   것을 고치러 간다(2026-10-16 PC 에서 같은 병을 닫았다).
  const down = candleEmptyView(true, 0, "일봉", { kind: "bridge-down" });
  assert.notEqual(nc.title, down.title);
  assert.notEqual(nc.hint, down.hint);
});

test("브릿지가 HTTP 오류로 답한 회는 ★그 수를 적는다★", () => {
  const h = candleEmptyView(true, 0, "일봉", { kind: "http", status: 503 });
  assert.match(h.hint, /HTTP 503/);
  assert.notEqual(h.title, "차트 데이터를 불러오는 중");
});

test("물어봤더니 0개인 회 — ★서버가 말한 사유를 그대로★ 적고, 안 말하면 지어내지 않는다", () => {
  const said = candleEmptyView(true, 0, "일봉", { kind: "no-data", note: "invalid code" });
  assert.equal(said.hint, "invalid code");

  const silent = candleEmptyView(true, 0, "일봉", { kind: "no-data" });
  assert.match(silent.title, /일봉이 0개로 왔습니다/);
  assert.match(silent.hint, /조회가 비어 돌아왔습니다/);

  // 빈 글자·공백만 온 회도 ⟪말 안 한 것⟫ 이다.
  assert.equal(candleEmptyView(true, 0, "일봉", { kind: "no-data", note: "   " }).hint, silent.hint);
});

test("★일봉이 이미 있는 회는 조회 상태를 보지 않는다★ — 그 회의 사유는 ⓒ 다", () => {
  // 월봉을 만들 자료가 모자란 회에, 뒤늦은 폴링 한 번이 실패했다고 해서
  // ⟪브릿지가 죽었다⟫ 고 적으면 거짓이다 — 자료는 와 있다.
  const v = candleEmptyView(true, 6, "월봉", { kind: "bridge-down" });
  assert.equal(v.title, "월봉을 만들 자료가 모자랍니다");
});

test("종목을 안 고른 회는 ⟪조회 상태와 무관⟫ 하다", () => {
  for (const load of [{ kind: "bridge-down" }, { kind: "not-connected" }, { kind: "ready" }]) {
    assert.equal(candleEmptyView(false, 0, "일봉", load).title, "종목을 선택하세요");
  }
});

test("넷째 인자를 안 주면 ★종전과 한 글자도 다르지 않다★", () => {
  for (const [hasCode, n, period] of [[false, 0, "일봉"], [true, 0, "주봉"], [true, 6, "월봉"], [true, 0, "일봉"]]) {
    assert.deepEqual(
      candleEmptyView(hasCode, n, period),
      candleEmptyView(hasCode, n, period, { kind: "loading" }),
    );
  }
});

test("화면이 ⟪사유⟫ 를 조회 결과에서 짓는다 — 손박음 0건", () => {
  // 브릿지의 ⟪200 + ok:false⟫ 를 센다 — `r.ok` 만 보면 성공으로 읽힌다.
  assert.match(CHART, /not connected/);
  assert.match(CHART, /kind: "bridge-down"/);
  assert.match(CHART, /kind: "http", status: r\.status/);
  // 빈 상태 문장은 ★이 파일에 0글자★ 다(한 벌이 짓는다).
  for (const t of ["브릿지에 연결할 수 없습니다", "키움에 로그인되지 않았습니다", "일봉이 0개로 왔습니다"]) {
    assert.equal(CHART.includes(`"${t}"`), false, `화면이 ⟪${t}⟫ 를 제가 적는다`);
  }
  // 낡은 봉을 말없이 그리지 않는다.
  assert.match(CHART, /candleLoadFailed\(load\)/);
});

test("브릿지 소스가 ★키움 미연결을 200 + ok:false★ 로 답한다(바뀌면 빨강)", () => {
  assert.match(BRIDGE, /elif p == "\/history":/);
  assert.match(BRIDGE, /if not connected: return self\._j\(\{"ok": False, "error": "not connected"\}\)/);
});

// ── ⑹ 배선 ─────────────────────────────────────────────────────────────

test("화면이 그 한 벌을 부른다", () => {
  assert.match(CHART, /aggregateCandles\(candles, range\)/);
  assert.match(CHART, /candleSourceNote\(candles\.length, data\.length, range\)/);
  assert.match(CHART, /candleEmptyView\(Boolean\(code\), candles\.length, range, load\)/);
  assert.match(CHART, /CANDLE_PERIODS\.map/);
});

test("종전 손박음이 파일 전체에서 ★0건★ 이다", () => {
  // ⑴ 구간을 무시하고 일봉을 그대로 그리던 줄
  assert.equal(/candles\.length > 0 \? candles : \[\]/.test(CHART), false);
  // ⑵ 세그먼트 목록을 제가 또 적던 줄
  assert.equal(/\["일봉", "주봉", "월봉"\] as const/.test(CHART), false);
  // ⑶ 빈 상태 문장 손박음 — 사유는 한 벌이 짓는다
  assert.equal(CHART.includes('"차트 데이터를 불러오는 중"'), false);
  assert.equal(CHART.includes("장 시간(09:00~15:30)에 실시간 캔들이 쌓입니다."), false);
});

test("새 조회가 ★0회★ 다 — 두드리는 주소는 종전과 같은 셋뿐이다", () => {
  const hits = CHART.match(/\$\{BRIDGE\}\/[a-z]+/g) ?? [];
  assert.deepEqual([...new Set(hits)].sort(), ["${BRIDGE}/history", "${BRIDGE}/quote", "${BRIDGE}/switch"]);
});

// ── ⑺ 브릿지 ───────────────────────────────────────────────────────────

test("브릿지는 ★일봉 TR 하나★ 이고 ★60개 상한★ 이다 — 그래서 주봉·월봉은 합산이다", () => {
  assert.equal(BRIDGE.includes("opt10081"), true); // 일봉
  assert.equal(BRIDGE.includes("opt10082"), false); // 주봉 TR — 생기면 빨강(그때 받아 쓰라)
  assert.equal(BRIDGE.includes("opt10083"), false); // 월봉 TR
  assert.match(BRIDGE, /min\(cnt, 60\)/);
});

// ── ⑻ 실자금 · 컴플라이언스 ────────────────────────────────────────────

test("이 조각에 ★주문 경로가 0줄★ 이다", () => {
  for (const word of ["/order", "_LIVE_ORDER_ENABLED", "send_order", "sendOrder"]) {
    assert.equal(LIB.includes(word), false, `합산 한 벌에 ⟪${word}⟫ 가 있다`);
  }
});

test("이 자리 글자에 금지표현이 0건이다", () => {
  const texts = [
    candleSourceNote(60, 11, "주봉"),
    candleEmptyView(true, 6, "월봉").title,
    candleEmptyView(true, 6, "월봉").hint,
    candleEmptyView(true, 0, "주봉").hint,
    candleEmptyView(false, 0, "일봉").title,
    candleEmptyView(true, 0, "일봉", { kind: "bridge-down" }).title,
    candleEmptyView(true, 0, "일봉", { kind: "bridge-down" }).hint,
    candleEmptyView(true, 0, "일봉", { kind: "not-connected" }).title,
    candleEmptyView(true, 0, "일봉", { kind: "not-connected" }).hint,
    candleEmptyView(true, 0, "일봉", { kind: "http", status: 503 }).hint,
    candleEmptyView(true, 0, "일봉", { kind: "no-data" }).title,
    candleEmptyView(true, 0, "일봉", { kind: "no-data" }).hint,
  ].join(" ");
  for (const banned of ["자동매매", "수익보장", "원금보장", "투자자문", "일임"]) {
    assert.equal(texts.includes(banned), false, `금지표현 ⟪${banned}⟫`);
  }
});
