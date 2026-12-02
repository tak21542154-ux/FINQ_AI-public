/**
 * orderbookDepth.contract.test.mjs — 코인 호가창 한 줄이 ★쌓인 수량을 정직하게
 * 적고★, 깊이 막대가 ⟪줄 사이의 차이⟫ 에 비례한다는 계약.
 *
 * 실행: node --test "__tests__/orderbookDepth.contract.test.mjs"
 *
 * ★이 테스트가 지키는 것★
 *  ⑴ 0 이 아닌 수량을 ★0 이라고 적지 않는다★(종전 `toFixed(3)` 가 그랬다).
 *  ⑵ 큰 수량은 3자리로 끊어 적고, 쓸모 없는 소수점을 붙이지 않는다.
 *  ⑶ 수량으로 읽을 수 없는 값은 ⟪0⟫ 과 다른 글자다.
 *  ⑷ 막대는 ⟪지금 보이는 줄들 중 가장 두꺼운 칸⟫ 에 비례한다(매도·매수를 함께).
 *  ⑸ 모르면 0 폭이고, 있는 것은 0픽셀이 아니고, 종전과 같은 80% 를 넘지 않는다.
 *  ⑹ 배선 — 화면이 ★옛 `toFixed(3)`·`quantity * 10` 을 0곳★ 쓰고 한 벌을 쓴다.
 *  ⑺ `parseOrderbookSides` 가 ★작은 수량을 버리지 않는다★ — 즉 종전 「0.000」 은
 *     ⟪걸러진 것⟫ 이 아니라 ⟪0 이라고 적힌 것⟫ 이었다(이 결함의 뿌리).
 */
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

import {
  orderbookDepthMax,
  orderbookDepthPct,
  orderbookQtyText,
  coinQtyFractionDigits,
  DEPTH_MAX_PCT,
  DEPTH_MIN_PCT,
  QTY_BELOW_MIN_TEXT,
  QTY_MAX_DECIMALS,
  QTY_UNKNOWN_TEXT,
} from "../src/lib/orderbookDepth.ts";
import { parseOrderbookSides } from "../src/lib/cryptoOrderbook.ts";

const HERE = dirname(fileURLToPath(import.meta.url));
const read = (...p) => readFileSync(join(HERE, "..", ...p), "utf8");
const SCREEN = read("src", "components", "CryptoTrading.tsx");
const WEB_LIB_SRC = read("src", "lib", "orderbookDepth.ts");

// ── ⑴ 0 이 아닌 것을 0 이라고 적지 않는다 ────────────────────────────────────

test("종전 `toFixed(3)` 가 「0.000」 으로 적던 BTC 호가 한 칸을 그 수대로 적는다", () => {
  // 종전 글자를 못박아 둔다 — 이 결함이 되살아나면 두 단정이 함께 깨진다.
  assert.equal((0.0004).toFixed(3), "0.000");
  assert.equal(orderbookQtyText(0.0004), "0.0004");
});

test("1 미만은 ⟪유효숫자 4자리⟫ 까지 적는다 — 폰·PC 와 같은 잣대다", () => {
  assert.equal(orderbookQtyText(0.05), "0.05");
  assert.equal(orderbookQtyText(0.5), "0.5");
  assert.equal(orderbookQtyText(0.00123), "0.00123");
  // 종전 웹 잣대(첫 유효숫자 아래 두 자리)가 깎던 자리 — 업비트 KRW-BTC 실측값이다.
  assert.equal(orderbookQtyText(0.05672272), "0.05672");
  assert.equal(orderbookQtyText(0.00004509), "0.00004509");
  assert.equal(orderbookQtyText(0.0012), "0.0012");
});

test("8자리로도 0 이 되는 수량은 「0」 이 아니라 ⟪0 보다 작다⟫ 고 적는다", () => {
  assert.equal(orderbookQtyText(1e-12), QTY_BELOW_MIN_TEXT);
  assert.notEqual(orderbookQtyText(1e-12), "0");
  // 최소 단위(8자리) 자체는 그대로 적힌다.
  assert.equal(orderbookQtyText(1e-8), "0.00000001");
  assert.equal(QTY_MAX_DECIMALS, 8);
});

