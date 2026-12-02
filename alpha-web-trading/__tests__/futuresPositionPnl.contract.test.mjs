/**
 * futuresPositionPnl.contract.test.mjs — 웹 선물 매매화면의 ★미실현 손익★ 과
 * ⟪머리줄 합계⟫ 가 거래소가 안 준 값을 「+0.00 USDT」 라고 적지 않는다는 계약(§178).
 *
 * 실행: node --test "__tests__/futuresPositionPnl.contract.test.mjs"
 *
 * ★왜 이 시험이 있는가 — BACKLOG 가 「집기 전에 ⟪합계⟫ 를 먼저 정하라」 고 남긴 자리★
 *  조각 `ᵈʳᵛ-ᶠᵘᵗˡⁱᑫᶻᵉʳᵒ ㊁-2-2` 는 두 가지를 못박아 두었다 ::
 *    ⑴ ⟪손익 0원⟫ 은 ★사실인 회가 있다★(방금 진입한 포지션) — 무턱대고 `—` 로
 *       바꾸면 ★그것이 새 거짓말★ 이다.
 *    ⑵ 머리줄 합계가 못 받은 줄의 0 을 그대로 더해, ⟪일부만 아는 회⟫ 를
 *       ⟪전부 아는 수⟫ 처럼 적었다.
 *
 * ★무엇을 지키는가★
 *  ⑴ ccxt 가 이 칸에 `None` 을 내는 길이 실재하고, ★바이비트는 ⟪진짜 0⟫ 까지
 *     `None` 으로 만든다★(설치된 라이브러리 대조).
 *  ⑵ 그래서 파서가 거래소 ⟪원본⟫ 을 한 번 더 읽어 ⟪0⟫ 과 ⟪모름⟫ 을 가른다.
 *  ⑶ 모르는 손익을 ★「+0.00 USDT」 라고 적지 않는다★.
 *  ⑷ 합계는 ⟪센 줄만⟫ 더하고 ⟪못 센 줄 수⟫ 를 같은 자리에 적는다.
 *  ⑸ 거래소가 준 회는 ★종전과 같은 글자★ 다(0글자 바뀜).
 *  ⑹ 배선 — 화면 두 자리가 ★같은 한 벌★ 을 쓰고 `reduce` 사본이 0개다.
 *  ⑺ 컴플라이언스 — 이 글자들에 금지표현이 0건이다.
 */
import test from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

import {
  parseFuturesPositions,
  positionPnlView,
  positionsPnlTotalView,
  POSITION_PNL_TITLE,
  POSITION_PNL_UNKNOWN_NOTE,
  POSITIONS_PNL_PARTIAL_PREFIX,
  POSITIONS_PNL_TOTAL_TITLE,
} from "../src/lib/futuresAccount.ts";
import { UNKNOWN_TEXT } from "../src/lib/futuresTickers.ts";

const HERE = dirname(fileURLToPath(import.meta.url));
const read = (...p) => readFileSync(join(HERE, "..", ...p), "utf8");
const SCREEN = read("src", "components", "FuturesTrading.tsx");
const LIB = read("src", "lib", "futuresAccount.ts");
const VENV = join(HERE, "..", "..", "alpha-backend", ".venv", "Lib", "site-packages", "ccxt");

const pos = (over = {}) => ({
  symbol: "BTC/USDT:USDT", side: "long", contracts: 0.01, entryPrice: 81000,
  markPrice: 81500, liquidationPrice: 73000, unrealizedPnl: 5, leverage: 10,
  marginMode: "cross", ...over,
});

const rowsOf = (...overs) =>
  parseFuturesPositions({
    exchange: "bybit", available: true, positions: overs.map((o) => pos(o)),
  }).value;

// ── ⑴ ★측정★ ccxt 가 이 칸에 `None` 을 내고, ⟪진짜 0⟫ 까지 지운다 ──────────
// 이 시험은 ⟪설치된 라이브러리⟫ 를 읽는다. 없으면 ★통과한 척하지 않고 skip★ 이다.

