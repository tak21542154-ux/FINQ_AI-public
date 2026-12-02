/**
 * scheduledStrategyBuyHalted.contract.test.mjs — 「전략」 탭의 줄이 ⟪매수정지⟫ 를
 * 스스로 말한다는 계약(§178).
 *
 * 실행: node --test "__tests__/scheduledStrategyBuyHalted.contract.test.mjs"
 *
 * ★무엇을 지키는가★
 *  ⑴ 판정 — `buy_halted` 가 ★참일 때만★ 적고, 그 밖(거짓·없음·날값)은 ⟪아무 말도 안 한다⟫.
 *  ⑵ 판정 — 엔진이 아직 보는 넷은 종전 풀이 · `paused` 는 ⟪재개 뒤의 상태⟫ ·
 *     끝난 셋은 ★0픽셀★ 이다(지나간 일을 지금 일처럼 적지 않는다).
 *  ⑶ 문장·표식을 ★새로 짓지 않았다★ — PC `strategyRunPausedSummary` 소스를 읽어 견준다.
 *  ⑷ 근거 — 백엔드 목록 응답이 그 칸을 싣고, 엔진이 그 칸으로 ★신규매수를 막는다★.
 *  ⑸ 근거 — ★그 사실은 재개해도 남는다★ `/pause`·`/resume` 가 그 칸을 안 건드리고
 *     `False` 로 되돌리는 자리는 `/resume-buy` 하나다.
 *  ⑹ 배선 — 줄에 실리고, 세 사실이 ⟪함께⟫ 서며 순서가 정해져 있다 · 화면 JSX 0줄 바뀜.
 *  ⑺ 컴플라이언스 — 이 자리 글자에 금지표현이 0건이다.
 */
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

import {
  STRATEGY_BUY_HALTED_MARK,
  STRATEGY_BUY_HALTED_HINT,
  STRATEGY_BUY_HALTED_PAUSED_HINT,
  STRATEGY_NOTICE_MARK,
  STRATEGY_WATCHING_STATUSES,
  strategyBuyHaltedText,
  strategyRowNotices,
  scheduledStrategyRows,
} from "../src/lib/scheduledStrategyList.ts";

const HERE = dirname(fileURLToPath(import.meta.url));
const read = (...p) => readFileSync(join(HERE, "..", ...p), "utf8");
const readRepo = (...p) => readFileSync(join(HERE, "..", "..", ...p), "utf8");
const NL = String.fromCharCode(10);
const SCREEN = read("src", "components", "OrderPanel.tsx");
const LIB = read("src", "lib", "scheduledStrategyList.ts");
/** 주석을 뺀 ★실행되는 줄★ 만 — 머리말이 근거로 적은 글자를 결함으로 세지 않는다. */
const codeOnly = (src) =>
  src
    .split(NL)
    .filter((l) => !/^\s*(\/\/|\*|\/\*)/.test(l))
    .join(NL);

/** 끝난 상태 셋 — 서버 `STATUS_LABEL` 여덟 가운데 엔진이 더 보지 않는 것들. */
const TERMINAL = ["exited", "expired", "cancelled"];

// ── ⑴⑵ 판정 ──────────────────────────────────────────────────────────────

test("엔진이 아직 보는 넷에서는 ★PC 와 같은 풀이★ 를 적는다", () => {
  for (const st of STRATEGY_WATCHING_STATUSES) {
    assert.equal(
      strategyBuyHaltedText(st, true),
      STRATEGY_BUY_HALTED_HINT,
      `${st} 에서 풀이가 다르다`,
    );
  }
});

test("`paused` 는 ⟪재개 뒤의 상태⟫ 를 적는다 — 「신규매수만」 이라고 하지 않는다", () => {
  assert.equal(strategyBuyHaltedText("paused", true), STRATEGY_BUY_HALTED_PAUSED_HINT);
  // 지금은 매도까지 멈춰 있으므로 그 문장을 쓰면 거짓이다(§178).
  assert.notEqual(STRATEGY_BUY_HALTED_PAUSED_HINT, STRATEGY_BUY_HALTED_HINT);
  assert.equal(STRATEGY_BUY_HALTED_PAUSED_HINT.includes("신규매수만"), false);
});

test("끝난 셋은 ★0픽셀★ 이다 — 지나간 일을 지금 일처럼 적지 않는다", () => {
  for (const st of TERMINAL) {
    assert.equal(strategyBuyHaltedText(st, true), "", `${st} 에 고지를 적었다`);
  }
  // 모르는 상태 글자에도 단정하지 않는다.
  for (const st of ["", "   ", "뭐라도", null, undefined]) {
    assert.equal(strategyBuyHaltedText(st, true), "");
  }
});

