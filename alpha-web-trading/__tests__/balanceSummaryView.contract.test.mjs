/**
 * balanceSummaryView.contract.test.mjs — 「잔고」·「수익현황」 요약 칸이
 * ★모르는 것을 수로 적지 않는다★ 는 계약(§178).
 *
 * 실행: node --test "__tests__/balanceSummaryView.contract.test.mjs"
 *
 * ★무엇을 지키는가★
 *  ⑴ 판정 — `null`(아직 못 받았다)과 `[]`(받았고 보유 0종목)을 ★가른다★.
 *  ⑵ ⟪잰 0⟫ 은 삼키지 않는다 — 브릿지가 보유 0종목이라 답한 회의 평가손익은 `+0원` 이다.
 *  ⑶ 수익률은 ⟪기준(매수원가)⟫ 이 있을 때만 적는다.
 *  ⑷ 색 — 모르는 회에 ⟪상승 빨강⟫ 이 0건이다.
 *  ⑸ 배선 — 화면이 그 한 벌을 부르고, 종전 손박음 계산·색·`?? []` 를 제가 짓지 않는다.
 *  ⑹ 컴플라이언스 — 이 글자들에 금지표현이 0건이다.
 */
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

import {
  BALANCE_UNKNOWN_TEXT,
  BALANCE_UNMEASURED_NOTE,
  BALANCE_RATE_NO_BASIS_NOTE,
  UP_CLASS,
  DOWN_CLASS,
  NEUTRAL_CLASS,
  balanceSummaryView,
} from "../src/lib/balanceSummaryView.ts";
import { BRIDGE_TABLE_EMPTY } from "../src/lib/bridgeTableState.ts";

const HERE = dirname(fileURLToPath(import.meta.url));
const read = (...p) => readFileSync(join(HERE, "..", ...p), "utf8");
const SCREEN = read("src", "components", "Portfolio.tsx");
const LIB = read("src", "lib", "balanceSummaryView.ts");

const hold = (o = {}) => ({ qty: 10, avg_price: 1000, current_price: 1200, ...o });

// ── ⑴ 판정 — ⟪못 받았다⟫ 와 ⟪보유 0종목⟫ 을 가른다 ──────────────────────

test("아직 못 받은 잔고는 `0원`·`0.00%` 가 아니라 `—` 다", () => {
  // 종전 결함: `liveBalance ?? []` 가 null 을 빈 배열로 뭉개
  //   「평가손익 +0원 · 수익률 +0.00%」 를 ★상승 빨강★ 으로 그렸다.
  for (const v of [null, undefined]) {
    const r = balanceSummaryView(v);
    assert.equal(r.profitKnown, false);
    assert.equal(r.rateKnown, false);
    assert.equal(r.countKnown, false);
    assert.equal(r.profitText, BALANCE_UNKNOWN_TEXT);
    assert.equal(r.rateText, BALANCE_UNKNOWN_TEXT);
    assert.equal(r.countText, BALANCE_UNKNOWN_TEXT);
  }
});

test("못 받은 회는 ⟪왜 비었는지⟫ 를 쥔다", () => {
  assert.equal(balanceSummaryView(null).title, BALANCE_UNMEASURED_NOTE);
  assert.ok(BALANCE_UNMEASURED_NOTE.length > 10);
});

test("받았고 보유가 0종목이면 ⟪못 받았다⟫ 와 다른 말을 한다", () => {
  const r = balanceSummaryView([]);
  assert.equal(r.profitKnown, true, "보유 0종목의 평가손익은 참으로 0원이다");
  assert.equal(r.countKnown, true);
  assert.equal(r.countText, "0종목");
  assert.notEqual(r.title, BALANCE_UNMEASURED_NOTE);
});

test("한 줄이라도 수가 아니면 ⟪합계를 적지 않는다⟫", () => {
  // 일부만 더한 수를 총액이라 부르면 그것도 거짓이다.
  for (const bad of [{ current_price: undefined }, { qty: NaN }, { avg_price: null }]) {
    const r = balanceSummaryView([hold(), hold(bad)]);
    assert.equal(r.profitKnown, false);
    assert.equal(r.profitText, BALANCE_UNKNOWN_TEXT);
  }
});

