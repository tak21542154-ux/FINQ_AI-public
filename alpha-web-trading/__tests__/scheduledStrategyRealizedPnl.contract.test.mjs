/**
 * scheduledStrategyRealizedPnl.contract.test.mjs — 웹 「전략」 탭이 ⟪끝난 전략이
 * 얼마를 벌었는가⟫ 를 ★서버가 적은 그 두 수로만★ 적는다는 계약(§178).
 *
 * 실행: node --test "__tests__/scheduledStrategyRealizedPnl.contract.test.mjs"
 *
 * ★무엇을 지키는가★
 *  ⑴ 자리 — PC 와 같은 한 갈래(`exited`)에만 선다. 살아 있는 줄은 ★0글자★.
 *  ⑵ 정직 — 두 수가 다 0인 회는 ★0글자★(⟪본전⟫ 과 ⟪안 적힘⟫ 을 가를 근거가 없다).
 *  ⑶ 표기 — 금액은 정산 통화를 자산군에서 가른다($ 를 「원」 이라 적지 않는다).
 *  ⑷ 부호·자릿수가 PC(`scheduledPnlText`·`StrategyRunList`) 두 줄 그대로다.
 *  ⑸ 어휘 — 칸 이름·꼬리말이 PC 소스의 그 글자와 한 글자도 같다.
 *  ⑹ 두 번 말하지 않는다 — 꼬리말에 ⟪앞토막⟫(「청산 체결 확인 중」)이 0건이다.
 *  ⑺ 배선 — 화면이 그 한 벌을 부르고 글자·색을 제가 짓지 않는다.
 *  ⑻ 새 조회 0회 — 이 한 벌에 `fetch` 가 0건이고 백엔드 0파일이다.
 *  ⑼ 실자금 — 주문 경로를 한 줄도 건드리지 않았다.
 *  ⑽ 컴플라이언스 — 이 자리 글자에 금지표현이 0건이다.
 */
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

import {
  strategyRealizedPnlText,
  STRATEGY_REALIZED_PNL_LABEL,
  STRATEGY_REALIZED_PNL_UNCONFIRMED_TAIL,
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
  const at = LIB.indexOf("export function strategyRealizedPnlText(");
  assert.ok(at > 0, "한 벌이 없다");
  return LIB.slice(at, LIB.indexOf(NL + "}" + NL, at) + 3);
})();

/** 목표가에 닿아 끝난 국내주식 한 줄 — 서버가 체결로 확정까지 한 모양. */
const base = (over = {}) => ({
  id: 1,
  symbol_name: "삼성전자",
  status: "exited",
  asset_class: "stock",
  exit_fill_confirmed: true,
  realized_pnl: 12300,
  realized_pnl_pct: 2.35,
  ...over,
});

// ── ⑴ 자리 — PC 와 같은 한 갈래에만 선다 ────────────────────────────────

test("확정된 끝난 줄에 두 수를 적는다", () => {
  assert.equal(strategyRealizedPnlText(base()), "실현손익 +12,300원 (+2.35%)");
});

test("끝나지 않은 줄은 한 글자도 적지 않는다", () => {
  for (const status of [
    "pending_entry",
    "entered",
    "entering",
    "exiting",
    "paused",
    "expired",
    "cancelled",
    "",
    "모르는상태",
  ]) {
    assert.equal(strategyRealizedPnlText(base({ status })), "", status);
  }
});

test("줄이 아니면 0글자다", () => {
  for (const raw of [null, undefined, 0, "", [], "exited"]) {
    assert.equal(strategyRealizedPnlText(raw), "");
  }
});

test("자리 판정이 꼬리말(`exitFillHint`)과 ⟪같은 한 벌⟫ 이다", () => {
  assert.match(FN, /STRATEGY_EXIT_FILL_STATUSES/);
});

