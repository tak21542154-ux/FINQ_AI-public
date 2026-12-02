/**
 * gridBudgetNote.contract.test.mjs — 웹 「서브 전략」 › ⟪그리드⟫ 가 ★격자를 다 채우면
 * 얼마가 나가는지★ 를 적고, 그것을 같은 창의 ‹투자금› 과 견준다는 계약(§178).
 *
 * 실행: node --test "__tests__/gridBudgetNote.contract.test.mjs"
 *
 * ★무엇을 지키는가★
 *  ⑴ 셈 — 총액은 ⟪격자당 × 격자 수⟫ 이고 ★가격 띠는 0번 들어간다★.
 *  ⑵ 모르면 한 글자도 안 적는다 — 0·음수·NaN·빈 값은 `''`(0픽셀).
 *  ⑶ 견주기 — ‹투자금› 을 넘는 회에만 말하고, 안 넘는 회는 ★0픽셀★ 이다.
 *     ‹투자금› 을 모르는 회에는 ★견주지 않는다★(단정하지 않는다).
 *  ⑷ 배선 — 화면이 그 한 벌을 부르고 문장을 제가 짓지 않으며,
 *     그 줄이 ★가격 띠 조건 밖⟫ 에 선다(종전에는 안에 갇혀 0픽셀이었다).
 *  ⑸ 저장을 막지 않는다 — 이 조각이 저장 경로를 0글자 바꾸지 않았다.
 *  ⑹ 컴플라이언스 — 이 글자에 '자동매매'·수익보장·자문·일임 어휘가 0건이다.
 */
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

import { gridBudgetView, GRID_BUDGET_UNIT } from "../src/lib/gridBudgetNote.ts";

const HERE = dirname(fileURLToPath(import.meta.url));
const read = (...p) => readFileSync(join(HERE, "..", ...p), "utf8");
const SCREEN = read("src", "components", "SubStrategy.tsx");
const LIB = read("src", "lib", "gridBudgetNote.ts");

// ── ⑴ 셈 ────────────────────────────────────────────────────────────────────

test("총액은 ⟪격자당 × 격자 수⟫ 다 — 기본값 10개 × 100,000원 = 1,000,000원", () => {
  const v = gridBudgetView({ investAmount: 1000000, gridCount: 10, gridPerAmount: 100000 });
  assert.equal(v.total, 1000000);
  assert.ok(v.totalText.includes("1,000,000" + GRID_BUDGET_UNIT), v.totalText);
  assert.ok(v.totalText.includes("100,000" + GRID_BUDGET_UNIT), v.totalText);
  assert.ok(v.totalText.includes("10개"), v.totalText);
});

test("가격 띠는 셈에 0번 들어간다 — 띠가 없어도 같은 수·같은 글자다", () => {
  const withBand = gridBudgetView({
    investAmount: 1000000, gridCount: 10, gridPerAmount: 100000,
    grid_upper: 90000, grid_lower: 70000,
  });
  const noBand = gridBudgetView({ investAmount: 1000000, gridCount: 10, gridPerAmount: 100000 });
  assert.deepEqual(withBand, noBand);
});

// ── ⑵ 모르면 한 글자도 안 적는다 ────────────────────────────────────────────

test("두 수 가운데 하나라도 모르면 0픽셀이다 — 총액을 짓지 않는다", () => {
  for (const bad of [0, -1, NaN, null, undefined, "", "abc", {}]) {
    const a = gridBudgetView({ investAmount: 1000000, gridCount: bad, gridPerAmount: 100000 });
    assert.equal(a.total, null, `격자 수=${String(bad)}`);
    assert.equal(a.totalText, "", `격자 수=${String(bad)}`);
    assert.equal(a.overNote, "", `격자 수=${String(bad)}`);
    const b = gridBudgetView({ investAmount: 1000000, gridCount: 10, gridPerAmount: bad });
    assert.equal(b.totalText, "", `격자당=${String(bad)}`);
  }
});

// ── ⑶ 견주기 ────────────────────────────────────────────────────────────────

test("‹투자금› 을 넘는 회에만 말한다 — 넘친 금액과 고치는 법을 적는다", () => {
  // 격자당 매수금액을 한 칸(10,000원) 올린 회 — 2,100,000원이 되어 투자금을 넘는다.
  const v = gridBudgetView({ investAmount: 1000000, gridCount: 10, gridPerAmount: 210000 });
  assert.equal(v.exceeds, true);
  assert.ok(v.overNote.includes("1,000,000" + GRID_BUDGET_UNIT), v.overNote);
  assert.ok(v.overNote.includes("1,100,000" + GRID_BUDGET_UNIT), v.overNote); // 넘친 금액
  assert.ok(v.overNote.includes("격자당 매수금액"), v.overNote);
  assert.ok(v.overNote.includes("격자 수"), v.overNote);
});

