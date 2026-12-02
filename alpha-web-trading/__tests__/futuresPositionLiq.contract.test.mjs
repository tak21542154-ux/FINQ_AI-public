/**
 * futuresPositionLiq.contract.test.mjs — 웹 선물 매매화면 ★포지션 줄★ 의
 * 「청산가」·「청산까지」 가 ⟪거래소가 안 준 청산가를 0 으로 적지 않는다⟫ 는 계약(§178).
 *
 * 실행: node --test "__tests__/futuresPositionLiq.contract.test.mjs"
 *
 * ★왜 이 시험이 있는가 — BACKLOG 가 「먼저 재라」 고 남긴 자리를 쟀다★
 *  조각 `ᵈʳᵛ-ᶠᵘᵗˡⁱᑫᶻᵉʳᵒ ㊁` 는 「⟪실제로 null 이 오는가⟫ 를 0회 쟀다 · 0 이 온다고
 *  확인되면 그때 고쳐라 · 확인 못 하면 지어내지 말고 그대로 둬라」 였다.
 *  ★설치된 ccxt 4.5.64 소스로 쟀고, 온다★ — 아래 ⑴ 이 그 측정을 ⟪시험으로⟫ 잠근다.
 *  ★2026-10-27 재측정(ccxt 4.5.89)★ — OKX 의 그 길이 `safe_number` 직접호출에서
 *  `omit_zero(safe_string(...))` 로 리팩터됐다(ccxt 이슈 #29244). None 을 내는 결론은
 *  그대로이나 ⑴ 의 OKX 정규식만 새 소스 모양으로 갱신(동작 변화 없음, 시험 문구만 갱신).
 *
 * ★무엇을 지키는가★
 *  ⑴ ccxt 가 `liquidationPrice: None` 을 내는 길이 실재한다(설치된 라이브러리 대조).
 *  ⑵ `null`·0·음수가 오면 두 칸이 ★`—` 와 사유★ 다 — 종전엔 「0.0」·「100.0%」였다.
 *  ⑶ 거래소가 준 회는 ★종전과 같은 수·같은 꼴★ 이다(0글자 바뀜).
 *  ⑷ 파서가 `null` 을 ★0 으로 바꾸지 않는다★.
 *  ⑸ 배선 — 화면이 그 한 벌을 부르고 `toFixed` 로 0 을 다시 적지 않는다.
 *  ⑹ 컴플라이언스 — 이 글자들에 금지표현이 0건이다.
 */
import test from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

