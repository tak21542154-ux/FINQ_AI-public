/**
 * scheduledStrategyDcaNextTrigger.contract.test.mjs — 웹 「전략」 탭이 ⟪다음 차수
 * 물타기가 얼마에 매수되는가⟫ 를 ★엔진이 보는 그 식으로만★ 적는다는 계약(§178).
 *
 * 실행: node --test "__tests__/scheduledStrategyDcaNextTrigger.contract.test.mjs"
 *
 * ★무엇을 지키는가★
 *  ⑴ 식이 엔진과 같다 — `base = dca_last_fill_price or entry_fill_price` ·
 *    `trigger = base * (1 - drop/100)`. ⟪평단⟫ 이 기준이 아니다.
 *  ⑵ 문이 엔진의 다섯 줄 그대로다 — `entered` 아님·매수정지·차수 1 이하·
 *    트리거 0 이하·남은 차수 0·기준가 0 은 전부 ★빈 글자★.
 *  ⑶ 어휘 — 문장이 PC 한 벌(`dcaNextTriggerNote`)의 머리 문장과 한 글자도 같다.
 *  ⑷ 표기 — 자산군별 가격 꼴을 이 파일 한 벌로 쓴다(코인 소수·$·pt·원).
 *  ⑸ 화면에 없는 칸 이름(「평단」)을 가리키지 않는다.
 *  ⑹ 배선 — 화면이 그 한 벌을 부르고 글자·색을 제가 짓지 않는다.
 *  ⑺ 새 조회 0회 — 이 한 벌에 `fetch` 가 0건이고 백엔드 0파일이다.
 *  ⑻ 실자금 — 주문 경로를 한 줄도 건드리지 않았다.
 *  ⑼ 컴플라이언스 — 이 자리 글자에 금지표현이 0건이다.
 */
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

import {
  strategyDcaNextTriggerText,
  scheduledStrategyRows,
} from "../src/lib/scheduledStrategyList.ts";

const HERE = dirname(fileURLToPath(import.meta.url));
// CRLF 체크아웃(core.autocrlf=true)이 아래 `NL + "}" + NL` 경계 찾기를 깨뜨린다
// — 읽을 때 정규화한다(production 코드 0줄, readSourceForWiring.ts 전례).
const read = (...p) => readFileSync(join(HERE, "..", ...p), "utf8").replace(/\r\n/g, "\n");
const readRepo = (...p) => readFileSync(join(HERE, "..", "..", ...p), "utf8").replace(/\r\n/g, "\n");
const LIB = read("src", "lib", "scheduledStrategyList.ts");
const SCREEN = read("src", "components", "OrderPanel.tsx");
const NL = String.fromCharCode(10);

/** 이 한 벌의 ★실행되는 몸★ 만 — 머리말이 근거로 적은 이름을 결함으로 세지 않는다. */
const FN = (() => {
  const at = LIB.indexOf("export function strategyDcaNextTriggerText(");
  assert.ok(at > 0, "한 벌이 없다");
  return LIB.slice(at, LIB.indexOf(NL + "}" + NL, at) + 3);
})();

/** 2차까지 들어간 3차 물타기 전략 — 엔진이 이 문을 ⟪지금⟫ 평가하는 그 모양. */
const base = (over = {}) => ({
  status: "entered",
  buyHalted: false,
  tiers: 3,
  currentTier: 2,
  dropPct: 5,
  lastFillPrice: 67000,
  entryFillPrice: 68500,
  assetClass: "stock",
  ...over,
});

const EXPECTED =
  "다음 3차 물타기는 63,650원 이하가 되면 매수됩니다 (직전 차수 체결가 67,000원 에서 5% 하락).";

// ── ⑴ 식이 엔진과 같다 ───────────────────────────────────────────────

