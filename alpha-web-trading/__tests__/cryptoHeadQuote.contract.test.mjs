/**
 * cryptoHeadQuote.contract.test.mjs — 웹 ⟪코인 매매화면⟫ 의 머리줄·호가 가운데줄·
 * 하단 정보바가 ★받은 적 없는 시세를 수로 적지 않는다★ 는 계약(§178).
 *
 * 실행: node --test "__tests__/cryptoHeadQuote.contract.test.mjs"
 *
 * ★무엇을 지키는가★
 *  ⑴ 가격을 못 받은 회(없음·0·음수·NaN)는 수를 0글자 적고 `—` 를 적는다.
 *  ⑵ ⟪등락⟫ 은 따로 묻는다 — 모르는 회에 `▲0.00%` 가 0건이고 상승색도 안 쓴다.
 *  ⑶ ⟪잰 0⟫ 은 삼키지 않는다 — 받은 회의 등락 0 은 종전 그대로 `▲0.00%` 다.
 *  ⑷ 거래대금 표기가 종전 지역 `fmt` 와 ★한 글자도 같다★.
 *  ⑸ 글자는 형제 한 벌(`multiOrderbookQuote`)에서 온다 — 새 어휘 0자.
 *  ⑹ 배선 — 화면이 그 한 벌을 부르고 씨앗값을 제가 그리지 않는다.
 *  ⑺ 씨앗값 결함이 ★소스에 실제로 있던 것★ 임을 못박는다(되살아나면 빨강).
 *  ⑻ 컴플라이언스 — 이 글자들에 금지표현이 0건이다.
 */
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

import {
  cryptoHeadView,
  formatCoinVolume,
  CRYPTO_LIVE_TEXT,
  CRYPTO_NOT_LIVE_TEXT,
} from "../src/lib/cryptoHeadQuote.ts";
import {
  QUOTE_UNKNOWN_TEXT,
  QUOTE_UNKNOWN_NOTE,
} from "../src/lib/multiOrderbookQuote.ts";

const HERE = dirname(fileURLToPath(import.meta.url));
const read = (...p) => readFileSync(join(HERE, "..", ...p), "utf8");
const SCREEN = read("src", "components", "CryptoTrading.tsx");

// ── ⑴ 못 받은 회는 수를 적지 않는다 ────────────────────────────────────────

test("가격을 못 받은 회에는 `0` 이 아니라 `—` 를 적는다", () => {
  // 종전 결함: 씨앗값 `price: 0` 이 남아 화면이 ⟪현재가 0⟫ 을 적었다.
  for (const price of [null, undefined, 0, -1, NaN, Infinity]) {
    const v = cryptoHeadView({ price, change24h: 0, volume24h: 0 });
    assert.equal(v.known, false, String(price));
    assert.equal(v.priceText, QUOTE_UNKNOWN_TEXT, String(price));
    assert.equal(v.volumeText, QUOTE_UNKNOWN_TEXT, String(price));
    assert.equal(v.note, QUOTE_UNKNOWN_NOTE, String(price));
  }
});

test("티커 자체가 없는 회도 같은 꼴이다", () => {
  for (const t of [null, undefined, {}]) {
    const v = cryptoHeadView(t);
    assert.equal(v.known, false);
    assert.equal(v.priceText, QUOTE_UNKNOWN_TEXT);
  }
});

test("못 받은 회에는 「● 실시간」 이라고 적지 않는다", () => {
  const v = cryptoHeadView({ price: 0, change24h: 0, volume24h: 0 });
  assert.equal(v.liveText, CRYPTO_NOT_LIVE_TEXT);
  assert.notEqual(v.liveText, CRYPTO_LIVE_TEXT);
  assert.ok(CRYPTO_NOT_LIVE_TEXT.includes(QUOTE_UNKNOWN_NOTE));
});

// ── ⑵ 등락은 따로 묻는다 ───────────────────────────────────────────────────

test("못 받은 회에 `▲0.00%` 가 0건이고 상승색도 안 쓴다", () => {
  const v = cryptoHeadView({ price: 0, change24h: 0, volume24h: 0 });
  assert.equal(v.changeText, "");
  assert.equal(v.changeArrow, "");
  assert.equal(v.changeUp, false);
});

test("가격은 받았는데 등락이 없는 회는 등락 자리가 빈 글자다", () => {
  for (const chg of [null, undefined, NaN]) {
    const v = cryptoHeadView({ price: 95_000_000, change24h: chg, volume24h: 10 });
    assert.equal(v.known, true, String(chg));
    assert.equal(v.changeText, "", String(chg));
    assert.equal(v.changeUp, false, String(chg));
    assert.equal(v.priceText, "95,000,000", String(chg));
  }
});

// ── ⑶ ⟪잰 0⟫ 은 삼키지 않는다 ──────────────────────────────────────────────

test("받은 회의 등락 0 은 종전 그대로 `▲0.00%` 다", () => {
  const v = cryptoHeadView({ price: 95_000_000, change24h: 0, volume24h: 0 });
  assert.equal(v.known, true);
  assert.equal(v.changeText, "▲0.00%");
  assert.equal(v.changeArrow, "▲");
  assert.equal(v.changeUp, true);
  // 가격을 받은 회의 거래대금 0 도 ⟪잰 값⟫ 이라 그대로 적는다.
  assert.equal(v.volumeText, "0");
  assert.equal(v.liveText, CRYPTO_LIVE_TEXT);
  assert.equal(v.note, "");
});

