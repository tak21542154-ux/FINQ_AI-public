/**
 * cryptoBalance.contract.test.mjs — 웹 코인(현물) 매매화면의 ★잔고·보유현황★ 이
 * ⟪물어본 결과⟫ 만 적는다는 계약.
 *
 * 실행: node --test "__tests__/cryptoBalance.contract.test.mjs"
 *
 * ★이 테스트가 지키는 것★
 *  ⑴ ⟪못 물어봤다⟫ 와 ⟪물어봤고 0원이다⟫ 가 ★다른 글자★ 다(운영 403 이 바로 앞의 회다).
 *  ⑵ 서버 계약의 ★실제 칸 이름⟫ 을 읽는다 — `krw`·`avg_price` 는 계약에 0개다.
 *  ⑶ 손익률을 0개 낸다 — 매수원가 칸이 계약에 없다(0% 라고 적지 않는다).
 *  ⑷ 비율 버튼은 기댈 수가 없으면 ★사유를 적는다★(수량 0 을 적지 않는다).
 *  ⑸ 배선 — 화면이 ⟪토큰을 싣는 fetch⟫ 로 잔고를 묻고, ⟪주문⟫ 은 손대지 않았다.
 *  ⑹ 백엔드 소스를 읽어 ⑵ 의 근거를 ★이 시험 안에서⟫ 다시 센다(갈라지면 빨강).
 */
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

import {
  balanceGap,
  balanceHttpNote,
  buyPctQuantity,
  heldAmount,
  holdingValuationText,
  holdingsView,
  krwAmount,
  krwBalanceView,
  parseCryptoBalance,
  sellPctQuantity,
  BALANCE_FAIL_NOTE,
  BALANCE_LOADING_NOTE,
  BALANCE_LOGIN_NOTE,
  BALANCE_SHAPE_NOTE,
  HOLDINGS_EMPTY_NOTE,
  PCT_NEEDS_PRICE_NOTE,
  UNKNOWN_TEXT,
  VALUED_AT_COST_NOTE,
} from "../src/lib/cryptoBalance.ts";

const HERE = dirname(fileURLToPath(import.meta.url));
const read = (...p) => readFileSync(join(HERE, "..", ...p), "utf8");
const SCREEN = read("src", "components", "CryptoTrading.tsx");
/** ★주석을 걷어낸 화면★ 「이 이름이 코드에 남았는가」 는 주석으로 판정하면 안 된다 —
 *  이 파일의 주석은 ⟪종전 결함⟫ 을 설명하느라 그 이름들을 일부러 적고 있다. */