test("서버가 ⟪정말로 0⟫ 이라고 준 칸은 「0」 이다 — 지어낸 0 과 글자가 다르다", () => {
  assert.equal(orderbookQtyText(0), "0");
  assert.notEqual(orderbookQtyText(0), QTY_BELOW_MIN_TEXT);
});

// ── ⑵ 큰 수량 ────────────────────────────────────────────────────────────────

test("1,000 이상은 3자리로 끊고 소수점을 붙이지 않는다", () => {
  assert.equal(orderbookQtyText(2000000), "2,000,000");
  assert.equal(orderbookQtyText(1234.56), "1,235");
  assert.equal(orderbookQtyText(7057949713.19), "7,057,949,713");
});

test("1 이상도 ⟪유효숫자 4자리⟫ 다 — 꼬리 0 을 붙이지 않는다", () => {
  assert.equal(orderbookQtyText(1.50406974), "1.504");
  assert.equal(orderbookQtyText(12.3456), "12.35");
  assert.equal(orderbookQtyText(999.5), "999.5");
  assert.equal(orderbookQtyText(1), "1");
});

// ── ⑶ 모르는 값 ──────────────────────────────────────────────────────────────

test("수량으로 읽을 수 없는 값은 ⟪0⟫ 과 다른 글자다", () => {
  for (const v of [NaN, Infinity, -1, "", null, undefined, {}, "abc"]) {
    assert.equal(orderbookQtyText(v), QTY_UNKNOWN_TEXT);
  }
  assert.notEqual(QTY_UNKNOWN_TEXT, "0");
});

test("숫자 꼴 문자열은 수량으로 읽는다(REST·소켓이 문자열을 줄 수 있다)", () => {
  assert.equal(orderbookQtyText("0.0004"), "0.0004");
});

// ── ⑷ 막대의 기준 ────────────────────────────────────────────────────────────

test("기준은 매도·매수를 함께 센 가장 두꺼운 칸이다", () => {
  const sides = {
    asks: [{ price: 2, quantity: 0.4 }],
    bids: [{ price: 1, quantity: 1.6 }],
  };
  assert.equal(orderbookDepthMax(sides), 1.6);
});

test("줄이 없거나 모양이 아니면 기준은 0 이다", () => {
  assert.equal(orderbookDepthMax(null), 0);
  assert.equal(orderbookDepthMax(undefined), 0);
  assert.equal(orderbookDepthMax({ asks: [], bids: [] }), 0);
  assert.equal(orderbookDepthMax({ asks: [{ price: 1, quantity: NaN }], bids: [] }), 0);
});

// ── ⑸ 막대의 폭 ──────────────────────────────────────────────────────────────

test("가장 두꺼운 칸이 종전과 같은 80% 이고, 그보다 넓어지지 않는다", () => {
  assert.equal(DEPTH_MAX_PCT, 80);
  assert.equal(orderbookDepthPct(1.6, 1.6), 80);
  assert.equal(orderbookDepthPct(99, 1.6), 80);
});

test("절반인 칸은 절반 폭이다 — ★종전 코드는 이 차이를 0건 말했다★", () => {
  assert.equal(orderbookDepthPct(0.8, 1.6), 40);
  // 종전 식: BTC 는 전부 0픽셀 · 알트는 전부 포화였다.
  assert.equal(Math.min(80, 0.05 * 10), 0.5);
  assert.equal(Math.min(80, 50000 * 10), 80);
  assert.equal(Math.min(80, 0.8 * 10), 8);
  // 같은 입력을 한 벌로 재면 ⟪줄 사이의 차이⟫ 가 나온다.
  assert.equal(orderbookDepthPct(0.05, 0.05), 80);
});

