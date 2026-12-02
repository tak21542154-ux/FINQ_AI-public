/**
 * scheduledStrategyTrailingGate.contract.test.mjs — 「전략」 탭의 줄이
 * ★⟪켠 트레일링이 아예 안 돈다 · 거꾸로 돈다⟫★ 를 스스로 말한다는 계약(§178).
 *
 * 실행: node --test "__tests__/scheduledStrategyTrailingGate.contract.test.mjs"
 *
 * ★무엇을 지키는가★
 *  ⑴ 근거 — 엔진의 트레일링 문은 `and` 세 줄이라 0 이 하나면 통째로 꺼진다.
 *  ⑵ 근거 — 음수는 꺼지는 것이 아니라 ⟪거꾸로⟫ 돈다(30일 미리보기도 같은 문).
 *  ⑶ 근거 — 백엔드 두 칸에 `ge=` 제약이 0개라 그 값이 저장돼 남는다.
 *  ⑷ 근거 — 목록 응답이 세 칸을 진작부터 싣는다(새 조회 0회 · 새 라우트 0개).
 *  ⑸ ★문이 PC 와 같은 다섯이다★ — PC 소스를 읽어 견준다.
 *  ⑹ ★글자가 PC 한 벌과 한 글자도 같다★ — PC 소스에서 뽑아 견준다.
 *  ⑺ ★판정이 PC 와 같은 갈래다★ — 0·음수·둘 다 정상·안 씀을 같게 가른다.
 *  ⑻ ★모르면·자동보유선이면·끝난 줄이면 침묵한다★ — 그 회는 0픽셀.
 *  ⑼ 배선 — 줄에 실리고 화면이 절반익절 줄 아래·반복매매 줄 위에 그린다.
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
  STRATEGY_LIVE_STATUSES,
  STRATEGY_NOTICE_MARK,
  STRATEGY_TRAILING_GATE_NOTE,
  STRATEGY_TRAILING_GATE_SHORT,
  scheduledStrategyRows,
  strategyTrailingGateView,
} from "../src/lib/scheduledStrategyList.ts";

const HERE = dirname(fileURLToPath(import.meta.url));
const read = (...p) => readFileSync(join(HERE, "..", ...p), "utf8");
const readRepo = (...p) => readFileSync(join(HERE, "..", "..", ...p), "utf8");

const LIB = read("src", "lib", "scheduledStrategyList.ts");
const SCREEN = read("src", "components", "OrderPanel.tsx");
const ENGINE = readRepo(
  "alpha-backend", "app", "engine", "scheduled_strategy_engine.py",
);
const PREVIEW = readRepo("alpha-backend", "app", "engine", "scheduled_preview.py");
const ROUTE = readRepo(
  "alpha-backend", "app", "api", "routes", "scheduled_strategy.py",
);
/** 글자·판정의 출처 한 벌 — PC 두 화면이 이 줄에 쓰는 바로 그 파일이다. */
const PC = readRepo("alpha-desktop", "src", "lib", "trailingGate.ts");
/** PC 목록의 문(gate) 한 벌 — ⟪살아 있는 다섯⟫ 이 갈리지 않았는지 볼 자리다. */
const PC_GROUP = readRepo(
  "alpha-desktop", "src", "lib", "strategyRunPausedSummary.ts",
);
const PC_SCREEN = readRepo(
  "alpha-desktop", "src", "components", "trading", "StrategyRunList.tsx",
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

/** 이 한 벌의 본문만 — 머리말을 결함으로 세지 않는다. */
const BODY = /export function strategyTrailingGateView\([\s\S]*?\n}/.exec(LIB)[0];

const ROW = (over = {}) => ({
  id: 1,
  symbol_name: "삼성전자",
  status: "entered",
  trailing_arm_pct: 0.5,
  trailing_distance_pct: 0.3,
  ...over,
});

// ── ⑴⑵ 근거 — 엔진의 `and` 문 · 음수는 거꾸로 돈다 ──────────────────────

test("엔진의 트레일링 문은 `and` 세 줄이다 — 0 이 하나면 통째로 꺼진다", () => {
  assert.ok(
    /if strategy\.trailing_arm_pct and strategy\.trailing_distance_pct and high_price > 0:/
      .test(ENGINE),
    "엔진의 트레일링 문이 바뀌었다 — 이 줄의 근거를 다시 세라",
  );
  assert.ok(
    /gain_pct >= strategy\.trailing_arm_pct/.test(ENGINE),
    "엔진이 발동을 재던 자리가 바뀌었다",
  );
});

test("거리가 음수면 바닥이 고점보다 ⟪위⟫ 다 — 닿는 순간 나간다", () => {
  assert.ok(
    /trail_floor = high_price \* \(1 - strategy\.trailing_distance_pct \/ 100\)/
      .test(ENGINE),
    "엔진의 바닥 계산식이 바뀌었다 — 「거꾸로 돈다」 의 근거가 없어진다",
  );
  assert.ok(
    /if current_price <= trail_floor:/.test(ENGINE),
    "엔진의 발동 비교가 바뀌었다",
  );
});

test("30일 미리보기도 ⟪같은 문⟫ 이다 — 두 자리가 갈리지 않았다", () => {
  assert.ok(
    /params\.trailing_arm_pct\s*\n\s*and params\.trailing_distance_pct/.test(PREVIEW),
    "미리보기의 트레일링 문이 엔진과 갈렸다",
  );
});

test("자동보유선을 켠 회는 엔진이 그 문에 닿지 않는다 — 그래서 침묵한다", () => {
  assert.ok(
    /return\s+#\s*자동보유선 관리 중 — 정규 매도 로직 스킵/.test(ENGINE),
    "엔진의 자동보유선 분기가 바뀌었다 — 이 줄의 침묵 근거를 다시 세라",
  );
});

// ── ⑶ 근거 — 막을 자리가 등록 때 없었다 ─────────────────────────────────

test("백엔드 두 칸에 `ge=` 제약이 0개다 — 그 값이 저장돼 남는다", () => {
  assert.ok(
    /trailing_arm_pct: Optional\[float\] = None/.test(ROUTE),
    "트레일링 발동 칸의 선언이 바뀌었다 — ⑶ 의 근거를 다시 세라",
  );
  assert.ok(
    /trailing_distance_pct: Optional\[float\] = None/.test(ROUTE),
    "트레일링 거리 칸의 선언이 바뀌었다 — ⑶ 의 근거를 다시 세라",
  );
  // ★이웃 칸은 제약이 있다★ — 둘만 빠져 있다는 사실이 ⑶ 의 뼈대다.
  assert.ok(/half_sell_pct: Optional\[float\] = Field\(default=None, ge=/.test(ROUTE));
  assert.ok(/hold_line_pct: Optional\[float\] = Field\(default=None, ge=/.test(ROUTE));
});

// ── ⑷ 근거 — 응답에 이미 있다(새 조회 0회) ──────────────────────────────

test("목록 응답은 세 칸을 진작부터 싣는다 — 새 조회 0회 · 새 라우트 0개", () => {
  assert.ok(/"trailing_arm_pct":\s*s\.trailing_arm_pct/.test(ROUTE));
  assert.ok(/"trailing_distance_pct":\s*s\.trailing_distance_pct/.test(ROUTE));
  assert.ok(
    /"auto_hold_enabled":\s*bool\(getattr\(s, "auto_hold_enabled", False\)\)/.test(ROUTE),
  );
});

test("이 한 벌은 새 조회를 0회 한다 — 조회 호출이 0건이다", () => {
  assert.equal(/\bfetch\s*\(/.test(codeOnly(LIB)), false);
});

// ── ⑸ 문이 PC 와 같은 다섯 ───────────────────────────────────────────────

test("PC 목록이 이 줄에 쓰는 문은 그 다섯이다", () => {
  const set = /const ACTIVE_STATUSES = \[([\s\S]*?)\]/.exec(PC_GROUP);
  assert.ok(set, "PC 의 그 집합이 사라졌다 — 두 기기가 갈린다");
  const five = set[1].match(/'([a-z_]+)'/g).map((s) => s.replace(/'/g, ""));
  assert.deepEqual(
    [...five].sort(),
    ["entered", "entering", "exiting", "paused", "pending_entry"],
    "PC 가 이 줄에 쓰는 다섯이 바뀌었다",
  );
  assert.ok(
    /scheduledGroup\(s\.status\) === 'active'\s*\n\s*&& trailingSavedGateApplies\(/
      .test(PC_SCREEN),
    "PC 목록이 그 문으로 이 줄을 세우던 배선이 바뀌었다",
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
    assert.notEqual(strategyTrailingGateView(st, 0, 0.3, false), null, st);
  }
  for (const st of ["exited", "expired", "cancelled", "", "wat"]) {
    assert.equal(strategyTrailingGateView(st, 0, 0.3, false), null, st);
  }
});

// ── ⑹ 글자가 PC 한 벌과 한 글자도 같다 ─────────────────────────────────

test("PC `trailingSavedGateShort` 의 세 줄을 한 글자도 안 고쳐 쓴다", () => {
  const t = /export function trailingSavedGateShort\([\s\S]*?\n}/.exec(PC);
  assert.ok(t, "PC 한 벌이 사라졌다 — 글자의 출처가 없어졌다");
  for (const [k, v] of Object.entries(STRATEGY_TRAILING_GATE_SHORT)) {
    assert.ok(t[0].includes(v), `PC 한 줄 요약과 갈렸다 — ${k}`);
  }
});

test("PC `trailingSavedGateNote` 의 세 문장을 한 글자도 안 고쳐 쓴다", () => {
  const t = /export function trailingSavedGateNote\([\s\S]*?\n}/.exec(PC);
  assert.ok(t, "PC 한 벌이 사라졌다 — 전문의 출처가 없어졌다");
  for (const [k, v] of Object.entries(STRATEGY_TRAILING_GATE_NOTE)) {
    assert.ok(t[0].includes(v), `PC 전문과 갈렸다 — ${k}`);
  }
});

test("폰 카드도 같은 사실을 적는다 — 세 기기가 갈리지 않았다", () => {
  assert.ok(
    /trailingSavedGateApplies\(\{ armPct: s\.trailing_arm_pct/.test(PHONE_SCREEN),
    "폰 카드가 이 줄을 세우던 배선이 바뀌었다",
  );
});

test("표식은 이 탭이 이미 쓰는 그 ⚠ 다 — 새 표식 0개", () => {
  assert.equal(STRATEGY_NOTICE_MARK, "⚠");
  assert.ok(
    /\{STRATEGY_NOTICE_MARK\} \{s\.trailingGate\.text\}/.test(SCREEN),
    "화면이 제 표식을 따로 지었다",
  );
});

// ── ⑺ 판정이 PC 와 같은 갈래 ─────────────────────────────────────────────

test("발동·거리 중 0(빈칸 포함)이면 ⟪실행되지 않음⟫ 이다", () => {
  for (const [arm, dist] of [[0, 0.3], [0.5, 0], [0, 0], ["", 0.3], [0.5, ""]]) {
    const v = strategyTrailingGateView("entered", arm, dist, false);
    assert.equal(v?.reason, "off", `${arm}/${dist}`);
    assert.equal(v?.text, STRATEGY_TRAILING_GATE_SHORT.off);
    assert.equal(v?.title, STRATEGY_TRAILING_GATE_NOTE.off);
  }
});

test("한쪽만 저장된 전략도 ⟪실행되지 않음⟫ 이다 — 엔진에서 안 돈다", () => {
  assert.equal(strategyTrailingGateView("entered", 0.5, null, false)?.reason, "off");
  assert.equal(strategyTrailingGateView("entered", null, 0.3, false)?.reason, "off");
});

test("거리가 음수면 ⟪거꾸로 돈다⟫ 가 먼저다 — 발동도 음수여도 그렇다", () => {
  assert.equal(
    strategyTrailingGateView("entered", 0.5, -0.3, false)?.reason,
    "inverted_distance",
  );
  assert.equal(
    strategyTrailingGateView("entered", -0.5, -0.3, false)?.reason,
    "inverted_distance",
  );
});

test("발동만 음수면 ⟪고점 대비 손절⟫ 로 변한다", () => {
  const v = strategyTrailingGateView("entered", -0.5, 0.3, false);
  assert.equal(v?.reason, "negative_arm");
  assert.equal(v?.text, STRATEGY_TRAILING_GATE_SHORT.negative_arm);
});

test("PC 판정 한 벌의 갈래 순서와 같다 — 두 기기가 갈리지 않았다", () => {
  const t = /export function trailingGateReason\([\s\S]*?\n}/.exec(PC)[0];
  assert.ok(/arm === 0 \|\| dist === 0\) return 'off'/.test(t), "PC `off` 갈래가 바뀌었다");
  assert.ok(/if \(dist < 0\) return 'inverted_distance'/.test(t), "PC 거리 갈래가 바뀌었다");
  assert.ok(/if \(arm < 0\) return 'negative_arm'/.test(t), "PC 발동 갈래가 바뀌었다");
});

// ── ⑻ 모르면·제대로면·끝났으면 침묵한다 ─────────────────────────────────

test("★제대로 등록한 고객의 화면은 한 픽셀도 안 바뀐다★", () => {
  assert.equal(strategyTrailingGateView("entered", 0.5, 0.3, false), null);
  assert.equal(strategyTrailingGateView("pending_entry", 10, 2, false), null);
});

test("트레일링을 안 쓴 전략·구버전 서버는 침묵한다(§178)", () => {
  assert.equal(strategyTrailingGateView("entered", null, null, false), null);
  assert.equal(strategyTrailingGateView("entered", undefined, undefined, undefined), null);
});

test("수·글자가 아닌 값은 ⟪없는 것⟫ 으로 본다 — 없는 결함을 지어내지 않는다", () => {
  for (const bad of [{}, [], true, false]) {
    assert.equal(strategyTrailingGateView("entered", bad, bad, false), null, String(bad));
  }
});

test("자동보유선을 켠 회는 ★0픽셀★ 이다 — PC 배지와 어긋나지 않는다", () => {
  assert.equal(strategyTrailingGateView("entered", 0, 0.3, true), null);
  assert.equal(strategyTrailingGateView("entered", 0.5, -0.3, true), null);
  // ★`true`(boolean)만 참으로 본다★ — 구버전 서버의 다른 값에 침묵하지 않는다.
  assert.notEqual(strategyTrailingGateView("entered", 0, 0.3, "true"), null);
  assert.ok(
    /if \(autoHoldEnabled === true\) return null/.test(BODY),
    "이 한 벌의 자동보유선 침묵 문이 느슨해졌다",
  );
});

// ── ⑼ 배선 — 줄에 실리고 화면이 그린다 ─────────────────────────────────

test("줄이 그 사실을 싣는다 — 서버 세 칸에서 곧바로", () => {
  const [row] = scheduledStrategyRows([ROW({ trailing_arm_pct: 0 })]);
  assert.equal(row.trailingGate?.reason, "off");
  assert.equal(row.trailingGate?.text, STRATEGY_TRAILING_GATE_SHORT.off);
  const [ok] = scheduledStrategyRows([ROW()]);
  assert.equal(ok.trailingGate, null);
  const [hold] = scheduledStrategyRows([
    ROW({ trailing_distance_pct: -0.3, auto_hold_enabled: true }),
  ]);
  assert.equal(hold.trailingGate, null);
});

test("화면이 그 줄을 ⟪절반익절 줄 아래·반복매매 줄 위⟫ 에 그린다", () => {
  const iHalf = SCREEN.indexOf("{!!s.halfSellArmedText && (");
  const iTrail = SCREEN.indexOf("{s.trailingGate && (");
  const iRec = SCREEN.indexOf("{s.recursiveCycle && (");
  assert.ok(iHalf > 0 && iTrail > 0 && iRec > 0, "세 줄 가운데 하나가 사라졌다");
  assert.ok(iHalf < iTrail, "절반익절 줄보다 위로 올라갔다");
  assert.ok(iTrail < iRec, "반복매매 줄보다 아래로 내려갔다");
});

test("전문을 `title` 로 단다 — PC 목록이 그 자리에 다는 그 방식이다", () => {
  const at = SCREEN.indexOf("{s.trailingGate && (");
  const block = SCREEN.slice(at, at + 400);
  assert.ok(/title=\{s\.trailingGate\.title\}/.test(block), "전문이 어디에도 안 달렸다");
  assert.ok(/text-\[#f59e0b\]/.test(block), "경고색이 이 탭의 그 색과 갈렸다");
});

// ── ⑽⑾⑿ 더하기만 · 실자금 0줄 · 컴플라이언스 ─────────────────────────

test("종전 칸이 한 글자도 안 바뀐다 — 더하기만 했다", () => {
  const [row] = scheduledStrategyRows([
    ROW({ status: "entered", trailing_arm_pct: 0, use_credit: true }),
  ]);
  assert.equal(row.id, 1);
  assert.equal(row.name, "삼성전자");
  assert.equal(row.statusLabel, "진입 완료");
  assert.equal(row.watching, true);
  assert.ok(row.creditText.length > 0, "이웃 줄이 꺼졌다");
});

test("이 한 벌에 주문 경로가 0건이다", () => {
  for (const pat of [/_LIVE_ORDER_ENABLED/, /pause/, /resume/]) {
    assert.equal(pat.test(BODY), false, String(pat));
  }
});

test("이 자리 글자에 금지표현이 0건이다", () => {
  const all = [
    ...Object.values(STRATEGY_TRAILING_GATE_SHORT),
    ...Object.values(STRATEGY_TRAILING_GATE_NOTE),
  ].join(" ");
  for (const w of ["자동매매", "수익보장", "원금보장", "투자자문", "일임", "확정수익"]) {
    assert.equal(all.includes(w), false, w);
  }
});

test("금액을 한 글자도 말하지 않는다 — 도는가만 적는다", () => {
  const all = [
    ...Object.values(STRATEGY_TRAILING_GATE_SHORT),
    ...Object.values(STRATEGY_TRAILING_GATE_NOTE),
  ].join(" ");
  assert.equal(/\d{1,3},\d{3}/.test(all), false, "금액이 들어갔다");
  assert.equal(/원\b/.test(all), false, "통화가 들어갔다");
  // 「0.3」·「0.5」 는 ⟪부호 없이 이렇게 넣으라⟫ 는 보기이고 고객 값이 아니다.
  assert.ok(/부호 없이/.test(all), "보기 숫자의 맥락이 사라졌다");
});