test("바이비트는 미실현 손익을 `omit_zero` 로 내려 ⟪0⟫ 까지 `None` 이 된다", (t) => {
  if (!existsSync(VENV)) {
    t.skip("백엔드 .venv 가 없다 — 이 전제는 재지 않았다");
    return;
  }
  const bybit = readFileSync(join(VENV, "bybit.py"), "utf8");
  assert.match(
    bybit,
    /unrealisedPnl\s*=\s*self\.omit_zero\(self\.safe_string\(position,\s*'unrealisedPnl'\)\)/,
    "바이비트가 `omit_zero` 로 이 칸을 내린다는 전제가 깨졌다",
  );
  const base = readFileSync(join(VENV, "base", "exchange.py"), "utf8");
  const omit = base.slice(base.indexOf("def omit_zero"), base.indexOf("def omit_zero") + 400);
  // ★빈 글자뿐 아니라 ⟪0⟫ 도 지운다★ — 이것이 ⑵ 의 까닭이다.
  assert.match(omit, /string_number\s*==\s*''/);
  assert.match(omit, /float\(string_number\)\s*==\s*0/);
});

test("원본에는 ⟪0⟫ 과 ⟪빈 글자⟫ 가 ★둘 다★ 있다 — 그래서 가를 수 있다", (t) => {
  if (!existsSync(VENV)) {
    t.skip("백엔드 .venv 가 없다 — 이 전제는 재지 않았다");
    return;
  }
  const bybit = readFileSync(join(VENV, "bybit.py"), "utf8");
  assert.match(bybit, /"unrealisedPnl":\s*"0"/, "⟪사실인 0⟫ 을 내는 응답 예시가 있어야 한다");
  assert.match(bybit, /"unrealisedPnl":\s*""/, "⟪안 준 회⟫ 의 응답 예시가 있어야 한다");
});

test("다른 거래소의 원본 칸 이름도 실재한다 — 파서가 읽는 그 이름들이다", (t) => {
  if (!existsSync(VENV)) {
    t.skip("백엔드 .venv 가 없다 — 이 전제는 재지 않았다");
    return;
  }
  const binance = readFileSync(join(VENV, "binance.py"), "utf8");
  assert.match(binance, /safe_string\(position,\s*'unrealizedProfit'\)/);
  assert.match(binance, /safe_string\(position,\s*'unRealizedProfit'\)/);
  const okx = readFileSync(join(VENV, "okx.py"), "utf8");
  assert.match(okx, /safe_string\(position,\s*'upl'\)/);
});

// ── ⑵ 파서 — ⟪0⟫ 과 ⟪모름⟫ 을 가른다 ───────────────────────────────────────

test("거래소가 준 손익은 그대로 수다(0·음수 포함)", () => {
  const [a, b, c] = rowsOf({ unrealizedPnl: 5 }, { unrealizedPnl: 0 }, { unrealizedPnl: -1.83 });
  assert.equal(a.unrealizedPnl, 5);
  assert.equal(b.unrealizedPnl, 0);
  assert.equal(c.unrealizedPnl, -1.83);
});

test("★못 받은 손익은 `null` 이다 — 0 이 아니다★", () => {
  for (const v of [null, undefined, "", "   ", "열어볼 수 없음", NaN]) {
    const [row] = rowsOf({ unrealizedPnl: v });
    assert.equal(row.unrealizedPnl, null, `${String(v)} 는 ⟪수⟫ 가 아니다`);
  }
});

test("★통일 칸이 비어도 원본이 「0」 이면 ⟪사실인 0⟫ 이다★ — 바이비트의 그 회다", () => {
  const [row] = rowsOf({ unrealizedPnl: null, info: { unrealisedPnl: "0" } });
  assert.equal(row.unrealizedPnl, 0);
  assert.equal(positionPnlView(row.unrealizedPnl).text, "+0.00 USDT");
});

test("원본도 빈 글자면 ⟪모름⟫ 그대로다 — 지어내지 않는다", () => {
  const [row] = rowsOf({ unrealizedPnl: null, info: { unrealisedPnl: "" } });
  assert.equal(row.unrealizedPnl, null);
});

test("다른 거래소 원본 이름도 읽는다(바이낸스·OKX)", () => {
  const cases = [
    [{ unrealizedProfit: "-12.5" }, -12.5],
    [{ unRealizedProfit: "0" }, 0],
    [{ unrealizedPNL: "3.25" }, 3.25],
    [{ upl: "-0.4" }, -0.4],
  ];
  for (const [info, want] of cases) {
    const [row] = rowsOf({ unrealizedPnl: null, info });
    assert.equal(row.unrealizedPnl, want, JSON.stringify(info));
  }
});

