/**
 * futuresAccount.contract.test.mjs — 웹 선물 매매화면의 ★포지션·잔고★ 가
 * ⟪물어본 결과⟫ 만 적는다는 계약.
 *
 * 실행: node --test "__tests__/futuresAccount.contract.test.mjs"
 *
 * ★이 테스트가 지키는 것★
 *  ⑴ ⟪못 물어봤다⟫ 와 ⟪물어봤고 0개다⟫ 가 ★다른 글자★ 다(이 회차의 몸통).
 *  ⑵ 401·403 은 ⟪로그인⟫ 으로 갈라 적고, 영문 `detail` 을 고객 화면에 적지 않는다.
 *  ⑶ 서버가 `source:"none"`·`available:false` 로 말한 사유를 그대로 적는다
 *     (거래소 영문 코드만 한글 이름으로 바꾼다).
 *  ⑷ 잔고를 ⟪수⟫ 로 읽지 못하면 ★0 이라고 적지 않는다★ — ccxt 통일 잔고의
 *     `total` 은 통화별 ⟪객체⟫ 라, 종전 화면의 `.toFixed(2)` 는 던졌다.
 *  ⑸ 배선 — 화면이 두 ⟪읽기⟫ 에 `authFetch` 를 쓰고, 「포지션 없음」 상수를
 *     지우고, 「- USDT」 세 칸을 ⟪답이 없는 회⟫ 에 그리지 않는다.
 *  ⑹ ★주문 경로는 한 글자도 안 바뀌었다★ — 주문 `fetch` 에 토큰이 0건이다
 *     (실자금이 나가는 길이라 ⟪소유자 확인⟫ 이 먼저다).
 *  ⑺ 백엔드가 ★정말로★ 흉내 잔고를 고객 쪽으로 내보내지 않는다(이 결함의 뿌리).
 */
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

import {
  ACCOUNT_FAIL_NOTE,
  ACCOUNT_LOADING_NOTE,
  ACCOUNT_LOGIN_NOTE,
  accountHttpNote,
  BALANCE_SHAPE_NOTE,
  futuresBalanceView,
  parseFuturesBalance,
  parseFuturesPositions,
  POSITIONS_EMPTY_NOTE,
  positionsEmptyNote,
  usdtAmount,
} from "../src/lib/futuresAccount.ts";
import { UNKNOWN_TEXT } from "../src/lib/futuresTickers.ts";

const HERE = dirname(fileURLToPath(import.meta.url));
const read = (...p) => readFileSync(join(HERE, "..", ...p), "utf8");
const SCREEN = read("src", "components", "FuturesTrading.tsx");
const PY = read("..", "alpha-backend", "app", "api", "routes", "futures.py");

const pos = (over = {}) => ({
  symbol: "BTC/USDT:USDT", side: "long", contracts: 0.01, entryPrice: 81000,
  markPrice: 81500, liquidationPrice: 73000, unrealizedPnl: 5, leverage: 10,
  marginMode: "cross", ...over,
});

// ── ⑴ ⟪못 물어봤다⟫ 와 ⟪0개다⟫ 는 다른 글자다 ───────────────────────────────

test("물어봤고 정말로 0개인 회에만 「열린 포지션이 없습니다」 를 적는다", () => {
  const ans = parseFuturesPositions({ exchange: "bybit", positions: [], available: true });
  assert.equal(ans.known, true);
  assert.deepEqual(ans.value, []);
  assert.equal(positionsEmptyNote(ans), POSITIONS_EMPTY_NOTE);
});

test("★못 물어본 회를 「없음」 이라고 적지 않는다★ — 운영 403 이 바로 이 회다", () => {
  const ans = { known: false, value: null, note: ACCOUNT_LOGIN_NOTE };
  const note = positionsEmptyNote(ans);
  assert.equal(note, ACCOUNT_LOGIN_NOTE);
  assert.notEqual(note, POSITIONS_EMPTY_NOTE);
  assert.ok(!note.includes("없습니다"), "⟪못 물어본 회⟫ 에 「없습니다」 를 적으면 안 된다");
});

test("아직 물어보기 전(답이 0개)에는 ⟪불러오는 중⟫ 이다", () => {
  assert.equal(positionsEmptyNote(null), ACCOUNT_LOADING_NOTE);
  assert.equal(positionsEmptyNote(undefined), ACCOUNT_LOADING_NOTE);
});

