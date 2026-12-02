/**
 * scheduledStrategyExpiredDetailNote.contract.test.mjs — 「전략」 탭의 줄이 라이선스
 * 만료·계정 정지로 끝났을 때 ★무엇을 해야 하는지★ 까지 말한다는 계약(§178).
 *
 * 실행: node --test "__tests__/scheduledStrategyExpiredDetailNote.contract.test.mjs"
 *
 * ★무엇을 지키는가★
 *  ⑴ 문장을 ★새로 짓지 않았다★ — PC `scheduledExpiredDetailNote.ts` 와 한 글자도 같다.
 *  ⑵ ★`exit_reason === 'expired'` 일 때만★ 적는다 — `status` 는 안 본다(그 값이
 *     설 때 `status` 는 이미 `cancelled` 로 바뀌어 있다).
 *  ⑶ 전화번호는 ★이 앱이 이미 쓰는 그 상수★ 다(새 번호 짓지 않는다).
 *  ⑷ 배선 — 줄에 실리고 화면이 그 칸을 읽는다.
 *  ⑸ 컴플라이언스 — 이 자리 글자에 금지표현이 0건이다.
 */
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

import {
  STRATEGY_EXPIRED_DETAIL_NOTE,
  strategyExpiredDetailNote,
  scheduledStrategyRows,
} from "../src/lib/scheduledStrategyList.ts";
import { SUPPORT_PHONE } from "../src/lib/loginRecoveryGuide.ts";

const HERE = dirname(fileURLToPath(import.meta.url));
const read = (...p) => readFileSync(join(HERE, "..", ...p), "utf8");
const readRepo = (...p) => readFileSync(join(HERE, "..", "..", ...p), "utf8");
const SCREEN = read("src", "components", "OrderPanel.tsx");

// ── ⑴ 문장을 새로 짓지 않았다 — PC 소스를 읽어 견준다 ──────────────────────

test("문장이 ★PC `scheduledExpiredDetailNote` 와 한 글자도 같다★", () => {
  const pc = readRepo("alpha-desktop", "src", "lib", "scheduledExpiredDetailNote.ts");
  const m = pc.match(/SCHEDULED_EXPIRED_DETAIL_NOTE =\s*\n\s*`([^`]+)` \+\s*\n\s*`([^`]+)`/);
  assert.ok(m, "PC 문장을 못 읽었다");
  const pcNote = (m[1] + m[2]).replace("${SUPPORT_PHONE}", SUPPORT_PHONE);
  assert.equal(STRATEGY_EXPIRED_DETAIL_NOTE, pcNote);
});

// ── ⑵ exit_reason === 'expired' 일 때만 적는다 ──────────────────────────────

test("`exit_reason === 'expired'` 일 때만 적는다", () => {
  assert.equal(strategyExpiredDetailNote("expired"), STRATEGY_EXPIRED_DETAIL_NOTE);
});

test("다른 사유·빈 값·모르는 값에는 ★아무 말도 안 한다★(§178)", () => {
  for (const v of ["take_profit", "circuit_breaker", "", "   ", null, undefined, 0, 1, true, {}, []]) {
    assert.equal(strategyExpiredDetailNote(v), "", `${JSON.stringify(v)} 에서 말했다`);
  }
});

// ── ⑶ 전화번호 ───────────────────────────────────────────────────────────

test("전화번호는 이 앱이 이미 쓰는 그 상수와 같다 — 두 곳이 다르면 안 된다", () => {
  assert.ok(STRATEGY_EXPIRED_DETAIL_NOTE.includes(SUPPORT_PHONE));
  assert.equal(SUPPORT_PHONE, "010-4694-5203");
});

test('"다시 등록" 과 "고객센터 문의" 를 둘 다 말한다', () => {
  assert.ok(STRATEGY_EXPIRED_DETAIL_NOTE.includes("새로 등록해 주셔야 합니다"));
  assert.ok(STRATEGY_EXPIRED_DETAIL_NOTE.includes("고객센터"));
});

// ── ⑷ 배선 ───────────────────────────────────────────────────────────────

test("줄에 실린다 — `scheduledStrategyRows` 가 그 칸을 읽는다", () => {
  const rows = scheduledStrategyRows([
    { id: 1, symbol_name: "삼성전자", status: "cancelled", exit_reason: "expired" },
    { id: 2, symbol_name: "카카오", status: "exited", exit_reason: "take_profit" },
    { id: 3, symbol_name: "네이버", status: "pending_entry" },
  ]);
  assert.equal(rows.length, 3);
  assert.equal(rows[0].expiredDetailNote, STRATEGY_EXPIRED_DETAIL_NOTE);
  assert.equal(rows[1].expiredDetailNote, "");
  assert.equal(rows[2].expiredDetailNote, "");
});

test("화면이 그 칸을 읽는다 — 글자를 화면에서 짓지 않는다", () => {
  assert.ok(SCREEN.includes("s.expiredDetailNote"), "화면이 그 칸을 0번 읽는다");
  assert.equal(SCREEN.includes(STRATEGY_EXPIRED_DETAIL_NOTE), false, "화면이 문장을 사본으로 직접 적는다");
});

// ── ⑸ 컴플라이언스 ───────────────────────────────────────────────────────

test("이 자리 글자에 금지표현이 0건이다", () => {
  const BANNED = ["자동매매", "수익보장", "원금보장", "투자자문", "일임"];
  for (const b of BANNED) {
    assert.equal(STRATEGY_EXPIRED_DETAIL_NOTE.includes(b), false, `문장에 「${b}」 가 있다`);
  }
});