test("★모르면 말하지 않는다★ `buy_halted` 가 참이 아닌 모든 회는 0글자다", () => {
  for (const v of [false, undefined, null, 0, 1, "true", "1", {}, []]) {
    assert.equal(
      strategyBuyHaltedText("pending_entry", v),
      "",
      `${JSON.stringify(v)} 를 참으로 읽었다`,
    );
  }
});

// ── ⑶ 문장·표식을 새로 짓지 않았다 ────────────────────────────────────────

test("두 문장이 ★PC `strategyRunPausedSummary` 와 한 글자도 같다★", () => {
  const pc = readRepo("alpha-desktop", "src", "lib", "strategyRunPausedSummary.ts");
  const pick = (name) => {
    const m =
      pc.match(new RegExp(name + "\\s*=\\s*'([^']+)'")) ??
      pc.match(new RegExp(name + "\\s*=\\s*[\\r\\n]+\\s*'([^']+)'"));
    assert.ok(m, `PC ${name} 을 못 찾았다`);
    return m[1];
  };
  assert.equal(STRATEGY_BUY_HALTED_HINT, pick("BUY_HALTED_HINT"));
  assert.equal(STRATEGY_BUY_HALTED_PAUSED_HINT, pick("BUY_HALTED_PAUSED_HINT"));
  // 표식도 PC 배지·줄이 쓰는 그 글자다(새 표식 0개).
  const badge = pick("BUY_HALTED_BADGE");
  assert.ok(
    badge.startsWith(STRATEGY_BUY_HALTED_MARK),
    `PC 배지 「${badge}」 가 표식으로 시작하지 않는다`,
  );
  assert.ok(pc.includes("`" + STRATEGY_BUY_HALTED_MARK + " ${BUY_HALTED_HINT}`"));
  // ⚠ 와 ⏸ 는 ★다른 사실★ 이다 — 하나로 묶으면 한쪽이 사라진다.
  assert.notEqual(STRATEGY_BUY_HALTED_MARK, STRATEGY_NOTICE_MARK);
});

test("판정도 ★PC `buyHaltedHintText` 와 같은 세 갈래★ 다 — 전수로 견준다", () => {
  const pc = readRepo("alpha-desktop", "src", "lib", "strategyRunPausedSummary.ts");
  // PC 는 `checkNoteWhileWatching`(pending_entry·entered + entering·exiting)을 본다.
  assert.match(pc, /st === 'pending_entry' \|\| st === 'entered' \|\| splitTrancheRunning\(st\)/);
  assert.match(pc, /st === 'entering' \|\| st === 'exiting'/);
  // ⟹ 그 넷이 이 앱의 `STRATEGY_WATCHING_STATUSES` 와 같은 집합이어야 한다.
  assert.deepEqual([...STRATEGY_WATCHING_STATUSES].sort(), [
    "entered",
    "entering",
    "exiting",
    "pending_entry",
  ]);
  // 여덟 상태 전수 — 넷은 풀이, `paused` 는 재개 고지, 셋은 0글자.
  const ALL = [...STRATEGY_WATCHING_STATUSES, "paused", ...TERMINAL];
  assert.equal(ALL.length, 8, "서버 상태 여덟을 다 세지 않았다");
  for (const st of ALL) {
    const got = strategyBuyHaltedText(st, true);
    const want =
      st === "paused"
        ? STRATEGY_BUY_HALTED_PAUSED_HINT
        : TERMINAL.includes(st)
          ? ""
          : STRATEGY_BUY_HALTED_HINT;
    assert.equal(got, want, `${st} 가 PC 와 다르다`);
  }
});

// ── ⑷ 근거 — 서버가 싣고, 엔진이 그 칸으로 막는다 ─────────────────────────