test("포지션 줄을 읽는다 — 심볼 없는 줄과 객체가 아닌 줄은 버린다", () => {
  const ans = parseFuturesPositions({
    positions: [pos(), pos({ symbol: "" }), null, "BTC", pos({ symbol: "ETH/USDT:USDT", side: "short" })],
    available: true,
  });
  assert.equal(ans.known, true);
  assert.equal(ans.value.length, 2);
  assert.equal(ans.value[0].symbol, "BTC/USDT:USDT");
  assert.equal(ans.value[1].side, "short");
});

// ★2026-10-17 에 이 시험이 ⟪바뀌었다⟫ — 종전 계약이 거짓말을 잠그고 있었다★
//   종전 줄은 「`markPrice: null` 은 ★0★ 으로 담는다」 였다(그리는 쪽이
//   `pos.markPrice.toFixed(1)` 를 부르다 던지지 않게 하려던 것이다). 그런데 그
//   0 이 화면에 ★「마크가 0.0」★ 으로 적혔다 — ⟪못 받았다⟫ 가 ⟪0달러⟫ 가 됐다.
//   ⟹ 가격 칸은 `null` 로 남기고, 그리는 쪽이 `positionPriceText` 한 벌을 쓴다
//   (`futuresPositionMargin.contract.test.mjs` 가 그 배선을 잠근다).
test("못 읽은 칸은 `null` 로 남기고, ⟪걸러져 오는 칸⟫ 만 수로 담는다", () => {
  const ans = parseFuturesPositions({ positions: [pos({ markPrice: null, unrealizedPnl: "x" })], available: true });
  // ★가격이 아닌 것을 0 이라 적지 않는다★ — 그리는 쪽은 `—` 를 세운다.
  assert.equal(ans.value[0].markPrice, null);
  // ★2026-10-17 에 이 줄을 ⟪바꿨다⟫★ 종전엔 「손익은 0 으로 담는다」 였다 —
  //   그리는 쪽이 `.toFixed(2)` 로 던지지 않게 하려던 것인데, 그 0 이 화면에
  //   ★「+0.00 USDT」★ 로 적혔다(⟪못 받았다⟫ 가 ⟪본전⟫ 이 됐다). 이제 손익도
  //   `null` 로 남기고 `positionPnlView` 한 벌이 `—` 를 세운다
  //   (`futuresPositionPnl.contract.test.mjs` 가 그 배선과 ⟪진짜 0⟫ 을 잠근다).
  assert.equal(ans.value[0].unrealizedPnl, null);
  // 수량은 백엔드가 ⟪0 을 걸러서⟫ 주는 칸이라 종전 그대로 수다.
  assert.equal(ans.value[0].contracts, pos().contracts);
});

test("`positions` 가 배열이 아니면 ⟪답⟫ 이 아니다", () => {
  assert.equal(parseFuturesPositions({ positions: "없음" }).known, false);
  assert.equal(parseFuturesPositions(null).known, false);
  assert.equal(parseFuturesPositions(null).note, ACCOUNT_FAIL_NOTE);
});

// ── ⑵ 401·403 을 ⟪로그인⟫ 으로 갈라 적는다 ─────────────────────────────────

test("403·401 은 로그인 안내다 — 영문 `Not authenticated` 를 적지 않는다", () => {
  assert.equal(accountHttpNote(403), ACCOUNT_LOGIN_NOTE);
  assert.equal(accountHttpNote(401), ACCOUNT_LOGIN_NOTE);
  assert.ok(!ACCOUNT_LOGIN_NOTE.toLowerCase().includes("authenticated"));
  assert.ok(/로그인/.test(ACCOUNT_LOGIN_NOTE));
});

test("2xx 는 ⟪본문을 읽어라⟫ 는 뜻으로 `null` 이다", () => {
  assert.equal(accountHttpNote(200), null);
  assert.equal(accountHttpNote(204), null);
});

test("그 밖의 실패는 상태코드를 밝힌다 — 사유를 지어내지 않는다", () => {
  assert.ok(accountHttpNote(500).includes("500"));
  assert.ok(accountHttpNote(502).includes("502"));
});

// ── ⑶ 서버가 말한 사유를 그대로 적는다 ──────────────────────────────────────

test("`available:false` + `reason` 이면 그 사유를 적는다", () => {
  const reason = "이 거래소에 연결된 API 키가 없어 선물 계좌를 조회할 수 없습니다.";
  for (const ans of [
    parseFuturesPositions({ positions: [], source: "none", available: false, reason }),
    parseFuturesBalance({ balance: null, source: "none", available: false, reason }),
  ]) {
    assert.equal(ans.known, false);
    assert.equal(ans.note, reason);
  }
});

