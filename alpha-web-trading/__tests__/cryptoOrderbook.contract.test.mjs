/**
 * cryptoOrderbook.contract.test.mjs — 코인 매매화면의 호가창·현재가가
 * ★「고객이 고른 거래소」 를 따른다★ 는 계약.
 *
 * 실행: node --test "__tests__/cryptoOrderbook.contract.test.mjs"
 *
 * ★이 테스트가 지키는 것★
 *  ⑴ 업비트 소켓 틱은 ⟪업비트 값을 보여 주는 탭⟫ 에만 적용된다(빗썸·코인원에는 0건).
 *  ⑵ 그 판정의 근거 목록이 ★백엔드 `_ADAPTER_PUBLIC_EXCHANGES` 와 같다★ —
 *     백엔드가 어댑터를 더 붙이는 날 이 시험이 빨강으로 알려 준다.
 *  ⑶ 호가 모양 — REST(`quantity`)·소켓(`size`) 둘 다 읽고, 값이 아닌 칸은 버린다.
 *  ⑷ 호가가 없으면 ⟪받는 중⟫·⟪못 받았다(서버 사유)⟫·⟪받은 게 없다⟫ 를 갈라 말한다.
 *  ⑸ 배선 — 호가 요청이 `exchange` 를 싣고, 거래소가 바뀌면 다시 받고,
 *     빗썸·코인원 탭에서는 소켓을 열지 않는다.
 *  ⑹ 백엔드 라우트가 ★정말로★ 기본값 `upbit` 로 떨어진다(이 결함의 뿌리).
 */
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

import {
  orderbookFailNote,
  orderbookView,
  parseOrderbookSides,
  upbitTickApplies,
  ADAPTER_SPOT_EXCHANGES,
  EMPTY_SIDES,
  ORDERBOOK_FAIL_NOTE,
  WS_UPSTREAM_EXCHANGE,
} from "../src/lib/cryptoOrderbook.ts";

const HERE = dirname(fileURLToPath(import.meta.url));
const read = (...p) => readFileSync(join(HERE, "..", ...p), "utf8");
const SCREEN = read("src", "components", "CryptoTrading.tsx");
const PY = read("..", "alpha-backend", "app", "api", "routes", "crypto.py");

// ── ⑴ 업비트 틱을 누구에게 적용하는가 ────────────────────────────────────────

test("빗썸·코인원 탭에는 업비트 틱을 적용하지 않는다", () => {
  assert.equal(upbitTickApplies("bithumb"), false);
  assert.equal(upbitTickApplies("coinone"), false);
});

test("업비트 갈래로 떨어지는 탭에는 적용한다 — 끊어도 정직해지는 것이 0개다", () => {
  assert.equal(upbitTickApplies("upbit"), true);
  // 탭비트는 백엔드에 현물 어댑터가 없어 REST 도 업비트 갈래다(= 소켓과 같은 출처).
  assert.equal(upbitTickApplies("tapbit"), true);
});

test("대소문자·공백·빈 값에 흔들리지 않는다", () => {
  assert.equal(upbitTickApplies(" BITHUMB "), false);
  assert.equal(upbitTickApplies("Coinone"), false);
  assert.equal(upbitTickApplies(""), true);
});

// ── ⑵ 판정 근거가 백엔드와 같은가 ────────────────────────────────────────────

