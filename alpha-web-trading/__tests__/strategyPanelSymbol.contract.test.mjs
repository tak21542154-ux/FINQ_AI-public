/**
 * strategyPanelSymbol.contract.test.mjs — 「전략매매」 패널의 ⟪종목⟫ 계약(§178).
 *
 * 실행: node --test "__tests__/strategyPanelSymbol.contract.test.mjs"
 *
 * ★종전 결함(소스로 셌다 · 추측 0건)★
 *  ⑴ `App.tsx` 가 `<StrategyPanel onOpenSettings={…} />` 로만 세워 `strategyId` 를
 *     ★0건★ 넘긴다 ⇒ 전략 로드 `useEffect` 가 한 번도 돌지 않고 패널은 늘
 *     `defaultStrategy` 를 그린다.
 *  ⑵ 그 `defaultStrategy` 가 `shcode: "005930"`·`hname: "삼성전자"` 였다 —
 *     고객이 고른 적 없는 종목이 ⟪내가 걸어 둔 전략⟫ 처럼 머리에 적혔다.
 *  ⑶ `handleStart` 가 그 값을 그대로 본문에 실었고, 앞문은 ⟪실행중·로딩⟫ 둘뿐이라
 *     ⟪종목이 비었는가⟫ 를 보는 자리가 ★0곳★ 이었다.
 *
 * ★무엇을 지키는가★
 *  ㉠ 판정 — 비었거나 여섯 자리가 아니면 ★사유★, 다 적히면 `null`.
 *  ㉡ 손박음 0건 — `defaultStrategy` 에 종목이름·종목코드가 ⟪빈 글자⟫ 다.
 *  ㉢ 배선 — 단추 잠금·앞문·사유 줄이 ★같은 한 벌★ 을 본다.
 *  ㉣ 보내는 본문 0글자 변동 — 이 조각은 ⟪막는 일⟫ 만 했다.
 *  ㉤ 실자금·컴플라이언스 — 주문 경로 0줄 · 금지표현 0건.
 */
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

import {
  STRATEGY_CODE_FAULT,
  STRATEGY_CODE_LEN,
  STRATEGY_CODE_PLACEHOLDER,
  STRATEGY_NAME_BLANK_FAULT,
  STRATEGY_NAME_PLACEHOLDER,
  STRATEGY_SYMBOL_BLANK_FAULT,
  strategyStartFault,
} from "../src/lib/strategyPanelSymbol.ts";

const HERE = dirname(fileURLToPath(import.meta.url));
const read = (...p) => readFileSync(join(HERE, "..", ...p), "utf8");
const PANEL = read("src", "components", "StrategyPanel.tsx");
const APP = read("src", "App.tsx");
const LIB = read("src", "lib", "strategyPanelSymbol.ts");

/* ── ㉠ 판정 ───────────────────────────────────────────────────────────── */

test("㉠ 두 칸이 다 비면 ⟪종목을 먼저 적어주세요⟫ 다", () => {
  assert.equal(strategyStartFault("", ""), STRATEGY_SYMBOL_BLANK_FAULT);
  assert.equal(strategyStartFault("   ", "  "), STRATEGY_SYMBOL_BLANK_FAULT);
  // 칸이 아예 없는 회(옛 기록·깨진 응답)도 같은 답이다 — 던지지 않는다.
  assert.equal(strategyStartFault(undefined, null), STRATEGY_SYMBOL_BLANK_FAULT);
  assert.equal(strategyStartFault(5930, {}), STRATEGY_SYMBOL_BLANK_FAULT);
});

test("㉠ 종목코드가 여섯 자리 숫자가 아니면 막는다", () => {
  assert.equal(strategyStartFault("", "삼성전자"), STRATEGY_CODE_FAULT);
  assert.equal(strategyStartFault("5930", "삼성전자"), STRATEGY_CODE_FAULT);
  assert.equal(strategyStartFault("0059300", "삼성전자"), STRATEGY_CODE_FAULT);
  assert.equal(strategyStartFault("00593A", "삼성전자"), STRATEGY_CODE_FAULT);
});