test("원본이 아예 없는 줄도 던지지 않는다", () => {
  for (const info of [undefined, null, "문자열", 5, {}]) {
    const [row] = rowsOf({ unrealizedPnl: null, info });
    assert.equal(row.unrealizedPnl, null);
  }
});

// ── ⑶ 줄 안쪽 — 모르는 회에 「+0.00 USDT」 를 적지 않는다 ────────────────────

test("★모르는 손익은 `—` 다★ — 종전은 「+0.00 USDT」 였다", () => {
  const v = positionPnlView(null);
  assert.equal(v.known, false);
  assert.equal(v.text, UNKNOWN_TEXT);
  assert.ok(!v.text.includes("0.00"), "⟪모름⟫ 자리에 0 이 서면 안 된다");
  assert.equal(v.note, POSITION_PNL_UNKNOWN_NOTE);
  // 종전 코드가 적던 글자 — 이것이 다시 서면 이 시험이 빨개진다.
  const old = (n) => `${n >= 0 ? "+" : ""}${Number(n ?? 0).toFixed(2)} USDT`;
  assert.equal(old(null), "+0.00 USDT");
  assert.notEqual(v.text, old(null));
});

test("아는 회는 ★종전과 한 글자도 다르지 않다★", () => {
  const old = (n) => `${n >= 0 ? "+" : ""}${n.toFixed(2)} USDT`;
  for (const n of [5, 0, -1.83, 1234.5]) {
    const v = positionPnlView(n);
    assert.equal(v.known, true);
    assert.equal(v.text, old(n));
    assert.equal(v.positive, n >= 0);
    assert.equal(v.note, "");
  }
});

// ── ⑷ 합계 — 센 줄만 더하고 못 센 줄 수를 적는다 ────────────────────────────

test("전부 아는 회의 합계는 ⟪종전 그대로⟫ 다", () => {
  const rows = rowsOf({ unrealizedPnl: 5 }, { unrealizedPnl: -1.5 });
  const t = positionsPnlTotalView(rows);
  assert.equal(t.known, true);
  assert.equal(t.partial, false);
  assert.equal(t.text, "+3.50 USDT");
  assert.equal(t.partialText, "");
  assert.equal(t.title, POSITIONS_PNL_TOTAL_TITLE);
  // 종전 `reduce` 와 같은 수다.
  assert.equal(rows.reduce((s, r) => s + r.unrealizedPnl, 0), 3.5);
});

test("★못 받은 줄의 0 을 더하지 않는다★ — 종전 합계는 그 0 을 더했다", () => {
  const rows = rowsOf({ unrealizedPnl: 10 }, { unrealizedPnl: null }, { unrealizedPnl: -2 });
  const t = positionsPnlTotalView(rows);
  assert.equal(t.known, true);
  assert.equal(t.partial, true);
  assert.equal(t.knownCount, 2);
  assert.equal(t.unknownCount, 1);
  assert.equal(t.text, "+8.00 USDT");
  assert.equal(t.partialText, `${POSITIONS_PNL_PARTIAL_PREFIX} 1건`);
  // ★합계를 ⟪전부 아는 수⟫ 처럼 적지 않는다★ — 툴팁이 몇 줄을 셌는지 말한다.
  assert.ok(t.title.includes("3건"));
  assert.ok(t.title.includes("2건"));
  assert.ok(t.title.includes("1건"));
});

test("한 줄도 못 센 회는 ⟪0 USDT⟫ 가 아니라 `—` 다", () => {
  const t = positionsPnlTotalView(rowsOf({ unrealizedPnl: null }, { unrealizedPnl: "" }));
  assert.equal(t.known, false);
  assert.equal(t.text, UNKNOWN_TEXT);
  assert.ok(!t.text.includes("0.00"));
  assert.equal(t.unknownCount, 2);
  assert.equal(t.partialText, `${POSITIONS_PNL_PARTIAL_PREFIX} 2건`);
});

test("포지션이 0개인 회는 ⟪모르는 것이 0건⟫ 이라 종전처럼 「+0.00 USDT」 다", () => {
  for (const rows of [[], null, undefined]) {
    const t = positionsPnlTotalView(rows);
    assert.equal(t.known, true);
    assert.equal(t.partial, false);
    assert.equal(t.text, "+0.00 USDT");
    assert.equal(t.partialText, "");
  }
});

