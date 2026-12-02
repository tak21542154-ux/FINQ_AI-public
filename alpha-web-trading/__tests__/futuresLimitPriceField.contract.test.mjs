/**
 * futuresLimitPriceField.contract.test.mjs — 웹 ⟪선물⟫ 매매화면의 지정가 칸이
 * ★고객이 적은 값을 지킨다★ 는 계약.
 *
 * 실행: node --test "__tests__/futuresLimitPriceField.contract.test.mjs"
 *
 * ★종전 결함(2026-10-17 소스로 셌다 · 추측 0건)★
 *   `useEffect(() => { setPrice(selectedSymbol.last.toFixed(2)); }, [selectedSymbol])`
 *   이고 폴링이 5초마다 `selectedSymbol` 을 ★새 객체★ 로 세운다
 *   (`setSelectedSymbol(prev => toFuturesTicker(hit, ...))`) ⇒ 고객이 지정가를
 *   쳐 넣어도 ★5초 안에 시세로 되돌아갔다★. 긴 숫자는 다 치기 전에 덮였다.
 *   그 값은 ⟪보기⟫ 만이 아니다 — 같은 칸이 `entryPriceNum` 을 거쳐
 *   ★청산가 미리보기★(`futuresLiquidationView`)를 내고, 주문 본문의 `price` 다.
 *
 * ★이 테스트가 지키는 것★
 *  ⑴ 화면에 칸을 ⟪조건 없이 덮는 길⟫ 이 0개다.
 *  ⑵ 폴링은 함수형 갱신으로 ⟪지금의 주인⟫ 을 읽는다.
 *  ⑶ 종목을 바꾼 회에만 주인이 화면으로 돌아간다.
 *  ⑷ 숫자 꼴이 ★종전과 한 글자도 다르지 않다★(`toFixed(2)`).
 *  ⑸ ⟪현재가로⟫ 의 글자·판정은 한 벌이 낸다 — 화면에 사본 0건.
 *  ⑹ 코인 현물 화면과 ★같은 한 벌★ 을 쓴다(판정이 둘로 갈라지지 않는다).
 *  ⑺ 실자금 주문 경로는 0글자 손대지 않았다.
 */
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

import {
  autoLimitPrice,
  customerLimitPrice,
  limitPriceResetOffer,
  tickLimitPrice,
  EMPTY_LIMIT_PRICE,
  RESET_TO_LAST_LABEL,
} from "../src/lib/limitPriceField.ts";

const HERE = dirname(fileURLToPath(import.meta.url));
const read = (...p) => readFileSync(join(HERE, "..", ...p), "utf8");
const SCREEN = read("src", "components", "FuturesTrading.tsx");
const SPOT = read("src", "components", "CryptoTrading.tsx");

/** 주석은 호출이 아니다 — 세기 전에 걷어낸다. */
const code = SCREEN.replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "");

const FMT = (p) => p.toFixed(2);

// ── ⑴ 조건 없이 덮는 길 ──────────────────────────────────────────────────────

