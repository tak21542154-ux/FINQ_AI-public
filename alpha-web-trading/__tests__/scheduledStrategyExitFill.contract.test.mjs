/**
 * scheduledStrategyExitFill.contract.test.mjs — 「전략」 탭의 줄이 ⟪청산이 아직
 * 체결로 확인되지 않았다⟫ 를 스스로 말한다는 계약(§178).
 *
 * 실행: node --test "__tests__/scheduledStrategyExitFill.contract.test.mjs"
 *
 * ★무엇을 지키는가★
 *  ⑴ 낱말을 ★새로 짓지 않았다★ — PC `scheduledExitPending.ts` 소스를 읽어 두
 *    꼬리말이 그 두 문장의 ⟪앞토막 그대로⟫ 인지 견준다.
 *  ⑵ 출처 둘도 ★PC 소스에서 읽어★ 견준다(새 판정 0개 · 진입 쪽 셋과 다른 둘이다).
 *  ⑶ 근거 — 서버가 조회마다 `exit_fill_confirmed`·`exit_fill_source` 를 싣는다.
 *  ⑷ ★모르면 말하지 않는다★ — `true`·없음(구버전 서버)은 0글자.
 *  ⑸ ★청산을 사실로 단정하는 줄에만 적는다★ — `exiting`·진입 셋·`expired` 는 0글자.
 *    그 자리가 ★PC 가 고른 자리와 같다★ 를 PC 화면 소스를 읽어 견준다.
 *  ⑹ 진입 꼬리말과 ★한 줄에서 겹치지 않는다★ — 두 집합이 서로 배타다.
 *  ⑺ 배선 — 줄에 실리고 화면이 그 칸을 읽는다.
 *  ⑻ 컴플라이언스 — 이 자리 글자에 금지표현이 0건이다.
 */
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

import {
  STRATEGY_EXIT_FILL_PENDING_HINT,
  STRATEGY_EXIT_FILL_PRICE_ONLY_HINT,
  STRATEGY_EXIT_FILL_QTY_CONFIRMED_SOURCES,
  STRATEGY_EXIT_FILL_STATUSES,
  strategyExitFillHint,
  strategyEntryFillHint,
  scheduledStrategyRows,
} from "../src/lib/scheduledStrategyList.ts";

const HERE = dirname(fileURLToPath(import.meta.url));
const read = (...p) => readFileSync(join(HERE, "..", ...p), "utf8");
const readRepo = (...p) => readFileSync(join(HERE, "..", "..", ...p), "utf8");
const SCREEN = read("src", "components", "OrderPanel.tsx");
const PC = readRepo("alpha-desktop", "src", "lib", "scheduledExitPending.ts");
const PHONE = readRepo("alpha-mobile", "src", "lib", "scheduledExitPending.ts");
const PC_SCREEN = readRepo(
  "alpha-desktop", "src", "components", "trading", "StrategyPanel.tsx",
);
const ROUTE = readRepo(
  "alpha-backend", "app", "api", "routes", "scheduled_strategy.py",
);

/** 괄호를 벗긴 알맹이 — PC 문장의 앞토막과 맞댈 글자다. */
const bare = (hint) => hint.replace(/^\(|\)$/g, "");

const row = (over = {}) => ({
  id: 1,
  symbol_name: "삼성전자",
  symbol: "005930",
  status: "exited",
  exit_fill_confirmed: false,
  ...over,
});

// ── ⑴ 낱말을 새로 짓지 않았다 — PC 소스를 읽어 견준다 ──────────────────────

