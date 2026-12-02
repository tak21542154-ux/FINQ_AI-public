/**
 * scheduledStrategyHalfSellArmed.contract.test.mjs — 「전략」 탭의 줄이
 * ★⟪전량이 아니라 절반이 먼저 나간다⟫★ 를 스스로 말한다는 계약(§178).
 *
 * 실행: node --test "__tests__/scheduledStrategyHalfSellArmed.contract.test.mjs"
 *
 * ★무엇을 지키는가★
 *  ⑴ 근거 — 엔진이 그 칸으로 ⟪절반만 먼저 파는⟫ 가지를 가른다.
 *  ⑵ 근거 — 수량은 엔진이 정하고 ★언제나 절반★ 이다(고객이 고를 칸 0개).
 *  ⑶ 근거 — 목록 응답이 세 칸을 진작부터 싣는다(새 조회 0회).
 *  ⑷ ★문이 PC·폰과 같은 다섯이다★ — 두 소스를 읽어 견준다.
 *  ⑸ ★글자가 PC·폰 한 벌과 한 글자도 같다★ — 두 소스에서 뽑아 견준다.
 *  ⑹ ★모르면·이미 나갔으면·자동보유선이면 침묵한다★ — 그 회는 0픽셀.
 *  ⑺ 배선 — 줄에 실리고 화면이 종가청산 줄 아래·반복매매 줄 위에 그린다.
 *  ⑻ ★더하기만 했다★ — 종전 칸이 한 글자도 안 바뀐다.
 *  ⑼ 실자금 — 이 한 벌에 `fetch`·주문·`pause`/`resume` 가 0건이다.
 *  ⑽ 컴플라이언스 — 이 자리 글자에 금지표현이 0건이다.
 */
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

import {
  STRATEGY_HALF_SELL_FIXED_HALF_NOTE,
  STRATEGY_HALF_SELL_ONCE_NOTE,
  STRATEGY_LIVE_STATUSES,
  strategyHalfSellArmedText,
  scheduledStrategyRows,
} from "../src/lib/scheduledStrategyList.ts";

const HERE = dirname(fileURLToPath(import.meta.url));
const read = (...p) => readFileSync(join(HERE, "..", ...p), "utf8");
const readRepo = (...p) => readFileSync(join(HERE, "..", "..", ...p), "utf8");

const LIB = read("src", "lib", "scheduledStrategyList.ts");
const SCREEN = read("src", "components", "OrderPanel.tsx");
const ENGINE = readRepo(
  "alpha-backend", "app", "engine", "scheduled_strategy_engine.py",
);
const ROUTE = readRepo(
  "alpha-backend", "app", "api", "routes", "scheduled_strategy.py",
);
/** 글자의 출처 한 벌 — 폰 카드가 이 줄에 쓰는 바로 그 파일이다. */
const PHONE = readRepo("alpha-mobile", "src", "lib", "halfSoldNote.ts");
/** PC 전략 상세가 같은 사실을 적는 한 벌 — 문(gate)과 두 마디를 견줄 자리다. */
const PC = readRepo("alpha-desktop", "src", "lib", "halfSoldNote.ts");
const PHONE_SCREEN = readRepo("alpha-mobile", "app", "(tabs)", "scheduled.tsx");

const NL = String.fromCharCode(10);

/** 주석을 뺀 ★실행되는 줄★ 만 — 머리말이 근거로 적은 글자를 결함으로 세지 않는다. */
const codeOnly = (src) =>
  src
    .replace(/\{\/\*[\s\S]*?\*\/\}/g, "")
    .split(NL)
    .filter((l) => !/^\s*(\/\/|\*|\/\*)/.test(l))
    .join(NL);

/** 이 한 벌의 본문만 — 머리말을 결함으로 세지 않는다. */
const BODY = /export function strategyHalfSellArmedText\([\s\S]*?\n}/.exec(LIB)[0];

