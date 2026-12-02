/**
 * coinKrwText.contract.test.mjs — 웹 코인 매매화면이 ⟪원화 금액⟫ 을
 * ★폰·PC 와 같은 글자로★ 적는다는 계약.
 *
 * 실행: node --test "__tests__/coinKrwText.contract.test.mjs"
 *
 * ★이 테스트가 지키는 것★
 *  ⑴ 1원 미만 금액에 ⟪꼬리 0⟫ 을 붙이지 않는다 — 종전 `toFixed(6)` 이 그랬다.
 *  ⑵ 1원 이상 구간은 ⟪종전과 같은 글자⟫ 다(없는 변경을 만들지 않았다).
 *  ⑶ ★답까지★ 폰·PC 사본과 같다 — 2026-10-15 업비트 KRW 295종목 실시세로 쟀다.
 *  ⑷ 수가 아닌 회에 ⟪NaN⟫ 을 적지 않는다.
 *  ⑸ 배선 — 평가금액·총 평가·주문 총액이 한 벌을 쓰고, 옛 사본은 원화 잔고에만 남는다.
 */
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

import { formatKrwAmount } from "../src/lib/coinKrwText.ts";
import { holdingValuationText, holdingsView, parseCryptoBalance } from "../src/lib/cryptoBalance.ts";

const HERE = dirname(fileURLToPath(import.meta.url));
const read = (...p) => readFileSync(join(HERE, "..", ...p), "utf8");
const SCREEN = read("src", "components", "CryptoTrading.tsx");

/** 종전 웹 잣대 — 되살아나면 아래 단정들이 함께 깨진다. */
function oldWebFmtKrw(n) {
  if (n >= 1_000_000) return n.toLocaleString("ko-KR");
  if (n >= 1_000) return n.toLocaleString("ko-KR");
  if (n < 1) return n.toFixed(6);
  return n.toLocaleString("ko-KR", { maximumFractionDigits: 2 });
}

/** PC `donutLegendText.ts` 의 `wonText` · 폰 `coinHoldingRows.ts` 의 `valuationText` 본문. */
const siblingAmountText = (v) => `${Math.round(v).toLocaleString()}`;

// ── ⑴ 1원 미만 — 갈려 있던 바로 그 자리 ──────────────────────────────────────
test("1원 미만 금액을 ⟪꼬리 0⟫ 으로 늘리지 않는다", () => {
  // 2026-10-15 업비트 실시세. 이 코인을 1개 들고 있으면 평가금액이 이 수다.
  for (const v of [0.204 /* BLAST */, 0.144 /* TOSHI */, 0.00907 /* XEC */,
                   0.00688 /* SHIB */, 0.00554 /* PEPE */, 0.000494 /* BTT */]) {
    assert.equal(formatKrwAmount(v), "0", `${v} 가 0 이 아니다`);
    // 종전 호출부는 `fmtKrw(Math.round(v))` 였다 ⇒ 먼지 보유가 「0.000000원」.
    assert.equal(oldWebFmtKrw(Math.round(v)), "0.000000");
  }
  assert.equal(formatKrwAmount(0), "0");
  // 0.5 는 반올림해서 올라간다 — 0 쪽으로 깎지 않는다(폰·PC 와 같은 `Math.round`).
  assert.equal(formatKrwAmount(0.5), "1");
});

// ── ⑵ 1원 이상은 종전 그대로 ────────────────────────────────────────────────
test("1원 이상 구간은 종전 글자와 한 글자도 다르지 않다", () => {
  for (const v of [1, 999, 1_000, 999_999, 1_000_000, 1_234_567]) {
    assert.equal(formatKrwAmount(v), oldWebFmtKrw(Math.round(v)), `v=${v}`);
  }
});

// ── ⑶ 폰·PC 와 답이 같다 ────────────────────────────────────────────────────
test("폰·PC 의 ⟪원화 금액⟫ 한 벌과 답이 같다", () => {
  const vals = [0, 0.000494, 0.204, 0.5, 1, 12.4, 999.5, 1_000, 234_500, 1_234_567, 98_765_432.49];
  for (const v of vals) {
    assert.equal(formatKrwAmount(v), siblingAmountText(v), `v=${v}`);
  }
});

// ── ⑷ 수가 아닌 회 ──────────────────────────────────────────────────────────
test("수가 아닌 회에 「NaN」 을 적지 않는다", () => {
  assert.equal(formatKrwAmount(Number.NaN), "—");
  assert.equal(formatKrwAmount(Number.POSITIVE_INFINITY), "—");
  assert.equal(oldWebFmtKrw(Number.NaN), "NaN"); // 종전엔 「NaN원」 이 될 수 있었다
});

// ── ⑸ 보유현황 줄·머리줄이 그 한 벌을 통과한다 ──────────────────────────────
test("먼지 보유 줄의 평가금액이 「0원」 이다(종전 「0.000000원」)", () => {
  const ans = parseCryptoBalance({
    available_krw: 0, total_krw: 1,
    coins: [{ symbol: "BTT", amount: 1, valuation: 0.000494 }],
  });
  const v = holdingsView(ans, formatKrwAmount);
  assert.equal(v.known, true);
  assert.equal(holdingValuationText(v.rows[0], formatKrwAmount), "0원");
  assert.equal(v.totalText, "0원");
  // 못 읽은 평가금액은 여전히 `—` 다 — ⟪0원⟫ 이라고 적지 않는다.
  assert.equal(holdingValuationText({ symbol: "X", amount: 1, valuation: Number.NaN, valuedAtCost: false }, formatKrwAmount), "—");
});

// ── ⑹ 배선 ──────────────────────────────────────────────────────────────────
test("화면의 ⟪금액⟫ 세 자리가 한 벌을 쓴다", () => {
  assert.ok(SCREEN.includes('import { formatKrwAmount } from "@/lib/coinKrwText";'));
  assert.ok(SCREEN.includes("holdingsView(balanceAns, formatKrwAmount)"));
  assert.ok(SCREEN.includes("holdingValuationText(b, formatKrwAmount)"));
  assert.ok(SCREEN.includes("총액 {formatKrwAmount(parseFloat(price) * parseFloat(quantity))}원"));
  // 옛 한 벌은 ⟪원화 잔고⟫ 한 줄에만 남는다(그 판단은 아직 안 했다 — 머리말 참조).
  assert.ok(SCREEN.includes("krwBalanceView(balanceAns, fmtKrw)"));
  assert.equal((SCREEN.match(/fmtKrw\(/g) || []).length, 1);
});