test("사유의 거래소 영문 코드는 한글 이름으로 바꿔 적는다", () => {
  const ans = parseFuturesBalance({ source: "none", available: false, reason: "tapbit 계좌를 읽을 수 없습니다." });
  assert.equal(ans.note, "탭비트 계좌를 읽을 수 없습니다.");
  assert.ok(!ans.note.includes("tapbit"));
});

test("사유가 빈 글자면 ⟪지어내지 않고⟫ 기본 문구를 쓴다", () => {
  assert.equal(parseFuturesBalance({ source: "none", reason: "   " }).note, ACCOUNT_FAIL_NOTE);
});

// ── ⑷ 잔고를 수로 읽지 못하면 0 이라고 적지 않는다 ──────────────────────────

test("ccxt 통일 잔고(통화별 묶음)를 읽는다", () => {
  const ans = parseFuturesBalance({
    available: true,
    balance: { USDT: { free: 820.5, used: 179.5, total: 1000 }, total: { USDT: 1000 } },
  });
  assert.equal(ans.known, true);
  assert.deepEqual(ans.value, { total: 1000, used: 179.5, free: 820.5 });
});

test("★꼭대기 `total` 이 통화별 객체여도 읽는다★ — 종전 화면은 여기서 던졌다", () => {
  const ans = parseFuturesBalance({
    available: true,
    balance: { total: { USDT: 5000 }, used: { USDT: 176.55 }, free: { USDT: 4823.45 } },
  });
  assert.equal(ans.known, true);
  assert.equal(ans.value.total, 5000);
  assert.equal(ans.value.free, 4823.45);
  // 종전 화면의 코드: `bal.total.toFixed(2)` — 객체에 `.toFixed` 는 없다.
  assert.equal(typeof { USDT: 5000 }.toFixed, "undefined");
});

test("거래소 원본(`totalWalletBalance`)도 읽는다", () => {
  const ans = parseFuturesBalance({
    available: true,
    balance: { totalWalletBalance: "2500.5", totalInitialMargin: "500.5" },
  });
  assert.equal(ans.known, true);
  assert.deepEqual(ans.value, { total: 2500.5, used: 500.5, free: 2000 });
});

test("`total` 을 못 읽으면 ⟪0원⟫ 이 아니라 사유다", () => {
  for (const bad of [{ balance: {} }, { balance: { total: "열어볼 수 없음" } }, { balance: 5 }, { }]) {
    const ans = parseFuturesBalance(bad);
    assert.equal(ans.known, false, JSON.stringify(bad));
    assert.ok(ans.note.length > 0);
  }
  assert.equal(parseFuturesBalance({ balance: {} }).note, BALANCE_SHAPE_NOTE);
});

test("`used`·`free` 둘 다 없으면 ⟪가용 = 전체⟫ 라고 적지 않는다", () => {
  const ans = parseFuturesBalance({ available: true, balance: { total: 1000 } });
  assert.equal(ans.known, false);
  assert.equal(ans.note, BALANCE_SHAPE_NOTE);
});

test("한쪽만 와도 다른 쪽을 서버 값에서 끌어낸다 — 없는 수를 만들지 않는다", () => {
  const onlyFree = parseFuturesBalance({ available: true, balance: { total: 1000, free: 400 } });
  assert.deepEqual(onlyFree.value, { total: 1000, used: 600, free: 400 });
  const onlyUsed = parseFuturesBalance({ available: true, balance: { total: 1000, used: 600 } });
  assert.deepEqual(onlyUsed.value, { total: 1000, used: 600, free: 400 });
});

test("`usdtAmount` — 수·글자·통화별 객체만 읽고 나머지는 `null`", () => {
  assert.equal(usdtAmount(12.5), 12.5);
  assert.equal(usdtAmount("12.5"), 12.5);
  assert.equal(usdtAmount({ USDT: 7 }), 7);
  assert.equal(usdtAmount(0), 0);           // ★0 은 실값이다★
  for (const bad of [null, undefined, "", "   ", NaN, Infinity, { KRW: 7 }, [], true]) {
    assert.equal(usdtAmount(bad), null, String(bad));
  }
});

test("답이 없는 회의 세 칸은 `—` 이고 사유를 따로 낸다", () => {
  const v = futuresBalanceView({ known: false, value: null, note: ACCOUNT_LOGIN_NOTE });
  assert.equal(v.known, false);
  assert.equal(v.totalText, UNKNOWN_TEXT);
  assert.equal(v.usedText, UNKNOWN_TEXT);
  assert.equal(v.freeText, UNKNOWN_TEXT);
  assert.equal(v.note, ACCOUNT_LOGIN_NOTE);
  assert.equal(futuresBalanceView(null).note, ACCOUNT_LOADING_NOTE);
});

