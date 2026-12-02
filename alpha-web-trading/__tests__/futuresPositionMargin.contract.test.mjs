/**
 * futuresPositionMargin.contract.test.mjs — 웹 선물 매매화면 ★포지션 줄★ 의
 * 「증거금 모드」·「레버리지」·「진입가」·「마크가」 가 ⟪거래소가 안 준 값을 단정하지
 * 않는다⟫ 는 계약(§178).
 *
 * 실행: node --test "__tests__/futuresPositionMargin.contract.test.mjs"
 *
 * ★왜 이 시험이 있는가 — BACKLOG 가 「집기 전에 재라」 고 남긴 자리를 쟀다★
 *  조각 `ᵈʳᵛ-ᶠᵘᵗˡⁱᑫᶻᵉʳᵒ ㊁-2` 는 「같은 줄의 ⟪다른 칸⟫(`entryPrice`·`markPrice`·
 *  `contracts`·`leverage`)은 아직 `num()`(=`null → 0`)이다 — ccxt 가 그 넷에도
 *  `None` 을 내는지 세고 ★내지 않는다면 고치지 마라★」 였다.
 *  ★설치된 ccxt 4.5.64 소스로 넷을 다 쟀다★(2026-10-27 ccxt 4.5.89 로 재측정 — 결론 변화
 *  없음, `leverage` 정규식만 omit_zero 리팩터 반영해 갱신) ::
 *    · `marginMode` → 바이비트가 ⟪언제나⟫ `None`(조건 없는 리터럴) ⇒ 고쳤다.
 *    · `markPrice`·`entryPrice` → `omit_zero` 로 `None` 이 온다 ⇒ 고쳤다.
 *    · `leverage` → 바이낸스가 ⟪없을 때의 갈래⟫ 를 스스로 갖고 있다 ⇒ 고쳤다.
 *    · `contracts` → ★0 이 올 수 없다★ 백엔드가 걸러 낸다 ⇒ ★고치지 않았다★.
 *
 * ★무엇을 지키는가★
 *  ⑴ ccxt 가 그 세 칸에 `None` 을 내는 길이 실재한다(설치된 라이브러리 대조).
 *  ⑵ 모르는 증거금 모드를 ★「격리」 라고 적지 않는다★ — 종전엔 바이비트 전부 「격리」였다.
 *  ⑶ 모르는 레버리지·진입가·마크가를 ★「0x」·「0.0」 이라고 적지 않는다★.
 *  ⑷ 거래소가 준 회는 ★종전과 같은 글자★ 다(0글자 바뀜).
 *  ⑸ `contracts` 는 ⟪걸러져 오므로⟫ 건드리지 않았다(없는 문제를 만들지 않는다).
 *  ⑹ 배선 — 화면이 그 한 벌을 부르고 `toFixed` 로 0 을 다시 적지 않는다.
 *  ⑺ 컴플라이언스 — 이 글자들에 금지표현이 0건이다.
 */
import test from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

import {
  parseFuturesPositions,
  positionLeverageText,
  positionMarginModeView,
  positionPriceText,
  POSITION_LEVERAGE_TITLE,
  POSITION_MARGIN_TITLE,
  POSITION_MARGIN_UNKNOWN_TEXT,
  POSITION_PRICE_TITLE,
} from "../src/lib/futuresAccount.ts";
import { UNKNOWN_TEXT } from "../src/lib/futuresTickers.ts";

const HERE = dirname(fileURLToPath(import.meta.url));
const read = (...p) => readFileSync(join(HERE, "..", ...p), "utf8");
const SCREEN = read("src", "components", "FuturesTrading.tsx");
const BACKEND = join(HERE, "..", "..", "alpha-backend");
const VENV = join(BACKEND, ".venv", "Lib", "site-packages", "ccxt");

const pos = (over = {}) => ({
  symbol: "BTC/USDT:USDT", side: "long", contracts: 0.01, entryPrice: 81000,
  markPrice: 81500, liquidationPrice: 73000, unrealizedPnl: 5, leverage: 10,
  marginMode: "cross", ...over,
});

const rowOf = (over = {}) =>
  parseFuturesPositions({ exchange: "bybit", available: true, positions: [pos(over)] }).value[0];

// ── ⑴ ★측정★ ccxt 가 그 칸들에 `None` 을 내는 길이 실재한다 ────────────────
// 이 시험은 ⟪설치된 라이브러리⟫ 를 읽는다. 없으면 ★통과한 척하지 않고 skip★ 이다.