// ── ⑵ ⟪잰 0⟫ 은 삼키지 않는다 ───────────────────────────────────────────

test("보유 0종목의 평가손익은 종전 그대로 `+0원` 이다", () => {
  assert.equal(balanceSummaryView([]).profitText, "+0원");
});

test("실제로 잰 ⟪본전⟫ 도 `+0원`·`+0.00%` 로 그대로 적는다", () => {
  const r = balanceSummaryView([hold({ current_price: 1000 })]);
  assert.equal(r.profitText, "+0원");
  assert.equal(r.rateKnown, true);
  assert.equal(r.rateText, "+0.00%");
});

// ── ⑶ 수익률은 기준이 있을 때만 ─────────────────────────────────────────

test("보유 0종목이면 수익률은 `+0.00%` 가 아니라 `—` 다", () => {
  // 매수원가가 0이면 비율이 서지 않는다 — `0% 수익` 은 ★없는 주장★ 이다.
  const r = balanceSummaryView([]);
  assert.equal(r.rateKnown, false);
  assert.equal(r.rateText, BALANCE_UNKNOWN_TEXT);
  assert.equal(r.title, BALANCE_RATE_NO_BASIS_NOTE);
});

test("기준이 있으면 종전과 같은 수를 적는다", () => {
  // (1200-1000)*10 = +2,000원 / 원가 10,000 → +20.00%
  const r = balanceSummaryView([hold()]);
  assert.equal(r.profitText, "+2,000원");
  assert.equal(r.rateText, "+20.00%");
  assert.equal(r.countText, "1종목");
});

test("손실 회는 종전과 같이 부호 없는 음수와 파랑이다", () => {
  const r = balanceSummaryView([hold({ current_price: 900 })]);
  assert.equal(r.profitText, "-1,000원");
  assert.equal(r.rateText, "-10.00%");
  assert.equal(r.profitClass, DOWN_CLASS);
  assert.equal(r.rateClass, DOWN_CLASS);
});

test("브릿지가 준 `profit` 을 먼저 믿는다", () => {
  const r = balanceSummaryView([hold({ profit: 777 })]);
  assert.equal(r.profitText, "+777원");
});

// ── ⑷ 색 — 모르는 회에 ⟪상승 빨강⟫ 이 0건 ──────────────────────────────

test("모르는 칸의 색은 중립이고 상승 빨강이 0건이다", () => {
  const unknown = balanceSummaryView(null);
  assert.equal(unknown.profitClass, NEUTRAL_CLASS);
  assert.equal(unknown.rateClass, NEUTRAL_CLASS);
  assert.equal(unknown.countClass, NEUTRAL_CLASS);
  assert.notEqual(NEUTRAL_CLASS, UP_CLASS);

  const empty = balanceSummaryView([]);
  assert.equal(empty.rateClass, NEUTRAL_CLASS, "기준 없는 수익률도 빨강이 아니다");
});

// ── ⑸ 배선 — 화면이 제가 짓지 않는다 ───────────────────────────────────

test("화면이 그 한 벌을 부른다", () => {
  // 넘기는 꼴이 `liveBalance` → `bridgeRows(balanceLoad)` 로 바뀌었다(`bridgeTableState`) —
  // ★`null` = 못 받았다 를 그대로 지키는 것★ 이 이 배선의 요점이고, 그것은 그대로다.
  assert.match(SCREEN, /balanceSummaryView\(bridgeRows\(balanceLoad\)\)/);
  assert.match(SCREEN, /from "@\/lib\/balanceSummaryView"/);
});

test("화면에 종전 손박음 합계 세 줄이 0개다", () => {
  assert.equal(SCREEN.includes("const totalProfit ="), false);
  assert.equal(SCREEN.includes("const totalCost ="), false);
  assert.equal(SCREEN.includes("const totalProfitRate ="), false);
});

test("요약 두 칸이 잔고를 `?? []` 로 뭉개지 않는다", () => {
  // `balanceData` 는 ⟪표⟫ 가 쓰는 것이라 남아 있어도 되지만, 요약은 원본을 본다.
  assert.equal(SCREEN.includes("balanceSummaryView(balanceData)"), false);
  assert.equal(SCREEN.includes("balanceSummaryView(balanceBox.rows)"), false);
});