test("★화면에 칸을 조건 없이 덮는 `setPrice(...)` 호출이 0개다★", () => {
  const calls = code.match(/\bsetPrice\(/g) ?? [];
  assert.equal(calls.length, 0, `조건 없이 덮는 길이 ${calls.length}개 남았다`);
});

test("종전의 그 한 줄이 ★0건★ 이다", () => {
  assert.ok(!code.includes("setPrice(selectedSymbol.last.toFixed(2))"));
});

// ── ⑵ 폴링은 ⟪지금의 주인⟫ 을 읽는다 ────────────────────────────────────────

test("폴링이 도는 효과는 함수형 갱신으로 주인을 읽는다", () => {
  assert.match(
    SCREEN,
    /setPriceField\(f => tickLimitPrice\(f, selectedSymbol\.last, FUTURES_PRICE_FORMAT\)\)/,
  );
});

test("★고객이 적은 값은 시세 틱이 0글자 손대지 않는다★", () => {
  const typed = customerLimitPrice("67000");
  assert.equal(tickLimitPrice(typed, 67_234.5, FMT).value, "67000");
  // ⟪같은 객체⟫ 라 React 가 다시 그리지 않는다.
  assert.equal(tickLimitPrice(typed, 67_234.5, FMT), typed);
});

test("다 치지 못한 중간 글자도 지킨다", () => {
  assert.equal(tickLimitPrice(customerLimitPrice("67"), 67_234.5, FMT).value, "67");
});

test("화면이 채운 값은 종전처럼 시세를 따라간다", () => {
  const next = tickLimitPrice(autoLimitPrice(67_000, FMT), 67_234.5, FMT);
  assert.equal(next.value, "67234.50");
  assert.equal(next.source, "auto");
});

// ── ⑶ 종목을 바꾼 회 ────────────────────────────────────────────────────────

test("종목을 고르면 주인이 화면으로 돌아간다 — 다른 코인 가격을 남기지 않는다", () => {
  assert.match(SCREEN, /setPriceField\(autoLimitPrice\(sym\.last, FUTURES_PRICE_FORMAT\)\)/);
});

test("입력칸은 고객의 값으로 들어간다", () => {
  assert.match(
    SCREEN,
    /onChange=\{e => setPriceField\(customerLimitPrice\(e\.target\.value\)\)\}/,
  );
});

// ── ⑷ 숫자 꼴이 종전과 같다 ─────────────────────────────────────────────────

test("★꼴은 종전 그대로 `toFixed(2)` 다 — 고객이 보던 숫자 모양이 안 바뀐다★", () => {
  assert.match(SCREEN, /const FUTURES_PRICE_FORMAT = \(price: number\) => price\.toFixed\(2\)/);
  assert.equal(autoLimitPrice(67_234.5, FMT).value, "67234.50");
  // 시세를 못 받은 회(기본 탭은 `last: 0` 이다)도 종전과 같은 「0.00」 이다.
  assert.equal(tickLimitPrice(EMPTY_LIMIT_PRICE, 0, FMT).value, "0.00");
});

test("기본 꼴을 안 건넨 자리는 종전 그대로 `String` 이다 — 현물 화면이 0글자 안 바뀐다", () => {
  assert.equal(autoLimitPrice(95_120_000).value, "95120000");
  assert.equal(tickLimitPrice(EMPTY_LIMIT_PRICE, 95_120_000).value, "95120000");
});

// ── ⑸ ⟪현재가로⟫ ───────────────────────────────────────────────────────────

test("⟪현재가로⟫ 의 판정·글자를 한 벌이 낸다 — 화면에 사본 0건", () => {
  assert.match(SCREEN, /priceReset = limitPriceResetOffer\(priceField, selectedSymbol\.last\)/);
  assert.match(SCREEN, /\{priceReset\.label\}/);
  assert.ok(!SCREEN.includes(`"${RESET_TO_LAST_LABEL}"`), "화면에 글자 사본이 생겼다");
});

test("⟪현재가로⟫ 는 지정가일 때만·되돌릴 것이 있는 회에만 선다", () => {
  assert.match(SCREEN, /orderType === "limit" && priceReset\.show/);
  // 화면이 채운 값에는 0픽셀이다.
  assert.equal(limitPriceResetOffer(autoLimitPrice(67_234.5, FMT), 67_234.5).show, false);
  // 고객이 적은 값이 현재가와 같으면 되돌릴 것이 없다.
  assert.equal(limitPriceResetOffer(customerLimitPrice("67234.5"), 67_234.5).show, false);
  // 다르면 선다.
  assert.equal(limitPriceResetOffer(customerLimitPrice("67000"), 67_234.5).show, true);
  // 현재가를 모르는 회(기본 탭 `last: 0`)에는 서지 않는다 — 지어내지 않는다.
  assert.equal(limitPriceResetOffer(customerLimitPrice("67000"), 0).show, false);
});

test("누르면 화면이 다시 주인이 된다", () => {
  assert.match(
    SCREEN,
    /onClick=\{\(\) => setPriceField\(autoLimitPrice\(selectedSymbol\.last, FUTURES_PRICE_FORMAT\)\)\}/,
  );
});

// ── ⑹ 두 화면이 ⟪같은 한 벌⟫ 을 쓴다 ───────────────────────────────────────

test("선물·현물이 같은 `lib/limitPriceField` 를 쓴다 — 판정이 둘로 갈라지지 않는다", () => {
  assert.match(SCREEN, /from "@\/lib\/limitPriceField"/);
  assert.match(SPOT, /from "@\/lib\/limitPriceField"/);
});

// ── ⑺ 이 칸이 닿는 자리 · 실자금 ───────────────────────────────────────────

test("이 칸은 ⟪청산가 미리보기⟫ 와 주문 본문 둘 다에 닿는다 — 종전과 같은 배선", () => {
  assert.match(SCREEN, /const entryPriceNum = parseFloat\(price\) \|\| selectedSymbol\.last/);
  assert.match(SCREEN, /price: orderType === "limit" \? parseFloat\(price\) : null/);
});

test("실자금 주문 경로는 0글자 손대지 않았다", () => {
  assert.ok(!SCREEN.includes("_LIVE_ORDER_ENABLED"));
  // 주문 자리를 여닫는 것은 종전 그대로 `futuresOrderGate` 한 벌이다.
  assert.match(SCREEN, /setOrderGate\(futuresOrderGate\(balHttp, balBody\)\)/);
  assert.match(SCREEN, /disabled=\{!orderGate\.open\}/);
});
