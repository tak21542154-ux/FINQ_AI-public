/**
 * scheduledStrategyExitReason.contract.test.mjs — 「전략」 탭의 줄이 ⟪왜 끝났는지⟫ 를
 * 스스로 말한다는 계약(§178).
 *
 * 실행: node --test "__tests__/scheduledStrategyExitReason.contract.test.mjs"
 *
 * ★무엇을 지키는가★
 *  ⑴ 표를 ★새로 짓지 않았다★ — PC `scheduledExitReasonLabel.ts` 소스를 읽어 열 쌍을 견준다.
 *  ⑵ ★모르는 사유를 지우지 않는다★ — 표에 없으면 원문 그대로다(빈칸이 더 나쁘다).
 *  ⑶ ★모르면 말하지 않는다★ — 칸이 비었거나 글자가 아니면 0글자다.
 *  ⑷ ★같은 말을 두 번 하지 않는다★ — `status === "expired"` + 사유 `expired` 는 0글자.
 *  ⑸ 근거 — 서버가 조회마다 그 칸을 싣고, 엔진은 ⟪끝난 줄⟫ 에만 적는 것이 아니다.
 *  ⑹ 근거 — 살아 있는 줄에 ★후진 사유가 남지 않는다★(재개·재무장이 그 칸을 비운다).
 *  ⑺ 배선 — 줄에 실리고 화면이 그 칸을 읽는다.
 *  ⑻ 컴플라이언스 — 이 자리 글자에 금지표현이 0건이다.
 */
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

import {
  STRATEGY_EXIT_REASON_LABELS,
  strategyExitReasonLabel,
  strategyExitReasonText,
  scheduledStrategyRows,
} from "../src/lib/scheduledStrategyList.ts";

const HERE = dirname(fileURLToPath(import.meta.url));
const read = (...p) => readFileSync(join(HERE, "..", ...p), "utf8");
const readRepo = (...p) => readFileSync(join(HERE, "..", "..", ...p), "utf8");
const SCREEN = read("src", "components", "OrderPanel.tsx");
/** 엔진 소스에서 겁치는 두 줄 — 정규식 없이 자리만 재어 붙어 있음을 셀다. */
const STATUS_PAUSED_LINE = 's.status = "paused"';
const CB_REASON_LINE = 's.exit_reason = "circuit_breaker"';

// ── ⑴ 표를 새로 짓지 않았다 — PC 소스를 읽어 견준다 ────────────────────────

/** PC `EXIT_LABELS` 를 소스에서 그대로 뽑는다(사본을 여기 적어 두지 않는다). */
function pcExitLabels() {
  const src = readRepo("alpha-desktop", "src", "lib", "scheduledExitReasonLabel.ts");
  const body = src.slice(src.indexOf("const EXIT_LABELS"));
  const block = body.slice(body.indexOf("{") + 1, body.indexOf("}"));
  const out = {};
  for (const m of block.matchAll(/(\w+):\s*'([^']*)'/g)) out[m[1]] = m[2];
  return out;
}

test("표가 ★PC 와 한 글자도 같다★ — 새 어휘 0단어", () => {
  const pc = pcExitLabels();
  assert.ok(Object.keys(pc).length >= 10, "PC 표를 못 읽었다");
  for (const [k, v] of Object.entries(pc)) {
    assert.equal(STRATEGY_EXIT_REASON_LABELS[k], v, `${k} 의 글자가 PC 와 다르다`);
  }
  // 웹이 ★제멋대로 더 적지도★ 않는다 — 두 표의 열이 같다.
  assert.deepEqual(
    Object.keys(STRATEGY_EXIT_REASON_LABELS).sort(),
    Object.keys(pc).sort(),
  );
});

test("엔진이 실제로 쓰는 사유들이 표에 ★전부★ 있다", () => {
  for (const r of [
    "take_profit", "stop_loss", "trailing_stop", "hold_line_stop",
    "circuit_breaker", "auto_hold_done", "auto_hold_floor", "auto_hold_final",
    "close_time", "expired",
  ]) {
    assert.ok(STRATEGY_EXIT_REASON_LABELS[r], `${r} 가 표에 없다`);
    // 한글로 바뀌었는가 — 영문 내부 이름을 고객에게 그대로 보이지 않는다.
    assert.notEqual(strategyExitReasonLabel(r), r, `${r} 가 영문 그대로다`);
  }
});

// ── ⑵⑶ 모르는 것 ─────────────────────────────────────────────────────────

test("표에 없는 사유는 ★원문 그대로★ 남긴다 — 빈칸으로 만들지 않는다", () => {
  assert.equal(strategyExitReasonLabel("some_new_reason"), "some_new_reason");
  assert.equal(strategyExitReasonText("exited", "some_new_reason"), "some_new_reason");
});

test("칸이 비었거나 글자가 아니면 ★0글자★ 다 — 사유를 지어내지 않는다", () => {
  for (const v of ["", "   ", null, undefined, 0, 1, true, {}, []]) {
    assert.equal(strategyExitReasonText("exited", v), "", `${JSON.stringify(v)} 에서 말했다`);
  }
  assert.equal(strategyExitReasonLabel(null), "");
  assert.equal(strategyExitReasonLabel(undefined), "");
});

// ── ⑷ 같은 말을 두 번 하지 않는다 ─────────────────────────────────────────