test("⟪직전 차수 체결가⟫ 에서 재고, 평단에서 재지 않는다", () => {
  // 엔진: base = dca_last_fill_price(67,000) → 67,000 × 0.95 = 63,650
  assert.equal(strategyDcaNextTriggerText(base()), EXPECTED);
  // 평단(68,500)에서 쟀다면 65,075 다 — 그 수가 나오면 안 된다.
  assert.equal(strategyDcaNextTriggerText(base()).includes("65,075"), false);
});

test("★`or` 의 순서까지 엔진과 같다★ — 체결가가 0 이면 평단으로 떨어진다", () => {
  const t = strategyDcaNextTriggerText(base({ lastFillPrice: 0 }));
  // 68,500 × 0.95 = 65,075
  assert.ok(t.includes("65,075원"), t);
  assert.ok(t.includes("68,500원"), t);
});

test("차수 번호는 ⟪지금까지 체결된 차수 + 1⟫ 이다", () => {
  assert.ok(strategyDcaNextTriggerText(base({ currentTier: 0 })).startsWith("다음 1차"));
  assert.ok(strategyDcaNextTriggerText(base({ currentTier: 1 })).startsWith("다음 2차"));
});

// ── ⑵ 문은 엔진의 그 다섯 줄 그대로다 ─────────────────────────────────

test("★엔진이 이 문을 평가하지 않는 회는 한 글자도 안 적는다★", () => {
  const cases = [
    // `entered` 갈래 ★안에만★ 있는 문이다
    { status: "entering" },
    { status: "exiting" },
    { status: "pending_entry" },
    { status: "waiting" },
    { status: "paused" },
    { status: "exited" },
    { status: "expired" },
    { status: "cancelled" },
    { status: "" },
    { status: null },
    // 매수정지 — 엔진이 그 회에 이 문을 건너뛴다(`if not buy_halted and ...`)
    { buyHalted: true },
    // 물타기가 아니다
    { tiers: 1 },
    { tiers: 0 },
    { tiers: null },
    // 하락 트리거가 0 이하 — 엔진도 `False` 다
    { dropPct: 0 },
    { dropPct: -3 },
    { dropPct: null },
    { dropPct: undefined },
    { dropPct: "5" },
    // 남은 차수가 없다 — 엔진도 `False` 다
    { currentTier: 3 },
    { currentTier: 4 },
    // 기준가를 못 읽는다(둘 다 0·없음·날값) — 엔진도 `base <= 0` 에 `False` 다
    { lastFillPrice: 0, entryFillPrice: 0 },
    { lastFillPrice: null, entryFillPrice: undefined },
    { lastFillPrice: -1, entryFillPrice: -2 },
    { lastFillPrice: "67000", entryFillPrice: "68500" },
    { lastFillPrice: Number.NaN, entryFillPrice: Number.NaN },
    // 하락 100% 이상으로 저장된 옛 행 — 트리거가 0 이하라 적을 가격이 없다
    { dropPct: 100 },
    { dropPct: 140 },
  ];
  for (const c of cases) {
    assert.equal(strategyDcaNextTriggerText(base(c)), "", JSON.stringify(c));
  }
});

test("★「남은 차수가 없습니다」 로 바꿔 적지 않는다★ — 그것은 바로 위 줄의 말이다", () => {
  assert.equal(strategyDcaNextTriggerText(base({ currentTier: 3 })), "");
  assert.equal(FN.includes("남은 차수가 없습니다"), false);
});

// ── ⑶ 어휘 — PC 한 벌의 그 문장이다 ──────────────────────────────────

test("문장이 PC 한 벌(`dcaNextTriggerNote`)의 머리 문장과 한 글자도 같다", () => {
  const pc = readRepo("alpha-desktop", "src", "lib", "dcaNextTriggerNote.ts");
  assert.ok(pc.includes("차 물타기는 ${triggerText} 이하가 되면 매수됩니다 "), "PC 앞토막");
  assert.ok(pc.includes("(직전 차수 체결가 ${baseText} 에서 ${drop}% 하락)."), "PC 뒷토막");
  // 웹도 그 글자 그대로다 — 새 낱말 0글자(값만 이 파일 한 벌로 찍는다).
  assert.ok(FN.includes("차 물타기는 ${strategyEntryPriceText(trigger, input.assetClass)} 이하가 되면 매수됩니다 "));
  assert.ok(FN.includes("(직전 차수 체결가 ${strategyEntryPriceText(base, input.assetClass)} 에서 ${drop}% 하락)."));
});

