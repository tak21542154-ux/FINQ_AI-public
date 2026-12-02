/**
 * scheduledStrategyExitGate.contract.test.mjs — 「전략」 탭의 줄이
 * ★⟪이 전략은 어디서 파는가⟫★ 를 스스로 말한다는 계약(§178).
 *
 * 실행: node --test "__tests__/scheduledStrategyExitGate.contract.test.mjs"
 *
 * ★무엇을 지키는가★
 *  ⑴ 근거 — 엔진이 그 세 칸으로 ★실제로 청산 주문을 낸다★(표시용이 아니다).
 *  ⑵ 근거 — 목록 응답이 셋을 진작부터 싣는다(새 조회 0회 · 새 라우트 0개).
 *  ⑶ ★글자가 PC 한 벌(`exitGate.ts`)과 한 글자도 같다★ — PC 소스에서 뽑아 견준다.
 *  ⑷ ★부호 규칙이 엔진과 같다★ — 위는 `abs` 없음 · 아래는 `abs`.
 *  ⑸ ★문이 형제 줄들과 같다★ — ⟪살아 있는 다섯⟫ · 자동보유선은 침묵.
 *  ⑹ ★모르면 침묵한다★ — 셋 다 없는 회는 0픽셀, 한 쪽만 모르면 PC 와 같은 `?`.
 *  ⑺ 배선 — 줄에 실리고 화면이 「진입조건 …」 ★바로 아래★ 에 그린다.
 *  ⑻ ★더하기만 했다★ — 종전 칸이 한 글자도 안 바뀐다.
 *  ⑼ 실자금 0줄 · 컴플라이언스 — 이 자리 글자에 금지표현이 0건이다.
 */
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