test("㉠ 코드만 있고 이름이 비면 이름을 묻는다", () => {
  assert.equal(strategyStartFault("005930", ""), STRATEGY_NAME_BLANK_FAULT);
  assert.equal(strategyStartFault("005930", "   "), STRATEGY_NAME_BLANK_FAULT);
});

test("㉠ 둘 다 적히면 ★막지 않는다★ — 통과는 `null` 이다", () => {
  assert.equal(strategyStartFault("005930", "삼성전자"), null);
  assert.equal(strategyStartFault(" 000660 ", " SK하이닉스 "), null);
});

test("㉠ ⟪그 종목이 실재하는가⟫ 는 모르고 말하지 않는다(§178)", () => {
  // 꼴만 본다 — 상장 여부·거래정지는 서버가 종전대로 판정한다.
  assert.equal(strategyStartFault("999999", "없는회사"), null);
  assert.ok(!/상장|거래정지|존재하지/.test(LIB.replace(/^\s*\*.*$/gm, "")));
});

test("㉠ 자릿수는 한 벌에서 나온다 — 사본 0개", () => {
  assert.equal(STRATEGY_CODE_LEN, 6);
  assert.ok(STRATEGY_CODE_FAULT.includes(String(STRATEGY_CODE_LEN)));
});

/* ── ㉡ 손박음 0건 ─────────────────────────────────────────────────────── */

test("㉡ `defaultStrategy` 에 ⟪삼성전자·005930⟫ 이 0건이다", () => {
  // ★주석은 뺀다★ 왜 걷어냈는지를 적은 주석에는 옛 값이 인용되어 있다 —
  //   여기서 세는 것은 ⟪코드가 쥔 값⟫ 이다.
  const block = PANEL.slice(
    PANEL.indexOf("const defaultStrategy"),
    PANEL.indexOf("// ── API 유틸")
  )
    .split(/\r?\n/)
    .filter((l) => !l.trim().startsWith("//"))
    .join("\n");
  assert.ok(block.length > 0, "defaultStrategy 블록을 못 찾았다");
  assert.match(block, /shcode:\s*""/);
  assert.match(block, /hname:\s*""/);
  assert.ok(!block.includes("005930"), "종목코드가 다시 손박혔다");
  assert.ok(!block.includes("삼성전자"), "종목명이 다시 손박혔다");
});

test("㉡ 빈 칸은 `placeholder` 로만 말한다 — `value` 로 남의 종목을 넣지 않는다", () => {
  assert.ok(PANEL.includes("placeholder={STRATEGY_NAME_PLACEHOLDER}"));
  assert.ok(PANEL.includes("placeholder={STRATEGY_CODE_PLACEHOLDER}"));
  // 두 칸은 종전대로 ⟪고객이 고칠 수 있는⟫ 칸이다 — 0글자 안 바꿨다.
  assert.ok(PANEL.includes('onChange={e => updateField("hname", e.target.value)}'));
  assert.ok(PANEL.includes('onChange={e => updateField("shcode", e.target.value)}'));
  assert.ok(!STRATEGY_NAME_PLACEHOLDER.includes("삼성"));
  assert.ok(!STRATEGY_CODE_PLACEHOLDER.includes("005930"));
});

test("㉡ ⑴ 의 전제가 아직 참이다 — `App` 이 `strategyId` 를 0건 넘긴다", () => {
  // 넘기게 되는 날 이 시험이 빨강 → 그때는 ⟪불러온 전략⟫ 이 그려지므로 다시 보라.
  const at = APP.indexOf("<StrategyPanel");
  assert.ok(at > 0, "App 이 StrategyPanel 을 세우지 않는다");
  const tag = APP.slice(at, APP.indexOf("/>", at) + 2);
  assert.ok(!tag.includes("strategyId"), "strategyId 가 생겼다 — 손박음 전제를 다시 세라");
});

/* ── ㉢ 배선 ───────────────────────────────────────────────────────────── */