test("요약 칸의 글자·색·화살표를 화면이 짓지 않는다", () => {
  // ★요약 두 자리만 본다★ 표의 ⟪줄마다 잰 값⟫(`plRate` 등)은 이 조각이 손대지 않았다.
  const strip = SCREEN.slice(
    SCREEN.indexOf("{/* Summary Strip */}"),
    SCREEN.indexOf("{/* Balance Tab */}"),
  );
  const tiles = SCREEN.slice(
    SCREEN.indexOf('{/* Profit Tab */}'),
    SCREEN.indexOf("종목별 수익 TOP 5"),
  );
  for (const zone of [strip, tiles]) {
    assert.ok(zone.length > 50);
    assert.equal(/totalProfit|totalProfitRate|toFixed\(2\)/.test(zone), false);
    assert.equal(zone.includes('"text-[#007AFF]"'), false, "화면이 하락 파랑을 짓지 않는다");
  }
  assert.equal(tiles.includes("balanceData.length}종목"), false);
});

test("모르는 칸은 ⟪사유⟫ 를 쥔다(배선)", () => {
  assert.match(SCREEN, /title=\{summary\.title \|\| undefined\}/);
  assert.match(SCREEN, /note: summary\.profitKnown \? "" : summary\.title/);
  assert.match(SCREEN, /note: summary\.rateKnown \? "" : summary\.title/);
});

test("⟪예수금⟫ 칸도 이제 같은 줄의 형제 셋과 같은 한 벌을 쓴다", () => {
  // ★종전 손박음(`bridgeDeposit != null ? … : "-"` · 빨강 고정 · 사유 0글자)은 사라졌다★
  //   그 넷을 가르는 판정·글자·색은 `depositTileView` 한 벌이다(그 파일 계약시험 참조).
  assert.ok(!/bridgeDeposit != null \?/.test(SCREEN));
  assert.match(SCREEN, /depositTileView\(balanceLoad, bridgeDeposit\)/);
  assert.match(SCREEN, /label: "예수금", value: depositTile\.text, cls: depositTile\.cls, note: depositTile\.note/);
});

test("아래 표와 탭 열둘은 0글자 바뀌지 않았다", () => {
  // ★그 두 글자는 `bridgeTableState` 한 벌로 옮겼다 — ⟪받았고 0건⟫ 인 회에만 쓴다★
  //   (이 파일 머리말 ⑶ 이 「남은 자리」 로 적어 둔 그 표다 · `bridgeTableState` 머리말 참조).
  //   글자가 바뀌지 않았음을 ⟪한 벌에서⟫ 센다.
  assert.equal(BRIDGE_TABLE_EMPTY.balance.title, "보유 종목이 없습니다");
  assert.equal(
    BRIDGE_TABLE_EMPTY.balance.hint,
    "매수가 체결되면 보유 종목과 실시간 손익이 표시됩니다.",
  );
  assert.match(SCREEN, /balanceBox\.empty/);
  for (const t of ["잔고", "체결", "미체결", "전략", "관심", "수익현황", "수익추이", "AI 리포트", "테마", "멀티호가"]) {
    assert.ok(SCREEN.includes(`label: "${t}"`), t);
  }
});

// ── ⑹ 컴플라이언스 ─────────────────────────────────────────────────────

test("이 한 벌의 글자에 금지표현이 0건이다", () => {
  const BANNED = ["자동매매", "수익보장", "원금보장", "보장", "추천", "투자자문", "일임", "공증", "안전"];
  for (const s of [BALANCE_UNKNOWN_TEXT, BALANCE_UNMEASURED_NOTE, BALANCE_RATE_NO_BASIS_NOTE]) {
    for (const b of BANNED) assert.equal(s.includes(b), false, `${b} in ${s}`);
  }
});

test("실자금 주문 경로를 0줄 건드리지 않았다", () => {
  assert.equal(/_LIVE_ORDER_ENABLED|\/order|placeOrder/.test(LIB), false);
});