test("두 꼬리말이 ★PC 두 문장의 앞토막 그대로★ 다 — 새 어휘 0단어", () => {
  const pcPending = /EXIT_PNL_UNCONFIRMED_NOTE\s*=\s*\n?\s*'([^']*)'/.exec(PC);
  const pcPriceOnly = /EXIT_PRICE_ONLY_UNCONFIRMED_NOTE\s*=\s*\n?\s*'([^']*)'/.exec(PC);
  assert.ok(pcPending, "PC 의 「접수만」 문장을 못 읽었다");
  assert.ok(pcPriceOnly, "PC 의 「가격만」 문장을 못 읽었다");
  // 앞토막은 ` — ` 앞이다(PC 두 문장이 같은 꼴로 적혀 있다).
  assert.equal(bare(STRATEGY_EXIT_FILL_PENDING_HINT), pcPending[1].split(" — ")[0]);
  assert.equal(
    bare(STRATEGY_EXIT_FILL_PRICE_ONLY_HINT),
    pcPriceOnly[1].split(" — ")[0],
  );
  // 두 글자는 ★서로 다르다★ — 모르는 것을 이름으로 부르는 자리다.
  assert.notEqual(STRATEGY_EXIT_FILL_PENDING_HINT, STRATEGY_EXIT_FILL_PRICE_ONLY_HINT);
  // ★폰 사본도 같은 글자다★ — 기기로 갈리지 않는다.
  for (const t of [
    STRATEGY_EXIT_FILL_PENDING_HINT,
    STRATEGY_EXIT_FILL_PRICE_ONLY_HINT,
  ]) {
    assert.ok(PHONE.includes(bare(t)), `폰에 「${bare(t)}」 가 0건이다`);
  }
});

test("★이 두 꼬리말은 ⟪앞토막⟫ 만이다★ — 뒷토막은 실현손익 줄의 몫이다", () => {
  // ★2026-10-17 에 ⟪전제가 바뀌었다⟫★ 종전에는 이 탭에 실현손익을 적는 자리가
  // 0곳이라, PC 한 문장의 뒷토막(「확정되면 이 실현손익이 바뀔 수 있습니다.」)이
  // ⟪없는 수⟫ 를 가리키는 말이었다 — 그래서 이 두 상수가 앞토막만 들었다.
  // 같은 날 `strategyRealizedPnlText` 가 그 수를 세우면서 뒷토막이 가리킬 자리가
  // 생겼고, ★그 한 벌이 뒷토막만★ 붙인다.
  // ⟹ 이 두 상수는 ★여전히 앞토막만★ 이어야 한다 — 같은 자리에서 두 줄이 같은
  //   말을 두 번 하지 않는다.
  assert.ok(!STRATEGY_EXIT_FILL_PENDING_HINT.includes("실현손익"));
  assert.ok(!STRATEGY_EXIT_FILL_PRICE_ONLY_HINT.includes("실현손익"));
  assert.ok(!STRATEGY_EXIT_FILL_PENDING_HINT.includes("확정되면"));
  assert.ok(!STRATEGY_EXIT_FILL_PRICE_ONLY_HINT.includes("확정되면"));

  // ★둘을 이으면 PC 한 문장이 된다★ 앞토막(이 상수) + 뒷토막(그 한 벌) = PC 원문.
  const LIB = read("src", "lib", "scheduledStrategyList.ts");
  const m = /STRATEGY_REALIZED_PNL_UNCONFIRMED_TAIL =\s*\n?\s*"([^"]+)"/.exec(LIB);
  assert.ok(m, "실현손익 줄의 뒷토막이 없다");
  for (const head of [
    STRATEGY_EXIT_FILL_PENDING_HINT,
    STRATEGY_EXIT_FILL_PRICE_ONLY_HINT,
  ]) {
    assert.ok(
      PC.includes(`${bare(head)} — `),
      `PC 문장이 「${bare(head)} — 」 로 이어지지 않는다`,
    );
  }
  assert.ok(PC.includes(m[1]), "PC 소스에 그 뒷토막이 0건이다");
});

// ── ⑵ 출처 둘도 PC 소스에서 읽어 견준다 ────────────────────────────────────