test("답이 있으면 종전과 같은 자릿수(소수 둘)로 적는다", () => {
  const v = futuresBalanceView(parseFuturesBalance({
    available: true, balance: { USDT: { total: 1000, used: 179.5, free: 820.5 } },
  }));
  assert.equal(v.known, true);
  assert.equal(v.totalText, "1000.00");
  assert.equal(v.usedText, "179.50");
  assert.equal(v.freeText, "820.50");
  assert.equal(v.note, "");
});

// ── ⑸ 배선 ─────────────────────────────────────────────────────────────────

test("★두 ⟪읽기⟫ 가 `authFetch` 를 쓴다★ (종전에는 토큰이 0건이었다)", () => {
  for (const route of ["positions", "balance"]) {
    const re = new RegExp(`authFetch\\(\`/api/futures/${route}\\?exchange=\\$\\{selectedExchange\\}\``);
    assert.ok(re.test(SCREEN), `${route} 가 authFetch 를 쓰지 않는다`);
  }
  assert.ok(/from "@\/lib\/auth"/.test(SCREEN));
});

test("「포지션 없음」 상수가 화면에서 사라졌다 — 사유로 가른다", () => {
  assert.ok(!SCREEN.includes(">포지션 없음<"), "⟪무조건 없음⟫ 이 다시 들어왔다");
  assert.ok(SCREEN.includes("{positionsNote}"));
  assert.ok(SCREEN.includes("positionsEmptyNote(positionsAns)"));
});

test("답이 없는 회에 「- USDT」 세 칸을 그리지 않는다", () => {
  assert.ok(!/accountBalance \? accountBalance/.test(SCREEN), "종전의 `? : \"-\"` 가 남아 있다");
  assert.ok(SCREEN.includes("balanceView.known ? ("));
  assert.ok(SCREEN.includes("{balanceView.note}"));
});

test("응답 읽기 사본이 0벌이다 — 화면이 `lib` 한 벌만 쓴다", () => {
  assert.ok(!/bal\.totalWalletBalance/.test(SCREEN), "잔고 읽기가 화면에 다시 생겼다");
  assert.ok(!/interface Position \{/.test(SCREEN), "포지션 타입 사본이 다시 생겼다");
  assert.ok(SCREEN.includes("parseFuturesBalance("));
  assert.ok(SCREEN.includes("parseFuturesPositions("));
});

// ── ⑹ 주문 경로는 한 글자도 안 바뀌었다 ─────────────────────────────────────

test("★주문은 토큰을 싣지 않는다★ — 실자금 경로라 ⟪소유자 확인⟫ 이 먼저다", () => {
  const order = SCREEN.slice(SCREEN.indexOf("const handleOrder"), SCREEN.indexOf("const toggleFav"));
  assert.ok(order.includes("${API_BASE}/api/futures/order"), "주문 호출을 못 찾았다");
  assert.ok(!order.includes("authFetch"), "★주문에 토큰이 실렸다 — 소유자 확인 없이 열면 안 된다★");
  assert.ok(order.includes('headers: { "Content-Type": "application/json" }'));
});

// ── ⑺ 백엔드가 흉내 잔고를 고객 쪽으로 내보내지 않는다 ──────────────────────

test("★백엔드 두 라우트가 흉내 상수를 ⟪못 얻었다⟫ 로 바꿔 낸다★", () => {
  assert.ok(/from app\.adapters\.ccxt_adapter import MOCK_BALANCE, MOCK_POSITIONS/.test(PY));
  assert.ok(/def account_answer\(/.test(PY));
  assert.ok(/account_answer\(balance, MOCK_BALANCE\)/.test(PY));
  assert.ok(/account_answer\(positions, MOCK_POSITIONS\)/.test(PY));
  // 그 사유는 화면이 그대로 적는다 — `source:"none"`·`available:False` 규약이다.
  assert.ok(/"source": "none"/.test(PY));
  assert.ok(/"available": False/.test(PY));
});

test("흉내 잔고의 수(5,000·4,823.45)가 ★화면 소스에 0건★ 이다", () => {
  for (const n of ["5000.0", "4823.45", "176.55"]) {
    assert.ok(!SCREEN.includes(n), `흉내 잔고 ${n} 가 화면에 박혔다`);
  }
});