test("바이비트는 증거금 모드를 ⟪언제나⟫ 안 준다 — 이 고침의 전제", (t) => {
  if (!existsSync(VENV)) {
    t.skip("백엔드 .venv 가 없다 — 이 전제는 재지 않았다");
    return;
  }
  const bybit = readFileSync(join(VENV, "bybit.py"), "utf8");
  // 조건 없는 리터럴이다 — 응답이 무엇이든 `None` 이 간다.
  assert.match(bybit, /'marginMode': None,\s*#\s*tradeMode was deprecated/,
    "바이비트 parse_position 이 marginMode 를 조건 없이 None 으로 둔다");
  // OKX·바이낸스는 ⟪실값⟫ 을 준다 — 그래서 이 고침은 ⟪모르는 회만⟫ 건드린다.
  const okx = readFileSync(join(VENV, "okx.py"), "utf8");
  const binance = readFileSync(join(VENV, "binance.py"), "utf8");
  assert.match(okx, /marginMode = self\.safe_string\(position, 'mgnMode'\)/,
    "OKX 는 mgnMode 로 실값을 준다");
  assert.match(binance, /marginMode = self\.safe_string\(position, 'marginType'\)/,
    "바이낸스는 marginType 으로 실값을 준다");
});

test("ccxt 가 진입가·마크가·레버리지에도 `None` 을 내는 길이 있다", (t) => {
  if (!existsSync(VENV)) {
    t.skip("백엔드 .venv 가 없다 — 이 전제는 재지 않았다");
    return;
  }
  const bybit = readFileSync(join(VENV, "bybit.py"), "utf8");
  const binance = readFileSync(join(VENV, "binance.py"), "utf8");
  // 진입가 — 바이비트가 omit_zero 로 읽는다(빈 글자·0 → None).
  assert.match(bybit, /entryPrice = self\.omit_zero\(self\.safe_string_n\(position, \['entryPrice', 'avgPrice', 'avgEntryPrice'\]\)\)/,
    "바이비트 진입가가 omit_zero 다");
  // 마크가 — 바이낸스가 같은 omit_zero 다.
  assert.match(binance, /markPrice = self\.parse_number\(self\.omit_zero\(self\.safe_string\(position, 'markPrice'\)\)\)/,
    "바이낸스 마크가가 omit_zero 다");
  // 레버리지 — 라이브러리 자신이 ⟪없을 때⟫ 의 갈래를 갖고 있다.
  // ★2026-10-27 재측정(ccxt 4.5.89)★ `fetch_positions()` 기본 경로(`fetchPositions`
  // 옵션 미지정 시 'positionRisk')가 쓰는 `parse_position_risk` 에서 omit_zero 로
  // 리팩터됐다(이슈 #29244, portfolio-margin 계정이 레버리지 "0"을 줄 수 있어서) —
  // ⟪없을 때 갈래⟫ 자체는 그대로 남아 있다(갈래 유무가 이 시험의 전제, 동작 변화 없음).
  assert.match(binance,
    /leverageString = self\.omit_zero\(self\.safe_string\(position, 'leverage'\)\)[^\n]*\n\s*if leverageString is not None:/,
    "바이낸스가 leverage 가 없는 회를 스스로 갈라 둔다");
});

test("백엔드는 ⟪수량 0⟫ 만 걸러 ccxt 포지션을 그대로 싣는다", (t) => {
  const adapter = join(BACKEND, "app", "adapters", "ccxt_adapter.py");
  if (!existsSync(adapter)) {
    t.skip("백엔드 소스가 없다 — 재지 않았다");
    return;
  }
  const src = readFileSync(adapter, "utf8");
  assert.match(src, /raw = await self\.exchange\.fetch_positions\(symbols\)/,
    "어댑터가 ccxt 포지션을 그대로 받는다");
  // ★이것이 `contracts` 를 ⟪고치지 않은⟫ 근거다★
  assert.match(src, /\[p for p in raw if float\(p\.get\("contracts", 0\) or 0\) != 0\]/,
    "수량 0·None 은 화면에 닿지 않는다 — 그래서 contracts 는 number 로 둔다");
});

// ── ⑵ 모르는 증거금 모드를 「격리」 라고 적지 않는다 ────────────────────────