test("출처 둘이 ★PC 와 같은 둘★ 이다 — 새 판정 0개", () => {
  const block = /EXIT_FILL_QTY_CONFIRMED_SOURCES\s*=\s*\[([^\]]*)\]/.exec(PC);
  assert.ok(block, "PC 의 출처 둘을 못 읽었다");
  const pcSrc = [...block[1].matchAll(/'([^']+)'/g)].map((m) => m[1]);
  assert.equal(pcSrc.length, 2, "PC 출처가 둘이 아니다");
  assert.deepEqual(
    [...STRATEGY_EXIT_FILL_QTY_CONFIRMED_SOURCES].sort(),
    [...pcSrc].sort(),
  );
  // ★청산에는 `balance` 가 0회다★ — 진입 쪽 셋을 그대로 베끼지 않았다.
  assert.ok(!STRATEGY_EXIT_FILL_QTY_CONFIRMED_SOURCES.includes("balance"));
});

// ── ⑶ 근거 — 서버가 조회마다 두 칸을 싣는다 ────────────────────────────────

test("서버는 ★진작부터★ 두 칸을 싣는다 — 새 조회 0회", () => {
  assert.ok(
    ROUTE.includes('"exit_fill_confirmed"'),
    "목록 라우트가 `exit_fill_confirmed` 를 안 싣는다",
  );
  assert.ok(
    ROUTE.includes('"exit_fill_source"'),
    "목록 라우트가 `exit_fill_source` 를 안 싣는다",
  );
});

// ── ⑷ 모르면 말하지 않는다 ─────────────────────────────────────────────────

test("확정된 회·모르는 회는 ★0글자★ 다", () => {
  assert.equal(strategyExitFillHint(row({ exit_fill_confirmed: true })), "");
  // 구버전 서버 — 칸 자체가 없다.
  assert.equal(strategyExitFillHint({ id: 1, symbol: "005930", status: "exited" }), "");
  assert.equal(strategyExitFillHint(row({ exit_fill_confirmed: 0 })), "");
  assert.equal(strategyExitFillHint(row({ exit_fill_confirmed: null })), "");
  assert.equal(strategyExitFillHint(null), "");
  assert.equal(strategyExitFillHint("exited"), "");
});

// ── ⑸ 청산을 사실로 단정하는 줄에만 적는다 ─────────────────────────────────

test("접수만 된 청산에 ★「(청산 체결 확인 중)」★ 이 선다", () => {
  for (const st of STRATEGY_EXIT_FILL_STATUSES) {
    assert.equal(
      strategyExitFillHint(row({ status: st, exit_fill_source: "assumed_ack" })),
      STRATEGY_EXIT_FILL_PENDING_HINT,
      `${st} 에 꼬리말이 안 섰다`,
    );
  }
  // 출처를 모르는 회는 ⟪팔렸는지 자체를 모른다⟫ — 종전 쪽 글자다.
  assert.equal(
    strategyExitFillHint(row({ exit_fill_source: "" })),
    STRATEGY_EXIT_FILL_PENDING_HINT,
  );
});

test("매도는 알고 ★가격만★ 모르는 둘은 다른 말이다", () => {
  for (const src of STRATEGY_EXIT_FILL_QTY_CONFIRMED_SOURCES) {
    assert.equal(
      strategyExitFillHint(row({ exit_fill_source: src })),
      STRATEGY_EXIT_FILL_PRICE_ONLY_HINT,
      `${src} 가 「접수됨」 쪽으로 갈렸다`,
    );
  }
});

test("★청산을 단정하지 않는 줄에는 0글자★ — 진입 셋·분할매도·만료·취소·멈춤", () => {
  for (const st of [
    "pending_entry",
    "entered",
    "entering",
    "exiting",
    "expired",
    "cancelled",
    "paused",
  ]) {
    assert.equal(strategyExitFillHint(row({ status: st })), "", `${st} 에 섰다`);
  }
  assert.ok(
    !STRATEGY_EXIT_FILL_STATUSES.includes("exiting"),
    "`exiting` 이 청산 집합에 들어 있다 — 엔진이 그 줄에 두 칸을 안 적는다",
  );
});

