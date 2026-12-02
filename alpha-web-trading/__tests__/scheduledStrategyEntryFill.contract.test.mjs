/**
 * scheduledStrategyEntryFill.contract.test.mjs — 「전략」 탭의 줄이 ⟪진입이 아직
 * 체결로 확인되지 않았다⟫ 를 스스로 말한다는 계약(§178).
 *
 * 실행: node --test "__tests__/scheduledStrategyEntryFill.contract.test.mjs"
 *
 * ★무엇을 지키는가★
 *  ⑴ 낱말을 ★새로 짓지 않았다★ — PC `entryFillPending.ts` 소스를 읽어 두 꼬리말을 견준다.
 *  ⑵ 출처 셋도 ★PC 소스에서 읽어★ 견준다(새 판정 0개).
 *  ⑶ 근거 — 서버가 조회마다 `entry_fill_confirmed`·`entry_fill_source` 를 싣는다.
 *  ⑷ ★모르면 말하지 않는다★ — `true`·없음(구버전 서버)은 0글자.
 *  ⑸ ★진입을 말하는 줄에만 적는다★ — `exiting`·`pending_entry`·끝난 셋은 0글자.
 *  ⑹ ★멈춘 줄은 재개 자리로 가른다★ — 새 판정 0개(기존 `strategyPausedResumeTarget`).
 *  ⑺ 배선 — 줄에 실리고 화면이 그 칸을 읽는다.
 *  ⑻ 컴플라이언스 — 이 자리 글자에 금지표현이 0건이다.
 */
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

import {
  STRATEGY_ENTRY_FILL_PENDING_HINT,
  STRATEGY_ENTRY_FILL_PRICE_ONLY_HINT,
  STRATEGY_ENTRY_FILL_QTY_CONFIRMED_SOURCES,
  STRATEGY_ENTRY_FILL_STATUSES,
  strategyEntryFillHint,
  scheduledStrategyRows,
} from "../src/lib/scheduledStrategyList.ts";

const HERE = dirname(fileURLToPath(import.meta.url));
const read = (...p) => readFileSync(join(HERE, "..", ...p), "utf8");
const readRepo = (...p) => readFileSync(join(HERE, "..", "..", ...p), "utf8");
const SCREEN = read("src", "components", "OrderPanel.tsx");
const PC = readRepo("alpha-desktop", "src", "lib", "entryFillPending.ts");
const ROUTE = readRepo(
  "alpha-backend", "app", "api", "routes", "scheduled_strategy.py",
);

const row = (over = {}) => ({
  id: 1,
  symbol_name: "삼성전자",
  symbol: "005930",
  status: "entered",
  entry_fill_confirmed: false,
  ...over,
});

// ── ⑴ 낱말을 새로 짓지 않았다 — PC 소스를 읽어 견준다 ──────────────────────

test("두 꼬리말이 ★PC 와 한 글자도 같다★ — 새 어휘 0단어", () => {
  const pcPending = /ENTRY_FILL_PENDING_HINT\s*=\s*'([^']*)'/.exec(PC);
  const pcPriceOnly = /ENTRY_FILL_PRICE_ONLY_HINT\s*=\s*'([^']*)'/.exec(PC);
  assert.ok(pcPending, "PC 의 「접수만」 꼬리말을 못 읽었다");
  assert.ok(pcPriceOnly, "PC 의 「가격만」 꼬리말을 못 읽었다");
  assert.equal(STRATEGY_ENTRY_FILL_PENDING_HINT, pcPending[1]);
  assert.equal(STRATEGY_ENTRY_FILL_PRICE_ONLY_HINT, pcPriceOnly[1]);
  // 두 글자는 ★서로 다르다★ — 모르는 것을 이름으로 부르는 자리다.
  assert.notEqual(
    STRATEGY_ENTRY_FILL_PENDING_HINT,
    STRATEGY_ENTRY_FILL_PRICE_ONLY_HINT,
  );
});

// ── ⑵ 출처 셋도 PC 소스에서 읽어 견준다 ────────────────────────────────────

test("출처 셋이 ★PC 와 같은 셋★ 이다 — 새 판정 0개", () => {
  const block = /ENTRY_FILL_QTY_CONFIRMED_SOURCES\s*=\s*\[([^\]]*)\]/.exec(PC);
  assert.ok(block, "PC 의 출처 셋을 못 읽었다");
  const pcSrc = [...block[1].matchAll(/'([^']+)'/g)].map((m) => m[1]);
  assert.equal(pcSrc.length, 3, "PC 출처가 셋이 아니다");
  assert.deepEqual(
    [...STRATEGY_ENTRY_FILL_QTY_CONFIRMED_SOURCES].sort(),
    [...pcSrc].sort(),
  );
});

// ── ⑶ 근거 — 서버가 조회마다 두 칸을 싣는다 ────────────────────────────────

test("서버는 ★진작부터★ 두 칸을 싣는다 — 새 조회 0회", () => {
  assert.ok(
    ROUTE.includes('"entry_fill_confirmed"'),
    "목록 라우트가 `entry_fill_confirmed` 를 안 싣는다",
  );
  assert.ok(
    ROUTE.includes('"entry_fill_source"'),
    "목록 라우트가 `entry_fill_source` 를 안 싣는다",
  );
});

// ── ⑷ 모르면 말하지 않는다 ─────────────────────────────────────────────────