// ── ⑹ 배선 — 화면이 한 벌을 쓰고 사본을 두지 않는다 ─────────────────────────

test("화면에 `unrealizedPnl` 손박음 셈이 0건이다", () => {
  assert.ok(!/unrealizedPnl\.toFixed/.test(SCREEN), "화면이 손익을 직접 `toFixed` 하면 안 된다");
  assert.ok(!/unrealizedPnl\s*>=\s*0/.test(SCREEN), "화면이 부호를 직접 가르면 안 된다");
  assert.ok(!/reduce\(\(s,\s*p\)\s*=>\s*s\s*\+\s*p\.unrealizedPnl/.test(SCREEN),
    "★못 받은 줄의 0 을 더하는 종전 합계가 되살아났다★");
});

test("화면 ★두 자리★ 가 같은 합계 한 벌을 쓴다", () => {
  assert.match(SCREEN, /const\s+pnlTotal\s*=\s*positionsPnlTotalView\(positions\)/);
  // 배너 한 곳 + 「포지션 현황」 머리줄 한 곳 = 두 곳이 같은 값을 적는다.
  assert.equal((SCREEN.match(/\{pnlTotal\.text\}/g) || []).length, 2);
  assert.equal((SCREEN.match(/\{pnlTotal\.partialText\}/g) || []).length, 2);
  assert.equal((SCREEN.match(/title=\{pnlTotal\.title\}/g) || []).length, 2);
  // 줄 안쪽은 한 벌이 낸 글자를 그대로 적는다.
  assert.match(SCREEN, /const\s+posPnl\s*=\s*positionPnlView\(pos\.unrealizedPnl\)/);
  assert.match(SCREEN, /\{posPnl\.text\}/);
  assert.match(SCREEN, /\{posPnl\.note\}/);
  assert.match(SCREEN, /title=\{POSITION_PNL_TITLE\}/);
});

test("모르는 회의 글자는 ⟪받은 값과 같은 색⟫ 이 아니다", () => {
  // 손익 색 잣대가 ⟪아는가⟫ 를 먼저 묻는다 — 모르면 중립 회색이다.
  assert.match(SCREEN, /!posPnl\.known\s*\?\s*"#666688"/);
  assert.match(SCREEN, /!pnlTotal\.known\s*\?\s*"text-\[#666688\]"/);
  // 「미수신 N건」 은 ⟪사유⟫ 라 주황이다(청산가·증거금 모드와 같은 잣대).
  assert.match(SCREEN, /pnlTotal\.partialText.*[\s\S]{0,200}?text-\[#f59e0b\]/);
});

test("사유 문장을 화면에 손박음하지 않는다 — 상수 한 벌이다", () => {
  assert.ok(!SCREEN.includes(POSITION_PNL_UNKNOWN_NOTE));
  assert.ok(LIB.includes(POSITION_PNL_UNKNOWN_NOTE));
});

test("★주문 경로는 0글자 안 건드렸다★", () => {
  assert.ok(!/_LIVE_ORDER_ENABLED/.test(SCREEN));
  // 이 파일에 주문을 보내는 함수가 0개다(종전과 같은 약속).
  assert.ok(!/positionPnlView[\s\S]{0,80}order/i.test(LIB));
});

// ── ⑺ 컴플라이언스 ──────────────────────────────────────────────────────────

test("금지표현이 0건이다", () => {
  const texts = [
    POSITION_PNL_UNKNOWN_NOTE, POSITION_PNL_TITLE, POSITIONS_PNL_TOTAL_TITLE,
    POSITIONS_PNL_PARTIAL_PREFIX,
    positionsPnlTotalView(rowsOf({ unrealizedPnl: 1 }, { unrealizedPnl: null })).title,
    positionsPnlTotalView(rowsOf({ unrealizedPnl: null })).title,
  ];
  const banned = ["자동매매", "수익보장", "원금보장", "투자자문", "일임", "추천", "보장", "안전"];
  for (const t of texts) {
    for (const b of banned) {
      assert.ok(!t.includes(b), `금지표현 「${b}」 가 「${t}」 에 있다`);
    }
  }
});