test("증거금 모드를 모르면 ★「격리」 가 아니라 사유★ 를 적는다", () => {
  for (const bad of [null, undefined, "", "   ", "unknown", 0, {}, "ISO"]) {
    const v = positionMarginModeView(bad);
    assert.equal(v.known, false, `모드 ${String(bad)}`);
    assert.equal(v.text, POSITION_MARGIN_UNKNOWN_TEXT, `모드 ${String(bad)}`);
    assert.notEqual(v.text, "격리", "종전의 그 거짓말을 적지 않는다");
    assert.notEqual(v.text, "교차", "반대쪽으로도 단정하지 않는다");
    assert.equal(v.title, POSITION_MARGIN_TITLE);
  }
});

test("거래소가 말한 회는 ★종전과 같은 두 글자★ 다", () => {
  assert.equal(positionMarginModeView("cross").text, "교차");
  assert.equal(positionMarginModeView("isolated").text, "격리");
  assert.equal(positionMarginModeView("cross").known, true);
  assert.equal(positionMarginModeView("isolated").known, true);
  // 대소문자·공백이 섞여 와도 같은 답이다(서버가 `Cross` 로 줄 수 있다).
  assert.equal(positionMarginModeView(" Cross ").text, "교차");
  assert.equal(positionMarginModeView("ISOLATED").text, "격리");
});

test("파서가 모르는 모드를 `null` 로 둔다 — 빈 글자로 흘리지 않는다", () => {
  assert.equal(rowOf({ marginMode: null }).marginMode, null);
  assert.equal(rowOf({ marginMode: "unknown" }).marginMode, null);
  assert.equal(rowOf({ marginMode: "cross" }).marginMode, "cross");
  assert.equal(rowOf({ marginMode: "isolated" }).marginMode, "isolated");
});

test("바이비트 모양(모드 없음)이 끝에서 끝까지 사유로 나온다", () => {
  const row = rowOf({ marginMode: null });
  const v = positionMarginModeView(row.marginMode);
  assert.equal(v.known, false);
  assert.equal(v.text, POSITION_MARGIN_UNKNOWN_TEXT);
});

// ── ⑶ 모르는 레버리지·진입가·마크가에 0 을 적지 않는다 ─────────────────────

test("레버리지를 모르면 ★「0x」 가 아니라 `—`★ 다", () => {
  for (const bad of [null, undefined, 0, "0", "", -3, NaN, "abc", {}]) {
    assert.equal(positionLeverageText(bad), UNKNOWN_TEXT, `레버리지 ${String(bad)}`);
    assert.notEqual(positionLeverageText(bad), "0x", "종전의 그 거짓 배수를 적지 않는다");
  }
});

test("진입가·마크가를 모르면 ★「0.0」 이 아니라 `—`★ 다", () => {
  for (const bad of [null, undefined, 0, "0", "", -1, NaN, "abc", {}]) {
    assert.equal(positionPriceText(bad), UNKNOWN_TEXT, `가격 ${String(bad)}`);
    assert.notEqual(positionPriceText(bad), "0.0", "종전의 그 거짓 수를 적지 않는다");
  }
});

test("파서가 진입가·마크가·레버리지 `null` 을 ★`null` 로★ 남긴다", () => {
  const row = rowOf({ entryPrice: null, markPrice: null, leverage: null });
  assert.equal(row.entryPrice, null, "null 이 0 이 되면 화면이 또 0 을 적는다");
  assert.equal(row.markPrice, null);
  assert.equal(row.leverage, null);
});

test("`contracts` 는 종전 그대로 수다 — 걸러져 오는 칸이라 안 건드렸다", () => {
  assert.equal(rowOf({ contracts: 0.25 }).contracts, 0.25);
  assert.equal(rowOf({ contracts: "0.25" }).contracts, 0.25);
  // 미실현 손익도 그대로다 — 0 이 ⟪뜻 있는 값⟫ 인 칸이다(손익 0원은 사실이다).
  assert.equal(rowOf({ unrealizedPnl: 0 }).unrealizedPnl, 0);
});

// ── ⑷ 거래소가 준 회는 종전과 ★같은 글자★ 다 ──────────────────────────────

test("준 값은 종전과 한 글자도 다르지 않다", () => {
  assert.equal(positionLeverageText(10), "10x", "종전 `{pos.leverage}x` 그대로다");
  assert.equal(positionLeverageText("10"), "10x");
  assert.equal(positionPriceText(81000), (81000).toFixed(1), "종전 `toFixed(1)` 그대로다");
  assert.equal(positionPriceText(81500.46), (81500.46).toFixed(1));
  assert.equal(positionPriceText("81500.46"), (81500.46).toFixed(1));
});

