/**
 * scheduledStrategyCredit.contract.test.mjs — 「전략」 탭의 줄이
 * ★⟪이 전략은 빌린 돈(신용융자)으로 산다⟫★ 를 스스로 말한다는 계약(§178).
 *
 * 실행: node --test "__tests__/scheduledStrategyCredit.contract.test.mjs"
 *
 * ★무엇을 지키는가★
 *  ⑴ 근거 — 엔진이 그 칸으로 ★실제 신용융자 매수 주문★ 을 낸다.
 *  ⑵ 근거 — 목록 응답이 그 칸을 진작부터 싣는다(새 조회 0회).
 *  ⑶ ★문이 PC 와 같은 다섯이다★ — PC 소스를 읽어 견준다.
 *  ⑷ ★글자가 PC·폰과 한 글자도 같다★ — PC 소스에서 뽑아 견준다.
 *  ⑸ ★모르면 침묵한다★ — `undefined`·`"true"`·`1` 은 참이 아니다.
 *  ⑹ ★끝난 줄에는 0글자 · 일시정지에는 적는다★.
 *  ⑺ 배선 — 줄에 실리고 화면이 ⏰ 줄 아래·고지 묶음 위에 그린다.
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
  STRATEGY_CREDIT_LABEL,
  STRATEGY_CREDIT_RISK,
  STRATEGY_CREDIT_MARK,
  STRATEGY_LIVE_STATUSES,
  strategyCreditText,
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
const PC_CREDIT = readRepo("alpha-desktop", "src", "lib", "creditStrategyNote.ts");
const PC_GROUP = readRepo(
  "alpha-desktop", "src", "lib", "strategyRunPausedSummary.ts",
);

const NL = String.fromCharCode(10);

/**
 * 주석을 뺀 ★실행되는 줄★ 만 — 머리말이 근거로 적은 글자를 결함으로 세지 않는다.
 * ★JSX 주석(`{/* … *\/}`)까지 걷어 낸다★ 형제 시험들의 `codeOnly` 는 줄머리
 * `//`·`*`·`/*` 만 걸러서 JSX 주석 ★첫 줄★ 이 코드로 남는다 — 그 자리에 적은
 * 근거가 「화면이 글자를 손박음했다」로 잘못 세이는 것을 막는다.
 */
const codeOnly = (src) =>
  src
    .replace(/\{\/\*[\s\S]*?\*\/\}/g, "")
    .split(NL)
    .filter((l) => !/^\s*(\/\/|\*|\/\*)/.test(l))
    .join(NL);

const SENTENCE = `${STRATEGY_CREDIT_MARK} ${STRATEGY_CREDIT_LABEL} — ${STRATEGY_CREDIT_RISK}`;

const ROW = (over = {}) => ({
  id: 1,
  symbol_name: "삼성전자",
  status: "entered",
  use_credit: true,
  ...over,
});

// ── ⑴⑵ 근거 — 엔진이 그 돈으로 사고 · 응답에 이미 있다 ───────────────────

