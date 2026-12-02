/**
 * observedSpark.contract.test.mjs — 코인·선물 목록의 미니 추이선이 ⟪관측한 가격⟫ 으로만
 * 서고, ⟪난수⟫ 로는 서지 않는다는 계약.
 *
 * 실행: node --test "__tests__/observedSpark.contract.test.mjs"
 *
 * ★이 테스트가 지키는 것★
 *  ⑴ 관측이 2점 미만인 동안은 선을 ★안 그린다★ — 그림으로 메우지 않는다.
 *  ⑵ 쌓이는 값은 폴링이 가져온 ★그 가격 그대로★ 다.
 *  ⑶ 거래소를 바꾸면 다른 시장의 가격을 ★한 선에 섞지 않는다★.
 *  ⑷ 숫자가 아닌 값·0 이하는 관측이 아니다(0 을 추이로 그리지 않는다).
 *  ⑸ 배선 — 두 화면에서 `makeSpark`·`Math.random` 이 사라지고, 선물은 ★매 회 갱신★ 한다.
 */
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

import {
  appendObserved,
  EMPTY_SPARKS,
  observedSpark,
  SPARK_MAX_POINTS,
} from "../src/lib/observedSpark.ts";

const HERE = dirname(fileURLToPath(import.meta.url));
const read = (...p) => readFileSync(join(HERE, "..", ...p), "utf8");

// ── ⑴⑵ 관측만 쌓고, 2점 미만이면 선이 없다 ────────────────────────────────────

test("첫 폴링 한 회 — 아직 선을 그리지 않는다", () => {
  const s = appendObserved(EMPTY_SPARKS, "upbit", [{ symbol: "BTC", price: 100 }]);
  assert.deepEqual(s.series.BTC, [100]);
  assert.equal(observedSpark(s, "BTC"), undefined);
});

test("두 번째 폴링부터 그 가격 그대로 선이 된다", () => {
  let s = appendObserved(EMPTY_SPARKS, "upbit", [{ symbol: "BTC", price: 100 }]);
  s = appendObserved(s, "upbit", [{ symbol: "BTC", price: 101.5 }]);
  assert.deepEqual(observedSpark(s, "BTC"), [100, 101.5]);
});

test("안 본 심볼은 선이 없다", () => {
  const s = appendObserved(EMPTY_SPARKS, "upbit", [{ symbol: "BTC", price: 100 }]);
  assert.equal(observedSpark(s, "ETH"), undefined);
});

test("가격이 안 움직인 회도 관측이다 — 평평한 선은 참이다", () => {
  let s = appendObserved(EMPTY_SPARKS, "upbit", [{ symbol: "BTC", price: 100 }]);
  s = appendObserved(s, "upbit", [{ symbol: "BTC", price: 100 }]);
  assert.deepEqual(observedSpark(s, "BTC"), [100, 100]);
});

test("이번 회에 안 온 심볼의 관측은 지우지 않는다", () => {
  let s = appendObserved(EMPTY_SPARKS, "upbit", [{ symbol: "BTC", price: 1 }, { symbol: "ETH", price: 2 }]);
  s = appendObserved(s, "upbit", [{ symbol: "BTC", price: 3 }, { symbol: "ETH", price: 4 }]);
  s = appendObserved(s, "upbit", [{ symbol: "BTC", price: 5 }]);
  assert.deepEqual(s.series.BTC, [1, 3, 5]);
  assert.deepEqual(s.series.ETH, [2, 4]);
});

test("최근 SPARK_MAX_POINTS 개만 남는다 (오래된 것이 앞에서 빠진다)", () => {
  let s = EMPTY_SPARKS;
  for (let i = 1; i <= SPARK_MAX_POINTS + 5; i++) {
    s = appendObserved(s, "upbit", [{ symbol: "BTC", price: i }]);
  }
  const line = observedSpark(s, "BTC");
  assert.equal(line.length, SPARK_MAX_POINTS);
  assert.equal(line[line.length - 1], SPARK_MAX_POINTS + 5);
  assert.equal(line[0], 6);
});

// ── ⑶ 다른 시장을 섞지 않는다 ─────────────────────────────────────────────────