test("★PC 가 고른 자리와 같다★ — PC 화면도 `exited` 에만 그 고지를 띄운다", () => {
  // ★부르는 자리★ 를 본다 — 첫 번째는 `import` 줄이다.
  const call = PC_SCREEN.split("\n").filter(
    (ln) => ln.includes("exitPnlUnconfirmedNote(") && !ln.includes("import"),
  );
  assert.ok(call.length > 0, "PC 화면이 그 한 벌을 0번 부른다");
  assert.ok(
    call.some((ln) => /status\s*===\s*'exited'/.test(ln)),
    "PC 의 가름이 `exited` 가 아니다",
  );
  assert.deepEqual([...STRATEGY_EXIT_FILL_STATUSES], ["exited"]);
});

// ── ⑹ 진입 꼬리말과 한 줄에서 겹치지 않는다 ────────────────────────────────

test("한 줄에 두 꼬리말이 ★같이 서지 않는다★", () => {
  const both = row({
    status: "exited",
    entry_fill_confirmed: false,
    exit_fill_confirmed: false,
    exit_fill_source: "assumed_ack",
  });
  assert.equal(strategyEntryFillHint(both), "");
  assert.equal(strategyExitFillHint(both), STRATEGY_EXIT_FILL_PENDING_HINT);
  const entering = row({ status: "entering", entry_fill_confirmed: false });
  assert.notEqual(strategyEntryFillHint(entering), "");
  assert.equal(strategyExitFillHint(entering), "");
});

// ── ⑺ 배선 — 줄에 실리고 화면이 읽는다 ─────────────────────────────────────

test("줄에 그 칸이 실린다", () => {
  const rows = scheduledStrategyRows([
    row({ exit_fill_source: "assumed_ack" }),
    row({ id: 2, exit_fill_source: "broker" }),
    row({ id: 3, exit_fill_confirmed: true }),
  ]);
  assert.equal(rows.length, 3);
  assert.equal(rows[0].exitFillHint, STRATEGY_EXIT_FILL_PENDING_HINT);
  assert.equal(rows[1].exitFillHint, STRATEGY_EXIT_FILL_PRICE_ONLY_HINT);
  assert.equal(rows[2].exitFillHint, "");
});

test("★화면이 그 칸을 읽는다★ — 상태 글자 옆이다", () => {
  assert.ok(SCREEN.includes("s.exitFillHint"), "화면이 그 칸을 0번 읽는다");
  const atLabel = SCREEN.indexOf("{s.statusLabel}");
  const atHint = SCREEN.indexOf("s.exitFillHint");
  const atReason = SCREEN.indexOf("s.exitReasonLabel");
  assert.ok(atLabel > 0 && atHint > atLabel, "꼬리말이 상태 글자 뒤가 아니다");
  assert.ok(atReason > atHint, "꼬리말이 청산 사유 뒤에 붙었다");
  // 화면이 ★제 글자를 짓지 않는다★ — 꼬리말 원문이 화면에 0건이다.
  assert.ok(
    !SCREEN.includes(`"${STRATEGY_EXIT_FILL_PENDING_HINT}"`),
    "화면이 꼬리말을 손으로 적었다",
  );
});

// ── ⑻ 컴플라이언스 ─────────────────────────────────────────────────────────

test("금지표현이 ★0건★ 이다", () => {
  const banned = ["자동매매", "수익보장", "수익을 보장", "투자자문", "일임"];
  for (const t of [
    STRATEGY_EXIT_FILL_PENDING_HINT,
    STRATEGY_EXIT_FILL_PRICE_ONLY_HINT,
  ]) {
    for (const b of banned) assert.ok(!t.includes(b), `${b} 가 들어 있다`);
  }
});