// ── ⑹ 배선 — 화면이 한 벌을 부른다 ────────────────────────────────────────

test("화면이 그 한 벌을 부르고, 사본 판정을 두지 않는다", () => {
  for (const call of ["positionMarginModeView(", "positionLeverageText(", "positionPriceText("]) {
    assert.ok(SCREEN.includes(call), `화면이 ${call} 를 부른다`);
  }
  assert.ok(!/pos\.entryPrice\.toFixed/.test(SCREEN), "진입가를 다시 수로 적지 않는다");
  assert.ok(!/pos\.markPrice\.toFixed/.test(SCREEN), "마크가를 다시 수로 적지 않는다");
  assert.ok(!/\{pos\.leverage\}x/.test(SCREEN), "레버리지 배지가 날값을 적지 않는다");
  assert.ok(!/pos\.marginMode === "cross"/.test(SCREEN),
    "포지션 줄에 ⟪모르면 격리⟫ 라는 사본 판정이 남아 있다");
});

test("세 칸이 그 한 벌의 글자를 쓰고, 툴팁도 상수다", () => {
  assert.ok(SCREEN.includes("{posMargin.text}"), "증거금 모드 배지가 한 벌의 글자다");
  assert.ok(SCREEN.includes("{posLev}"), "레버리지 배지가 한 벌의 글자다");
  assert.ok(SCREEN.includes("{posEntry}"), "진입가 칸이 한 벌의 글자다");
  assert.ok(SCREEN.includes("{posMark}"), "마크가 칸이 한 벌의 글자다");
  assert.ok(SCREEN.includes("title={posMargin.title}"), "증거금 모드 툴팁이 상수다");
  assert.ok(SCREEN.includes("title={POSITION_LEVERAGE_TITLE}"), "레버리지 툴팁이 상수다");
  assert.ok(SCREEN.includes("title={POSITION_PRICE_TITLE}"), "가격 라벨 툴팁이 상수다");
});

test("모르는 회의 글자는 ⟪받은 값과 같은 색⟫ 이 아니다", () => {
  assert.ok(SCREEN.includes('posLev === UNKNOWN_TEXT ? "bg-[#1e1e3a] text-[#666688]" : "bg-[#7c3aed]/20 text-[#a78bfa]"'),
    "레버리지 배지 색이 판정을 따른다");
  assert.ok(SCREEN.includes('posMargin.known ? "text-[#666688]" : "text-[#f59e0b]"'),
    "증거금 모드 글자 색이 판정을 따른다");
  assert.ok(SCREEN.includes('posEntry === UNKNOWN_TEXT ? "text-[#666688]" : ""'),
    "진입가 칸 색이 판정을 따른다");
  assert.ok(SCREEN.includes('posMark === UNKNOWN_TEXT ? "text-[#666688]" : ""'),
    "마크가 칸 색이 판정을 따른다");
});

test("화면에 손박음 사유 문장이 0건이다", () => {
  for (const frag of ["증거금 모드 미수신", "내려주지 않습니다", "받지 못한 회에는"]) {
    assert.ok(!SCREEN.includes(frag), `화면이 「${frag}」 를 다시 적는다 — 한 벌에서만 낸다`);
  }
});

test("고객이 고른 ⟪주문 쪽⟫ 교차·격리 글자는 0글자 안 바뀐다", () => {
  // 오른쪽 카드의 그 줄은 ⟪거래소가 준 값⟫ 이 아니라 ⟪고객이 방금 고른 값⟫ 이다 —
  // 거기에 「미수신」 을 세우면 그것이 거짓말이다.
  assert.ok(SCREEN.includes('레버리지 {leverage}x · {marginMode === "cross" ? "교차" : "격리"}'),
    "주문 패널의 그 줄은 종전 그대로여야 한다");
});

// ── ⑺ 컴플라이언스 ────────────────────────────────────────────────────────

test("금지표현이 0건이다", () => {
  const texts = [POSITION_MARGIN_UNKNOWN_TEXT, POSITION_MARGIN_TITLE, POSITION_PRICE_TITLE,
    POSITION_LEVERAGE_TITLE];
  for (const banned of ["자동매매", "수익보장", "원금보장", "투자자문", "일임", "추천", "보장", "안전"]) {
    for (const t of texts) {
      assert.ok(!t.includes(banned), `「${banned}」 가 「${t}」 에 있다`);
    }
  }
});
