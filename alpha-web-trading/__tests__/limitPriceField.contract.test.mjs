/**
 * limitPriceField.contract.test.mjs — 코인 매매화면의 ⟪지정가 칸⟫ 이
 * ★고객이 고른 값을 지킨다★ 는 계약.
 *
 * 실행: node --test "__tests__/limitPriceField.contract.test.mjs"
 *
 * ★이 테스트가 지키는 것★
 *  ⑴ 시세 한 틱은 ⟪화면이 채운 값⟫ 만 따라간다 — 고객이 적은 값은 0글자 손대지 않는다.
 *  ⑵ 호가를 눌러 고른 값도 ⟪고객의 값⟫ 과 같은 무게다(종전엔 둘 다 5초 뒤 덮였다).
 *  ⑶ 종목을 바꾼 회에는 주인이 화면으로 돌아간다(다른 코인 가격을 남기지 않는다).
 *  ⑷ ⟪현재가로⟫ 는 되돌릴 것이 있는 회에만 선다 — 그 밖에는 0픽셀.
 *  ⑸ 배선 — 화면에 ⟪칸을 조건 없이 덮는 길⟫ 이 0개다.
 *  ⑹ 백엔드가 ★정말로★ 이 값을 실주문에 싣는다(이 결함이 실주문인 근거).
 *  ⑺ ★2026-10-18 — 토니가 웹 코인 주문을 열라고 승인한 회차★ 지정가인데 가격이
 *     비었거나 0 이하면 `limitPriceSubmitError` 가 ⟪누르기 전에⟫ 막는다 — 시장가는
 *     보지 않는다. 화면이 그 검증을 ⟪주문 전송보다 먼저⟫ 부른다.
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
  limitPriceSubmitError,
  quoteClickLimitPrice,
  tickLimitPrice,
  EMPTY_LIMIT_PRICE,
  RESET_TO_LAST_LABEL,
} from "../src/lib/limitPriceField.ts";

const HERE = dirname(fileURLToPath(import.meta.url));
const read = (...p) => readFileSync(join(HERE, "..", ...p), "utf8");
const SCREEN = read("src", "components", "CryptoTrading.tsx");
const PY = read("..", "alpha-backend", "app", "api", "routes", "crypto.py");

// ── ⑴ 시세 틱은 누구의 값을 덮는가 ───────────────────────────────────────────

test("화면이 채운 값은 시세를 따라간다", () => {
  const next = tickLimitPrice(autoLimitPrice(95_000_000), 95_120_000);
  assert.equal(next.value, "95120000");
  assert.equal(next.source, "auto");
});

test("★고객이 적은 값은 시세 틱이 0글자 손대지 않는다★", () => {
  const typed = customerLimitPrice("94500000");
  const next = tickLimitPrice(typed, 95_120_000);
  assert.equal(next.value, "94500000");
  assert.equal(next.source, "customer");
});

test("고객의 값일 때는 ⟪같은 객체⟫ 가 돌아온다 — React 가 다시 그리지 않는다", () => {
  const typed = customerLimitPrice("94500000");
  assert.equal(tickLimitPrice(typed, 95_120_000), typed);
});

test("다 치지 못한 중간 글자도 지킨다 — 원화 코인 가격은 여덟 자리다", () => {
  // 종전 결함: "945" 까지 쳤을 때 5초 폴링이 들어오면 시세로 덮였다.
  const half = customerLimitPrice("945");
  assert.equal(tickLimitPrice(half, 95_120_000).value, "945");
});

test("아직 시세를 못 받은 회의 칸은 비어 있고 주인은 화면이다", () => {
  assert.equal(EMPTY_LIMIT_PRICE.value, "");
  assert.equal(EMPTY_LIMIT_PRICE.source, "auto");
  assert.equal(tickLimitPrice(EMPTY_LIMIT_PRICE, 120).value, "120");
});

// ── ⑵ 호가 클릭 ──────────────────────────────────────────────────────────────

test("★호가를 눌러 고른 값도 고객의 값이다★", () => {
  const picked = quoteClickLimitPrice(95_050_000);
  assert.equal(picked.source, "customer");
  assert.equal(tickLimitPrice(picked, 95_120_000).value, "95050000");
});

// ── ⑶ 종목을 바꾼 회 ─────────────────────────────────────────────────────────

test("종목을 바꾸면 주인이 화면으로 돌아간다", () => {
  const fresh = autoLimitPrice(120);
  assert.equal(fresh.source, "auto");
  assert.equal(tickLimitPrice(fresh, 121).value, "121");
});

// ── ⑷ ⟪현재가로⟫ 가 서는 회 ──────────────────────────────────────────────────

test("고객 값이 현재가와 다르면 ⟪현재가로⟫ 가 선다", () => {
  const offer = limitPriceResetOffer(customerLimitPrice("94500000"), 95_120_000);
  assert.equal(offer.show, true);
  assert.equal(offer.label, RESET_TO_LAST_LABEL);
});

test("화면이 채운 값에는 서지 않는다 — 이미 따라가는 중이다", () => {
  assert.equal(limitPriceResetOffer(autoLimitPrice(95_120_000), 95_120_000).show, false);
});

test("고객 값이 현재가와 같으면 서지 않는다 — 되돌릴 것이 없다", () => {
  assert.equal(limitPriceResetOffer(customerLimitPrice("95120000"), 95_120_000).show, false);
});

test("현재가를 모르는 회(0·NaN)에는 서지 않는다 — 지어내지 않는다", () => {
  assert.equal(limitPriceResetOffer(customerLimitPrice("94500000"), 0).show, false);
  assert.equal(limitPriceResetOffer(customerLimitPrice("94500000"), Number.NaN).show, false);
});

test("숫자로 읽히지 않는 글자에는 선다 — 현재가로 돌아갈 길을 남긴다", () => {
  assert.equal(limitPriceResetOffer(customerLimitPrice(""), 95_120_000).show, true);
});

// ── ⑸ 배선 — 화면에 ⟪조건 없이 덮는 길⟫ 이 남아 있는가 ──────────────────────

test("★화면에 칸을 조건 없이 덮는 `setPrice(...)` 호출이 0개다★", () => {
  // 주석이 ⟪종전의 결함⟫ 을 인용한다 — 주석은 호출이 아니므로 먼저 걷어낸다.
  const code = SCREEN.replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "");
  const calls = code.match(/\bsetPrice\(/g) ?? [];
  assert.equal(calls.length, 0, `조건 없이 덮는 길이 ${calls.length}개 남았다`);
});

test("폴링은 함수형 갱신으로 ⟪지금의 주인⟫ 을 읽는다", () => {
  // 클로저로 읽으면 낡은 값을 보고 고객의 값을 덮는다.
  assert.match(SCREEN, /setPriceField\(f => tickLimitPrice\(f, updated\.price\)\)/);
});

test("호가 클릭·입력·종목선택이 모두 이 한 벌을 지난다", () => {
  assert.match(SCREEN, /onOrderbookClick = \(p: number\) => setPriceField\(quoteClickLimitPrice\(p\)\)/);
  assert.match(SCREEN, /onChange=\{e => setPriceField\(customerLimitPrice\(e\.target\.value\)\)\}/);
  assert.match(SCREEN, /setPriceField\(autoLimitPrice\(ticker\.price\)\)/);
});

test("⟪현재가로⟫ 의 글자는 한 벌이 낸다 — 화면이 따로 적지 않는다", () => {
  assert.match(SCREEN, /\{priceReset\.label\}/);
  assert.ok(!SCREEN.includes(`"${RESET_TO_LAST_LABEL}"`), "화면에 글자 사본이 생겼다");
  assert.match(SCREEN, /priceReset = limitPriceResetOffer\(priceField, selected\.price\)/);
});

test("⟪현재가로⟫ 는 지정가일 때만 뜬다 — 시장가 칸에는 0픽셀", () => {
  assert.match(SCREEN, /orderType !== "market" && priceReset\.show/);
});

// ── ⑹ 이 값이 실주문에 실린다는 근거 ─────────────────────────────────────────

test("화면이 이 값을 주문 본문에 싣는다", () => {
  assert.match(SCREEN, /price: orderType === "market" \? undefined : parseFloat\(price\)/);
});

test("★백엔드가 그 값을 거래소 지정가 주문에 넘긴다★ — UI 결함이 아니라 주문 결함이었다", () => {
  assert.match(PY, /buy_limit\(market, req\.price or 0, req\.quantity\)/);
  assert.match(PY, /sell_limit\(market, req\.price or 0, req\.quantity\)/);
});

test("비율 버튼이 같은 값으로 수량을 낸다 — 덮인 가격은 수량까지 바꿨다", () => {
  /* ★2026-10-15 — 그 수식이 `lib/cryptoBalance.ts` 로 옮겨 갔다★ 비율 버튼이 종전에는
     잔고를 못 물어본 회에도 ⟪수량 0⟫ 을 적었다(운영 403). 지금은 한 벌이 ⟪사유⟫ 를
     내고, 그 한 벌의 계약은 `cryptoBalance.contract.test.mjs` 가 잠근다.
     ★이 줄이 지키는 것은 그대로다★ 비율 버튼이 ⟪이 칸의 값⟫ 을 쓴다는 사실. */
  assert.match(SCREEN, /buyPctQuantity\(balanceAns, pct, price\)/);
  assert.match(SCREEN, /sellPctQuantity\(balanceAns, pct, selected\.symbol\)/);
});