test("「물타기 N차」 는 엔진이 고객 알림에 쓰는 그 글자다", () => {
  const eng = readRepo("alpha-backend", "app", "engine", "scheduled_strategy_engine.py");
  assert.ok(eng.includes('tier_label = f"물타기 {tier + 1}차"'));
});

// ── ⑷ 표기 — 자산군을 본다 ───────────────────────────────────────────

test("자산군별 가격 꼴을 이 파일 한 벌로 쓴다 — 1원 미만 코인이 0 으로 사라지지 않는다", () => {
  const coin = strategyDcaNextTriggerText(
    base({ assetClass: "coin", lastFillPrice: 0.00001234, entryFillPrice: 0, dropPct: 10 }),
  );
  assert.ok(coin.includes("0.00001234원"), coin);

  const us = strategyDcaNextTriggerText(
    base({ assetClass: "us_stock", lastFillPrice: 185.32, entryFillPrice: 0, dropPct: 10 }),
  );
  assert.ok(us.includes("$166.79"), us);
  assert.ok(us.includes("$185.32"), us);
  assert.equal(us.includes("원"), false, "달러에 「원」 을 붙이지 않는다");

  const fut = strategyDcaNextTriggerText(
    base({ assetClass: "kr_futures", lastFillPrice: 340.5, entryFillPrice: 0, dropPct: 10 }),
  );
  assert.ok(fut.includes("pt"), fut);
  assert.equal(fut.includes("원"), false, "지수 포인트에 「원」 을 붙이면 승수분의 1 로 말하는 것이다");
});

// ── ⑸ 화면에 없는 칸 이름을 가리키지 않는다 ───────────────────────────

test("★이 탭에 「평단」 이 0곳이라 그 낱말을 가리키지 않는다★", () => {
  assert.equal(strategyDcaNextTriggerText(base()).includes("평단"), false);
  const at = SCREEN.indexOf("{s.dcaNextTriggerText}");
  assert.ok(at > 0);
  assert.equal(SCREEN.slice(at - 60, at + 60).includes("평단"), false);
});

test("수량·수익 어휘가 0건이다 — 이 줄은 가격 둘과 차수뿐이다", () => {
  const t = strategyDcaNextTriggerText(base());
  for (const bad of ["계약", "수익", "예상"]) {
    assert.equal(t.includes(bad), false, bad);
  }
  assert.ok(t.includes("5% 하락"), "하락폭은 적는다");
});

// ── ⑹ 배선 ──────────────────────────────────────────────────────────

test("목록 한 벌이 서버 칸을 그대로 넘긴다 — 화면이 셈하지 않는다", () => {
  const [row] = scheduledStrategyRows([
    {
      id: 1,
      symbol: "005930",
      symbol_name: "삼성전자",
      status: "entered",
      buy_halted: false,
      dca_max_tiers: 3,
      dca_current_tier: 2,
      dca_drop_pct: 5,
      dca_last_fill_price: 67000,
      entry_fill_price: 68500,
      asset_class: "stock",
    },
  ]);
  assert.equal(row.dcaNextTriggerText, EXPECTED);
});

test("칸을 안 주는 구버전 서버에는 빈 글자다", () => {
  const [row] = scheduledStrategyRows([
    { id: 2, symbol: "005930", symbol_name: "삼성전자", status: "entered" },
  ]);
  assert.equal(row.dcaNextTriggerText, "");
});