const ROW = (over = {}) => ({
  id: 1,
  symbol_name: "삼성전자",
  status: "entered",
  half_sell_pct: 3,
  ...over,
});

const LINE = strategyHalfSellArmedText("entered", 3, false, false);

// ── ⑴⑵⑶ 근거 — 엔진의 문 · 수량은 언제나 절반 · 응답에 이미 있다 ─────────

test("엔진은 그 칸으로 ⟪절반만 먼저 파는⟫ 가지를 가른다", () => {
  assert.ok(
    /if strategy\.half_sell_pct and not strategy\.half_sold and \(strategy\.entry_fill_price or 0\) > 0:/
      .test(ENGINE),
    "엔진의 절반매도 문이 바뀌었다 — 이 줄의 근거를 다시 세라",
  );
  assert.ok(
    /profit_pct >= strategy\.half_sell_pct/.test(ENGINE),
    "엔진이 그 수를 ⟪평단 대비 상승률⟫ 로 재던 자리가 바뀌었다",
  );
  assert.ok(
    /_execute_half_sell\(strategy, broker, current_price\)/.test(ENGINE),
    "엔진이 절반매도를 부르던 자리가 바뀌었다",
  );
});

test("수량은 엔진이 정하고 ★언제나 절반★ 이다 — 고객이 고를 칸 0개", () => {
  assert.ok(
    /sell_qty = int\(total \/ 2\) if ac in _STOCK_LIKE else total \/ 2/.test(ENGINE),
    "엔진이 절반을 셈하던 식이 바뀌었다 — 「수량은 언제나 절반」 이 거짓이 된다",
  );
});

test("나머지는 계속 들고 간다 — 전량청산이 아니다", () => {
  assert.ok(
    /절반매도\(target_gravity\)[\s\S]{0,160}나머지는 계속 보유/.test(ENGINE),
    "엔진의 절반매도가 ⟪보유를 남기는⟫ 가지가 아니게 됐다",
  );
});

test("자동보유선을 켠 회는 엔진이 그 문에 닿지 않는다", () => {
  assert.ok(
    /return\s+#\s*자동보유선 관리 중 — 정규 매도 로직 스킵/.test(ENGINE),
    "엔진의 자동보유선 분기가 바뀌었다 — 이 줄의 침묵 근거를 다시 세라",
  );
});

test("목록 응답은 세 칸을 진작부터 싣는다 — 새 조회 0회", () => {
  assert.ok(/"half_sell_pct":\s*s\.half_sell_pct/.test(ROUTE));
  assert.ok(/"half_sold":\s*getattr\(s, "half_sold", False\)/.test(ROUTE));
  assert.ok(
    /"auto_hold_enabled":\s*bool\(getattr\(s, "auto_hold_enabled", False\)\)/.test(ROUTE),
  );
});

