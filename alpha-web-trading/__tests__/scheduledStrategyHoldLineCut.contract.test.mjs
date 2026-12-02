/**
 * scheduledStrategyHoldLineCut.contract.test.mjs — 「전략」 탭의 줄이
 * ★⟪엔진은 손절선이 아니라 보유선에서 끊는다⟫★ 를 스스로 말한다는 계약(§178).
 *
 * 실행: node --test "__tests__/scheduledStrategyHoldLineCut.contract.test.mjs"
 *
 * ★무엇을 지키는가★
 *  ⑴ 근거 — 엔진의 `if hold_line and hold_line > 0: … elif stop_loss` 가 그대로다.
 *  ⑵ 근거 — 두 값이 함께 저장된다(서버 기본값 `stop_loss_pct = 1.5`).
 *  ⑶ 근거 — 목록 응답이 세 칸을 진작부터 싣는다(새 조회 0회 · 새 라우트 0개).
 *  ⑷ 근거 — 백엔드가 `ge=0.1, le=90` 으로 새 0·음수 저장을 막는다.
 *  ⑸ ★문이 형제 줄들과 같은 다섯이다★ — PC 소스를 읽어 견준다.
 *  ⑹ ★낱말·꼴이 PC 한 벌의 그것이다★ — PC 소스에서 뽑아 견준다.
 *  ⑺ ★판정이 PC `exitSavedCutsAtHoldLine` 과 같은 잣대다★ — 0·음수·없음을 같게 가른다.
 *  ⑻ ★모르면·자동보유선이면·끝난 줄이면 침묵한다★ — 그 회는 0픽셀.
 *  ⑼ 배선 — 줄에 실리고 화면이 절반익절 줄 아래·트레일링 줄 위에 그린다(엔진 차례).
 *  ⑽ ★더하기만 했다★ — 종전 칸이 한 글자도 안 바뀐다.
 *  ⑾ 실자금 — 이 한 벌에 주문·`pause`/`resume` 가 0건이다.
 *  ⑿ 컴플라이언스 — 이 자리 글자에 금지표현이 0건이다.
 */
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