test("거래소를 바꾸면 관측을 비운다 — 두 시장 가격이 한 선에 섞이지 않는다", () => {
  let s = appendObserved(EMPTY_SPARKS, "upbit", [{ symbol: "BTC", price: 100 }]);
  s = appendObserved(s, "upbit", [{ symbol: "BTC", price: 101 }]);
  s = appendObserved(s, "bithumb", [{ symbol: "BTC", price: 99 }]);
  assert.equal(s.scope, "bithumb");
  assert.deepEqual(s.series.BTC, [99]);
  assert.equal(observedSpark(s, "BTC"), undefined);
});

// ── ⑷ 관측이 아닌 값은 버린다 ─────────────────────────────────────────────────

test("숫자가 아니거나 0 이하면 관측이 아니다", () => {
  let s = EMPTY_SPARKS;
  for (const bad of [0, -1, NaN, Infinity, null, undefined, "100"]) {
    s = appendObserved(s, "upbit", [{ symbol: "BTC", price: bad }]);
  }
  assert.equal(s.series.BTC, undefined);
  assert.equal(observedSpark(s, "BTC"), undefined);
});

test("이름이 없는 줄은 건너뛴다", () => {
  const s = appendObserved(EMPTY_SPARKS, "upbit", [{ symbol: "", price: 100 }]);
  assert.deepEqual(s.series, {});
});

test("바뀐 게 없으면 ★같은 객체★ 를 돌려준다 (헛렌더를 만들지 않는다)", () => {
  const first = appendObserved(EMPTY_SPARKS, "upbit", [{ symbol: "BTC", price: 100 }]);
  const again = appendObserved(first, "upbit", [{ symbol: "BTC", price: NaN }]);
  assert.equal(again, first);
});

// ── ⑸ 배선 ────────────────────────────────────────────────────────────────────

const CRYPTO = read("src", "components", "CryptoTrading.tsx");
const FUTURES = read("src", "components", "FuturesTrading.tsx");

test("두 화면에서 makeSpark 가 사라졌다", () => {
  for (const [name, src] of [["CryptoTrading", CRYPTO], ["FuturesTrading", FUTURES]]) {
    assert.equal(/function makeSpark/.test(src), false, name);
    assert.equal(src.includes("makeSpark("), false, name);
  }
});

test("두 화면의 추이선 경로에 Math.random 이 0곳이다", () => {
  for (const [name, src] of [["CryptoTrading", CRYPTO], ["FuturesTrading", FUTURES]]) {
    assert.equal(src.includes("Math.random"), false, name);
  }
});

test("코인 화면이 관측을 쌓고 그 관측만 넘긴다", () => {
  assert.match(CRYPTO, /appendObserved\(sparksRef\.current, exKey, data\)/);
  assert.match(CRYPTO, /sparkline: observedSpark\(nextSparks, d\.symbol\)/);
});

test("선물 화면은 첫 로드와 ★이후 갱신★ 둘 다 관측을 쓴다", () => {
  // ★2026-10-15 — 자리 수가 아니라 ⟪사본이 없다⟫ 를 잠근다★
  //  종전 이 시험은 배선을 ⟪두 벌⟫(첫 로드 `sym` · 갱신 `s.symbol`)로 못박고 있었다.
  //  그 두 벌이 바로 ⟪거래소를 바꿔도 앞 거래소 값이 남던⟫ 결함의 몸통이어서
  //  (`if (!t) return s`) 한 벌(`toFuturesTicker`)로 모았다 — 이제 첫 로드와 갱신이
  //  ★같은 함수★ 를 지나므로 한쪽만 갱신되는 일이 ⟪구조적으로⟫ 없다.
  assert.match(FUTURES, /appendObserved\(/);
  assert.match(FUTURES, /sparkline: observedSpark\(sparks, r\.symbol\)/);
  assert.equal((FUTURES.match(/observedSpark\(/g) || []).length, 1, "관측을 읽는 자리가 한 곳이다");
  assert.match(FUTURES, /setSymbols\(prev => \{[\s\S]*?toFuturesTicker\(/);
  assert.match(FUTURES, /setSelectedSymbol\(prev => \{[\s\S]*?toFuturesTicker\(/);
});

test("「7일 미니 추이」 라는 거짓 이름표가 사라졌다", () => {
  assert.equal(CRYPTO.includes("7일 미니 추이"), false);
  assert.equal(FUTURES.includes("7일 미니 추이"), false);
});

test("선을 그리는 쪽은 2점 미만을 그대로 거른다 (이중 가드)", () => {
  assert.match(CRYPTO, /if \(!data \|\| data\.length < 2\) return null;/);
  assert.match(FUTURES, /data\.length < 2/);
});