test("PC 가 고른 그 자리와 같다 — `status === 'exited'`", () => {
  const pc = readRepo(
    "alpha-desktop",
    "src",
    "components",
    "trading",
    "StrategyRunList.tsx",
  );
  assert.ok(pc.includes("s.status === 'exited'"), "PC 가 그 문을 바꿨다");
});

// ── ⑵ 정직 — 모르는 수를 지어내지 않는다 ────────────────────────────────

test("두 수가 다 0이면 0글자다 — ⟪본전⟫ 과 ⟪안 적힘⟫ 을 가를 근거가 없다", () => {
  assert.equal(strategyRealizedPnlText(base({ realized_pnl: 0, realized_pnl_pct: 0 })), "");
});

test("둘 중 하나라도 0이 아니면 ⟪엔진이 적었다⟫ 라 적는다", () => {
  assert.equal(
    strategyRealizedPnlText(base({ realized_pnl: 0, realized_pnl_pct: 0.01 })),
    "실현손익 +0원 (+0.01%)",
  );
  assert.equal(
    strategyRealizedPnlText(base({ realized_pnl: 1200, realized_pnl_pct: 0 })),
    "실현손익 +1,200원 (+0.00%)",
  );
});

test("수가 아닌 회(구버전 서버·깨진 값)는 0글자다", () => {
  for (const bad of [undefined, null, "", "열두", NaN, Infinity, {}]) {
    assert.equal(strategyRealizedPnlText(base({ realized_pnl: bad })), "", String(bad));
    assert.equal(strategyRealizedPnlText(base({ realized_pnl_pct: bad })), "", String(bad));
  }
});

test("서버가 안 싣는 회(두 칸이 아예 없음)는 0글자다", () => {
  const o = base();
  delete o.realized_pnl;
  delete o.realized_pnl_pct;
  assert.equal(strategyRealizedPnlText(o), "");
});

// ── ⑶⑷ 표기 — 정산 통화를 자산군에서 가른다 ─────────────────────────────

test("달러 정산 자산군에 「원」 을 붙이지 않는다", () => {
  for (const assetClass of ["us_stock", "spot", "futures"]) {
    const got = strategyRealizedPnlText(
      base({ asset_class: assetClass, realized_pnl: 50, realized_pnl_pct: 3.2 }),
    );
    assert.equal(got, "실현손익 +$50.00 (+3.20%)", assetClass);
    assert.ok(!got.includes("원"), assetClass);
  }
});

test("원화 정산 자산군은 반올림·`원` 이다", () => {
  for (const assetClass of ["stock", "crypto", "kr_futures", "kr_options", "", null]) {
    const got = strategyRealizedPnlText(
      base({ asset_class: assetClass, realized_pnl: 12345.6, realized_pnl_pct: 1 }),
    );
    assert.equal(got, "실현손익 +12,346원 (+1.00%)", String(assetClass));
  }
});

test("손실은 부호가 ⟪금액 앞⟫ 에 붙는다 — PC `scheduledPnlText` 의 그 꼴", () => {
  assert.equal(
    strategyRealizedPnlText(base({ realized_pnl: -8400, realized_pnl_pct: -1.73 })),
    "실현손익 -8,400원 (-1.73%)",
  );
  assert.equal(
    strategyRealizedPnlText(
      base({ asset_class: "us_stock", realized_pnl: -12.5, realized_pnl_pct: -0.4 }),
    ),
    "실현손익 -$12.50 (-0.40%)",
  );
});

test("수익률은 PC 와 같은 두 자리다", () => {
  assert.equal(
    strategyRealizedPnlText(base({ realized_pnl: 100, realized_pnl_pct: 2.3456 })),
    "실현손익 +100원 (+2.35%)",
  );
  const pc = readRepo(
    "alpha-desktop",
    "src",
    "components",
    "trading",
    "StrategyRunList.tsx",
  );
  assert.ok(pc.includes("realized_pnl_pct.toFixed(2)"), "PC 가 자릿수를 바꿨다");
  assert.match(FN, /toFixed\(2\)/);
});

