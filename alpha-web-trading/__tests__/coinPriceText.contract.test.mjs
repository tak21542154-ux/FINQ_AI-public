/**
 * coinPriceText.contract.test.mjs — 웹 코인 매매화면이 ⟪코인 가격⟫ 을
 * ★폰·PC 와 같은 글자로★ 적는다는 계약.
 *
 * 실행: node --test "__tests__/coinPriceText.contract.test.mjs"
 *
 * ★이 테스트가 지키는 것★
 *  ⑴ 1 미만 가격에 ⟪꼬리 0⟫ 을 붙이지 않는다 — 종전 `toFixed(6)` 이 그랬다.
 *  ⑵ 1 이상 구간은 ⟪종전과 같은 글자⟫ 다(없는 변경을 만들지 않았다).
 *  ⑶ 받은 값을 반올림해 버리지 않는다 — 가격대별 호가단위를 덮는 자리까지 적는다.
 *  ⑷ 가격으로 읽을 수 없는 값은 ⟪0⟫ 과 다른 글자다.
 *  ⑸ 본문이 폰 사본과 ★글자까지★ 같다(`check_qty_text_parity.py` 와 같은 잣대).
 *  ⑹ ★답까지★ 폰 사본과 같다 — 2026-10-15 업비트 실시세로 쟀다.
 *  ⑺ 배선 — 화면의 ⟪가격⟫ 칸이 한 벌을 쓰고, 옛 사본은 ⟪원화 금액⟫ 에만 남는다.
 */
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

import { coinPriceFractionDigits, formatCoinPrice } from "../src/lib/coinPriceText.ts";

const HERE = dirname(fileURLToPath(import.meta.url));
const read = (...p) => readFileSync(join(HERE, "..", ...p), "utf8");
const SCREEN = read("src", "components", "CryptoTrading.tsx");
const WEB_LIB_SRC = read("src", "lib", "coinPriceText.ts");
const MOBILE_LIB_SRC = readFileSync(
  join(HERE, "..", "..", "alpha-mobile", "src", "lib", "coinPriceText.ts"),
  "utf8",
);

/** 종전 웹 잣대 — 되살아나면 아래 단정들이 함께 깨진다. */
function oldWebFmtPrice(n) {
  if (n >= 1_000_000) return n.toLocaleString("ko-KR");
  if (n >= 1_000) return n.toLocaleString("ko-KR");
  if (n < 1) return n.toFixed(6);
  return n.toLocaleString("ko-KR", { maximumFractionDigits: 2 });
}

// ── ⑴ 1 미만에 꼬리 0 을 붙이지 않는다 ───────────────────────────────────────

test("종전 `toFixed(6)` 이 꼬리 0 을 붙였던 업비트 실시세를 그 수대로 적는다", () => {
  // 2026-10-15 업비트 KRW 마켓 실시세(1원 미만 10종목 전부).
  const measured = [
    [0.00049, "0.00049"], // KRW-BTT
    [0.00551, "0.00551"], // KRW-PEPE
    [0.00686, "0.00686"], // KRW-SHIB
    [0.00903, "0.00903"], // KRW-XEC
    [0.144, "0.144"],     // KRW-TOSHI
    [0.204, "0.204"],     // KRW-BLAST
    [0.583, "0.583"],     // KRW-MEW
    [0.848, "0.848"],     // KRW-B3
    [0.873, "0.873"],     // KRW-VTHO
    [0.983, "0.983"],     // KRW-MBL
  ];
  for (const [value, text] of measured) {
    assert.equal(formatCoinPrice(value), text, `${value} 의 글자`);
    // 종전 글자를 함께 못박는다 — 이것이 ⟪두 가지 글자⟫ 였다.
    assert.notEqual(oldWebFmtPrice(value), text, `${value} 는 종전에 갈려 있었다`);
  }
});

test("종전 웹 잣대가 BTT 0.00049 를 「0.000490」 이라고 적었다", () => {
  assert.equal(oldWebFmtPrice(0.00049), "0.000490");
  assert.equal(formatCoinPrice(0.00049), "0.00049");
});

// ── ⑵ 1 이상 구간은 종전과 같은 글자다 ──────────────────────────────────────

test("1 이상 구간의 실시세는 ★종전과 한 글자도 다르지 않다★", () => {
  // 2026-10-15 업비트 실시세에서 뽑았다(1원 이상 285종목은 전부 같은 글자였다).
  for (const v of [1.09, 1.41, 13.5, 150, 1234, 4120000, 110997000]) {
    assert.equal(formatCoinPrice(v), oldWebFmtPrice(v), `${v} 의 글자`);
  }
});