test("하락은 ▼ 와 절댓값으로 적는다", () => {
  const v = cryptoHeadView({ price: 1234.5, change24h: -3.456, volume24h: 2_500_000 });
  assert.equal(v.changeText, "▼3.46%");
  assert.equal(v.changeArrow, "▼");
  assert.equal(v.changeUp, false);
});

// ── ⑷ 거래대금 표기가 종전과 한 글자도 같다 ────────────────────────────────

test("거래대금 네 자리가 종전 지역 `fmt` 와 같다", () => {
  assert.equal(formatCoinVolume(2_500_000_000), "2.5B");
  assert.equal(formatCoinVolume(2_500_000), "2.5M");
  assert.equal(formatCoinVolume(2_500), (2_500).toLocaleString("ko-KR"));
  assert.equal(formatCoinVolume(0.12345), (0.12345).toLocaleString("ko-KR", { maximumFractionDigits: 4 }));
});

test("받은 회의 거래대금은 그 표기를 그대로 쓴다", () => {
  const v = cryptoHeadView({ price: 1, change24h: 1, volume24h: 2_500_000_000 });
  assert.equal(v.volumeText, formatCoinVolume(2_500_000_000));
});

// ── ⑸ 새 어휘를 짓지 않는다 ────────────────────────────────────────────────

test("`—`·「시세 없음」 은 형제 한 벌의 글자 그대로다", () => {
  const LIB = read("src", "lib", "cryptoHeadQuote.ts");
  assert.ok(LIB.includes('from "./multiOrderbookQuote.ts"'));
  assert.ok(LIB.includes("QUOTE_UNKNOWN_TEXT"));
  assert.ok(LIB.includes("QUOTE_UNKNOWN_NOTE"));
  // 손박음 `—`·「시세 없음」 리터럴이 lib 에 따로 없다(갈라지면 두 호가창이 달라진다).
  assert.equal(LIB.split('"—"').length - 1, 0);
  assert.equal(LIB.split('"시세 없음"').length - 1, 0);
});

// ── ⑹ 배선 ─────────────────────────────────────────────────────────────────

test("화면이 그 한 벌을 부른다", () => {
  assert.ok(SCREEN.includes('from "@/lib/cryptoHeadQuote"'));
  assert.ok(SCREEN.includes("cryptoHeadView(selected)"));
});

test("화면이 씨앗값을 제가 그리지 않는다 — 세 자리 전부 한 벌을 쓴다", () => {
  // 종전 결함의 손박음 꼴이 ★0건★ 이어야 한다.
  assert.equal(SCREEN.split("formatCoinPrice(selected.price)").length - 1, 0);
  assert.equal(SCREEN.split("selected.change24h").length - 1, 0);
  assert.equal(SCREEN.split("selected.volume24h").length - 1, 0);
  // 세 자리가 모두 `headView` 를 쓴다(머리줄·호가 가운데줄·하단 정보바).
  assert.ok(SCREEN.split("headView.priceText").length - 1 >= 3);
  assert.ok(SCREEN.split("headView.volumeText").length - 1 >= 2);
  assert.ok(SCREEN.includes("headView.liveText"));
});

test("등락·배지가 ⟪조건부⟫ 로 그려진다(모르는 회 0픽셀)", () => {
  assert.ok(SCREEN.includes("{headView.changeText && ("));
  assert.ok(SCREEN.includes("{headView.changeArrow && ("));
});

test("「● 실시간」 을 화면이 손으로 적지 않는다", () => {
  // 종전엔 JSX 에 그 글자가 박혀 있어 못 받은 회에도 떴다.
  // 주석(설명)은 센 데서 뺀다 — JSX·판정 코드 줄에 그 글자가 0건이어야 한다.
  const LF = String.fromCharCode(10);
  const CR = String.fromCharCode(13);
  const codeLines = SCREEN.split(LF)
    .map((l) => l.replace(CR, "").trimStart())
    .filter((l) => !l.startsWith("//") && !l.startsWith("*") && !l.startsWith("/*"));
  assert.equal(codeLines.filter((l) => l.includes("● 실시간")).length, 0);
  assert.ok(read("src", "lib", "cryptoHeadQuote.ts").includes("● 실시간"));
});

// ── ⑺ 씨앗값 결함이 소스에 실제로 있던 것임을 못박는다 ─────────────────────

test("씨앗값은 여전히 `price: 0` 이다 — 그래서 이 한 벌이 필요하다", () => {
  // 씨앗값을 고치는 것으로 때우지 않았다(폴링 실패·빈 목록 갈래가 그대로 남는다).
  assert.ok(/DEFAULT_TICKER[\s\S]{0,200}price: 0/.test(SCREEN));
  // 폴링이 `selected` 를 덮는 조건 셋이 그대로다 — 그 밖의 회가 ⟪모르는 회⟫ 다.
  assert.ok(SCREEN.includes("if (res.ok)"));
  assert.ok(SCREEN.includes("if (data.length > 0)"));
  assert.ok(SCREEN.includes("if (updated)"));
});

// ── ⑻ 컴플라이언스 ─────────────────────────────────────────────────────────

test("이 글자들에 금지표현이 0건이다", () => {
  const words = ["자동매매", "수익보장", "보장", "추천", "자문", "일임", "안전", "원금"];
  const texts = [
    QUOTE_UNKNOWN_TEXT,
    QUOTE_UNKNOWN_NOTE,
    CRYPTO_LIVE_TEXT,
    CRYPTO_NOT_LIVE_TEXT,
    cryptoHeadView({ price: 0 }).note,
    cryptoHeadView({ price: 1, change24h: 1, volume24h: 1 }).changeText,
  ].join(" ");
  for (const w of words) assert.equal(texts.includes(w), false, w);
});