test("이 한 벌은 새 조회를 0회 한다 — `fetch` 가 0건이다", () => {
  assert.equal(/\bfetch\s*\(/.test(codeOnly(LIB)), false);
});

// ── ⑷ 문이 PC·폰과 같은 다섯 ─────────────────────────────────────────────

test("PC·폰이 이 줄에 쓰는 문은 그 다섯이다", () => {
  for (const [name, src] of [["PC", PC], ["폰", PHONE]]) {
    const set = /const PRE_HALF_SELL_STATUS = new Set\(\[([\s\S]*?)\]\)/.exec(src);
    assert.ok(set, `${name} 의 그 집합이 사라졌다 — 세 기기가 갈린다`);
    const five = set[1].match(/'([a-z_]+)'/g).map((s) => s.replace(/'/g, ""));
    assert.deepEqual(
      [...five].sort(),
      ["entered", "entering", "exiting", "paused", "pending_entry"],
      `${name} 가 이 줄에 쓰는 다섯이 바뀌었다`,
    );
  }
});

test("이 한 벌의 문도 그 다섯이다 — 새 판정 0개", () => {
  assert.deepEqual(
    [...STRATEGY_LIVE_STATUSES].sort(),
    ["entered", "entering", "exiting", "paused", "pending_entry"],
  );
  assert.ok(
    /STRATEGY_LIVE_STATUSES as readonly string\[\]/.test(BODY),
    "이 한 벌이 제 상태 목록을 따로 지었다 — 문이 두 벌이 된다",
  );
  for (const st of STRATEGY_LIVE_STATUSES) {
    assert.notEqual(strategyHalfSellArmedText(st, 3, false, false), "", st);
  }
  for (const st of ["exited", "expired", "cancelled", "", "wat"]) {
    assert.equal(strategyHalfSellArmedText(st, 3, false, false), "", st);
  }
});

// ── ⑸ 글자가 PC·폰 한 벌과 한 글자도 같다 ──────────────────────────────

test("폰 한 벌의 그 세 토막을 한 글자도 안 고쳐 쓴다", () => {
  const armed = /export function halfSellArmedNote\([\s\S]*?\n}/.exec(PHONE);
  assert.ok(armed, "폰 한 벌이 사라졌다 — 글자의 출처가 없어졌다");
  const t = armed[0];
  // 폰 템플릿의 구멍은 `${pct}`·`${exit}` 둘이다 — 수만 메워 견준다.
  assert.ok(
    t.includes(
      "이 전략은 절반익절이 걸려 있습니다 — 평단보다 ${pct}% 오르면 그때 ⟪보유의 절반⟫ 이 ",
    ),
    "폰 첫 토막이 바뀌었다",
  );
  assert.ok(t.includes("먼저 나갑니다("), "폰 둘째 토막이 바뀌었다");
  assert.ok(
    t.includes(STRATEGY_HALF_SELL_FIXED_HALF_NOTE),
    "괄호 안의 그 한 마디가 폰과 갈렸다",
  );
  assert.ok(
    t.includes(STRATEGY_HALF_SELL_ONCE_NOTE),
    "꼬리 한 문장이 폰과 갈렸다",
  );
  // 이 한 벌이 실제로 내는 글자 — 위 토막을 이어 붙인 그것과 같다.
  assert.equal(
    LINE,
    "이 전략은 절반익절이 걸려 있습니다 — 평단보다 3% 오르면 그때 ⟪보유의 절반⟫ 이 " +
      `먼저 나갑니다(${STRATEGY_HALF_SELL_FIXED_HALF_NOTE}). ` +
      STRATEGY_HALF_SELL_ONCE_NOTE,
  );
});

test("PC 한 벌도 같은 두 마디를 적는다 — 세 기기가 갈리지 않았다", () => {
  const t = /export function halfSellTriggerNote\([\s\S]*?\n}/.exec(PC)[0];
  assert.ok(t.includes(STRATEGY_HALF_SELL_FIXED_HALF_NOTE), "PC 괄호가 갈렸다");
  assert.ok(t.includes("평단보다 ${pct}% 오르면"), "PC 첫 마디가 갈렸다");
  assert.ok(t.includes("한 회차에 한 번만"), "PC 꼬리가 갈렸다");
});

test("가리킬 칸이 이 탭에 없는 한 마디는 ⟪빼고⟫ 적는다(§178)", () => {
  // 폰 꼬리의 그 한 마디는 ⟪그 줄이 찍혀 있는 화면⟫ 의 말이다.
  assert.ok(/위 「\$\{exit\}」 은/.test(PHONE), "폰의 그 한 마디가 사라졌다");
  for (const w of ["매도조건", "목표선", "손절선"]) {
    assert.equal(LINE.includes(w), false, `이 탭에 없는 칸 「${w}」 을 가리켰다`);
  }
  // 이 탭에 그 세 낱말이 ★0글자★ 라는 사실도 함께 센다(주석은 뺀다).
  const screenText = SCREEN.replace(/\{\/\*[\s\S]*?\*\/\}/g, "");
  for (const w of ["매도조건", "목표선", "손절선"]) {
    assert.equal(
      screenText.includes(w),
      false,
      `이 탭에 「${w}」 이 생겼다 — 꼬리를 다시 세라`,
    );
  }
});

test("금액·수익률·날짜를 한 글자도 말하지 않는다", () => {
  for (const w of ["원", "KST", "손익", "수익률", "달러", "USD"]) {
    assert.equal(LINE.includes(w), false, w);
  }
});

// ── ⑹ 모르면·이미 나갔으면·자동보유선이면 침묵한다 ──────────────────────

test("수를 못 읽는 회는 ★0픽셀★ 이다 — 지어낸 수를 적지 않는다", () => {
  for (const v of [undefined, null, 0, -1, NaN, Infinity, "3", {}, [], true, false]) {
    assert.equal(strategyHalfSellArmedText("entered", v, false, false), "", String(v));
  }
});

test("읽을 수 있는 수는 그대로 적는다 — 소수도 깎지 않는다", () => {
  assert.ok(
    strategyHalfSellArmedText("entered", 0.1, false, false).includes("평단보다 0.1% 오르면"),
  );
  assert.ok(
    strategyHalfSellArmedText("entered", 100, false, false).includes("평단보다 100% 오르면"),
  );
  assert.ok(
    strategyHalfSellArmedText("entered", 2.5, false, false).includes("평단보다 2.5% 오르면"),
  );
});

test("이미 나간 회는 ★0픽셀★ 이다 — 앞으로 일어나지 않는 일이다", () => {
  assert.equal(strategyHalfSellArmedText("entered", 3, true, false), "");
});

test("`half_sold` 를 모르는 회는 ⟪아직 안 나갔다⟫ 쪽이다 — 엔진과 같다", () => {
  for (const v of [undefined, null, false, 0, "true", 1, {}]) {
    assert.notEqual(strategyHalfSellArmedText("entered", 3, v, false), "", String(v));
  }
});

test("자동보유선을 켠 회는 ★0픽셀★ 이다 — 엔진이 그 문에 닿지 않는다", () => {
  assert.equal(strategyHalfSellArmedText("entered", 3, false, true), "");
  for (const v of [undefined, null, false, 0, "true", 1, {}]) {
    assert.notEqual(strategyHalfSellArmedText("entered", 3, false, v), "", String(v));
  }
});

// ── ⑺ 배선 ──────────────────────────────────────────────────────────────

test("줄에 실린다 — 화면이 제 판정을 다시 짓지 않는다", () => {
  const [row] = scheduledStrategyRows([ROW()]);
  assert.equal(row.halfSellArmedText, LINE);
  const [off] = scheduledStrategyRows([ROW({ half_sell_pct: null })]);
  assert.equal(off.halfSellArmedText, "");
  const [sold] = scheduledStrategyRows([ROW({ half_sold: true })]);
  assert.equal(sold.halfSellArmedText, "");
  const [auto] = scheduledStrategyRows([ROW({ auto_hold_enabled: true })]);
  assert.equal(auto.halfSellArmedText, "");
  const [dead] = scheduledStrategyRows([ROW({ status: "exited" })]);
  assert.equal(dead.halfSellArmedText, "");
});

test("줄 만드는 자리가 서버의 그 세 칸을 그대로 넘긴다", () => {
  assert.ok(
    /halfSellArmedText: strategyHalfSellArmedText\(\s*status,\s*o\.half_sell_pct,\s*o\.half_sold,\s*o\.auto_hold_enabled,\s*\)/
      .test(LIB),
    "줄 만드는 자리의 배선이 바뀌었다",
  );
});

test("화면이 그 글자를 ⟪종가청산 줄 아래·반복매매 줄 위⟫ 에 그린다", () => {
  assert.ok(/\{!!s\.halfSellArmedText && \(/.test(SCREEN), "화면이 이 줄을 안 그린다");
  const iClose = SCREEN.indexOf("{!!s.sellAtCloseText && (");
  const iHalf = SCREEN.indexOf("{!!s.halfSellArmedText && (");
  const iRec = SCREEN.indexOf("{s.recursiveCycle && (");
  assert.ok(iClose > 0 && iHalf > 0 && iRec > 0);
  assert.ok(iClose < iHalf, "종가청산 줄보다 위로 올라갔다");
  assert.ok(iHalf < iRec, "반복매매 줄보다 아래로 내려갔다");
});

test("★새 색 0개★ — 이 패널이 이미 쓰는 하늘색 그 하나다", () => {
  const at = SCREEN.indexOf("{!!s.halfSellArmedText && (");
  const block = SCREEN.slice(at, at + 320);
  assert.ok(/text-\[#38bdf8\]/.test(block), "새 색을 지었다");
  assert.ok(
    /text-\[9px\]/.test(block) && /leading-snug/.test(block),
    "이웃 줄과 꼴이 갈렸다",
  );
  assert.ok(
    (SCREEN.match(/text-\[#38bdf8\]/g) ?? []).length >= 2,
    "그 하늘색이 이 패널에 원래 없었다 — 새 색이다",
  );
});

test("글머리·표식을 새로 만들지 않았다 — 폰 한 벌도 글머리가 0개다", () => {
  for (const m of ["✂", "↻", "✓", "⚠️", "📌", "🔍"]) {
    assert.equal(LINE.includes(m), false, m);
  }
  assert.ok(LINE.startsWith("이 전략은"), "줄 앞에 새 표식이 붙었다");
});

// ── ⑻ 더하기만 했다 ─────────────────────────────────────────────────────

test("종전 칸은 한 글자도 안 바뀐다 — 순수 추가다", () => {
  const [row] = scheduledStrategyRows([
    ROW({
      use_market_exit: false,
      use_credit: true,
      recursive: true,
      recursive_max_cycles: 3,
      cycle_count: 1,
    }),
  ]);
  assert.equal(row.name, "삼성전자");
  assert.ok(row.exitOrderTypeText.length > 0);
  assert.ok(row.creditText.length > 0);
  assert.ok(row.recursiveCycle !== null);
  assert.ok(row.halfSellArmedText.length > 0);
});

test("절반익절을 안 걸어 둔 고객의 화면은 ⟪한 픽셀도⟫ 안 바뀐다", () => {
  const [row] = scheduledStrategyRows([ROW({ half_sell_pct: null })]);
  assert.equal(row.halfSellArmedText, "");
  const [noKey] = scheduledStrategyRows([{ id: 2, symbol_name: "A", status: "entered" }]);
  assert.equal(noKey.halfSellArmedText, "");
});

// ── ⑼ 실자금 · ⑽ 컴플라이언스 ───────────────────────────────────────────

test("이 한 벌은 주문·정지·재개를 0건 한다", () => {
  for (const w of ["_LIVE_ORDER_ENABLED", "order", "pause", "resume", "cancel"]) {
    assert.equal(BODY.includes(w), false, w);
  }
});

test("이 자리 글자에 금지표현이 0건이다", () => {
  for (const w of ["자동매매", "수익보장", "원금보장", "투자자문", "일임", "확정수익"]) {
    assert.equal(LINE.includes(w), false, w);
  }
});

test("폰 카드가 이 줄을 그리던 자리가 그대로다 — 세 기기가 같이 말한다", () => {
  assert.ok(
    /halfSellArmedNote\(\{/.test(PHONE_SCREEN),
    "폰 카드가 이 줄을 안 그린다 — 글자의 출처를 다시 세라",
  );
  assert.ok(/halfSellPct: s\.half_sell_pct/.test(PHONE_SCREEN));
});