test("안 넘는 회는 0픽셀이다 — 같은 금액도 넘는 것이 아니다", () => {
  for (const per of [100000, 50000, 10000]) {
    const v = gridBudgetView({ investAmount: 1000000, gridCount: 10, gridPerAmount: per });
    assert.equal(v.exceeds, false, String(per));
    assert.equal(v.overNote, "", String(per));
    assert.notEqual(v.totalText, "", String(per)); // 총액은 그래도 적는다
  }
});

test("‹투자금› 을 모르는 회에는 ★견주지 않는다★ — 0 으로 보고 단정하지 않는다", () => {
  for (const bad of [0, -5, NaN, null, undefined, "x"]) {
    const v = gridBudgetView({ investAmount: bad, gridCount: 10, gridPerAmount: 500000 });
    assert.equal(v.exceeds, null, String(bad));
    assert.equal(v.overNote, "", String(bad));
    assert.notEqual(v.totalText, "", String(bad));
  }
});

test("엔진이 무엇을 하는지 말하지 않는다(§178) — 이 회차는 재지 않았다", () => {
  const v = gridBudgetView({ investAmount: 1000000, gridCount: 10, gridPerAmount: 300000 });
  for (const claim of ["엔진", "막습니다", "막지 않습니다", "차단"]) {
    assert.ok(!v.overNote.includes(claim), `${claim} → ${v.overNote}`);
    assert.ok(!v.totalText.includes(claim), `${claim} → ${v.totalText}`);
  }
});

// ── ⑷ 배선 ──────────────────────────────────────────────────────────────────

test("화면이 그 한 벌을 부른다 — 문장을 제가 짓지 않는다", () => {
  assert.ok(SCREEN.includes('from "@/lib/gridBudgetNote"'), "import 가 0건이다");
  assert.ok(SCREEN.includes("gridBudgetView({"), "부르는 자리가 0건이다");
  assert.ok(SCREEN.includes("budget.totalText"), "총액 줄을 안 그린다");
  assert.ok(SCREEN.includes("budget.overNote"), "견준 줄을 안 그린다");
  // ★0픽셀이 되는 사유는 ⟪할 말이 없는 것⟫ 하나뿐이다★ 다른 조건이 그 줄을 막으면
  //   (예: `if (true || !budget.totalText)`) 이 단정이 빨강이 된다.
  assert.ok(
    SCREEN.includes("if (!budget.totalText) return null;"),
    "그 줄을 막는 조건이 ⟪할 말이 없다⟫ 말고 더 있다",
  );
  // ★손박음 문장이 0건이다★ — 글자는 그 한 벌에만 있다.
  assert.ok(!SCREEN.includes("격자를 다 채우면"), "화면이 문장을 베껴 들고 있다");
  assert.ok(!SCREEN.includes("‹투자금›"), "화면이 문장을 베껴 들고 있다");
});

test("★그 줄은 ⟪가격 띠 조건 밖⟫ 에 선다 — 띠를 안 넣은 고객에게도 보인다★", () => {
  const callAt = SCREEN.indexOf("gridBudgetView({");
  const bandAt = SCREEN.indexOf("editing.config.grid_upper && editing.config.grid_lower");
  assert.ok(callAt > 0 && bandAt > 0, "두 자리를 못 찾았다");
  assert.ok(callAt < bandAt, "그 줄이 가격 띠 조건 뒤(안)에 들어갔다");
  // ★종전의 ⟪총 투자금⟫ 줄은 가격 띠 상자에서 걷어냈다★ 두 줄이 같은 수를 두 번
  //   말하면 고객이 어느 쪽을 믿을지 알 수 없다.
  assert.ok(!SCREEN.includes("총 투자금:"), "가격 띠 상자에 총액이 아직 남아 있다");
  assert.ok(SCREEN.includes("격자 간격:"), "격자 간격 줄이 사라졌다");
});

// ── ⑸ 저장을 막지 않는다 ────────────────────────────────────────────────────

test("저장 경로를 0글자 바꾸지 않았다 — 판정은 사람이 한다", () => {
  // 이 한 벌에 잠그는 값이 0개다.
  assert.ok(!LIB.includes("disabled"), "저장을 잠그는 값이 들어왔다");
  assert.ok(!LIB.includes("canSave"), "저장을 잠그는 값이 들어왔다");
  // 화면의 저장 단추는 종전 조건 그대로다(`editing.hname`·`saving` 가족).
  assert.ok(!SCREenHasBudgetGate(), "저장 단추가 이 줄을 보고 잠긴다");
  function SCREenHasBudgetGate() {
    return /disabled=\{[^}]*budget/.test(SCREEN);
  }
});