const SCREEN_CODE = SCREEN.replace(/\/\*[\s\S]*?\*\//g, "").replace(/^[ 	]*\/\/.*$/gm, "");
const PY = read("..", "alpha-backend", "app", "api", "routes", "crypto.py");

const fmt = (n) => n.toLocaleString("ko-KR");

/** 서버가 ⟪정말로⟫ 주는 모양(`Balance` 계약). */
const LINKED_OK = {
  total_krw: 1_234_500,
  available_krw: 1_000_000,
  coins: [
    { symbol: "BTC", amount: 0.0021, valuation: 200_000, valued_at_cost: false },
    { symbol: "ETH", amount: 0.05, valuation: 34_500, valued_at_cost: false },
  ],
  linked: true,
  reason: null,
  exchange: "upbit",
  linked_exchanges: ["upbit"],
};

// ── ⑴ 못 물어본 회 vs 물어봤고 비어 있는 회 ──────────────────────────────────

test("★아직 안 물어본 회는 「불러오는 중」 이고 칸은 `—` 다★", () => {
  const krw = krwBalanceView(null, fmt);
  assert.equal(krw.known, false);
  assert.equal(krw.text, UNKNOWN_TEXT);
  assert.equal(krw.note, BALANCE_LOADING_NOTE);
  assert.equal(holdingsView(null, fmt).totalText, UNKNOWN_TEXT);
});

test("★운영 403 은 「로그인하면 …」 이다 — 「0원」 이 아니다★", () => {
  // 2026-10-15 운영 실측: GET /api/crypto/balance → HTTP 403 "Not authenticated"
  assert.equal(balanceHttpNote(403), BALANCE_LOGIN_NOTE);
  assert.equal(balanceHttpNote(401), BALANCE_LOGIN_NOTE);
  const view = krwBalanceView(balanceGap(balanceHttpNote(403)), fmt);
  assert.equal(view.text, UNKNOWN_TEXT);
  assert.equal(view.note, BALANCE_LOGIN_NOTE);
  assert.ok(!view.note.includes("0"));
});

test("영문 detail 을 고객 화면에 적지 않는다", () => {
  assert.ok(!BALANCE_LOGIN_NOTE.includes("Not authenticated"));
});

test("2xx 는 사유가 없고, 그 밖의 상태는 HTTP 번호를 적는다", () => {
  assert.equal(balanceHttpNote(200), null);
  assert.equal(balanceHttpNote(204), null);
  assert.ok(balanceHttpNote(500).includes("500"));
});

test("★물어봤고 코인이 0개인 회는 「보유한 코인이 없습니다」 다★", () => {
  const ans = parseCryptoBalance({ ...LINKED_OK, coins: [] });
  const v = holdingsView(ans, fmt);
  assert.equal(v.known, true);
  assert.equal(v.rows.length, 0);
  assert.equal(v.note, HOLDINGS_EMPTY_NOTE);
  // ★못 물어본 회와 글자가 달라야 그 둘이 구별된다★
  assert.notEqual(v.note, BALANCE_LOADING_NOTE);
  assert.notEqual(v.note, BALANCE_LOGIN_NOTE);
});

test("★키를 안 건 회(linked:false)는 서버가 말한 사유를 그대로 적는다 — 0원이 아니다★", () => {
  const ans = parseCryptoBalance({
    total_krw: 0,
    available_krw: 0,
    coins: [],
    linked: false,
    reason: "업비트 API 키가 연결되어 있지 않아 잔고를 불러올 수 없습니다.",
  });
  assert.equal(ans.known, false);
  assert.ok(ans.note.includes("업비트 API 키"));
  assert.equal(krwBalanceView(ans, fmt).text, UNKNOWN_TEXT);
});

test("linked:false 인데 사유가 비었으면 지어내지 않고 기본 사유를 적는다", () => {
  const ans = parseCryptoBalance({ total_krw: 0, available_krw: 0, coins: [], linked: false, reason: "  " });
  assert.equal(ans.note, BALANCE_FAIL_NOTE);
});

test("읽어내지 못한 응답은 ⟪사유⟫ 다 — 0 으로 읽지 않는다", () => {
  for (const bad of [null, "", 7, {}, { available_krw: "뭐" }, { available_krw: 1, total_krw: 1 }]) {
    const ans = parseCryptoBalance(bad);
    assert.equal(ans.known, false, JSON.stringify(bad));
    assert.equal(ans.value, null);
    assert.ok(ans.note.length > 0);
  }
  assert.equal(parseCryptoBalance({ available_krw: 1, total_krw: 1 }).note, BALANCE_SHAPE_NOTE);
});

// ── ⑵ 서버 계약의 실제 칸 이름 ───────────────────────────────────────────────

test("★`available_krw` 를 읽는다 — 종전 화면이 읽던 `krw` 는 계약에 0개다★", () => {
  const ans = parseCryptoBalance(LINKED_OK);
  assert.equal(ans.known, true);
  assert.equal(ans.value.krwAvailable, 1_000_000);
  assert.equal(ans.value.krwTotal, 1_234_500);
  assert.equal(krwBalanceView(ans, fmt).text, "1,000,000원");
});

test("★`krw` 만 든 응답은 ⟪읽지 못한 응답⟫ 이다 — 그 칸을 믿지 않는다★", () => {
  // 종전 화면은 `data.krw ?? 0` 이었다. 그 칸이 있어도 계약이 아니다.
  const ans = parseCryptoBalance({ krw: 5_000_000, coins: [] });
  assert.equal(ans.known, false);
  assert.equal(ans.note, BALANCE_SHAPE_NOTE);
});

test("코인 줄은 계약의 네 칸(`symbol`·`amount`·`valuation`·`valued_at_cost`)만 읽는다", () => {
  const ans = parseCryptoBalance(LINKED_OK);
  assert.deepEqual(ans.value.holdings, [
    { symbol: "BTC", amount: 0.0021, valuation: 200_000, valuedAtCost: false },
    { symbol: "ETH", amount: 0.05, valuation: 34_500, valuedAtCost: false },
  ]);
});

test("수량을 못 읽은 줄은 ⟪0개 보유⟫ 라고 세우지 않는다", () => {
  const ans = parseCryptoBalance({ ...LINKED_OK, coins: [{ symbol: "BTC", amount: null, valuation: 1 }, { symbol: "", amount: 1 }] });
  assert.equal(ans.value.holdings.length, 0);
});

test("평가금액만 못 읽은 줄은 금액 칸이 `—` 다(0원이 아니다)", () => {
  const ans = parseCryptoBalance({ ...LINKED_OK, coins: [{ symbol: "BTC", amount: 0.5 }] });
  const row = ans.value.holdings[0];
  assert.equal(row.amount, 0.5);
  assert.equal(holdingValuationText(row, fmt), UNKNOWN_TEXT);
});

test("★서버가 매수가로 쟀다고 말한 회는 그 사실을 적는다★", () => {
  const ans = parseCryptoBalance({
    ...LINKED_OK,
    coins: [{ symbol: "XRP", amount: 100, valuation: 90_000, valued_at_cost: true }],
  });
  const v = holdingsView(ans, fmt);
  assert.equal(v.rows[0].valuedAtCost, true);
  assert.equal(v.caveat, VALUED_AT_COST_NOTE);
  // 매수가 건이 없으면 0픽셀이다 — 늘 뜨는 고지가 아니다.
  assert.equal(holdingsView(parseCryptoBalance(LINKED_OK), fmt).caveat, "");
});

test("머리줄의 총 평가는 ⟪서버가 잰 금액⟫ 의 합이다", () => {
  assert.equal(holdingsView(parseCryptoBalance(LINKED_OK), fmt).totalText, "234,500원");
});

test("숫자 읽개는 수·숫자문자열만 받고 그 밖은 null 이다", () => {
  assert.equal(krwAmount(0), 0);
  assert.equal(krwAmount("1200"), 1200);
  for (const bad of [null, undefined, "", "  ", "abc", NaN, Infinity, {}, []]) {
    assert.equal(krwAmount(bad), null, String(bad));
  }
});

// ── ⑶ 손익률을 0개 낸다 ──────────────────────────────────────────────────────

test("★보유현황 뷰에 손익률 칸이 0개다★", () => {
  const v = holdingsView(parseCryptoBalance(LINKED_OK), fmt);
  assert.ok(!("profitRate" in v));
  for (const row of v.rows) assert.ok(!("pnlRate" in row) && !("avgPrice" in row));
});

test("★화면에 ⟪언제나 +0.00%⟫ 로 가는 길이 0개다★", () => {
  // 종전 결함: `totalCost` 가 늘 0 이라 `totalProfitRate` 가 언제나 0 이었다.
  for (const dead of ["totalProfitRate", "totalProfit", "totalCost", "pnlRate", "avgPrice", "avg_price"]) {
    assert.ok(!SCREEN_CODE.includes(dead), `화면 코드에 ${dead} 가 남았다`);
  }
});

// ── ⑷ 비율 버튼 ─────────────────────────────────────────────────────────────

test("★잔고를 못 물어본 회의 비율 버튼은 사유를 적는다 — 수량 0 을 적지 않는다★", () => {
  for (const ans of [null, balanceGap(BALANCE_LOGIN_NOTE)]) {
    const res = buyPctQuantity(ans, 0.5, "95000000");
    assert.equal(res.ok, false);
    assert.ok(res.note.length > 0);
    assert.ok(!("quantity" in res));
  }
  assert.equal(buyPctQuantity(balanceGap(BALANCE_LOGIN_NOTE), 1, "100").note, BALANCE_LOGIN_NOTE);
});

test("가격이 없으면 ⟪무엇을 해야 되는지⟫ 를 적는다", () => {
  const ans = parseCryptoBalance(LINKED_OK);
  for (const bad of ["", "0", "abc", "-5"]) {
    const res = buyPctQuantity(ans, 0.5, bad);
    assert.equal(res.ok, false, bad);
    assert.equal(res.note, PCT_NEEDS_PRICE_NOTE);
  }
});

test("잔고와 가격이 둘 다 있으면 수량이 나온다", () => {
  const ans = parseCryptoBalance(LINKED_OK);
  assert.deepEqual(buyPctQuantity(ans, 0.5, "100000000"), { ok: true, quantity: "0.00500000" });
  assert.deepEqual(buyPctQuantity(ans, 1, "100000000"), { ok: true, quantity: "0.01000000" });
});

test("★매도 비율은 보유 수량을 못 물어본 회에 0 을 적지 않는다★", () => {
  assert.equal(sellPctQuantity(null, 1, "BTC").ok, false);
  assert.equal(heldAmount(null, "BTC"), null);
});

test("매도 비율 — 물어봤고 안 가진 코인은 0 이다(그건 ⟪답⟫ 이다)", () => {
  const ans = parseCryptoBalance(LINKED_OK);
  assert.equal(heldAmount(ans, "DOGE"), 0);
  assert.deepEqual(sellPctQuantity(ans, 1, "BTC"), { ok: true, quantity: "0.00210000" });
  assert.deepEqual(sellPctQuantity(ans, 0.5, "BTC"), { ok: true, quantity: "0.00105000" });
});

// ── ⑸ 배선 ──────────────────────────────────────────────────────────────────

test("★화면은 ⟪토큰을 싣는 fetch⟫ 로 잔고를 묻는다★", () => {
  assert.ok(SCREEN.includes('authFetch("/api/crypto/balance")'));
  // 종전의 맨 fetch 로 가는 길이 0개다.
  assert.ok(!/fetch\(`\$\{API_BASE\}\/api\/crypto\/balance/.test(SCREEN));
});

test("화면은 응답을 ⟪한 벌⟫ 로만 읽는다(사본 0개)", () => {
  assert.ok(SCREEN.includes("parseCryptoBalance(data)"));
  assert.ok(SCREEN.includes("balanceHttpNote(res.status)"));
  // ★`fmtPrice` 는 ⟪원화 금액⟫ 전용 `fmtKrw` 로 이름만 갈라졌다(2026-10-15)★
  //  코인 ⟪가격⟫ 은 폰·PC 와 같은 한 벌(`formatCoinPrice`)로 옮겼다.
  //  ★그 다음 회차(2026-10-15)★ 보유현황 평가금액도 재 보니 갈려 있어서
  //  (먼지 보유 ⟪웹 0.000000원 · 폰·PC 0원⟫) 폰·PC 와 같은 한 벌
  //  `formatKrwAmount` 로 옮겼다 — 이름만 바뀌었고 ★잠그는 사실은 같다★:
  //  화면이 그 두 값을 ⟪한 벌로⟫ 읽는가. (답까지 맞대는 것은
  //  `coinKrwText.contract.test.mjs` 다.) 원화 잔고는 아직 `fmtKrw` 다.
  assert.ok(SCREEN.includes("holdingsView(balanceAns, formatKrwAmount)"));
  assert.ok(SCREEN.includes("krwBalanceView(balanceAns, fmtKrw)"));
});

test("★주문 경로는 한 글자도 열지 않았다 — ⟪소유자 판단⟫ 이다★", () => {
  // `/api/crypto/order` 는 여전히 맨 fetch 다. 이 회차가 실자금 쪽으로 움직이지
  // 않았다는 약속을 ★시험으로⟫ 잠근다(열고 싶으면 이 시험을 사람이 지워야 한다).
  assert.ok(SCREEN.includes("/api/crypto/order"));
  assert.ok(!/authFetch\(\s*"\/api\/crypto\/order/.test(SCREEN));
});

// ── ⑹ 백엔드 소스가 ⑵ 의 근거다 ─────────────────────────────────────────────

test("★백엔드 계약에 `available_krw`·`total_krw` 가 있고 `krw` 칸은 없다★", () => {
  assert.ok(/^\s{4}available_krw: float/m.test(PY));
  assert.ok(/^\s{4}total_krw: float/m.test(PY));
  assert.ok(!/^\s{4}krw: float/m.test(PY));
});

test("★백엔드 `CoinBalance` 에 매수원가 칸이 0개다 — 손익률을 잴 근거가 없다★", () => {
  const i = PY.indexOf("class CoinBalance(BaseModel):");
  assert.ok(i > 0);
  const body = PY.slice(i, PY.indexOf("class Balance(BaseModel):", i));
  assert.ok(!/^\s{4}avg_price/m.test(body));
  assert.ok(!/^\s{4}avg_buy_price/m.test(body));
  assert.ok(/^\s{4}valued_at_cost: bool/m.test(body));
});

test("★그 라우트는 로그인을 요구한다 — 토큰이 필요하다는 근거다★", () => {
  const i = PY.indexOf('@router.get("/balance"');
  assert.ok(i > 0);
  const sig = PY.slice(i, PY.indexOf("try:", i));
  assert.ok(sig.includes("Depends(get_current_user)"));
});
