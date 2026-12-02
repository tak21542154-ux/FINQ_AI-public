/**
 * cryptoCandles.contract.test.mjs — 코인 매매화면 캔들 차트가 ⟪서버가 실제로 주는 모양⟫ 을
 * 읽고, 봉이 없으면 ★사유를 적는다★ 는 계약.
 *
 * 실행: node --test "__tests__/cryptoCandles.contract.test.mjs"
 *
 * ★이 테스트가 지키는 것★
 *  ⑴ 모양 — 껍데기 없는 배열(이 라우트의 실제 모양)과 `{candles:[]}`(옛 가정) 둘 다 읽는다.
 *  ⑵ 값이 아닌 것은 봉이 아니다 — 숫자 아님·0 이하는 버린다(0 을 가격으로 그리면 축이 무너진다).
 *  ⑶ 봉이 없으면 ⟪받는 중⟫·⟪못 받았다⟫·⟪받은 게 없다⟫ 를 ★갈라서★ 말한다.
 *  ⑷ 이름표는 요청한 주기에서 나온다 — 모르는 주기는 지어내지 않는다.
 *  ⑸ 배선 — 화면이 `data.candles` 를 더는 읽지 않고, `interval`·`exchange` 를 실어 보낸다.
 *  ⑹ 백엔드가 ★정말로★ 배열을 준다(`response_model=List[CandleItem]`).
 */
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

import {
  candleChartView,
  candleIntervalLabel,
  parseCandleList,
  CANDLE_FAIL_NOTE,
  CRYPTO_CANDLE_COUNT,
  CRYPTO_CANDLE_INTERVAL,
} from "../src/lib/cryptoCandles.ts";

const HERE = dirname(fileURLToPath(import.meta.url));
const read = (...p) => readFileSync(join(HERE, "..", ...p), "utf8");

const BAR = { timestamp: "2026-10-15T09:00:00", open: 100, high: 110, low: 95, close: 105, volume: 1.5 };

// ── ⑴ 모양 ────────────────────────────────────────────────────────────────────

test("껍데기 없는 배열 — 이 라우트가 실제로 주는 모양을 읽는다", () => {
  const bars = parseCandleList([BAR, { ...BAR, close: 108 }]);
  assert.equal(bars.length, 2);
  assert.deepEqual(bars[0], { open: 100, high: 110, low: 95, close: 105 });
});

test("{candles:[…]} — 옛 코드가 가정했던 모양도 읽는다", () => {
  const bars = parseCandleList({ candles: [BAR] });
  assert.equal(bars.length, 1);
  assert.equal(bars[0].close, 105);
});

test("읽을 수 없는 응답은 빈 목록이다 — 지어내지 않는다", () => {
  for (const raw of [null, undefined, 0, "", "[]", { ok: true }, { candles: "x" }]) {
    assert.deepEqual(parseCandleList(raw), [], `raw=${JSON.stringify(raw)}`);
  }
});

// ── ⑵ 값이 아닌 것은 봉이 아니다 ──────────────────────────────────────────────

test("숫자가 아닌 가격은 버린다", () => {
  assert.deepEqual(parseCandleList([{ ...BAR, close: "105" }]), []);
  assert.deepEqual(parseCandleList([{ ...BAR, open: null }]), []);
});

test("0·음수·NaN·Infinity 는 가격이 아니다", () => {
  for (const bad of [0, -1, NaN, Infinity, -Infinity]) {
    assert.deepEqual(parseCandleList([{ ...BAR, low: bad }]), [], `low=${bad}`);
  }
});

test("성한 봉만 남기고 나머지는 버린다 — 한 봉이 상해도 차트를 포기하지 않는다", () => {
  const bars = parseCandleList([BAR, { ...BAR, high: 0 }, { ...BAR, close: 99 }]);
  assert.equal(bars.length, 2);
  assert.deepEqual(bars.map(b => b.close), [105, 99]);
});

test("봉이 아닌 원소(문자열·null)는 버린다", () => {
  assert.deepEqual(parseCandleList(["x", null, 7]), []);
});

// ── ⑶ 봉이 없으면 사유를 갈라서 말한다 ────────────────────────────────────────

test("받는 중 — 「불러오는 중」 이라고 말한다", () => {
  const v = candleChartView("loading", []);
  assert.equal(v.kind, "empty");
  assert.match(v.reason, /불러오는 중/);
});

test("실패 — 사유를 주면 그 사유를, 없으면 기본 문장을 적는다", () => {
  assert.equal(candleChartView("failed", [], "  서버가 응답하지 않습니다.  ").reason, "서버가 응답하지 않습니다.");
  assert.equal(candleChartView("failed", [], "   ").reason, CANDLE_FAIL_NOTE);
  assert.equal(candleChartView("failed", []).reason, CANDLE_FAIL_NOTE);
});

test("받았는데 봉이 0개 — 「받은 캔들이 없다」 로 실패와 갈린다", () => {
  const v = candleChartView("ready", []);
  assert.equal(v.kind, "empty");
  assert.match(v.reason, /받은 캔들이 없습니다/);
  assert.notEqual(v.reason, CANDLE_FAIL_NOTE);
});