test("새 조회가 0회다 — 두 수는 이미 창이 쥔 값이다", () => {
  assert.ok(!LIB.includes("fetch"), "이 한 벌이 서버를 두드린다");
  assert.ok(!LIB.includes("authFetch"), "이 한 벌이 서버를 두드린다");
});

// ── ⑺ 예수금과도 견준다(2026-10-24 추가 · BACKLOG ᵈʳᵛ-ʷᵉᵉᵍʳᵈᵇᵍᵗ ㊂) ──────────────

test("예수금을 넘는 회에만 말한다 — 넘친 금액과 고치는 법을 적는다", () => {
  const v = gridBudgetView({ investAmount: 5000000, gridCount: 10, gridPerAmount: 210000, deposit: 1000000 });
  assert.equal(v.depositExceeds, true);
  assert.ok(v.depositNote.includes("예수금"), v.depositNote);
  assert.ok(v.depositNote.includes("1,000,000" + GRID_BUDGET_UNIT), v.depositNote);
  assert.ok(v.depositNote.includes("1,100,000" + GRID_BUDGET_UNIT), v.depositNote); // 넘친 금액
  // ‹투자금› 쪽 문구와 글자가 섞이지 않는다 — 각자 제 사유만 말한다.
  assert.ok(!v.depositNote.includes("‹투자금›"), v.depositNote);
});

test("예수금 안에 들어오면 0픽셀이다", () => {
  const v = gridBudgetView({ investAmount: 5000000, gridCount: 10, gridPerAmount: 100000, deposit: 5000000 });
  assert.equal(v.depositExceeds, false);
  assert.equal(v.depositNote, "");
});

test("예수금을 모르는 회에는 ★견주지 않는다★ — 0 으로 보고 단정하지 않는다", () => {
  for (const bad of [0, -5, NaN, null, undefined, "x"]) {
    const v = gridBudgetView({ investAmount: 5000000, gridCount: 10, gridPerAmount: 300000, deposit: bad });
    assert.equal(v.depositExceeds, null, String(bad));
    assert.equal(v.depositNote, "", String(bad));
  }
});

test("‹투자금› 쪽과 ⟪예수금⟫ 쪽은 완전히 독립이다 — 한쪽을 몰라도 아는 쪽은 그대로 말한다", () => {
  // 투자금은 모르지만 예수금은 넘는 회.
  const a = gridBudgetView({ gridCount: 10, gridPerAmount: 300000, deposit: 1000000 });
  assert.equal(a.exceeds, null);
  assert.equal(a.overNote, "");
  assert.equal(a.depositExceeds, true);
  assert.ok(a.depositNote.includes("예수금"));
  // 예수금은 모르지만 투자금은 넘는 회.
  const b = gridBudgetView({ investAmount: 1000000, gridCount: 10, gridPerAmount: 300000 });
  assert.equal(b.exceeds, true);
  assert.ok(b.overNote.includes("‹투자금›"));
  assert.equal(b.depositExceeds, null);
  assert.equal(b.depositNote, "");
});

test("이 한 벌은 여전히 ⟪새 조회 0회⟫ 다 — `deposit` 은 호출부가 이미 쥔 값을 받는다", () => {
  assert.ok(!LIB.includes("fetch"), "이 한 벌이 서버를 두드린다");
  assert.ok(!LIB.includes("authFetch"), "이 한 벌이 서버를 두드린다");
});

test("화면이 예수금 줄도 그린다 — 문장을 제가 짓지 않는다", () => {
  assert.ok(SCREEN.includes("budget.depositNote"), "예수금 줄을 안 그린다");
  assert.ok(SCREEN.includes("deposit: bridgeDeposit"), "deposit 을 안 넘긴다");
  assert.ok(!SCREEN.includes("이 계좌 예수금"), "화면이 문장을 베껴 들고 있다");
});

// ── ⑹ 컴플라이언스 ──────────────────────────────────────────────────────────

test("금지표현이 0건이다", () => {
  const v = gridBudgetView({
    investAmount: 1000000, gridCount: 10, gridPerAmount: 300000, deposit: 1000000,
  });
  const text = `${v.totalText} ${v.overNote} ${v.depositNote}`;
  for (const banned of ["자동매매", "수익보장", "보장", "투자자문", "자문", "일임", "추천", "원금"]) {
    assert.ok(!text.includes(banned), `${banned} → ${text}`);
  }
});