test("확정된 회·모르는 회는 ★0글자★ 다", () => {
  assert.equal(strategyEntryFillHint(row({ entry_fill_confirmed: true })), "");
  // 구버전 서버 — 칸 자체가 없다.
  assert.equal(
    strategyEntryFillHint({ id: 1, symbol: "005930", status: "entered" }),
    "",
  );
  assert.equal(strategyEntryFillHint(row({ entry_fill_confirmed: 0 })), "");
  assert.equal(strategyEntryFillHint(row({ entry_fill_confirmed: null })), "");
  assert.equal(strategyEntryFillHint(null), "");
  assert.equal(strategyEntryFillHint("entered"), "");
});

// ── ⑸ 진입을 말하는 줄에만 적는다 ──────────────────────────────────────────

test("접수만 된 진입 두 줄에 ★「(체결 확인 중)」★ 이 선다", () => {
  for (const st of STRATEGY_ENTRY_FILL_STATUSES) {
    assert.equal(
      strategyEntryFillHint(row({ status: st, entry_fill_source: "assumed_ack" })),
      STRATEGY_ENTRY_FILL_PENDING_HINT,
      `${st} 에 꼬리말이 안 섰다`,
    );
  }
});

test("체결은 알고 ★가격만★ 모르는 셋은 다른 말이다", () => {
  for (const src of STRATEGY_ENTRY_FILL_QTY_CONFIRMED_SOURCES) {
    assert.equal(
      strategyEntryFillHint(row({ entry_fill_source: src })),
      STRATEGY_ENTRY_FILL_PRICE_ONLY_HINT,
      `${src} 가 「접수됨」 쪽으로 갈렸다`,
    );
  }
  // 출처를 모르는 회는 ⟪샀는지 자체를 모른다⟫ — 종전 쪽 글자다.
  assert.equal(
    strategyEntryFillHint(row({ entry_fill_source: "" })),
    STRATEGY_ENTRY_FILL_PENDING_HINT,
  );
});

test("★진입을 말하지 않는 줄에는 0글자★ — 청산·대기·끝난 셋", () => {
  // `exiting` 은 상황 글자가 ⟪파는 쪽⟫ 이라 적지 않는다(청산 쪽은 별개 칸이다).
  for (const st of ["pending_entry", "exiting", "exited", "expired", "cancelled"]) {
    assert.equal(strategyEntryFillHint(row({ status: st })), "", `${st} 에 섰다`);
  }
  assert.ok(
    !STRATEGY_ENTRY_FILL_STATUSES.includes("exiting"),
    "`exiting` 이 진입 집합에 들어 있다",
  );
});

// ── ⑹ 멈춘 줄은 재개 자리로 가른다 — 새 판정 0개 ───────────────────────────

test("멈춘 줄은 ★이미 산 회에만★ 적는다", () => {
  assert.equal(
    strategyEntryFillHint(row({ status: "paused", note: "[paused_from=entered]" })),
    STRATEGY_ENTRY_FILL_PENDING_HINT,
  );
  assert.equal(
    strategyEntryFillHint(
      row({ status: "paused", note: "[paused_from=pending_entry]" }),
    ),
    "",
  );
  // 마커가 없으면 보유 수량으로 보정한다(백엔드·PC 와 같은 규칙).
  assert.equal(
    strategyEntryFillHint(row({ status: "paused", entry_fill_qty: 10 })),
    STRATEGY_ENTRY_FILL_PENDING_HINT,
  );
  assert.equal(strategyEntryFillHint(row({ status: "paused", entry_fill_qty: 0 })), "");
});

// ── ⑺ 배선 — 줄에 실리고 화면이 읽는다 ─────────────────────────────────────

test("줄에 그 칸이 실린다", () => {
  const rows = scheduledStrategyRows([
    row({ entry_fill_source: "assumed_ack" }),
    row({ id: 2, status: "entered", entry_fill_confirmed: true }),
  ]);
  assert.equal(rows.length, 2);
  assert.equal(rows[0].entryFillHint, STRATEGY_ENTRY_FILL_PENDING_HINT);
  assert.equal(rows[1].entryFillHint, "");
});

test("★화면이 그 칸을 읽는다★ — 상태 글자 옆이다", () => {
  assert.ok(SCREEN.includes("s.entryFillHint"), "화면이 그 칸을 0번 읽는다");
  const atLabel = SCREEN.indexOf("{s.statusLabel}");
  const atHint = SCREEN.indexOf("s.entryFillHint");
  assert.ok(atLabel > 0 && atHint > atLabel, "꼬리말이 상태 글자 뒤가 아니다");
  // 화면이 ★제 글자를 짓지 않는다★ — 꼬리말 원문이 화면에 0건이다.
  assert.ok(
    !SCREEN.includes(`"${STRATEGY_ENTRY_FILL_PENDING_HINT}"`),
    "화면이 꼬리말을 손으로 적었다",
  );
});

// ── ⑻ 컴플라이언스 ─────────────────────────────────────────────────────────

test("금지표현이 ★0건★ 이다", () => {
  const banned = ["자동매매", "수익보장", "수익을 보장", "투자자문", "일임"];
  for (const t of [
    STRATEGY_ENTRY_FILL_PENDING_HINT,
    STRATEGY_ENTRY_FILL_PRICE_ONLY_HINT,
  ]) {
    for (const b of banned) assert.ok(!t.includes(b), `${b} 가 들어 있다`);
  }
});