test("㉢ 단추 잠금·앞문·사유 줄이 ★같은 한 벌★ 을 본다", () => {
  assert.ok(PANEL.includes('from "@/lib/strategyPanelSymbol"'));
  // 판정은 한 자리에서만 난다 — 화면에 손박음 조건 0건.
  assert.ok(PANEL.includes("const startFault = useMemo("));
  assert.ok(PANEL.includes("strategyStartFault(stg.shcode, stg.hname)"));
  // 단추
  assert.ok(
    PANEL.includes(
      "disabled={apiStatus === 'loading' || stg.status === 'running' || startFault !== null}"
    )
  );
  // 사유 줄
  assert.ok(PANEL.includes("{!apiMsg && startFault !== null && ("));
  assert.ok(PANEL.includes("}>{startFault}</div>"));
});

test("㉢ 앞문이 ⟪보내기 직전⟫ 에 한 번 더 센다", () => {
  const fn = PANEL.slice(
    PANEL.indexOf("const handleStart = useCallback"),
    PANEL.indexOf("// ── 전략정지")
  );
  assert.ok(fn.length > 0, "handleStart 를 못 찾았다");
  const guardAt = fn.indexOf("if (fault !== null)");
  const sendAt = fn.indexOf("apiCall(");
  assert.ok(guardAt > 0, "앞문이 0곳이다");
  assert.ok(guardAt < sendAt, "앞문이 보내기 뒤에 있다");
  assert.ok(fn.includes('setApiMsg("❌ " + fault)'));
});

/* ── ㉣ 보내는 본문 0글자 변동 ─────────────────────────────────────────── */

test("㉣ 본문의 칸 이름·값이 종전과 한 글자도 같다 — ⟪막는 일⟫ 만 했다", () => {
  const fn = PANEL.slice(
    PANEL.indexOf("const handleStart = useCallback"),
    PANEL.indexOf("// ── 전략정지")
  );
  for (const line of [
    "shcode: stg.shcode,",
    "hname: stg.hname,",
    "pd_amt: stg.pd_amt,",
    "dgap: stg.dgap,",
    "multi: stg.multi,",
    "limit_step: stg.limit_step,",
    "bsec: stg.bsec,",
    "bcnt: stg.bcnt,",
    "step_stg: stg.step_stg,",
    "ai_mode: aiMode,",
    "no_consecutive_buy: noConsecutiveBuy,",
  ]) {
    assert.ok(fn.includes(line), `본문 칸이 바뀌었다: ${line}`);
  }
  // 주소 둘도 그대로다.
  assert.ok(fn.includes('`/api/strategy/main/${stg.id}/start`'));
  assert.ok(fn.includes('"/api/strategy/main"'));
});

test("㉣ [⏹ 정지] 는 0줄 바뀌지 않았다 — 막는 것은 ⟪거는 쪽⟫ 뿐이다", () => {
  const fn = PANEL.slice(
    PANEL.indexOf("const handleStop = useCallback"),
    PANEL.indexOf("// ★누르기 전에 말한다★")
  );
  assert.ok(fn.length > 0);
  assert.ok(!fn.includes("startFault"), "정지에까지 잠금이 샜다");
  assert.ok(
    PANEL.includes("disabled={apiStatus === 'loading' || stg.status !== 'running'}"),
    "정지 단추의 앞문이 바뀌었다"
  );
});

/* ── ㉤ 실자금·컴플라이언스 ────────────────────────────────────────────── */

test("㉤ 이 한 벌에 주문 경로·네트워크가 0건이다", () => {
  assert.ok(!/fetch\(|authFetch|_LIVE_ORDER_ENABLED|XMLHttpRequest/.test(LIB));
});

test("㉤ 금지표현 0건", () => {
  const texts = [
    STRATEGY_SYMBOL_BLANK_FAULT,
    STRATEGY_NAME_BLANK_FAULT,
    STRATEGY_CODE_FAULT,
    STRATEGY_NAME_PLACEHOLDER,
    STRATEGY_CODE_PLACEHOLDER,
  ].join(" ");
  for (const banned of [
    "자동매매",
    "수익보장",
    "보장",
    "추천",
    "자문",
    "일임",
    "안전",
    "원금",
  ]) {
    assert.ok(!texts.includes(banned), `금지표현: ${banned}`);
  }
});