test("실자금 주문 경로의 주소·본문은 그대로다(수단만 토큰 싣는 쪽으로 바뀌었다)", () => {
  // ★2026-10-18 — 토니 승인으로 `fetch` → `authFetch`★ 상세 사유는
  // `cryptoSpotOrderGate.contract.test.mjs` 가 잠근다 — 이 파일은 ⟪가격 칸의 값⟫ 이
  // 여전히 같은 모양으로 실린다는 사실만 지킨다.
  assert.ok(!SCREEN.includes("_LIVE_ORDER_ENABLED"));
  assert.match(SCREEN, /await authFetch\(`\$\{API_BASE\}\/api\/crypto\/order`/);
});

// ── ⑺ 가격이 비었거나 0 이하면 ⟪누르기 전에⟫ 막는다(§178 · 2026-10-18) ───────

test("지정가인데 가격이 비었거나 0 이하면 사유를 적는다 — 유효하면 null", () => {
  assert.match(limitPriceSubmitError("limit", ""), /지정가는 가격이 필요합니다/);
  assert.match(limitPriceSubmitError("limit", "0"), /지정가는 가격이 필요합니다/);
  assert.match(limitPriceSubmitError("limit", "-1"), /지정가는 가격이 필요합니다/);
  assert.match(limitPriceSubmitError("limit", "abc"), /지정가는 가격이 필요합니다/);
  assert.equal(limitPriceSubmitError("limit", "100"), null);
});

test("시장가는 가격 칸을 보지 않는다 — 비었거나 0 이어도 막지 않는다", () => {
  assert.equal(limitPriceSubmitError("market", ""), null);
  assert.equal(limitPriceSubmitError("market", "0"), null);
});

test("화면이 주문을 보내기 전에 이 함수로 먼저 막는다", () => {
  assert.match(SCREEN, /from "@\/lib\/limitPriceField"/);
  assert.match(SCREEN, /limitPriceSubmitError/);
  const i = SCREEN.indexOf("const priceError = limitPriceSubmitError(orderType, price)");
  const j = SCREEN.indexOf("await authFetch(`${API_BASE}/api/crypto/order`");
  assert.ok(i > 0 && j > 0 && i < j, "가격 검증이 ⟪주문 전송보다 먼저⟫ 서야 한다");
});