test("★근거★ 목록 응답이 `buy_halted` 를 싣고 엔진이 그 칸으로 신규매수를 막는다", () => {
  const be = readRepo("alpha-backend", "app", "api", "routes", "scheduled_strategy.py");
  assert.ok(be.includes('"buy_halted"'), "백엔드 목록 응답에 그 칸이 0건이다");
  assert.match(be, /def list_scheduled\(/);
  const engine = readRepo(
    "alpha-backend",
    "app",
    "engine",
    "scheduled_strategy_engine.py",
  );
  assert.match(engine, /buy_halted = bool\(getattr\(strategy, "buy_halted", False\)\)/);
  assert.match(engine, /if buy_halted:/);
  // 물타기(DCA)도 그 칸이 막는다 — 「신규매수만 차단」 이 거짓이 아님의 근거.
  assert.match(engine, /if not buy_halted and _dca_should_add\(/);
});

// ── ⑸ 근거 — 재개해도 남는다 ──────────────────────────────────────────────

test("★근거★ `False` 로 되돌리는 자리가 `/resume-buy` 하나다 — 재개해도 남는다", () => {
  const be = readRepo("alpha-backend", "app", "api", "routes", "scheduled_strategy.py");
  // 참·거짓으로 쓰는 자리가 각각 하나다.
  const setTrue = be.match(/\bs\.buy_halted = True\b/g) ?? [];
  const setFalse = be.match(/\bs\.buy_halted = False\b/g) ?? [];
  assert.equal(setTrue.length, 1, "참으로 쓰는 자리가 하나가 아니다");
  assert.equal(setFalse.length, 1, "거짓으로 쓰는 자리가 하나가 아니다");
  assert.match(be, /@router\.post\("\/\{strategy_id\}\/resume-buy"/);
  // 복귀 규칙 한 벌(엔진)은 그 칸을 ⟪안 지운다⟫ — 그래서 재개 뒤에도 막혀 있다.
  const engine = readRepo(
    "alpha-backend",
    "app",
    "engine",
    "scheduled_strategy_engine.py",
  );
  assert.match(engine, /def resume_strategy_row/);
  assert.equal(
    /buy_halted\s*=\s*(False|None)/.test(engine),
    false,
    "엔진이 그 칸을 지우고 있다 — 이 화면의 `paused` 문장이 거짓이 된다",
  );
});

// ── ⑹ 배선 ───────────────────────────────────────────────────────────────

test("줄에 그 고지가 실린다 · 사정이 없는 줄은 ★빈 배열★ 이다", () => {
  const rows = scheduledStrategyRows([
    { id: 1, symbol_name: "삼성전자", status: "pending_entry", buy_halted: true },
    { id: 2, symbol_name: "카카오", status: "pending_entry", buy_halted: false },
    { id: 3, symbol_name: "네이버", status: "exited", buy_halted: true },
  ]);
  assert.equal(rows.length, 3);
  assert.deepEqual(rows[0].notices, [
    {
      mark: STRATEGY_BUY_HALTED_MARK,
      text: STRATEGY_BUY_HALTED_HINT,
      kind: "buy_halted",
    },
  ]);
  assert.deepEqual(rows[1].notices, []);
  assert.deepEqual(rows[2].notices, []);
});

test("세 사실이 ⟪함께⟫ 선다 — 순서는 주문 → 매수정지 → 인스턴스다", () => {
  const got = strategyRowNotices({
    status: "entered",
    live_order_supported: false,
    live_order_notice: "주문은 나가지 않습니다.",
    buy_halted: true,
    instance_notice: "인스턴스는 '정지됨' 상태입니다.",
  });
  assert.deepEqual(got.map((n) => n.kind), ["live_order", "buy_halted", "instance"]);
  // 화면 `key` 가 `n.kind` 라 ★셋이 서로 겹치지 않아야★ 한다.
  assert.equal(new Set(got.map((n) => n.kind)).size, 3);
  // 서로 다른 말이다 — 하나로 묶으면 한쪽 사실이 사라진다.
  assert.equal(new Set(got.map((n) => n.text)).size, 3);
});

test("화면은 ★0줄 바뀜★ 이다 — 그 한 벌이 낸 것을 그대로 편다", () => {
  const code = codeOnly(SCREEN);
  assert.match(code, /s\.notices\.map/, "화면이 `notices` 를 펴지 않는다");
  assert.match(code, /key=\{n\.kind\}/, "줄마다 `kind` 를 `key` 로 쓰지 않는다");
  assert.match(code, /\{n\.mark\} \{n\.text\}/, "표식·전문을 그대로 적지 않는다");
  // ★화면에 손박음 문장·표식이 0건이다★
  for (const bad of ["매수정지", "신규매수", STRATEGY_BUY_HALTED_MARK, "buy_halted"]) {
    assert.equal(code.includes(bad), false, `화면에 손박음 「${bad}」 이 있다`);
  }
});

test("이 한 벌이 ⟪보내는 일⟫ 을 0건 한다", () => {
  const code = codeOnly(LIB);
  for (const bad of ["fetch(", "/halt-buy", "/resume-buy", "method:", "_LIVE_ORDER_ENABLED"]) {
    assert.equal(code.includes(bad), false, `한 벌에 ${bad} 가 있다`);
  }
});

// ── ⑺ 컴플라이언스 ───────────────────────────────────────────────────────

test("이 자리 글자에 금지표현이 0건이다", () => {
  const texts = [
    STRATEGY_BUY_HALTED_HINT,
    STRATEGY_BUY_HALTED_PAUSED_HINT,
    STRATEGY_BUY_HALTED_MARK,
  ].join(" ");
  for (const bad of ["자동매매", "수익", "보장", "추천", "자문", "일임", "안전", "원금"]) {
    assert.equal(texts.includes(bad), false, `금지표현 「${bad}」 이 있다`);
  }
});