// ── ⑶ 받은 값을 반올림해 버리지 않는다 ──────────────────────────────────────

test("가격대별 호가단위를 덮는 자리까지 적는다", () => {
  assert.equal(coinPriceFractionDigits(110997000), 0);
  assert.equal(coinPriceFractionDigits(150.4), 1);
  assert.equal(coinPriceFractionDigits(13.52), 2);
  assert.equal(coinPriceFractionDigits(1.095), 3);
  assert.equal(coinPriceFractionDigits(0.144), 4);
  assert.equal(coinPriceFractionDigits(0.0903), 5);
  assert.equal(coinPriceFractionDigits(0.00551), 6);
  assert.equal(coinPriceFractionDigits(0.000494), 7);
  assert.equal(coinPriceFractionDigits(0.00004509), 8);
});

test("없는 자리를 채우지 않는다 — `80,250` 이 `80,250.00` 이 되지 않는다", () => {
  assert.equal(formatCoinPrice(80250), "80,250");
  assert.equal(formatCoinPrice(150), "150");
});

// ── ⑷ 가격으로 읽을 수 없는 값은 ⟪0⟫ 과 다른 글자다 ────────────────────────

test("비수치·없는 값을 ⟪0⟫ 이라고 적지 않는다", () => {
  assert.equal(formatCoinPrice(null), "-");
  assert.equal(formatCoinPrice(undefined), "-");
  assert.equal(formatCoinPrice(NaN), "-");
  assert.equal(formatCoinPrice(Infinity), "-");
  // 종전 웹 잣대는 NaN 을 「NaN」 이라고 적어 고객 화면에 내보냈다.
  assert.equal(oldWebFmtPrice(NaN), "NaN");
});

test("진짜 0(아직 시세를 못 받은 빈 상태)은 「0」 이다 — 「0.000000」 이 아니다", () => {
  assert.equal(formatCoinPrice(0), "0");
  assert.equal(oldWebFmtPrice(0), "0.000000");
});

// ── ⑸ 본문이 폰 사본과 ★글자까지★ 같다 ─────────────────────────────────────
//
// 웹은 별도 저장소라 폰·PC 소스를 import 할 수 없다. 그래서 ⟪폰 소스를 글자로
// 읽어⟫ 웹 사본과 맞댄다. `scripts/check_qty_text_parity.py` 의 「코인 가격
// 자릿수(웹↔폰)」·「코인 가격 표기(웹↔폰)」 쌍이 같은 일을 하고, 이 계약은
// 거기에 ★답까지★ 더한다 — 식이 같아도 로케일 처리가 다르면 글자는 갈린다.

/** 선언 줄부터 첫 빈 줄 앞까지. 세미콜론·공백은 정규화한다(파이썬 검사와 같은 잣대). */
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
  const decl = "export function coinPriceFractionDigits";
  assert.equal(snippet(WEB_LIB_SRC, decl), snippet(MOBILE_LIB_SRC, decl));
});

test("표기 함수의 본문이 폰 사본과 ★글자까지★ 같다", () => {
  const decl = "export function formatCoinPrice";
  assert.equal(snippet(WEB_LIB_SRC, decl), snippet(MOBILE_LIB_SRC, decl));
});

test("로케일 인자를 `\"ko-KR\"` 로 바꾸지 않았다 — 바꾸면 폰·PC 와 갈린다", () => {
  const body = snippet(WEB_LIB_SRC, "export function formatCoinPrice");
  assert.ok(body.includes("toLocaleString(undefined"), body);
});

// ── ⑹ ★답까지★ 폰 사본과 같다 ──────────────────────────────────────────────

test("폰 `formatCoinPrice` 와 ★같은 글자★ 를 적는다 — 실시세·실호가로 쟀다", () => {
  // 폰 사본의 표기 규칙을 그 소스대로 재현한다(자릿수는 위 계약이 글자로 잠갔다).
  const mobileText = (v) =>
    v.toLocaleString("ko-KR", { maximumFractionDigits: coinPriceFractionDigits(v) });
  const measured = [
    // 1원 미만 실호가(업비트 KRW-BTT·PEPE 호가 칸)
    0.000494, 0.000491, 0.00049, 0.00052, 0.00551, 0.00548, 0.00553,
    // 1원 이상 실시세
    0.144, 0.983, 1.09, 13.5, 150, 1234, 4120000, 110997000,
  ];
  for (const v of measured) {
    assert.equal(formatCoinPrice(v), mobileText(v), `${v} 의 글자`);
  }
});