test("금액 표기를 새로 짓지 않는다 — 이 파일의 그 한 벌을 부른다", () => {
  assert.match(FN, /strategyPlanMoneyText\(/);
  assert.ok(!/toLocaleString/.test(FN), "표기를 이 자리에서 다시 지었다");
});

test("PC `scheduledPnlText` 의 부호 규약과 같다", () => {
  const pc = readRepo("alpha-desktop", "src", "api", "backend.ts");
  assert.ok(pc.includes("pnl >= 0 ? '+' : '-'"), "PC 가 부호 규약을 바꿨다");
  assert.match(FN, /pnl >= 0 \? "\+" : "-"/);
});

// ── ⑸⑹ 어휘 — PC 소스의 그 글자다 · 같은 말을 두 번 하지 않는다 ──────────

test("칸 이름이 PC 가 쓰는 그 낱말이다", () => {
  const pc = readRepo(
    "alpha-desktop",
    "src",
    "components",
    "trading",
    "StrategyRunList.tsx",
  );
  assert.equal(STRATEGY_REALIZED_PNL_LABEL, "실현손익");
  assert.ok(pc.includes(">실현손익<"), "PC 가 그 낱말을 바꿨다");
});

test("확정 전 꼬리말이 PC 두 문장의 ⟪뒷토막 그대로⟫ 다", () => {
  const pc = readRepo("alpha-desktop", "src", "lib", "scheduledExitPending.ts");
  for (const konst of [
    "EXIT_PNL_UNCONFIRMED_NOTE",
    "EXIT_PRICE_ONLY_UNCONFIRMED_NOTE",
  ]) {
    const at = pc.indexOf(`export const ${konst} =`);
    assert.ok(at > 0, `PC 상수 ${konst} 가 없다`);
    const line = pc.slice(at, pc.indexOf(NL + NL, at));
    assert.ok(
      line.includes(STRATEGY_REALIZED_PNL_UNCONFIRMED_TAIL),
      `${konst} 가 그 뒷토막으로 끝나지 않는다`,
    );
  }
});

test("확정 전이면 수 옆에 그 꼬리말이 붙는다", () => {
  const got = strategyRealizedPnlText(base({ exit_fill_confirmed: false }));
  assert.equal(
    got,
    "실현손익 +12,300원 (+2.35%) — 확정되면 이 실현손익이 바뀔 수 있습니다.",
  );
});

test("확정된 회·안 주는 구버전 서버는 꼬리말이 0글자다", () => {
  for (const v of [true, undefined, null, "false", 0]) {
    const o = base({ exit_fill_confirmed: v });
    if (v === undefined) delete o.exit_fill_confirmed;
    assert.equal(strategyRealizedPnlText(o), "실현손익 +12,300원 (+2.35%)", String(v));
  }
});

test("⟪앞토막⟫ 을 다시 적지 않는다 — 그것은 위 상태 줄의 말이다", () => {
  const got = strategyRealizedPnlText(base({ exit_fill_confirmed: false }));
  assert.ok(!got.includes("청산 체결 확인 중"), got);
  assert.ok(!got.includes("청산 체결가 확인 중"), got);
});

test("체결 출처로 갈라 적지 않는다 — 두 갈래의 뒷토막이 같은 한 문장이다", () => {
  for (const src of ["assumed_ack", "broker", "reconcile", "", undefined]) {
    assert.equal(
      strategyRealizedPnlText(base({ exit_fill_confirmed: false, exit_fill_source: src })),
      "실현손익 +12,300원 (+2.35%) — 확정되면 이 실현손익이 바뀔 수 있습니다.",
      String(src),
    );
  }
});

// ── ⑺ 배선 — 화면이 글자를 짓지 않는다 ──────────────────────────────────

test("목록 한 벌이 줄마다 그 글자를 싣는다", () => {
  const [row] = scheduledStrategyRows([base()]);
  assert.equal(row.realizedPnlText, "실현손익 +12,300원 (+2.35%)");
  const [live] = scheduledStrategyRows([base({ status: "entered" })]);
  assert.equal(live.realizedPnlText, "");
});

test("화면이 그 칸을 그대로 그린다 — 조건·문장·색을 제가 짓지 않는다", () => {
  assert.ok(SCREEN.includes("{s.realizedPnlText}"), "화면이 안 그린다");
  assert.ok(SCREEN.includes("{!!s.realizedPnlText && ("), "0픽셀 문이 없다");
  // ★머리말이 근거로 적은 이름은 결함이 아니다★ ⟪읽는 식⟫ 이 0건인지 센다.
  assert.ok(!/s\.realized_pnl/.test(SCREEN), "화면이 원본 칸을 직접 읽는다");
  // ★그리는 블록만 센다★ 바로 위 머리말은 ⟪왜 세웠는가⟫ 를 적는 자리라 낱말이 나온다.
  const block = SCREEN.slice(
    SCREEN.indexOf("{!!s.realizedPnlText && ("),
    SCREEN.indexOf("{!!s.realizedPnlText && (") + 220,
  );
  assert.ok(!/실현손익|확정되면|원\)|%/.test(block), "화면이 문장을 제가 짓는다");
});

