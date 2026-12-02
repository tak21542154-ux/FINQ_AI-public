/**
 * futuresLiquidationZero.contract.test.mjs — 웹 선물 매매화면의 ★예상 청산가 카드★ 가
 * ⟪진입가를 모르는 회에 0 을 청산가로 적지 않는다⟫ 는 계약(§178).
 *
 * 실행: node --test "__tests__/futuresLiquidationZero.contract.test.mjs"
 *
 * ★무엇을 지키는가★
 *  ⑴ 진입가가 값이 아니면(0·음수·NaN·빈값) ★`—` 와 사유★ 다 — 종전엔 `0.00` 이었다.
 *  ⑵ 시세를 구조적으로 안 주는 탭(지금은 탭비트)에서는 사유가 ⟪그 탭 때문⟫ 임을 적는다.
 *  ⑶ 진입가를 아는 회는 종전과 ⟪같은 수⟫ 를 적는다(유지증거금 가정을 안 바꿨다).
 *  ⑷ 셈이 ★한 벌★ 이다 — 화면이 사본 `calcLiquidationPrice` 를 두지 않는다.
 *  ⑸ 배선 — 화면이 그 한 벌을 부르고, `toFixed` 로 0 을 다시 적지 않는다.
 *  ⑹ 가정을 숨기지 않는다 — 카드가 유지증거금률을 글자로 적는다.
 *  ⑺ 컴플라이언스 — 이 글자들에 금지표현이 0건이다.
 */
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

import {
  futuresLiquidationView,
  futuresQuoteUnsupported,
  LIQ_ESTIMATE_NOTE,
  LIQ_ESTIMATE_TITLE,
  LIQ_MAINTENANCE_MARGIN,
  UNKNOWN_TEXT,
} from "../src/lib/futuresTickers.ts";

const HERE = dirname(fileURLToPath(import.meta.url));
const read = (...p) => readFileSync(join(HERE, "..", ...p), "utf8");
const SCREEN = read("src", "components", "FuturesTrading.tsx");

// ── ⑴ 값이 아닌 진입가에 0 을 적지 않는다 ────────────────────────────────────

test("진입가가 값이 아니면 `—` 와 사유다 — 0 을 청산가로 적지 않는다", () => {
  for (const bad of [0, -1, NaN, Infinity, null, undefined, "", "0.00", "abc"]) {
    const v = futuresLiquidationView(bad, 10, "long", "bybit", "바이비트");
    assert.equal(v.known, false, `진입가 ${String(bad)}`);
    assert.equal(v.text, UNKNOWN_TEXT, `진입가 ${String(bad)}`);
    assert.ok(v.note.length > 0, `진입가 ${String(bad)} 는 사유를 적어야 한다`);
    assert.ok(!/(^|[^0-9])0(\.0+)?([^0-9]|$)/.test(v.text), "수를 적지 않는다");
  }
});

test("사유는 ⟪무엇을 하면 값이 나오는지⟫ 를 말한다", () => {
  const v = futuresLiquidationView(0, 10, "long", "bybit", "바이비트");
  assert.match(v.note, /지정가를 입력하면/);
});

test("레버리지가 값이 아니면 그쪽 사유를 적는다", () => {
  for (const bad of [0, -3, NaN, null, undefined, "x"]) {
    const v = futuresLiquidationView(100, bad, "long");
    assert.equal(v.known, false);
    assert.equal(v.text, UNKNOWN_TEXT);
    assert.match(v.note, /레버리지/);
  }
});

// ── ⑵ 시세를 안 주는 탭은 ⟪그 탭 때문⟫ 임을 적는다 ──────────────────────────

test("탭비트 탭의 사유는 그 탭 이름을 적는다 — 기본 탭이 그 탭이다", () => {
  assert.equal(futuresQuoteUnsupported("tapbit"), true, "전제: 탭비트는 공개 시세가 0건이다");
  const v = futuresLiquidationView(0, 10, "long", "tapbit", "탭비트⭐");
  assert.match(v.note, /탭비트⭐/);
  assert.match(v.note, /시세를 아직 직접 받지 못/);
  assert.match(v.note, /지정가를 입력하면/);
});

test("이름을 지어내지 않는다 — 이름표가 비면 코드를, 둘 다 없으면 이름을 안 적는다", () => {
  assert.match(futuresLiquidationView(0, 10, "long", "tapbit", "").note, /tapbit/);
  const bare = futuresLiquidationView(0, 10, "long", "", "").note;
  assert.ok(bare.length > 0);
  assert.ok(!bare.includes("「"), "없는 이름을 꾸며 적지 않는다");
});

test("시세를 주는 탭에서는 ⟪그 탭 때문⟫ 이라고 적지 않는다", () => {
  for (const ex of ["bybit", "okx", "binance"]) {
    const v = futuresLiquidationView(0, 10, "long", ex, ex);
    assert.ok(!/시세를 아직 직접 받지 못/.test(v.note), ex);
  }
});

// ── ⑶ 아는 회의 수는 종전 셈과 같다 ─────────────────────────────────────────