test("`expired` 상태 + 사유 `expired` 는 ★0글자★ 다 — 상황 글자가 이미 「만료」 다", () => {
  assert.equal(strategyExitReasonText("expired", "expired"), "");
  // 그러나 ⟪다른 상태⟫ 에서 온 `expired` 는 적는다(청산된 줄이 그렇다).
  // ★그 사유는 ⟪계정⟫ 사정이다★ `license_service.py:273` 하나가 적고, 전략의
  //   `expires_at` 갈래는 `exit_reason` 을 0글자 적는다 — 2026-10-15 에 말을 바로잡았다.
  assert.equal(strategyExitReasonText("exited", "expired"), "라이선스 만료·계정 정지");
});

// ── ⑸ 끝난 줄에만 실리는 것이 아니다 ─────────────────────────────────────

test("`exiting`·`paused` 줄도 제 사유를 적는다", () => {
  // 분할매도 첫 조각에서 엔진이 사유를 적고 status 는 `exiting` 으로 둔다.
  assert.equal(strategyExitReasonText("exiting", "stop_loss"), "손절가 도달(SL)");
  // ★가장 나쁜 한 줄★ — 서킷브레이커가 세운 정지가 고객이 눌러 둔 「일시정지」 와
  //   똑같이 보였다.
  assert.equal(strategyExitReasonText("paused", "circuit_breaker"), "서킷브레이커 정지(주문 연속 실패)");
});

test("엔진 소스가 그 둘을 그렇게 적는다 — 근거(백엔드 소스)", () => {
  const eng = readRepo("alpha-backend", "app", "engine", "scheduled_strategy_engine.py");
  // 서킷브레이커 정지는 `exit_reason='circuit_breaker'` + `status='paused'` 다.
  assert.ok(eng.includes('s.exit_reason = "circuit_breaker"'));
  // 그 두 줄은 ★붙어 있다★ — `status = "paused"` 바로 다음 줄이 사유를 적는다.
  // 그 두 줄은 ★붙어 있다★ — `status = "paused"` 다음에 사유를 적는다.
  const iPaused = eng.indexOf(STATUS_PAUSED_LINE);
  const iReason = eng.indexOf(CB_REASON_LINE);
  assert.ok(iPaused > 0 && iReason > iPaused && iReason - iPaused < 40,
    "서킷분레이커가 status/사유를 그렇게 적지 않는다");
  // 분할매도 첫 조각이 사유를 적고 남은 조각이 있으면 `exiting` 이다.
  assert.ok(eng.includes("s.exit_reason = reason"));
  assert.ok(eng.includes('s.status = "exiting"'));
});

// ── ⑹ 살아 있는 줄에 후진 사유가 남지 않는다 ─────────────────────────────

test("재개·재무장이 그 칸을 ★비운다★ — 그래서 칸이 차 있으면 지금 사실이다", () => {
  const eng = readRepo("alpha-backend", "app", "engine", "scheduled_strategy_engine.py");
  assert.ok(eng.includes("s.exit_reason = None"), "재개가 그 칸을 안 비운다");
  assert.ok(eng.includes('s.exit_reason = ""'), "재무장이 그 칸을 안 비운다");
});

test("서버가 ★조회마다★ 그 칸을 싣는다 — 새 조회 0회", () => {
  const route = readRepo("alpha-backend", "app", "api", "routes", "scheduled_strategy.py");
  assert.ok(route.includes('"exit_reason": s.exit_reason or ""'));
});

// ── ⑺ 배선 ───────────────────────────────────────────────────────────────

test("줄에 실린다 — `scheduledStrategyRows` 가 그 칸을 읽는다", () => {
  const rows = scheduledStrategyRows([
    { id: 1, symbol_name: "삼성전자", status: "exited", exit_reason: "take_profit" },
    { id: 2, symbol_name: "카카오", status: "paused", exit_reason: "circuit_breaker" },
    { id: 3, symbol_name: "네이버", status: "pending_entry" },
    { id: 4, symbol_name: "LG", status: "expired", exit_reason: "expired" },
  ]);
  assert.equal(rows.length, 4);
  assert.equal(rows[0].exitReasonLabel, "목표가 도달(TP)");
  assert.equal(rows[1].exitReasonLabel, "서킷브레이커 정지(주문 연속 실패)");
  assert.equal(rows[2].exitReasonLabel, "");
  assert.equal(rows[3].exitReasonLabel, "");
  // 종전 칸들은 ★한 글자도★ 안 바뀐다.
  assert.equal(rows[0].statusLabel, "청산 완료");
  assert.equal(rows[1].statusLabel, "일시정지");
  assert.equal(rows[3].statusLabel, "만료");
});

test("화면이 그 칸을 읽는다 — 글자를 화면에서 짓지 않는다", () => {
  assert.ok(SCREEN.includes("s.exitReasonLabel"), "화면이 그 칸을 0번 읽는다");
  // 화면에 사유 표가 사본으로 들어가 있지 않다(글자는 한 벌이 낸다).
  for (const v of Object.values(STRATEGY_EXIT_REASON_LABELS)) {
    assert.equal(SCREEN.includes(v), false, `화면이 「${v}」 를 직접 적는다`);
  }
});

// ── ⑻ 컴플라이언스 ───────────────────────────────────────────────────────

test("이 자리 글자에 금지표현이 0건이다", () => {
  const BANNED = ["자동매매", "수익보장", "원금보장", "투자자문", "일임"];
  for (const v of Object.values(STRATEGY_EXIT_REASON_LABELS)) {
    for (const b of BANNED) {
      assert.equal(v.includes(b), false, `「${v}」 에 「${b}」 가 있다`);
    }
  }
});