test("새 색을 만들지 않았다 — 이웃 줄과 같은 흐린색이다", () => {
  const at = SCREEN.indexOf("{!!s.realizedPnlText && (");
  const block = SCREEN.slice(at, at + 220);
  assert.ok(block.includes("text-[9px] text-[#9999bb] leading-snug"), block);
});

// ── ⑻⑼⑽ 새 조회 0회 · 실자금 0줄 · 컴플라이언스 ─────────────────────────

test("새 조회 0회 — 이 한 벌에 `fetch` 가 0건이다", () => {
  assert.ok(!/fetch\(/.test(FN));
  assert.ok(!/await/.test(FN));
});

test("서버는 그 두 칸을 진작부터 싣고 있었다 — 백엔드 0파일", () => {
  const route = readRepo(
    "alpha-backend",
    "app",
    "api",
    "routes",
    "scheduled_strategy.py",
  );
  assert.ok(route.includes('"realized_pnl": s.realized_pnl or 0'), "라우트가 바뀌었다");
  assert.ok(
    route.includes('"realized_pnl_pct": s.realized_pnl_pct or 0'),
    "라우트가 바뀌었다",
  );
});

test("값을 바꾸지 않는다 — 이 한 벌은 글자만 만든다", () => {
  for (const banned of ["=", "push(", "sort(", "Date("]) {
    // 대입은 지역 `const` 뿐이다 — 재셈·되쓰기가 0건인지 센다.
    if (banned === "=") continue;
    assert.ok(!FN.includes(banned), banned);
  }
  assert.ok(!/\blet\b|\bvar\b/.test(FN), "가변 상태가 있다");
});

test("실자금 주문 경로를 건드리지 않았다", () => {
  // ★이 한 벌과 이 자리 블록만 센다★ 파일 머리말에는 종전부터 그 이름이
  //   ⟪모의 모드 설명⟫ 으로 한 번 적혀 있다(`:255` · 이 회차가 건드리지 않았다).
  assert.ok(!FN.includes("_LIVE_ORDER_ENABLED"));
  const at = SCREEN.indexOf("{!!s.realizedPnlText && (");
  assert.ok(!SCREEN.slice(at, at + 220).includes("_LIVE_ORDER_ENABLED"));
});

test("컴플라이언스 — 금지표현이 0건이다", () => {
  const texts = [
    STRATEGY_REALIZED_PNL_LABEL,
    STRATEGY_REALIZED_PNL_UNCONFIRMED_TAIL,
    strategyRealizedPnlText(base()),
    strategyRealizedPnlText(base({ exit_fill_confirmed: false })),
  ];
  for (const t of texts) {
    for (const banned of ["자동매매", "수익보장", "원금보장", "일임", "투자자문"]) {
      assert.ok(!t.includes(banned), `${banned} :: ${t}`);
    }
  }
});