test("있는 것은 0픽셀이 아니다 — 아주 작은 칸에도 최소 폭을 준다", () => {
  assert.equal(DEPTH_MIN_PCT, 2);
  assert.equal(orderbookDepthPct(1e-9, 100), DEPTH_MIN_PCT);
  assert.ok(orderbookDepthPct(1e-9, 100) > 0);
});

test("모르거나 0 인 칸은 0 폭이다 — 모르는 것을 그리지 않는다", () => {
  assert.equal(orderbookDepthPct(0, 1.6), 0);
  assert.equal(orderbookDepthPct(1, 0), 0);
  assert.equal(orderbookDepthPct(NaN, 1.6), 0);
  assert.equal(orderbookDepthPct(1, NaN), 0);
  assert.equal(orderbookDepthPct(-1, 1.6), 0);
});

// ── ⑹ 배선 ───────────────────────────────────────────────────────────────────

test("화면은 옛 `toFixed(3)` 수량과 `quantity * 10` 막대를 0곳 쓴다", () => {
  assert.equal(SCREEN.includes("quantity.toFixed(3)"), false);
  assert.equal(SCREEN.includes("quantity * 10"), false);
  assert.equal(SCREEN.includes("Math.min(80,"), false);
});

test("화면은 한 벌을 가져와 호가 줄 ★두 자리(매도·매수)★ 에 모두 쓴다", () => {
  assert.ok(SCREEN.includes('from "@/lib/orderbookDepth"'));
  assert.equal((SCREEN.match(/orderbookQtyText\(/g) || []).length, 2); // 매도 1 + 매수 1 (import 문은 괄호가 0개다)
  assert.equal((SCREEN.match(/orderbookDepthPct\(/g) || []).length, 2);
});

test("기준값은 ⟪그리는 줄⟫ 에서만 센다 — 호가가 없는 회에는 null 을 넘긴다", () => {
  assert.ok(SCREEN.includes('orderbookDepthMax(obView.kind === "rows" ? obView : null)'));
});

// ── ⑺ 뿌리 — 작은 수량은 걸러진 것이 아니었다 ───────────────────────────────

test("`parseOrderbookSides` 는 0.0004 를 ★정상 호가로 통과시킨다★", () => {
  const sides = parseOrderbookSides({
    asks: [{ price: 160000000, quantity: 0.0004 }],
    bids: [{ price: 159000000, size: 0.0004 }],
  });
  assert.equal(sides.asks.length, 1);
  assert.equal(sides.bids.length, 1);
  assert.equal(sides.asks[0].quantity, 0.0004);
  // ⇒ 종전 「0.000」 은 ⟪걸러진 칸⟫ 이 아니라 ⟪0 이라고 적힌 칸⟫ 이었다.
  assert.equal(orderbookQtyText(sides.asks[0].quantity), "0.0004");
});

// ── ⑻ 세 기기가 ★같은 호가를 같은 글자로★ 적는다 ───────────────────────────
//
// 웹은 별도 저장소라 폰·PC 소스를 import 할 수 없다. 그래서 ⟪폰 소스를 글자로
// 읽어⟫ 웹 사본과 맞댄다. `scripts/check_qty_text_parity.py` 의 「코인 잔량
// 자릿수(웹↔폰)」 쌍이 같은 일을 하고, 이 계약은 거기에 ★답까지★ 더한다 —
// 식이 같아도 로케일·꼬리 0 처리가 다르면 고객이 읽는 글자는 갈린다.

const MOBILE_COIN_PRICE_TEXT = readFileSync(
  join(HERE, "..", "..", "alpha-mobile", "src", "lib", "coinPriceText.ts"),
  "utf8",
);

/** 선언 줄부터 첫 빈 줄 앞까지. 세미콜론·공백은 정규화한다(파이썬 검사와 같은 범위·같은 잣대). */
function snippet(source, decl) {
  const lines = source.replace(/\r\n/g, "\n").split("\n");
  const i = lines.findIndex((l) => l.trim().startsWith(decl));
  assert.ok(i >= 0, "소스에서 `" + decl + "` 를 못 찾았다 — 이름을 바꿨다면 이 계약도 함께 바꿔라");
  const out = [];
  for (const l of lines.slice(i)) {
    if (!l.trim()) break;
    out.push(l.trim().replace(/;\s*\/\//, " //").replace(/;$/, ""));
  }
  return out.join(" ").replace(/\s+/g, " ");
}

test("자릿수 함수의 본문이 폰 사본과 ★글자까지★ 같다", () => {
  const decl = "export function coinQtyFractionDigits";
  assert.equal(snippet(WEB_LIB_SRC, decl), snippet(MOBILE_COIN_PRICE_TEXT, decl));
});

test("폰 `formatCoinQty` 와 ★같은 글자★ 를 적는다 — 1 미만이 갈려 있던 자리다", () => {
  // 폰 사본의 표기 규칙(`formatCoinQty`)을 그 소스대로 재현한다.
  // 자릿수는 위 계약이 ⟪글자로⟫ 잠갔으므로 여기서는 ⟪꼬리 0·3자리 구분⟫ 만 본다.
  const mobileText = (v) => {
    if (v === 0) return "0";
    const text = v.toLocaleString("ko-KR", { maximumFractionDigits: coinQtyFractionDigits(v) });
    if (Number(text.replace(/,/g, "")) === 0) return v > 0 ? "<0.00000001" : ">-0.00000001";
    return text;
  };
  // 업비트 KRW-BTC 실측 잔량 + 종전에 갈려 있던 자리(1 이상 1,000 미만·정수).
  const measured = [
    0.00004509, 0.0012, 0.05672272, 1.50406974, 1200, 7057949713.19,
    12.3456, 150.456, 999.5, 1, 10, 0.5, 0.1, 0,
  ];
  for (const v of measured) {
    assert.equal(orderbookQtyText(v), mobileText(v), "글자가 갈렸다 — " + v);
  }
});

test("종전 웹 잣대가 ⟪다른 글자⟫ 를 적던 것을 못박는다 — 되살아나면 이 단정이 깨진다", () => {
  // 종전 식: 1 미만은 첫 유효숫자 아래 두 자리 · 1 이상은 `toFixed(3)`.
  const legacy = (n) => {
    if (n >= 1000) return n.toLocaleString("ko-KR", { maximumFractionDigits: 0 });
    if (n >= 1) return n.toFixed(3);
    return n.toFixed(Math.min(8, -Math.floor(Math.log10(n)) + 2));
  };
  for (const v of [0.00004509, 0.0012, 0.05672272, 12.3456, 150.456, 1]) {
    assert.notEqual(orderbookQtyText(v), legacy(v), "아직 종전 잣대다 — " + v);
  }
  // ★갈리지 않던 값은 종전 글자 그대로다★ — 바뀐 것이 ⟪1 미만⟫ 만은 아니었음을 함께 적는다.
  for (const v of [1200, 7057949713.19, 1.50406974]) {
    assert.equal(orderbookQtyText(v), legacy(v), "멀쩡했던 값이 바뀌었다 — " + v);
  }
});

test("★폰·PC 와 다르게 남겨 둔 것을 세고 적는다(§178)★", () => {
  // ⑴ 수량으로 읽을 수 없는 값의 글자는 ⟪웹 쪽 그대로⟫ 다 — 폰은 `-`, 웹은 `—` 이고
  //    이 화면의 다른 빈 칸들이 이미 `—` 를 쓴다. ⟪수의 표기⟫ 가 아니라 ⟪없음 표식⟫ 이다.
  assert.equal(QTY_UNKNOWN_TEXT, "—");
  // ⑵ 음수는 웹에서 ⟪읽을 수 없는 값⟫ 이다 — 호가 잔량에 음수는 없고
  //    `parseOrderbookSides` 가 이미 버린다(폰 쪽에는 `>-0.00000001` 갈래가 있다).
  assert.equal(orderbookQtyText(-0.5), QTY_UNKNOWN_TEXT);
});