test("`_ADAPTER_PUBLIC_EXCHANGES` 와 같은 목록을 쓴다 — 두 곳이 갈라지면 빨강이다", () => {
  const m = PY.match(/_ADAPTER_PUBLIC_EXCHANGES\s*=\s*\{([^}]*)\}/);
  assert.ok(m, "백엔드에서 `_ADAPTER_PUBLIC_EXCHANGES` 를 찾지 못했다");
  const backend = m[1].split(",").map(s => s.trim().replace(/^["']|["']$/g, "")).filter(Boolean).sort();
  assert.deepEqual([...ADAPTER_SPOT_EXCHANGES].sort(), backend);
});

test("소켓 업스트림 거래소가 백엔드가 실제로 붙는 곳과 같다", () => {
  assert.equal(WS_UPSTREAM_EXCHANGE, "upbit");
  const hub = read("..", "alpha-backend", "app", "ws", "broker_hub.py");
  assert.match(hub, /ws_lib\.connect\("wss:\/\/api\.upbit\.com\/websocket\/v1"\)/);
});

// ── ⑶ 호가 모양 ──────────────────────────────────────────────────────────────

test("REST 모양(`quantity`) 을 읽는다", () => {
  const sides = parseOrderbookSides({ asks: [{ price: 100, quantity: 2 }], bids: [{ price: 99, quantity: 3 }] });
  assert.deepEqual(sides.asks, [{ price: 100, quantity: 2 }]);
  assert.deepEqual(sides.bids, [{ price: 99, quantity: 3 }]);
});

test("소켓 모양(`size`) 도 같은 함수가 읽는다", () => {
  const sides = parseOrderbookSides({ asks: [{ price: 100, size: 2 }], bids: [{ price: 99, size: 3 }] });
  assert.deepEqual(sides.asks, [{ price: 100, quantity: 2 }]);
  assert.deepEqual(sides.bids, [{ price: 99, quantity: 3 }]);
});

test("0·음수·NaN·Infinity 가격은 호가가 아니다 — 눌러 주문가로 쓸 수 없게 버린다", () => {
  const sides = parseOrderbookSides({
    asks: [{ price: 0, quantity: 1 }, { price: -5, quantity: 1 }, { price: "x", quantity: 1 },
           { price: Infinity, quantity: 1 }, { price: 100, quantity: 1 }],
    bids: [],
  });
  assert.deepEqual(sides.asks, [{ price: 100, quantity: 1 }]);
});

test("수량이 값이 아닌 칸도 버린다 — 0 수량은 남긴다(거래소가 실제로 주는 값이다)", () => {
  const sides = parseOrderbookSides({ asks: [{ price: 100 }, { price: 101, quantity: 0 }], bids: [] });
  assert.deepEqual(sides.asks, [{ price: 101, quantity: 0 }]);
});

test("모양이 아닌 것에는 빈 호가를 준다 — 터지지 않는다", () => {
  for (const bad of [null, undefined, 0, "", [], { asks: "x", bids: 3 }]) {
    assert.deepEqual(parseOrderbookSides(bad), EMPTY_SIDES);
  }
});

// ── ⑷ 호가가 없을 때 무엇을 적는가 ───────────────────────────────────────────

test("호가가 있으면 그린다", () => {
  const v = orderbookView("ready", { asks: [{ price: 1, quantity: 1 }], bids: [] });
  assert.equal(v.kind, "rows");
  assert.equal(v.asks.length, 1);
});

test("받는 중 / 못 받았다 / 받은 게 없다 를 ★갈라서★ 말한다", () => {
  const loading = orderbookView("loading", EMPTY_SIDES);
  const failed = orderbookView("failed", EMPTY_SIDES, "코인 호가 연결 안 됨 (빗썸) — 빗썸가 요청 수를 제한했습니다 (HTTP 429).");
  const none = orderbookView("ready", EMPTY_SIDES);
  for (const v of [loading, failed, none]) assert.equal(v.kind, "empty");
  assert.equal(new Set([loading.reason, failed.reason, none.reason]).size, 3);
  // ★실패 사유는 서버가 준 문장 그대로다★ 거래소 이름이 거기 들어 있다.
  assert.match(failed.reason, /빗썸/);
});

test("사유를 못 알아낸 실패는 ★지어내지 않는다★", () => {
  assert.equal(orderbookView("failed", EMPTY_SIDES, "").reason, ORDERBOOK_FAIL_NOTE);
  assert.equal(orderbookFailNote(undefined), ORDERBOOK_FAIL_NOTE);
  assert.equal(orderbookFailNote("   "), ORDERBOOK_FAIL_NOTE);
  assert.equal(orderbookFailNote(42), ORDERBOOK_FAIL_NOTE);
});

// ── ⑸ 배선 ───────────────────────────────────────────────────────────────────

test("호가 요청이 `exchange` 를 싣는다 — 쿼리 없는 옛 호출은 사라졌다", () => {
  assert.match(SCREEN, /\/api\/crypto\/orderbook\/\$\{symbol\}\?exchange=\$\{exKey\}/);
  assert.equal(/orderbook\/\$\{ticker\.symbol\}`\)/.test(SCREEN), false);
});

test("거래소가 바뀌면 호가를 다시 받는다 — 앞 거래소 호가가 남지 않는다", () => {
  const eff = SCREEN.slice(SCREEN.indexOf("호가 — ★고른 거래소에서★ 받는다"));
  assert.ok(eff.length > 0, "호가 useEffect 를 찾지 못했다");
  assert.match(eff.slice(0, eff.indexOf("WebSocket")), /\}, \[exchange, selected\.symbol\]\);/);
});

test("빗썸·코인원 탭에서는 소켓을 열지 않는다", () => {
  assert.match(SCREEN, /if \(!upbitTickApplies\(exchangeKey\(exchange\)\)\) \{/);
  // 소켓 effect 도 거래소가 바뀌면 다시 판단한다
  const ws = SCREEN.slice(SCREEN.indexOf("WebSocket 실시간 호가"));
  assert.match(ws, /\}, \[exchange, selected\.symbol\]\);/);
});

test("소켓 호가도 같은 한 벌로 읽는다 — 인라인 `size` 사본이 사라졌다", () => {
  assert.match(SCREEN, /setOrderbook\(parseOrderbookSides\(msg\)\);/);
  assert.equal(/quantity: a\.size/.test(SCREEN), false);
});

test("호가가 없으면 화면이 사유를 적는다 — 침묵하지 않는다", () => {
  assert.match(SCREEN, /obView\.kind === "empty" && \(/);
  assert.match(SCREEN, /\{obView\.reason\}/);
  // 종전의 ⟪무조건 map⟫ 두 자리가 사라졌다
  assert.equal(/orderbook\.asks\.map/.test(SCREEN), false);
  assert.equal(/orderbook\.bids\.map/.test(SCREEN), false);
});

test("실자금 주문 경로는 0글자 손대지 않았다", () => {
  assert.equal(/_LIVE_ORDER_ENABLED/.test(SCREEN), false);
  // 주문 전송은 종전 그대로다
  assert.match(SCREEN, /\$\{API_BASE\}\/api\/crypto\/order/);
});

// ── ⑹ 이 결함의 뿌리 — 백엔드 기본값 ────────────────────────────────────────

test("호가 라우트의 기본 거래소가 `upbit` 다 — 안 실으면 업비트로 떨어진다", () => {
  assert.match(PY, /async def get_orderbook\(symbol: str, exchange: str = "upbit"\)/);
});