import {
  parseFuturesPositions,
  positionLiquidationView,
  POSITION_LIQ_CROSS_NOTE,
  POSITION_LIQ_TITLE,
  POSITION_LIQ_UNKNOWN_NOTE,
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

// ── ⑴ ★측정★ ccxt 가 `None` 을 내는 길이 실재한다 ──────────────────────────
// 이 시험은 ⟪설치된 라이브러리⟫ 를 읽는다. 없으면 건너뛴다(백엔드 venv 가 없는
// 기계가 있다) — ★그 회에 통과한 척하지 않고 skip 으로 적는다★(§178).

test("ccxt 가 청산가를 `None` 으로 내는 길이 실재한다 — 이 고침의 전제", (t) => {
  if (!existsSync(VENV)) {
    t.skip("백엔드 .venv 가 없다 — 이 전제는 재지 않았다");
    return;
  }
  const bybit = readFileSync(join(VENV, "bybit.py"), "utf8");
  const binance = readFileSync(join(VENV, "binance.py"), "utf8");
  const okx = readFileSync(join(VENV, "okx.py"), "utf8");
  const base = readFileSync(join(VENV, "base", "exchange.py"), "utf8");

  // `omit_zero` 는 빈 글자·`0` 을 `None` 으로 바꾼다.
  assert.match(base, /def omit_zero/, "ccxt 에 omit_zero 가 있다");
  assert.match(base, /if float\(string_number\) == 0:\s*\n\s*return None/,
    "omit_zero 가 0 을 None 으로 바꾼다");

  assert.match(bybit, /liquidationPrice = self\.omit_zero\(self\.safe_string\(position, 'liqPrice'\)\)/,
    "바이비트가 liqPrice 를 omit_zero 로 읽는다 — 빈 글자나 0 이면 None 이다");
  assert.ok(bybit.includes('"liqPrice":""'),
    "바이비트 응답 예시 자신이 빈 liqPrice 를 적고 있다");
  assert.match(binance, /self\.omit_zero\(self\.safe_string\(position, 'liquidationPrice'\)\)/,
    "바이낸스도 같은 omit_zero 다");
  assert.match(okx, /liquidationPriceString = self\.omit_zero\(self\.safe_string\(position, 'liqPx'\)\)/,
    "OKX 도 liqPx 를 omit_zero 로 읽는다 — 빈 글자나 0 이면 None 이다(★2026-10-27 갱신★ ccxt 4.5.89: 예전 safe_number 직접호출에서 omit_zero+safe_string 으로 리팩터됨, 이슈 #29244)");
});

test("백엔드는 ccxt 포지션을 ⟪그대로⟫ 내려준다 — 가운데서 0 으로 메우는 자리가 없다", (t) => {
  const adapter = join(BACKEND, "app", "adapters", "ccxt_adapter.py");
  const route = join(BACKEND, "app", "api", "routes", "futures.py");
  if (!existsSync(adapter) || !existsSync(route)) {
    t.skip("백엔드 소스가 없다 — 재지 않았다");
    return;
  }
  assert.match(readFileSync(adapter, "utf8"), /raw = await self\.exchange\.fetch_positions\(symbols\)/,
    "어댑터가 ccxt 포지션을 그대로 받는다");
  assert.ok(!/liquidation/i.test(readFileSync(route, "utf8")),
    "라우트가 청산가 칸을 손대지 않는다(그대로 싣는다)");
});

// ── ⑵ 값이 아닌 청산가에 0 을 적지 않는다 ───────────────────────────────────

test("청산가가 값이 아니면 두 칸이 `—` 다 — 종전엔 「0.0」·「100.0%」였다", () => {
  for (const bad of [null, undefined, 0, "0", "", -1, NaN, "abc", {}]) {
    const v = positionLiquidationView(bad, 81500, "isolated");
    assert.equal(v.known, false, `청산가 ${String(bad)}`);
    assert.equal(v.priceText, UNKNOWN_TEXT, `청산가 ${String(bad)}`);
    assert.equal(v.distText, UNKNOWN_TEXT, `청산가 ${String(bad)} — 거리도 적지 않는다`);
    assert.notEqual(v.distText, "100.0%", "종전의 그 거짓 수를 적지 않는다");
    assert.ok(v.note.length > 0, "사유를 적는다");
  }
});

test("교차 증거금 회는 ⟪교차라서 안 올 수 있다⟫ 를 적는다", () => {
  const cross = positionLiquidationView(null, 81500, "cross");
  assert.equal(cross.note, POSITION_LIQ_CROSS_NOTE);
  assert.match(cross.note, /교차 증거금/);
  assert.match(cross.note, /거래소 화면에서 확인/);
});

test("격리·모르는 모드는 ⟪거래소가 안 줬다⟫ 를 적는다", () => {
  for (const mode of ["isolated", "", undefined, null, "ISO"]) {
    const v = positionLiquidationView(null, 81500, mode);
    assert.equal(v.note, POSITION_LIQ_UNKNOWN_NOTE, `모드 ${String(mode)}`);
  }
  // 대소문자·공백이 섞여 와도 교차는 교차다(서버가 `Cross` 로 줄 수 있다).
  assert.equal(positionLiquidationView(null, 81500, " Cross ").note, POSITION_LIQ_CROSS_NOTE);
});

test("마크가만 값이 아니면 ★거리만★ `—` 다 — 청산가는 그대로 적는다", () => {
  const v = positionLiquidationView(73000, 0, "cross");
  assert.equal(v.known, true);
  assert.equal(v.priceText, "73000.0");
  assert.equal(v.distText, UNKNOWN_TEXT);
  assert.equal(v.note, "", "아는 회에 없는 경고를 띄우지 않는다");
});

// ── ⑶ 거래소가 준 회는 종전과 ★같은 수★ 다 ─────────────────────────────────

test("청산가를 준 회는 종전과 같은 수·같은 꼴이다(0글자 바뀜)", () => {
  const v = positionLiquidationView(73000, 81500, "cross");
  assert.equal(v.known, true);
  assert.equal(v.priceText, (73000).toFixed(1), "종전 `toFixed(1)` 그대로다");
  assert.equal(v.distText, `${(((81500 - 73000) / 81500) * 100).toFixed(1)}%`,
    "종전 거리 셈과 한 자리도 다르지 않다");
  assert.equal(v.note, "");
});

test("청산가가 마크가보다 위인 회(숏)도 종전 셈 그대로다", () => {
  const v = positionLiquidationView(90000, 81500, "isolated");
  assert.equal(v.known, true);
  assert.equal(v.distText, `${(((81500 - 90000) / 81500) * 100).toFixed(1)}%`);
  assert.ok(v.distText.startsWith("-"), "부호를 숨기지 않는다");
});

// ── ⑷ 파서가 `null` 을 0 으로 바꾸지 않는다 ─────────────────────────────────

test("파서가 청산가 `null` 을 ★`null` 로★ 남긴다 — 0 으로 메우지 않는다", () => {
  const ans = parseFuturesPositions({
    exchange: "bybit", available: true,
    positions: [pos({ liquidationPrice: null }), pos({ symbol: "ETH/USDT:USDT" })],
  });
  assert.equal(ans.known, true);
  assert.equal(ans.value[0].liquidationPrice, null, "null 이 0 이 되면 화면이 또 0 을 적는다");
  assert.equal(ans.value[1].liquidationPrice, 73000, "준 값은 그대로다");
});

test("파서가 0·빈값·음수도 `null` 로 둔다 — 가격이 아닌 수다", () => {
  for (const bad of [0, "0", "", -5, "x"]) {
    const ans = parseFuturesPositions({
      exchange: "bybit", available: true, positions: [pos({ liquidationPrice: bad })],
    });
    assert.equal(ans.value[0].liquidationPrice, null, `청산가 ${String(bad)}`);
  }
});

test("파서가 넘긴 줄을 그대로 한 벌에 꽂으면 `—` 가 나온다(끝에서 끝까지)", () => {
  const ans = parseFuturesPositions({
    exchange: "bybit", available: true, positions: [pos({ liquidationPrice: null })],
  });
  const row = ans.value[0];
  const v = positionLiquidationView(row.liquidationPrice, row.markPrice, row.marginMode);
  assert.equal(v.priceText, UNKNOWN_TEXT);
  assert.equal(v.distText, UNKNOWN_TEXT);
  assert.equal(v.note, POSITION_LIQ_CROSS_NOTE);
});

// ── ⑸ 배선 — 화면이 한 벌을 부른다 ─────────────────────────────────────────

test("화면이 그 한 벌을 부르고, 사본 판정을 두지 않는다", () => {
  assert.ok(SCREEN.includes("positionLiquidationView("), "화면이 한 벌을 부른다");
  assert.ok(!/pos\.liquidationPrice\.toFixed/.test(SCREEN),
    "포지션 줄이 청산가를 다시 수로 적지 않는다");
  assert.ok(!/distToLiq/.test(SCREEN), "화면에 사본 거리 셈이 남아 있다");
  assert.ok(!/pos\.liquidationPrice\) \/ pos\.markPrice/.test(SCREEN), "사본 셈 0개");
});