test("세 사유가 서로 다른 문장이다 — 고객이 구별할 수 있어야 한다", () => {
  const reasons = new Set([
    candleChartView("loading", []).reason,
    candleChartView("failed", []).reason,
    candleChartView("ready", []).reason,
  ]);
  assert.equal(reasons.size, 3);
});

test("봉이 있으면 그 봉을 그린다 — 원본을 바꾸지 않는다", () => {
  const bars = parseCandleList([BAR, { ...BAR, close: 99 }]);
  const v = candleChartView("ready", bars);
  assert.equal(v.kind, "bars");
  assert.deepEqual(v.bars, bars);
  v.bars.push({ open: 1, high: 1, low: 1, close: 1 });
  assert.equal(bars.length, 2); // 복사본이다
});

test("봉이 1개여도 그린다 — 받은 것을 숨기지 않는다", () => {
  assert.equal(candleChartView("ready", parseCandleList([BAR])).kind, "bars");
});

// ── ⑷ 이름표 ──────────────────────────────────────────────────────────────────

test("요청하는 주기의 이름표가 선다", () => {
  assert.equal(CRYPTO_CANDLE_INTERVAL, "1m");
  assert.equal(candleIntervalLabel(CRYPTO_CANDLE_INTERVAL), "1분봉");
  assert.equal(candleIntervalLabel("1d"), "일봉");
});

test("모르는 주기는 지어내지 않고 코드를 그대로 적는다", () => {
  assert.equal(candleIntervalLabel("7m"), "7m");
});

test("요청 봉 수가 서버 상한(200) 안이다", () => {
  assert.ok(CRYPTO_CANDLE_COUNT >= 2 && CRYPTO_CANDLE_COUNT <= 200);
});

// ── ⑸ 배선 ────────────────────────────────────────────────────────────────────

const SCREEN = read("src", "components", "CryptoTrading.tsx");

test("화면이 `data.candles` 를 더는 읽지 않는다 — 그 칸은 이 라우트에 없다", () => {
  assert.equal(/Array\.isArray\(data\.candles\)/.test(SCREEN), false);
  assert.equal(/setCandles\(data\.candles\)/.test(SCREEN), false);
});

test("캔들 요청에 `interval`·`count`·`exchange` 가 실린다", () => {
  assert.match(SCREEN, /interval=\$\{CRYPTO_CANDLE_INTERVAL\}/);
  assert.match(SCREEN, /count=\$\{CRYPTO_CANDLE_COUNT\}/);
  assert.match(SCREEN, /exchange=\$\{exKey\}/);
  assert.match(SCREEN, /api\/crypto\/candles\/\$\{symbol\}\?\$\{qs\}/);
});

test("응답은 `parseCandleList` 가 읽고, 실패는 `failed` 로 갈린다", () => {
  assert.match(SCREEN, /setCandles\(parseCandleList\(data\)\)/);
  assert.match(SCREEN, /setCandleState\("failed"\)/);
  assert.match(SCREEN, /setCandleState\("ready"\)/);
});

test("이름표가 ⟪요청한 주기⟫ 에서 나온다 — 박아 둔 「1분봉」 글자가 없다", () => {
  assert.match(SCREEN, /candleIntervalLabel\(CRYPTO_CANDLE_INTERVAL\)/);
  const hardcoded = SCREEN.split("\n").filter(
    l => l.includes(">1분봉<") || /"1분봉"/.test(l),
  );
  assert.deepEqual(hardcoded, []);
});

test("거래소 코드를 두 벌로 갖지 않는다 — 시세와 캔들이 같은 함수를 쓴다", () => {
  // ★거래소를 읽는 모든 자리가 이 함수를 거친다★ 직전엔 둘(시세·캨들)이었고,
  // `fd4ae55`(호가·소켓 게이트) 뒤로 넷이다. 자리 수를 못박지 않고
  // ⟪사본이 없다⟫ 만 잠긴다 — 아래 삼항 사본 검사가 그것이다.
  assert.ok(SCREEN.match(/exchangeKey\(exchange\)/g).length >= 2);
  // 종전의 인라인 삼항 사본이 사라졌다
  assert.equal(/=== "빗썸" \? "bithumb"/.test(SCREEN.replace(/function exchangeKey[\s\S]*?\n}/, "")), false);
});

test("거래소를 바꾸면 캔들을 다시 받는다 — 앞 거래소의 봉이 남지 않는다", () => {
  const eff = SCREEN.slice(SCREEN.indexOf("캔들(OHLCV)"));
  assert.match(eff, /\}, \[exchange, selected\.symbol\]\);/);
});

// ── ⑹ 백엔드가 정말 배열을 준다 ───────────────────────────────────────────────

test("백엔드 라우트의 response_model 이 List 다(껍데기가 없다)", () => {
  const py = read("..", "alpha-backend", "app", "api", "routes", "crypto.py");
  assert.match(py, /@router\.get\("\/candles\/\{market\}", response_model=List\[CandleItem\]/);
  // 그 라우트 본문에 `{"candles": …}` 로 감싸는 자리가 없다
  assert.equal(/return \{"candles"/.test(py), false);
});