import {
  STRATEGY_EXIT_GATE_LABEL,
  STRATEGY_EXIT_CUT_SL_HEAD,
  STRATEGY_HOLD_LINE_LABEL,
  STRATEGY_LIVE_STATUSES,
  strategyExitTpText,
  strategyExitCutText,
  strategyExitGateText,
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
const PC_GATE = readRepo("alpha-desktop", "src", "lib", "exitGate.ts");
const PC_PANEL = readRepo(
  "alpha-desktop", "src", "components", "trading", "ScheduledStrategyPanel.tsx",
);
const PHONE_SCREEN = readRepo("alpha-mobile", "app", "(tabs)", "scheduled.tsx");

const NL = String.fromCharCode(10);

/** 주석을 뺀 ★실행되는 줄★ 만 — 머리말이 근거로 적은 글자를 결함으로 세지 않는다. */
const codeOnly = (src) =>
  src
    .replace(/\{\/\*[\s\S]*?\*\/\}/g, "")
    .split(NL)
    .filter((l) => !/^\s*(\/\/|\*|\/\*)/.test(l))
    .join(NL);

/** 이 한 벌의 ★본문만★ — 머리말을 결함으로 세지 않는다. */
const bodyOf = (src, name) => {
  const at = src.indexOf("export function " + name);
  assert.ok(at > 0, name + " 한 벌이 없다");
  return codeOnly(src.slice(at, src.indexOf(NL + "}", at)));
};

const BODY =
  bodyOf(LIB, "strategyExitGateText") +
  bodyOf(LIB, "strategyExitTpText") +
  bodyOf(LIB, "strategyExitCutText");

const say = (o) =>
  strategyExitGateText(
    o.status ?? "pending_entry",
    o.tp,
    o.sl,
    o.hold,
    o.autoHold,
  );

// ── ⑴⑵ 근거 — 엔진의 문이고, 응답은 이미 싣고 있었다 ──────────────────────

test("엔진의 익절은 `take_profit_pct` 를 ⟪abs 없이⟫ 견준다", () => {
  assert.ok(
    /change_pct\s*>=\s*\(\s*strategy\.take_profit_pct\s+or\s+999\s*\)/.test(ENGINE),
    "엔진의 익절 조건이 바뀌었다 — 이 줄의 부호 규칙을 다시 세라",
  );
});

test("엔진은 보유선이 0보다 크면 손절선을 ⟪평가조차 하지 않는다⟫", () => {
  assert.ok(/if\s+hold_line\s+and\s+hold_line\s*>\s*0\s*:/.test(ENGINE));
  assert.ok(/-abs\(\s*hold_line\s*\)/.test(ENGINE));
  assert.ok(/elif\s+change_pct\s*<=\s*-abs\(\s*strategy\.stop_loss_pct/.test(ENGINE));
});

test("목록 응답이 세 칸을 진작부터 싣는다 — 새 조회 0회 · 새 라우트 0개", () => {
  const at = ROUTE.indexOf("def _to_dict(");
  const blk = ROUTE.slice(at, ROUTE.indexOf(NL + NL + NL, at));
  for (const k of ["take_profit_pct", "stop_loss_pct", "hold_line_pct"]) {
    assert.ok(blk.includes('"' + k + '"'), k + " 가 응답에서 사라졌다");
  }
});

// ── ⑶ 글자가 PC 한 벌과 한 글자도 같다 ────────────────────────────────────

test("「TP」·「SL」·「보유선」 머리말이 PC `exitGate.ts` 의 그 글자다", () => {
  const pcTp = bodyOf(PC_GATE, "exitSavedTpText");
  const pcCut = bodyOf(PC_GATE, "exitSavedCutText");
  assert.ok(pcTp.includes("TP ?"), "PC 의 모르는 목표 표기가 바뀠다");
  assert.ok(pcTp.includes("`TP ${"), "PC 의 목표 머리말이 바뀠다");
  assert.ok(
    pcCut.includes("'보유선'") && pcCut.includes("'SL'"),
    "PC 의 아래쪽 두 머리말이 바뀠다",
  );
  assert.equal(STRATEGY_EXIT_CUT_SL_HEAD, "SL");
  assert.equal(STRATEGY_HOLD_LINE_LABEL, "보유선");
});

test("칸 이름 「매도조건」 은 폰 카드의 그 낱말이다 — 새 낱말 0글자", () => {
  assert.equal(STRATEGY_EXIT_GATE_LABEL, "매도조건");
  assert.ok(
    PHONE_SCREEN.includes("매도조건"),
    "폰 카드에서 그 낱말이 사라졌다",
  );
});

test("한 줄 꼴이 PC 카드·폰 카드의 `TP … / SL …` 그 꼴이다", () => {
  for (const src of [PC_PANEL, PHONE_SCREEN]) {
    assert.ok(
      /exitSavedTpText\([\s\S]{0,120}?\}\)\}\s*\/\s*\{exitSavedCutText/.test(src),
      "PC·폰이 쓰던 `TP … / SL …` 꼴이 바뀠다",
    );
  }
  assert.equal(say({ tp: 2, sl: 1.5 }), "TP +2% / SL -1.5%");
});

// ── ⑷ 부호 규칙이 엔진과 같다 ─────────────────────────────────────────────

test("목표는 `abs` 를 씌우지 않는다 — 음수 목표는 ⟪진짜로 곧바로 청산된다⟫", () => {
  assert.equal(strategyExitTpText(-2), "TP -2%");
  assert.equal(strategyExitTpText(2), "TP +2%");
  // `+-2%` 가 되지 않는다(PC 가 그래서 고친 자리다).
  assert.equal(strategyExitTpText(-2).includes("+-"), false);
});

test("목표 0 은 숨기지 않는다 — `TP +0%`", () => {
  assert.equal(strategyExitTpText(0), "TP +0%");
});

test("아래쪽 선은 `abs` 다 — 음수로 저장된 손절이 `--1.5%` 가 되지 않는다", () => {
  assert.equal(strategyExitCutText(-1.5, null), "SL -1.5%");
  assert.equal(strategyExitCutText(1.5, null), "SL -1.5%");
  assert.equal(strategyExitCutText(1.5, -5), "SL -1.5%");
  assert.equal(strategyExitCutText(1.5, 0), "SL -1.5%");
});

test("보유선이 0보다 크면 ⟪그 선⟫ 을 부른다 — 엔진과 같은 판정", () => {
  assert.equal(strategyExitCutText(1.5, 15), "보유선 -15%");
  assert.equal(strategyExitCutText(1.5, -15), "SL -1.5%");
  assert.equal(say({ tp: 2, sl: 1.5, hold: 15 }), "TP +2% / 보유선 -15%");
});

test("문자열로 온 값도 PC 와 같이 읽는다", () => {
  assert.equal(say({ tp: "2.5", sl: "1.5" }), "TP +2.5% / SL -1.5%");
});

// ── ⑸ 문이 형제 줄들과 같다 ───────────────────────────────────────────────

test("⟪살아 있는 다섯⟫ 에만 선다 — 끝난 셋은 0픽셀", () => {
  for (const st of STRATEGY_LIVE_STATUSES) {
    assert.ok(say({ status: st, tp: 2, sl: 1.5 }).length > 0, st + " 가 비었다");
  }
  for (const st of ["exited", "expired", "cancelled", "", "뭐지"]) {
    assert.equal(say({ status: st, tp: 2, sl: 1.5 }), "", st + " 에 글자가 섰다");
  }
});

test("자동보유선을 켠 회는 침묵한다 — 엔진이 정규 매도를 통째로 건너뛴다", () => {
  assert.equal(say({ tp: 2, sl: 1.5, autoHold: true }), "");
  // 끄거나 안 준 회는 그대로 선다(§178 — 없는 자동보유선을 지어내지 않는다).
  assert.equal(say({ tp: 2, sl: 1.5, autoHold: false }), "TP +2% / SL -1.5%");
  assert.equal(say({ tp: 2, sl: 1.5, autoHold: undefined }), "TP +2% / SL -1.5%");
  assert.ok(
    /자동보유선 관리 중/.test(ENGINE),
    "엔진의 자동보유선 가지가 사라졌다 — 이 침묵의 근거를 다시 세라",
  );
});

// ── ⑹ 모르면 침묵한다 ─────────────────────────────────────────────────────

test("세 칸을 다 안 주는 회(구버전 서버)는 0픽셀이다", () => {
  assert.equal(say({}), "");
  assert.equal(say({ tp: null, sl: null, hold: null }), "");
  assert.equal(say({ tp: "", sl: "  ", hold: "x" }), "");
});

test("한 쪽만 모르면 PC 와 같은 `?` 다 — 아는 쪽은 적는다", () => {
  assert.equal(say({ sl: 1.5 }), "TP ? / SL -1.5%");
  assert.equal(say({ tp: 2 }), "TP +2% / SL -?");
});

// ── ⑺ 배선 ────────────────────────────────────────────────────────────────

test("줄에 실린다 — `exitGateText`", () => {
  const rows = scheduledStrategyRows([
    {
      id: 7,
      symbol_name: "삼성전자",
      status: "pending_entry",
      take_profit_pct: 2,
      stop_loss_pct: 1.5,
    },
  ]);
  assert.equal(rows.length, 1);
  assert.equal(rows[0].exitGateText, "TP +2% / SL -1.5%");
});

test("화면이 그 글자를 「진입조건 …」 ★바로 아래★ 에 그린다", () => {
  const code = codeOnly(SCREEN);
  const entryAt = code.indexOf("s.entryConditionText");
  const gateAt = code.indexOf("s.exitGateText");
  const exitOrderAt = code.indexOf("s.exitOrderTypeText");
  assert.ok(entryAt > 0 && gateAt > 0 && exitOrderAt > 0, "줄 하나가 안 그려진다");
  assert.ok(entryAt < gateAt, "매도조건 줄이 진입조건 줄보다 위에 섰다");
  assert.ok(gateAt < exitOrderAt, "매도조건 줄이 「청산 주문 …」 아래로 내려갔다");
  assert.ok(
    code.includes("{STRATEGY_EXIT_GATE_LABEL} {s.exitGateText}"),
    "칸 이름을 화면이 직접 적었다",
  );
});

test("새 색 0개 — 「진입조건 …」 줄과 같은 흐린색이다", () => {
  const code = codeOnly(SCREEN);
  const at = code.indexOf("s.exitGateText");
  assert.ok(/#9999bb/.test(code.slice(at - 300, at + 200)), "이 줄이 새 색을 들였다");
});

// ── ⑻⑼ 더하기만 했다 · 컴플라이언스 ─────────────────────────────────────

test("종전 칸이 한 글자도 안 바뀐다 — 더하기만 했다", () => {
  const rows = scheduledStrategyRows([
    { id: 1, symbol_name: "삼성전자", status: "pending_entry" },
  ]);
  assert.equal(rows[0].name, "삼성전자");
  assert.equal(rows[0].statusLabel, "진입 대기");
  assert.equal(rows[0].entryConditionText, "");
  assert.equal(rows[0].exitGateText, "");
});

test("금액을 한 글자도 말하지 않는다 — %만 적는다", () => {
  const all = [
    say({ tp: 2, sl: 1.5 }),
    say({ tp: 2, sl: 1.5, hold: 15 }),
    say({ tp: -2, sl: -1.5 }),
  ].join(" ");
  assert.equal(/원|\$/.test(all), false, "이 줄이 금액을 말했다");
});

test("이 자리 글자에 금지표현이 0건이다", () => {
  const all = [
    STRATEGY_EXIT_GATE_LABEL,
    STRATEGY_EXIT_CUT_SL_HEAD,
    STRATEGY_HOLD_LINE_LABEL,
    say({ tp: 2, sl: 1.5 }),
    say({ tp: 2, sl: 1.5, hold: 15 }),
    say({ sl: 1.5 }),
    say({ tp: 2 }),
  ].join(" ");
  for (const bad of ["자동매매", "수익보장", "원금보장", "투자자문", "일임"]) {
    assert.equal(all.includes(bad), false, "금지표현 「" + bad + "」 가 들어갔다");
  }
});

test("실자금 주문 경로를 0줄 건드린다", () => {
  assert.equal(/_LIVE_ORDER_ENABLED/.test(BODY), false);
  assert.equal(/place_order|submit_order/.test(BODY), false);
});