// ── ⑺ 배선 ──────────────────────────────────────────────────────────────────

test("화면의 ⟪가격⟫ 칸이 한 벌을 쓴다 — 호가 매도·매수·현재가·시세목록", () => {
  assert.ok(SCREEN.includes('from "@/lib/coinPriceText"'), "한 벌을 들여오지 않았다");
  for (const site of [
    "{formatCoinPrice(a.price)}",      // 호가 매도 줄
    "{formatCoinPrice(b.price)}",      // 호가 매수 줄
    // ★현재가 세 자리는 2026-10-16 부터 ⟪한 벌을 한 겹 더⟫ 거친다★
    //   씨앗값 `price: 0` 이 남은 회에 「0 ▲0.00%」 를 적던 결함을 닫으면서
    //   `cryptoHeadQuote.cryptoHeadView` 가 ⟪적을지 말지⟫ 를 먼저 정하고
    //   적는 회에만 이 한 벌을 부른다 — 배선은 아래 세 줄이 센다.
    "{headView.priceText}",            // 현재가(헤더·호가 중간·하단 바)
    "{formatCoinPrice(t.price)}",      // 시세 목록
  ]) {
    assert.ok(SCREEN.includes(site), `배선이 끊겼다 — ${site}`);
  }
  // 그 한 겹이 ★같은 한 벌★ 로 수를 적는다(다른 포맷으로 갈라지면 빨강).
  const HEAD = read("src", "lib", "cryptoHeadQuote.ts");
  assert.ok(HEAD.includes('from "./coinPriceText.ts"'), "한 벌을 들여오지 않았다");
  assert.ok(HEAD.includes("formatCoinPrice(price as number)"), "배선이 끊겼다 — cryptoHeadView");
});

test("옛 사본은 ⟪원화 금액⟫ 에만 남는다 — 가격 칸에 `fmtKrw` 가 0곳이다", () => {
  assert.ok(!SCREEN.includes("fmtPrice"), "옛 이름이 남아 있다 — 가격이 다시 그 길로 온다");
  for (const site of ["fmtKrw(a.price)", "fmtKrw(b.price)", "fmtKrw(selected.price)", "fmtKrw(t.price)",
                      "formatKrwAmount(a.price)", "formatKrwAmount(b.price)",
                      "formatKrwAmount(selected.price)", "formatKrwAmount(t.price)"]) {
    assert.ok(!SCREEN.includes(site), `가격이 원화 금액 한 벌로 갔다 — ${site}`);
  }
  // ★원화 금액 네 자리(2026-10-15 다음 회차에 세 자리가 이름이 바뀌었다)★
  //  재 보니 먼지 보유에서 갈려 있어(⟪웹 0.000000원 · 폰·PC 0원⟫) 폰·PC 와 같은
  //  한 벌 `formatKrwAmount` 로 옮겼다. 여기서 잠그는 사실은 그대로다 —
  //  ⟪가격이 금액 한 벌로 가지 않았는가⟫ 와 ⟪금액 네 자리가 다 살아 있는가⟫.
  assert.ok(SCREEN.includes("holdingsView(balanceAns, formatKrwAmount)"));
  assert.ok(SCREEN.includes("krwBalanceView(balanceAns, fmtKrw)"));
  assert.ok(SCREEN.includes("holdingValuationText(b, formatKrwAmount)"));
  assert.ok(SCREEN.includes("총액 {formatKrwAmount("));
});

test("가격 글자를 내는 자리에 `toFixed(6)` 이 0곳이다", () => {
  const priceLines = SCREEN.replace(/\r\n/g, "\n")
    .split("\n")
    .filter((l) => l.includes("formatCoinPrice("));
  // ★현재가 세 자리는 한 벌(`cryptoHeadQuote`)을 거치므로 거기까지 함께 센다★
  const headLines = read("src", "lib", "cryptoHeadQuote.ts")
    .split(String.fromCharCode(10))
    .filter((l) => l.includes("formatCoinPrice("));
  const all = [...priceLines, ...headLines];
  assert.ok(all.length >= 4, `가격 칸을 ${all.length}곳밖에 못 찾았다`);
  assert.ok(headLines.length >= 1, "현재가 한 벌이 가격 한 벌을 안 부른다");
  for (const l of all) assert.ok(!l.includes("toFixed"), l);
});