import {
  STRATEGY_HOLD_LINE_LABEL,
  STRATEGY_HOLD_LINE_REREGISTER_TAIL,
  STRATEGY_HOLD_LINE_SHORT_TAIL,
  STRATEGY_LIVE_STATUSES,
  STRATEGY_NOTICE_MARK,
  scheduledStrategyRows,
  strategyHoldLineCutView,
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
/** 낱말·판정의 출처 한 벌 — PC 두 화면이 아래쪽 선에 쓰는 바로 그 파일이다. */
const PC = readRepo("alpha-desktop", "src", "lib", "exitGate.ts");
/** PC 목록의 문(gate) 한 벌 — ⟪살아 있는 다섯⟫ 이 갈리지 않았는지 볼 자리다. */
const PC_GROUP = readRepo(
  "alpha-desktop", "src", "lib", "strategyRunPausedSummary.ts",
);
const PC_SCREEN = readRepo(
  "alpha-desktop", "src", "components", "trading", "StrategyRunList.tsx",
);
const PC_PANEL = readRepo(
  "alpha-desktop", "src", "components", "trading", "ScheduledStrategyPanel.tsx",
);
const PC_FORM = readRepo(
  "alpha-desktop", "src", "components", "trading", "StrategyForm.tsx",
);

const NL = String.fromCharCode(10);

/** 주석을 뺀 ★실행되는 줄★ 만 — 머리말이 근거로 적은 글자를 결함으로 세지 않는다. */
const codeOnly = (src) =>
  src
    .replace(/\{\/\*[\s\S]*?\*\/\}/g, "")
    .split(NL)
    .filter((l) => !/^\s*(\/\/|\*|\/\*)/.test(l))
    .join(NL);

/** 이 한 벌의 본문만 — 머리말을 결함으로 세지 않는다. */
const BODY = /export function strategyHoldLineCutView\([\s\S]*?\n}/.exec(LIB)[0];

const ROW = (over = {}) => ({
  id: 1,
  symbol_name: "삼성전자",
  status: "entered",
  hold_line_pct: 15,
  stop_loss_pct: 1.5,
  ...over,
});

// ── ⑴ 근거 — 엔진의 `if/elif` ───────────────────────────────────────────

test("엔진은 보유선이 0보다 크면 손절선을 ⟪평가조차 하지 않는다⟫", () => {
  assert.ok(
    /hold_line = getattr\(strategy, "hold_line_pct", None\)/.test(ENGINE),
    "엔진이 보유선을 읽던 자리가 바뀌었다 — 이 줄의 근거를 다시 세라",
  );
  assert.ok(
    /if hold_line and hold_line > 0:/.test(ENGINE),
    "엔진의 보유선 문이 바뀌었다 — 「0·음수면 손절선으로 돌아간다」 의 근거가 없어진다",
  );
  assert.ok(
    /if change_pct <= -abs\(hold_line\):\s*\n\s*return "hold_line_stop"/.test(ENGINE),
    "엔진의 보유선 청산 사유가 바뀌었다",
  );
  // ★`elif` 여야 한다★ — `if` 로 바뀌면 손절선도 함께 평가돼 이 줄이 거짓이 된다.
  assert.ok(
    /elif change_pct <= -abs\(strategy\.stop_loss_pct or 999\):/.test(ENGINE),
    "손절선이 `elif` 가 아니게 되었다 — 이 줄의 전제가 무너진다",
  );
});

test("엔진이 보는 차례는 익절 → 보유선/손절 → 트레일링 이다", () => {
  const i = ENGINE.indexOf("def _check_exit_condition");
  const body = ENGINE.slice(i, i + 2200);
  const tp = body.indexOf("return \"take_profit\"");
  const hold = body.indexOf("if hold_line and hold_line > 0:");
  const trail = body.indexOf("if strategy.trailing_arm_pct");
  assert.ok(tp > 0 && hold > 0 && trail > 0, "세 자리 가운데 하나가 사라졌다");
  assert.ok(tp < hold, "익절이 보유선보다 뒤로 갔다");
  assert.ok(hold < trail, "보유선이 트레일링보다 뒤로 갔다 — 화면 차례의 근거다");
});

test("자동보유선을 켠 회는 엔진이 그 `if/elif` 에 닿지 않는다 — 그래서 침묵한다", () => {
  assert.ok(
    /return\s+#\s*자동보유선 관리 중 — 정규 매도 로직 스킵/.test(ENGINE),
    "엔진의 자동보유선 분기가 바뀌었다 — 이 줄의 침묵 근거를 다시 세라",
  );
  // ★그 가지 안에서는 손절률을 ⟪그대로 쓴다⟫★ — 그래서 거기에 「평가되지 않습니다」 는 거짓이다.
  assert.ok(
    /if strategy\.stop_loss_pct and profit_pct <= -abs\(strategy\.stop_loss_pct\):/
      .test(ENGINE),
    "자동보유선 가지의 급락 안전장치가 바뀌었다 — 침묵의 두 번째 근거다",
  );
});

// ── ⑵⑷ 근거 — 두 값이 함께 저장된다 · 새 0·음수는 막혀 있다 ───────────

test("서버 기본값이 `stop_loss_pct = 1.5` 라 두 값이 함께 저장돼 있다", () => {
  assert.ok(/stop_loss_pct: float = 1\.5/.test(ROUTE), "손절률 기본값이 바뀌었다");
});

test("백엔드가 보유선에 `ge=0.1, le=90` 을 걸어 새 0·음수를 막는다", () => {
  assert.ok(
    /hold_line_pct: Optional\[float\] = Field\(default=None, ge=0\.1, le=90\)/.test(ROUTE),
    "보유선 칸의 제약이 바뀌었다 — 「새로는 0·음수가 안 들어온다」 의 근거다",
  );
});

// ── ⑶ 근거 — 응답에 이미 있다(새 조회 0회) ──────────────────────────────

test("목록 응답은 세 칸을 진작부터 싣는다 — 새 조회 0회 · 새 라우트 0개", () => {
  assert.ok(/"hold_line_pct":\s*s\.hold_line_pct/.test(ROUTE));
  assert.ok(/"stop_loss_pct":\s*s\.stop_loss_pct/.test(ROUTE));
  assert.ok(
    /"auto_hold_enabled":\s*bool\(getattr\(s, "auto_hold_enabled", False\)\)/.test(ROUTE),
  );
});

test("이 한 벌은 새 조회를 0회 한다 — 조회 호출이 0건이다", () => {
  assert.equal(/\bfetch\s*\(/.test(codeOnly(LIB)), false);
});

// ── ⑸ 문이 형제 줄들과 같은 다섯 ────────────────────────────────────────

test("PC 가 이 줄에 쓰는 문은 그 다섯이다", () => {
  const set = /const ACTIVE_STATUSES = \[([\s\S]*?)\]/.exec(PC_GROUP);
  assert.ok(set, "PC 의 그 집합이 사라졌다 — 두 기기가 갈린다");
  const five = set[1].match(/'([a-z_]+)'/g).map((s) => s.replace(/'/g, ""));
  assert.deepEqual(
    [...five].sort(),
    ["entered", "entering", "exiting", "paused", "pending_entry"],
  );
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
    assert.notEqual(strategyHoldLineCutView(st, 15, 1.5, false), null, st);
  }
  for (const st of ["exited", "expired", "cancelled", "", "wat"]) {
    assert.equal(strategyHoldLineCutView(st, 15, 1.5, false), null, st);
  }
});

// ── ⑹ 낱말·꼴이 PC 한 벌의 그것 ─────────────────────────────────────────

test("「보유선」 은 PC `exitSavedCutLabel` 이 부르는 그 이름이다 — 새 낱말 0글자", () => {
  const t = /export function exitSavedCutLabel\([\s\S]*?\n}/.exec(PC);
  assert.ok(t, "PC 한 벌이 사라졌다 — 낱말의 출처가 없어졌다");
  assert.ok(
    t[0].includes("'" + STRATEGY_HOLD_LINE_LABEL + "'"),
    "PC 가 부르는 이름과 갈렸다",
  );
});

test("`-15%` 꼴은 PC `exitSavedCutPctText` 의 그 꼴이다", () => {
  const t = /export function exitSavedCutPctText\([\s\S]*?\n}/.exec(PC);
  assert.ok(t, "PC 한 벌이 사라졌다 — 꼴의 출처가 없어졌다");
  assert.ok(/`-\$\{p\}%`/.test(t[0]), "PC 의 표기 꼴이 바뀌었다");
  assert.equal(strategyHoldLineCutView("entered", 15, 1.5, false).pctText, "-15%");
  assert.equal(strategyHoldLineCutView("entered", 2.5, 1.5, false).pctText, "-2.5%");
});

test("「손절선 대체」 는 PC 등록 폼 보유선 도움말의 그 낱말이다", () => {
  assert.ok(
    PC_FORM.includes("손절선 대체"),
    "PC 도움말의 그 낱말이 사라졌다 — 꼬리의 출처가 없어졌다",
  );
  assert.ok(STRATEGY_HOLD_LINE_SHORT_TAIL.includes("손절선"));
});

test("재등록 꼬리는 PC `exitSavedGateNote` 가 다는 그 한 마디다", () => {
  const t = /export function exitSavedGateNote\([\s\S]*?\n}/.exec(PC);
  assert.ok(t, "PC 한 벌이 사라졌다 — 꼬리의 출처가 없어졌다");
  assert.ok(
    t[0].includes(STRATEGY_HOLD_LINE_REREGISTER_TAIL),
    "PC 의 그 한 마디와 갈렸다",
  );
});

test("PC 두 화면이 같은 사실을 같은 한 벌로 찍는다 — 세 기기가 갈리지 않았다", () => {
  assert.ok(
    /exitSavedCutLabel\(\{ stopLossPct: s\.stop_loss_pct, holdLinePct: s\.hold_line_pct \}\)/
      .test(PC_SCREEN),
    "PC 목록이 이 칸을 찍던 배선이 바뀌었다",
  );
  assert.ok(
    /exitSavedCutText\(\{ stopLossPct: s\.stop_loss_pct, holdLinePct: s\.hold_line_pct \}\)/
      .test(PC_PANEL),
    "PC 예약매매 패널이 이 칸을 찍던 배선이 바뀌었다",
  );
});

test("표식은 이 탭이 이미 쓰는 그 ⚠ 다 — 새 표식 0개", () => {
  assert.equal(STRATEGY_NOTICE_MARK, "⚠");
  assert.ok(
    /\{STRATEGY_NOTICE_MARK\} \{s\.holdLineCut\.text\}/.test(SCREEN),
    "화면이 제 표식을 따로 지었다",
  );
});

// ── ⑺ 판정이 PC 와 같은 잣대 ────────────────────────────────────────────

test("보유선이 0보다 크면 선다 — 엔진과 같은 판정", () => {
  const v = strategyHoldLineCutView("entered", 15, 1.5, false);
  assert.equal(v.text, "보유선 -15% — " + STRATEGY_HOLD_LINE_SHORT_TAIL);
  assert.ok(v.title.includes("손절선 대신 보유선으로 끊습니다"));
  assert.ok(v.title.includes("진입가보다 15% 아래로"));
  assert.ok(v.title.includes("손절률 1.5% 는 이 전략에서 평가되지 않습니다"));
  assert.ok(v.title.endsWith(STRATEGY_HOLD_LINE_REREGISTER_TAIL));
});

test("0·음수로 저장된 옛 행은 침묵한다 — 엔진이 손절선으로 돌아간다", () => {
  assert.equal(strategyHoldLineCutView("entered", 0, 1.5, false), null);
  assert.equal(strategyHoldLineCutView("entered", -5, 1.5, false), null);
});

test("PC `exitSavedCutsAtHoldLine` 과 같은 잣대다 — `!= null` 로 고르지 않는다", () => {
  const t = /export function exitSavedCutsAtHoldLine\([\s\S]*?\n}/.exec(PC)[0];
  assert.ok(/return h !== null && h > 0/.test(t), "PC 의 그 잣대가 바뀌었다");
  assert.ok(
    /hold === null \|\| hold <= 0/.test(BODY),
    "이 한 벌의 잣대가 PC 와 갈렸다",
  );
});

test("손절률을 모르거나 0 이면 그 한 마디를 통째로 뺀다(§178)", () => {
  for (const sl of [null, undefined, "", 0]) {
    const v = strategyHoldLineCutView("entered", 15, sl, false);
    assert.notEqual(v, null, String(sl));
    assert.equal(/손절률/.test(v.title), false, String(sl));
    assert.ok(v.title.endsWith(STRATEGY_HOLD_LINE_REREGISTER_TAIL));
  }
});

test("음수로 저장된 손절률도 엔진과 같이 크기로 적는다", () => {
  const v = strategyHoldLineCutView("entered", 15, -1.5, false);
  assert.ok(v.title.includes("손절률 1.5% 는"), "`--1.5%` 꼴이 새어 나왔다");
});

// ── ⑻ 모르면·안 쓰면·자동보유선이면 침묵한다 ───────────────────────────

test("★보유선을 안 쓴 고객의 화면은 한 픽셀도 안 바뀐다★", () => {
  assert.equal(strategyHoldLineCutView("entered", null, 1.5, false), null);
  assert.equal(strategyHoldLineCutView("entered", undefined, undefined, undefined), null);
  assert.equal(strategyHoldLineCutView("entered", "", 1.5, false), null);
});

test("수·글자가 아닌 값은 ⟪없는 것⟫ 으로 본다 — 없는 보유선을 지어내지 않는다", () => {
  for (const bad of [{}, [], true, false, NaN, Infinity]) {
    assert.equal(strategyHoldLineCutView("entered", bad, 1.5, false), null, String(bad));
  }
});

test("글자로 온 수는 PC 와 같이 읽는다 — 구버전 서버도 갈리지 않는다", () => {
  assert.equal(strategyHoldLineCutView("entered", "15", "1.5", false)?.pctText, "-15%");
});

test("자동보유선을 켠 회는 ★0픽셀★ 이다 — 손절률을 쓰는 가지라 거짓이 된다", () => {
  assert.equal(strategyHoldLineCutView("entered", 15, 1.5, true), null);
  // ★`true`(boolean)만 참으로 본다★ — 구버전 서버의 다른 값에 침묵하지 않는다.
  assert.notEqual(strategyHoldLineCutView("entered", 15, 1.5, "true"), null);
  assert.ok(
    /if \(autoHoldEnabled === true\) return null/.test(BODY),
    "이 한 벌의 자동보유선 침묵 문이 느슨해졌다",
  );
});

// ── ⑼ 배선 — 줄에 실리고 화면이 그린다 ─────────────────────────────────

test("줄이 그 사실을 싣는다 — 서버 세 칸에서 곧바로", () => {
  const [row] = scheduledStrategyRows([ROW()]);
  assert.equal(row.holdLineCut?.pctText, "-15%");
  assert.ok(row.holdLineCut?.text.startsWith("보유선 -15%"));
  const [off] = scheduledStrategyRows([ROW({ hold_line_pct: null })]);
  assert.equal(off.holdLineCut, null);
  const [auto] = scheduledStrategyRows([ROW({ auto_hold_enabled: true })]);
  assert.equal(auto.holdLineCut, null);
  const [done] = scheduledStrategyRows([ROW({ status: "exited" })]);
  assert.equal(done.holdLineCut, null);
});

test("화면이 그 줄을 ⟪절반익절 줄 아래·트레일링 줄 위⟫ 에 그린다(엔진 차례)", () => {
  const iHalf = SCREEN.indexOf("{!!s.halfSellArmedText && (");
  const iHold = SCREEN.indexOf("{s.holdLineCut && (");
  const iTrail = SCREEN.indexOf("{s.trailingGate && (");
  assert.ok(iHalf > 0 && iHold > 0 && iTrail > 0, "세 줄 가운데 하나가 사라졌다");
  assert.ok(iHalf < iHold, "절반익절 줄보다 위로 올라갔다");
  assert.ok(iHold < iTrail, "트레일링 줄보다 아래로 내려갔다 — 엔진 차례와 갈린다");
});

test("전문을 `title` 로 단다 — PC 목록이 그 자리에 다는 그 방식이다", () => {
  const at = SCREEN.indexOf("{s.holdLineCut && (");
  const block = SCREEN.slice(at, at + 400);
  assert.ok(/title=\{s\.holdLineCut\.title\}/.test(block), "전문이 어디에도 안 달렸다");
  assert.ok(/text-\[#f59e0b\]/.test(block), "경고색이 이 탭의 그 색과 갈렸다");
});

// ── ⑽⑾⑿ 더하기만 · 실자금 0줄 · 컴플라이언스 ─────────────────────────

test("종전 칸이 한 글자도 안 바뀐다 — 더하기만 했다", () => {
  const [row] = scheduledStrategyRows([ROW({ use_credit: true, trailing_arm_pct: 0 })]);
  assert.equal(row.id, 1);
  assert.equal(row.name, "삼성전자");
  assert.equal(row.statusLabel, "진입 완료");
  assert.equal(row.watching, true);
  assert.ok(row.creditText.length > 0, "이웃 줄이 꺼졌다");
  assert.equal(row.trailingGate?.reason, "off", "이웃 줄이 꺼졌다");
});

test("이 한 벌은 주문·중지/시작을 0건 부른다 — 실자금 경로 0줄", () => {
  // ★이 한 벌의 본문만 센다★ — 파일 전체에는 상태 이름 `paused` 가 있다(이 줄의 문이다).
  for (const bad of ["/order", "pause(", "resume(", "_LIVE_ORDER_ENABLED", "fetch("]) {
    assert.equal(BODY.includes(bad), false, bad);
  }
  // 화면의 그 블록에도 누르는 자리가 0개다 — 읽기 한 줄뿐이다.
  const at = SCREEN.indexOf("{s.holdLineCut && (");
  const block = SCREEN.slice(at, at + 400);
  assert.equal(/<button|onClick/.test(block), false, "읽기 한 줄에 누르는 자리가 생겼다");
});

test("이 자리 글자에 금지표현이 0건이다 — 컴플라이언스", () => {
  const words = [
    STRATEGY_HOLD_LINE_LABEL,
    STRATEGY_HOLD_LINE_SHORT_TAIL,
    STRATEGY_HOLD_LINE_REREGISTER_TAIL,
    strategyHoldLineCutView("entered", 15, 1.5, false).title,
  ].join(" ");
  for (const bad of ["자동매매", "수익보장", "원금보장", "투자자문", "일임"]) {
    assert.equal(words.includes(bad), false, bad);
  }
});