test("진입가를 아는 회는 종전 셈과 ⟪같은 수⟫ 다 — 가정을 안 바꿨다", () => {
  const mm = LIQ_MAINTENANCE_MARGIN;
  assert.equal(mm, 0.005, "종전 `calcLiquidationPrice` 의 값이다");
  const cases = [
    [81766.7, 10, "long"],
    [81766.7, 10, "short"],
    [3200.5, 25, "long"],
    [3200.5, 100, "short"],
    [0.4821, 3, "long"],
  ];
  for (const [entry, lev, side] of cases) {
    const want = side === "long" ? entry * (1 - 1 / lev + mm) : entry * (1 + 1 / lev - mm);
    const v = futuresLiquidationView(entry, lev, side);
    assert.equal(v.known, true);
    assert.equal(v.note, "", "아는 회는 사유가 0글자다");
    assert.equal(v.text, want.toLocaleString("en-US", { maximumFractionDigits: 2 }));
  }
});

test("추정 청산가가 0 이하로 떨어지는 회도 수를 적지 않는다", () => {
  // 유지증거금률보다 레버리지 쪽이 커지는 꼴(숏 1배 미만은 위에서 막힌다)을 넣어 본다.
  const v = futuresLiquidationView(100, 1 / LIQ_MAINTENANCE_MARGIN * 0 + 0.5, "long");
  assert.equal(v.known, false); // 1 미만 레버리지 — 레버리지 사유로 막힌다
  const short = futuresLiquidationView(100, 1, "short");
  assert.equal(short.known, true, "숏 1배는 값이 나온다(진입가의 약 2배)");
});

// ── ⑷⑸ 셈이 한 벌이고, 화면이 그 한 벌을 부른다 ──────────────────────────────

test("화면에 사본 셈이 0개다 — `calcLiquidationPrice` 를 두지 않는다", () => {
  assert.ok(!SCREEN.includes("calcLiquidationPrice"), "셈은 futuresTickers.ts 한 벌이다");
  // ★포지션 줄의 `pos.liquidationPrice.toFixed(1)` 는 ⟪서버가 준 포지션 값⟫ 이라
  //  이 조각의 자리가 아니다(BACKLOG 에 ⟪집기 전에 재라⟫ 로 남겼다). 카드 쪽만 센다.
  assert.ok(!/[^.]liquidationPrice\.toFixed/.test(SCREEN), "카드가 0 을 다시 수로 적지 않는다");
});

test("화면이 그 한 벌을 부르고, 거래소 탭을 함께 넘긴다", () => {
  assert.ok(SCREEN.includes("futuresLiquidationView("), "한 벌을 부른다");
  assert.ok(SCREEN.includes("{liqView.text}"), "수는 그 한 벌이 낸 글자다");
  assert.ok(SCREEN.includes("{liqView.note}"), "사유도 그 한 벌이 낸 글자다");
  assert.ok(/liqView\.note && \(/.test(SCREEN), "사유가 없는 회는 0픽셀이다");
  assert.ok(/selectedExchange,\s*\r?\n\s*FUTURES_EXCHANGES\.find/.test(SCREEN), "탭과 이름표를 넘긴다");
});

test("카드에 손박음 문장이 0건이다 — 글자는 한 벌에서만 온다", () => {
  const card = SCREEN.slice(SCREEN.indexOf("예상 청산가"), SCREEN.indexOf("포지션 현황"));
  assert.ok(card.length > 0);
  assert.ok(!card.includes("유지증거금"), "가정 문장을 화면이 다시 적지 않는다");
  assert.ok(card.includes("{LIQ_ESTIMATE_NOTE}"), "보이는 줄은 상수다");
  assert.ok(card.includes("title={LIQ_ESTIMATE_TITLE}"), "툴팁도 상수다");
});

// ── ⑹ 가정을 숨기지 않는다 ──────────────────────────────────────────────────

test("카드가 유지증거금률을 글자로 적는다 — 지어낸 정확도를 내세우지 않는다", () => {
  assert.match(LIQ_ESTIMATE_NOTE, /0\.5%/);
  assert.match(LIQ_ESTIMATE_NOTE, /실제 청산가는 거래소가 정합니다/);
  assert.ok(LIQ_ESTIMATE_TITLE.startsWith(LIQ_ESTIMATE_NOTE), "툴팁은 같은 말을 길게 적는다");
  assert.ok(LIQ_ESTIMATE_NOTE.length <= 40, "25% 폭 기둥이라 짧아야 한다");
});

// ── ⑺ 컴플라이언스 ─────────────────────────────────────────────────────────

test("금지표현이 0건이다", () => {
  const texts = [
    LIQ_ESTIMATE_NOTE,
    LIQ_ESTIMATE_TITLE,
    futuresLiquidationView(0, 10, "long", "tapbit", "탭비트⭐").note,
    futuresLiquidationView(0, 10, "long", "bybit", "바이비트").note,
    futuresLiquidationView(100, 0, "long").note,
  ];
  for (const banned of ["자동매매", "수익보장", "원금보장", "투자자문", "일임", "추천", "보장", "안전"]) {
    for (const t of texts) {
      assert.ok(!t.includes(banned), `「${banned}」 가 「${t}」 에 있다`);
    }
  }
});