test("엔진은 `use_credit` 으로 ★실제 신용융자 매수 주문★ 을 낸다", () => {
  const hits = ENGINE.match(
    /credit=bool\(getattr\(strategy,\s*["']use_credit["'],\s*False\)\)/g,
  );
  assert.ok(hits && hits.length >= 3, `엔진의 credit= 자리: ${hits ? hits.length : 0}`);
});

test("목록 응답은 `use_credit` 을 진작부터 싣는다 — 새 조회 0회", () => {
  assert.ok(
    /"use_credit":\s*getattr\(s,\s*"use_credit",\s*False\)/.test(ROUTE),
    "_to_dict 에 use_credit 이 없다",
  );
});

test("이 한 벌은 새 조회를 0회 한다 — `fetch` 가 0건이다", () => {
  assert.equal(/\bfetch\s*\(/.test(codeOnly(LIB)), false);
});

// ── ⑶ 문이 PC 와 같은 다섯 ────────────────────────────────────────────────

test("PC `scheduledGroup` 의 `ACTIVE_STATUSES` 와 ★같은 다섯★ 이다", () => {
  const m = /const ACTIVE_STATUSES = \[([^\]]*)\]/.exec(PC_GROUP);
  assert.ok(m, "PC ACTIVE_STATUSES 를 못 찾았다");
  const pc = m[1]
    .split(",")
    .map((s) => s.trim().replace(/^['"]|['"]$/g, ""))
    .filter(Boolean);
  assert.deepEqual([...STRATEGY_LIVE_STATUSES].sort(), pc.sort());
});

test("PC `creditStrategyBadgeText` 의 문도 그 `scheduledGroup` 하나다", () => {
  assert.ok(
    /scheduledGroup\(status\) === 'active'/.test(PC_CREDIT),
    "PC 쪽 문이 바뀌었다 — 두 화면이 갈린다",
  );
});

test("판정을 새로 짓지 않았다 — 이 한 벌이 `STRATEGY_LIVE_STATUSES` 를 쓴다", () => {
  const body = /export function strategyCreditText\([\s\S]*?\n}/.exec(LIB)[0];
  assert.ok(body.includes("STRATEGY_LIVE_STATUSES"));
});

// ── ⑷ 글자가 PC·폰과 한 글자도 같다 ──────────────────────────────────────

test("「신용융자 매수 (레버리지)」 가 PC 상수와 한 글자도 같다", () => {
  const m = /CREDIT_STRATEGY_LABEL = '([^']*)'/.exec(PC_CREDIT);
  assert.ok(m, "PC CREDIT_STRATEGY_LABEL 을 못 찾았다");
  assert.equal(STRATEGY_CREDIT_LABEL, m[1]);
});

test("위험 한 마디가 PC 상수와 한 글자도 같다", () => {
  const m = /CREDIT_STRATEGY_RISK =\s*\n?\s*'([^']*)'/.exec(PC_CREDIT);
  assert.ok(m, "PC CREDIT_STRATEGY_RISK 를 못 찾았다");
  assert.equal(STRATEGY_CREDIT_RISK, m[1]);
});

test("기호는 PC 목록 배지가 쓰는 그 기호다", () => {
  const m = /CREDIT_STRATEGY_BADGE = '(\S+) /.exec(PC_CREDIT);
  assert.ok(m, "PC CREDIT_STRATEGY_BADGE 를 못 찾았다");
  assert.equal(STRATEGY_CREDIT_MARK, m[1]);
});

test("새 낱말을 0글자 지었다 — 문장은 두 상수를 이은 것뿐이다", () => {
  assert.equal(strategyCreditText("entered", true), SENTENCE);
});

// ── ⑸ 모르면 침묵한다 ────────────────────────────────────────────────────

test("구버전 서버(`undefined`)에는 ★0글자★ — 「현금 매수」 라고 단정하지 않는다", () => {
  assert.equal(strategyCreditText("entered", undefined), "");
});

test("`false` 에는 0글자다", () => {
  assert.equal(strategyCreditText("entered", false), "");
});

test("`true` 를 흉내낸 값들은 참이 아니다 — PC 와 같은 잣대", () => {
  for (const v of ["true", 1, {}, [], "1", null]) {
    assert.equal(strategyCreditText("entered", v), "", `값: ${JSON.stringify(v)}`);
  }
});

// ── ⑹ 살아 있는 전략에만 · 일시정지에도 ──────────────────────────────────

test("살아 있는 다섯에는 전부 적는다 — 일시정지도 포함이다", () => {
  for (const st of STRATEGY_LIVE_STATUSES) {
    assert.equal(strategyCreditText(st, true), SENTENCE, `status: ${st}`);
  }
});

test("끝난 셋(청산·만료·취소)에는 ★0글자★ 다", () => {
  for (const st of ["exited", "expired", "cancelled"]) {
    assert.equal(strategyCreditText(st, true), "", `status: ${st}`);
  }
});

test("모르는 상태·빈 상태에도 0글자다", () => {
  assert.equal(strategyCreditText("", true), "");
  assert.equal(strategyCreditText(null, true), "");
  assert.equal(strategyCreditText("뭔지모름", true), "");
});

// ── ⑺ 배선 — 줄에 실리고 화면이 그린다 ───────────────────────────────────

test("줄이 그 글자를 들고 온다", () => {
  const [row] = scheduledStrategyRows([ROW()]);
  assert.equal(row.creditText, SENTENCE);
});

test("`use_credit` 없는 옛 행의 줄은 빈 글자다", () => {
  const [row] = scheduledStrategyRows([ROW({ use_credit: undefined })]);
  assert.equal(row.creditText, "");
});

test("줄 만드는 자리가 그 한 벌을 부른다 — 글자를 다시 짓지 않는다", () => {
  assert.ok(/creditText: strategyCreditText\(status, o\.use_credit\)/.test(LIB));
});

test("화면이 그 칸을 그린다", () => {
  assert.ok(/\{!!s\.creditText && \(/.test(SCREEN));
  assert.ok(/\{s\.creditText\}/.test(SCREEN));
});

test("화면은 글자를 짓지 않는다 — 「신용융자」 를 손으로 적은 JSX 가 0건이다", () => {
  assert.equal(/신용융자/.test(codeOnly(SCREEN)), false);
});

test("자리 — ⏰ 만료보유 줄 ★아래★ · 고지 묶음 ★위★ 다", () => {
  const hold = SCREEN.indexOf("{s.expiredHoldingText}");
  const credit = SCREEN.indexOf("{s.creditText}");
  const notices = SCREEN.indexOf("s.notices.map(");
  assert.ok(hold > 0 && credit > 0 && notices > 0);
  assert.ok(hold < credit, "⏰ 줄보다 위에 섰다");
  assert.ok(credit < notices, "고지 묶음보다 아래에 섰다");
});

// ── ⑻⑼⑽ 더하기만 · 실자금 0줄 · 컴플라이언스 ────────────────────────────

test("종전 칸들이 그대로 있다 — 더하기만 했다", () => {
  const [row] = scheduledStrategyRows([ROW({ status: "entered" })]);
  for (const k of [
    "id", "name", "status", "statusLabel", "watching", "notices",
    "exitReasonLabel", "circuit", "checkNote", "enginePulse",
    "expiresLabel", "expiredHoldingText",
  ]) {
    assert.ok(k in row, `사라진 칸: ${k}`);
  }
});

test("이 한 벌에 주문·멈춤/재개 호출이 0건이다", () => {
  const body = /export function strategyCreditText\([\s\S]*?\n}/.exec(LIB)[0];
  for (const bad of ["fetch", "order", "pause", "resume", "POST"]) {
    assert.equal(body.includes(bad), false, `실자금 낱말: ${bad}`);
  }
});

test("컴플라이언스 — 이 자리 글자에 금지표현이 0건이다", () => {
  for (const bad of ["자동매매", "수익보장", "투자자문", "일임", "원금보장"]) {
    assert.equal(SENTENCE.includes(bad), false, `금지표현: ${bad}`);
  }
});