test("화면이 그 한 벌을 부르고 글자·색을 제가 짓지 않는다", () => {
  assert.ok(SCREEN.includes("{s.dcaNextTriggerText}"));
  assert.ok(SCREEN.includes("{!!s.dcaNextTriggerText && ("));
  // 새 색 0개 — 바로 위 차수 줄과 같은 `#9999bb` 다.
  const at = SCREEN.indexOf("{s.dcaNextTriggerText}");
  assert.ok(SCREEN.slice(at - 200, at).includes("text-[#9999bb]"));
  // 문장을 화면이 짓지 않는다.
  assert.equal(SCREEN.includes("이하가 되면 매수됩니다"), false);
  assert.ok(LIB.includes("dcaNextTriggerText: strategyDcaNextTriggerText({"));
});

// ── ⑺ 새 조회 0회 · 서버가 그 칸을 이미 내려준다 ─────────────────────

test("★새 조회 0회★ — 이 한 벌에 `fetch` 가 0건이다", () => {
  assert.ok(FN.length > 0);
  assert.equal(/fetch\s*\(/.test(FN), false);
  assert.equal(/Date\.now\s*\(/.test(FN), false);
});

test("★서버가 그 네 칸을 실제로 내려준다★ — 새 라우트 0개", () => {
  const route = readRepo("alpha-backend", "app", "api", "routes", "scheduled_strategy.py");
  assert.ok(route.includes('"dca_last_fill_price": getattr(s, "dca_last_fill_price"'));
  assert.ok(route.includes('"dca_drop_pct": getattr(s, "dca_drop_pct"'));
  assert.ok(route.includes('"entry_fill_price": s.entry_fill_price or 0'));
  assert.ok(route.includes('"buy_halted": bool(getattr(s, "buy_halted", False))'));
});

test("★엔진이 그 칸으로 다음 차수를 사거나 안 산다★ — 표시용 값이 아니다", () => {
  const eng = readRepo("alpha-backend", "app", "engine", "scheduled_strategy_engine.py");
  assert.ok(eng.includes("base = strategy.dca_last_fill_price or strategy.entry_fill_price"));
  assert.ok(eng.includes("trigger = base * (1 - strategy.dca_drop_pct / 100.0)"));
  assert.ok(eng.includes("return current_price <= trigger"));
  // 매수정지면 엔진이 이 문을 건너뛴다 — 우리도 0픽셀이다.
  assert.ok(eng.includes("if not buy_halted and _dca_should_add(strategy, current_price):"));
  // 평단과 기준은 ★서로 다른 값★ 으로 적힌다.
  assert.ok(eng.includes("s.dca_last_fill_price = fill_px"));
});

// ── ⑻⑼ 실자금 · 컴플라이언스 ────────────────────────────────────────

test("실자금 주문 경로를 한 줄도 건드리지 않았다", () => {
  const at = SCREEN.indexOf("{s.dcaNextTriggerText}");
  assert.ok(at > 0);
  const mine = FN + SCREEN.slice(at - 1800, at + 200);
  for (const bad of ["_LIVE_ORDER_ENABLED", "place_order", "sendOrder"]) {
    assert.ok(!mine.includes(bad), "이 회차가 " + bad + " 를 적었다");
  }
  // 이 한 벌은 ⟪읽기⟫ 만 한다 — 전략을 바꾸는 낱말이 0건이다.
  for (const bad of ["pause", "resume", "fetch("]) {
    assert.equal(FN.includes(bad), false, bad);
  }
});

test("이 자리 글자에 금지표현이 0건이다", () => {
  const texts = [
    strategyDcaNextTriggerText(base()),
    strategyDcaNextTriggerText(base({ assetClass: "us_stock" })),
  ];
  for (const t of texts) {
    for (const bad of ["자동매매", "수익보장", "원금보장", "투자자문", "일임", "확실한 수익"]) {
      assert.equal(t.includes(bad), false, bad);
    }
  }
});