test("두 칸과 사유 줄이 그 한 벌의 값을 쓴다", () => {
  assert.ok(SCREEN.includes("{posLiq.priceText}"), "청산가 칸이 한 벌의 글자다");
  assert.ok(SCREEN.includes("{posLiq.distText}"), "청산까지 칸이 한 벌의 글자다");
  assert.ok(SCREEN.includes("{posLiq.note && ("), "사유 줄은 ⟪모르는 회에만⟫ 선다");
  assert.ok(SCREEN.includes("{posLiq.note}</div>"), "사유 글자도 한 벌이다");
  assert.ok(SCREEN.includes("title={POSITION_LIQ_TITLE}"), "라벨 툴팁도 상수다");
});

test("모르는 회의 수 자리는 ⟪받은 값과 같은 색⟫ 이 아니다", () => {
  // 주황·초록은 ⟪받은 값⟫ 의 색이다 — `—` 를 그 색으로 세우지 않는다.
  assert.ok(SCREEN.includes('posLiq.known ? "text-[#f59e0b]" : "text-[#666688]"'),
    "청산가 칸 색이 판정을 따른다");
  assert.ok(SCREEN.includes('posLiq.known ? "text-[#10b981]" : "text-[#666688]"'),
    "청산까지 칸 색이 판정을 따른다");
});

test("화면에 손박음 사유 문장이 0건이다", () => {
  for (const frag of ["거래소 화면에서 확인", "교차 증거금 포지션은"]) {
    assert.ok(!SCREEN.includes(frag), `화면이 「${frag}」 를 다시 적는다 — 한 벌에서만 낸다`);
  }
});

// ── ⑹ 컴플라이언스 ─────────────────────────────────────────────────────────

test("금지표현이 0건이다", () => {
  const texts = [POSITION_LIQ_UNKNOWN_NOTE, POSITION_LIQ_CROSS_NOTE, POSITION_LIQ_TITLE];
  for (const banned of ["자동매매", "수익보장", "원금보장", "투자자문", "일임", "추천", "보장", "안전"]) {
    for (const t of texts) {
      assert.ok(!t.includes(banned), `「${banned}」 가 「${t}」 에 있다`);
    }
  }
});
