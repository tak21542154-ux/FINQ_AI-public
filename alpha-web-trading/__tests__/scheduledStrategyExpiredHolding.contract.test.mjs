/**
 * scheduledStrategyExpiredHolding.contract.test.mjs — 「전략」 탭의 줄이
 * ★⟪유효기간이 지났는데 아직 들고 있다 — 추가 매수는 더 나가지 않는다⟫★ 를
 * 스스로 말한다는 계약(§178).
 *
 * 실행: node --test "__tests__/scheduledStrategyExpiredHolding.contract.test.mjs"
 *
 * ★무엇을 지키는가★
 *  ⑴ 근거 — 엔진의 자동 만료 문은 `status == "pending_entry"` 인 회에만 열린다.
 *  ⑵ 근거 — 그 회에 `_expired_blocks_buy` 가 매수 ★세 자리★ 를 전부 막는다.
 *  ⑶ 근거 — 판정에 필요한 넷이 ⟪이 탭이 읽는 같은 응답⟫ 에 이미 실려 온다(새 조회 0회).
 *  ⑷ ★말하는 집합이 엔진이 막는 집합과 같다★ — PC 소스를 읽어 견준다.
 *  ⑸ ★재개 자리 판정이 백엔드·PC 와 같은 규칙이다★ — 마커 → 보유 보정.
 *  ⑹ ★문장이 PC·폰과 한 글자도 같다★ — PC 소스에서 뽑아 견준다.
 *  ⑺ ★지나지 않은 전략·끝난 전략·모르는 값에는 0글자★.
 *  ⑻ 배선 — 줄에 실리고 화면이 「만료 …」 바로 아래에 그린다.
 *  ⑼ ★더하기만 했다★ — 종전 칸이 한 글자도 안 바뀐다.
 *  ⑽ 실자금 — 이 한 벌에 `fetch`·주문·`pause`/`resume` 가 0건이다.
 *  ⑾ 컴플라이언스 — 이 자리 글자에 금지표현이 0건이다.
 */
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

import {
  STRATEGY_HOLDING_STATUSES,
  strategyPausedResumeTarget,
  strategyExpiredHoldingText,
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
const PC_HOLD = readRepo("alpha-desktop", "src", "lib", "scheduledExpiredHolding.ts");
const PC_PAUSED = readRepo("alpha-desktop", "src", "lib", "scheduledPausedExpiry.ts");
const PHONE = readRepo("alpha-mobile", "app", "(tabs)", "scheduled.tsx");

const NL = String.fromCharCode(10);

/** 주석을 뺀 ★실행되는 줄★ 만 — 머리말이 근거로 적은 글자를 결함으로 세지 않는다. */
const codeOnly = (src) =>
  src
    .split(NL)
    .filter((l) => !/^\s*(\/\/|\*|\/\*)/.test(l))
    .join(NL);

/** 06:30 UTC = 15:30 KST. `NOW` 는 그보다 ⟪뒤⟫ · `BEFORE` 는 ⟪앞⟫ 이다. */
const EXP = "2026-09-30T06:30:00+00:00";
const NOW = Date.parse("2026-10-01T00:00:00+00:00");
const BEFORE = Date.parse("2026-09-30T00:00:00+00:00");
const SENTENCE =
  "⏰ 유효기간이 지났습니다(만료 09/30 15:30 KST) — 추가 매수(진입·물타기·분할매수)는 " +
  "더 나가지 않습니다. 보유분의 손절·익절은 계속 관리합니다.";

const ROW = (over = {}) => ({
  id: 1,
  symbol_name: "삼성전자",
  status: "entered",
  expires_at: EXP,
  ...over,
});

// ── ⑴⑵⑶ 근거 — 엔진이 안 바꾸고 · 매수를 막고 · 응답에 이미 있다 ──────────

test("엔진의 자동 만료 문은 ⟪진입 전⟫ 에만 열린다 — 진입한 전략은 status 가 안 바뀐다", () => {
  assert.ok(
    /if expires_at and now >= expires_at and strategy\.status == "pending_entry":/
      .test(ENGINE),
    "자동 만료 문의 조건이 바뀌었다 — 이 줄을 적는 까닭이 깨졌다",
  );
  const active = /ACTIVE_STATUSES = \(([^)]+)\)/
    .exec(ENGINE)[1]
    .split(",")
    .map((s) => s.trim().replace(/^['"]|['"]$/g, ""))
    .filter(Boolean);
  for (const st of STRATEGY_HOLDING_STATUSES) {
    assert.ok(
      active.includes(st),
      `${st} 가 엔진의 ⟪살아 있는⟫ 집합에서 빠졌다 — 전제가 깨졌다`,
    );
  }
  assert.ok(active.includes("pending_entry"), "엔진 집합이 갈렸다");
});

test("그 회에 엔진은 매수 ★세 자리★ 를 전부 막는다", () => {
  assert.ok(
    /def _expired_blocks_buy\(/.test(ENGINE),
    "막는 함수가 사라졌다 — 이 줄이 거짓이 된다",
  );
  for (const call of [
    '_expired_blocks_buy(strategy, "진입")',
    '_expired_blocks_buy(strategy, f"{tier + 1}차 추가매수")',
    '_expired_blocks_buy(strategy, "분할매수")',
  ]) {
    assert.ok(ENGINE.includes(call), `막는 자리가 사라졌다 — ${call}`);
  }
  // 셋 다 ⟪매수⟫ 다 — 매도(청산)를 막는 자리가 0곳이어야
  // 「보유분의 손절·익절은 계속 관리합니다」 가 참이다.
  assert.equal(
    (ENGINE.match(/_expired_blocks_buy\(strategy,/g) || []).length,
    3,
    "막는 자리 수가 바뀌었다 — 문장을 다시 세어야 한다",
  );
});

test("판정에 필요한 넷이 ⟪같은 응답⟫ 에 이미 실려 온다 — 새 조회 0회 · 새 라우트 0개", () => {
  for (const field of [
    '"status": s.status',
    '"expires_at": iso(s.expires_at)',
    '"note": s.note or ""',
    '"entry_fill_qty": s.entry_fill_qty or 0',
  ]) {
    assert.ok(ROUTE.includes(field), `목록 응답에서 ${field} 가 빠졌다`);
  }
  assert.ok(/def list_scheduled\(/.test(ROUTE), "목록 라우트가 사라졌다");
  // 이 앱이 부르는 길은 그 목록 하나뿐이다(이 조각이 길을 늘리지 않았다).
  assert.equal(
    (codeOnly(LIB).match(/\/api\//g) || []).length,
    1,
    "이 한 벌이 부르는 길이 늘었다",
  );
});

// ── ⑷ 말하는 집합 = 엔진이 막는 집합 ────────────────────────────────────

test("보유 셋이 PC `HOLDING_STATUSES` 와 ★같은 셋★ 이다", () => {
  const pc = /const HOLDING_STATUSES = \[([^\]]+)\]/
    .exec(PC_HOLD)[1]
    .split(",")
    .map((s) => s.trim().replace(/^['"]|['"]$/g, ""))
    .filter(Boolean);
  assert.deepEqual(
    [...STRATEGY_HOLDING_STATUSES].sort(),
    [...pc].sort(),
    "PC 와 셋이 갈렸다 — 같은 전략이 기기마다 다른 줄을 받는다",
  );
  assert.equal(STRATEGY_HOLDING_STATUSES.length, 3);
  assert.ok(
    !STRATEGY_HOLDING_STATUSES.includes("pending_entry"),
    "진입 전에도 적는다 — 지나가는 한 틱을 경고로 적으면 거짓이다",
  );
});

test("보유 셋에는 적고 · `pending_entry`(멈추지 않은) 는 ★0글자★ 다", () => {
  for (const st of STRATEGY_HOLDING_STATUSES) {
    assert.equal(
      strategyExpiredHoldingText({ status: st, expires_at: EXP }, NOW),
      SENTENCE,
      `${st} 에 0글자다 — 엔진은 그 회에 매수를 막는다`,
    );
  }
  assert.equal(
    strategyExpiredHoldingText({ status: "pending_entry", expires_at: EXP }, NOW),
    "",
    "엔진이 다음 평가에 `expired` 로 바꾸는 줄에 경고를 적었다",
  );
  for (const st of ["exited", "expired", "cancelled", "", "deleted", null, 7]) {
    assert.equal(
      strategyExpiredHoldingText({ status: st, expires_at: EXP }, NOW),
      "",
      `${String(st)} 에 말을 지어냈다`,
    );
  }
});

// ── ⑸ 재개 자리 판정 — 백엔드·PC 와 같은 규칙 ────────────────────────────

test("재개 자리 판정이 백엔드 `scheduled_resume_target` 과 같은 규칙이다", () => {
  const be = ENGINE.slice(ENGINE.indexOf("def scheduled_resume_target("));
  const body = be.slice(0, be.indexOf(NL + NL + "def "));
  assert.ok(
    body.includes('re.search(r"\\[paused_from=(\\w+)\\]", note)'),
    "백엔드 마커 꼴이 바뀌었다",
  );
  assert.ok(
    body.includes(
      'return "entered" if (getattr(s, "entry_fill_qty", 0) or 0) > 0 else "pending_entry"',
    ),
    "백엔드의 ⟪보유 보정⟫ 이 바뀌었다",
  );
  // PC 한 벌도 같은 두 갈래다(새 판정 0개).
  assert.ok(
    PC_PAUSED.includes("const PAUSED_FROM = /\\[paused_from=(\\w+)\\]/"),
    "PC 마커 꼴이 갈렸다",
  );
  assert.ok(
    PC_PAUSED.includes(
      "return (row.entry_fill_qty || 0) > 0 ? 'entered' : 'pending_entry'",
    ),
    "PC 의 보유 보정이 갈렸다",
  );
  // 이 앱 한 벌 — 마커가 이기고, 없으면 보유 수량으로 본다.
  assert.equal(strategyPausedResumeTarget("[paused_from=entered]", 0), "entered");
  assert.equal(
    strategyPausedResumeTarget("[paused_from=pending_entry]", 99),
    "pending_entry",
  );
  assert.equal(strategyPausedResumeTarget("", 3), "entered");
  assert.equal(strategyPausedResumeTarget("", 0), "pending_entry");
  // 모르는 꼴은 ⟪보유 보정⟫ 으로 떨어진다(지어내지 않는다).
  assert.equal(strategyPausedResumeTarget("[paused_from=zzz]", 0), "pending_entry");
  assert.equal(strategyPausedResumeTarget(null, null), "pending_entry");
  assert.equal(strategyPausedResumeTarget(7, "3"), "pending_entry");
  assert.equal(strategyPausedResumeTarget(undefined, NaN), "pending_entry");
});

test("멈춘 줄은 ★재개 자리가 `entered` 인 회만★ 적는다", () => {
  assert.equal(
    strategyExpiredHoldingText(
      { status: "paused", expires_at: EXP, entry_fill_qty: 10 },
      NOW,
    ),
    SENTENCE,
    "보유분을 들고 멈춘 줄에 0글자다 — 그 회도 엔진이 매수를 막는다",
  );
  assert.equal(
    strategyExpiredHoldingText(
      { status: "paused", expires_at: EXP, note: "[paused_from=entered]" },
      NOW,
    ),
    SENTENCE,
    "마커를 안 읽었다",
  );
  assert.equal(
    strategyExpiredHoldingText(
      { status: "paused", expires_at: EXP, entry_fill_qty: 0 },
      NOW,
    ),
    "",
    "진입 전에 멈춘 줄에 ⟪보유분⟫ 을 말했다 — PC 는 그 회를 제 문장으로 말한다",
  );
});

// ── ⑹ 문장이 PC·폰과 한 글자도 같다 ─────────────────────────────────────

test("문장이 PC 한 벌이 내는 그 글자다 — 새 어휘 0단어", () => {
  // PC 소스에서 토막을 뽑아 견준다(갈라지면 여기서 빨강이 된다).
  for (const piece of [
    "⏰ 유효기간이 지났습니다(만료 ",
    ") — 추가 매수(진입·물타기·분할매수)는 ",
    "더 나가지 않습니다. 보유분의 손절·익절은 계속 관리합니다.",
  ]) {
    assert.ok(PC_HOLD.includes(piece), `PC 문장이 바뀌었다 — ${piece}`);
    assert.ok(SENTENCE.includes(piece.trim()), `이 앱 문장이 갈렸다 — ${piece}`);
  }
  assert.equal(strategyExpiredHoldingText(ROW(), NOW), SENTENCE);
  // 폰도 같은 한 벌을 그린다 — 네 기기가 한 문장이다.
  assert.ok(
    PHONE.includes("scheduledExpiredHoldingLine(s)"),
    "폰이 그 줄을 안 그린다 — 전제가 깨졌다",
  );
});

test("낱말이 엔진이 제 점검 사유에 적는 그 말이다", () => {
  const fn = ENGINE.slice(ENGINE.indexOf("def _expired_blocks_buy("));
  const body = fn.slice(0, fn.indexOf(NL + NL + "def "));
  assert.ok(
    body.includes("보유분의 손절·익절은 계속 관리합니다"),
    "엔진이 적는 말이 바뀌었다 — 화면 글자를 다시 맞춰야 한다",
  );
});

test("꼴을 이 자리에서 짓지 않는다 — `lib/kstStamp` 한 벌 몫이다", () => {
  assert.ok(
    codeOnly(LIB).includes("kstShortStamp(expiresAt)"),
    "시각 한 벌을 안 쓴다",
  );
  assert.ok(!codeOnly(LIB).includes("Intl.DateTimeFormat"), "제 손으로 꼴을 짓는다");
  // ★꼬리표가 없어도 UTC 로 읽는다★ 컬럼에 offset 이 없을 수 있다.
  assert.equal(
    strategyExpiredHoldingText(
      { status: "entered", expires_at: "2026-09-30 06:30:00" },
      NOW,
    ),
    SENTENCE,
  );
});

// ── ⑺ 지나지 않았거나 · 모르면 0글자 ────────────────────────────────────

test("아직 지나지 않은 전략에는 ★0픽셀★ 이다", () => {
  assert.equal(
    strategyExpiredHoldingText(ROW(), BEFORE),
    "",
    "앞날의 만료를 ⟪이미 지났다⟫ 고 적었다",
  );
  // 딱 그 순간은 ⟪지났다⟫ 다 — 엔진이 `now >= expires_at` 로 막는 그 경계다.
  assert.equal(strategyExpiredHoldingText(ROW(), Date.parse(EXP)), SENTENCE);
  assert.equal(strategyExpiredHoldingText(ROW(), Date.parse(EXP) - 1), "");
});

test("값이 없거나 날짜로 못 읽히면 ★0픽셀★ 이다 — 여기엔 ⟪원문 폴백⟫ 이 없다", () => {
  for (const v of [null, undefined, "", "   ", "나중에", 0, 123, {}, [], true]) {
    assert.equal(
      strategyExpiredHoldingText({ status: "entered", expires_at: v }, NOW),
      "",
      `${String(v)} 로 ⟪지났다⟫ 를 단정했다`,
    );
  }
  // 재는 때가 수가 아니어도 지어내지 않는다.
  assert.equal(strategyExpiredHoldingText(ROW(), NaN), "");
  assert.equal(strategyExpiredHoldingText(ROW(), new Date(NOW)), SENTENCE);
  // 줄이 통째로 아닌 것도 조용히 넘긴다.
  for (const v of [null, undefined, "x", 7, []]) {
    assert.equal(strategyExpiredHoldingText(v, NOW), "");
  }
});

// ── ⑻ 배선 ──────────────────────────────────────────────────────────────

test("줄에 `expiredHoldingText` 가 실린다", () => {
  const [row] = scheduledStrategyRows([ROW()]);
  // 만료가 2026-09-30 이라 ⟪지금⟫ 으로 재도 지났다(시각을 못박지 않는다).
  assert.equal(row.expiredHoldingText, SENTENCE);
  const [closed] = scheduledStrategyRows([ROW({ status: "exited" })]);
  assert.equal(closed.expiredHoldingText, "", "끝난 줄에 글자가 실렸다");
  const [old] = scheduledStrategyRows([ROW({ expires_at: null })]);
  assert.equal(old.expiredHoldingText, "", "값이 없는 줄에 글자가 실렸다");
  assert.ok(
    LIB.includes("expiredHoldingText: strategyExpiredHoldingText(o)"),
    "한 벌 배선이 없다",
  );
});

test("화면이 「만료 …」 바로 아래 · 고지 줄들보다 위에 그린다 — 없으면 0픽셀이다", () => {
  assert.ok(SCREEN.includes("{!!s.expiredHoldingText && ("), "화면이 그 칸을 안 읽는다");
  assert.ok(
    SCREEN.includes("{s.expiredHoldingText}"),
    "문장을 화면이 다시 적는다 — 한 벌을 쓰지 않는다",
  );
  const exp = SCREEN.indexOf("{STRATEGY_EXPIRES_LABEL} {s.expiresLabel}");
  const mine = SCREEN.indexOf("{!!s.expiredHoldingText && (");
  const notices = SCREEN.indexOf("{s.notices.map((n) => (");
  assert.ok(exp > 0 && mine > exp, "거짓을 적던 「만료 …」 줄보다 위에 섰다");
  assert.ok(notices > 0 && mine < notices, "고지 줄들보다 아래에 섰다");
  // ★전폭 한 줄이다★ 긴 문장이라 반폭 칸에 넣으면 토막난다(PC 도 전폭이다).
  const before = SCREEN.slice(Math.max(0, mine - 400), mine);
  assert.ok(!before.includes("justify-between"), "반폭 칸에 넣었다 — 폭을 재야 한다");
});

// ── ⑼ 더하기만 했다 ────────────────────────────────────────────────────

test("종전 칸이 한 글자도 안 바뀐다", () => {
  const [row] = scheduledStrategyRows([
    ROW({ status: "entered", last_check_note: "보유 중" }),
  ]);
  assert.equal(row.statusLabel, "진입 완료");
  assert.equal(row.watching, true);
  assert.deepEqual(row.notices, []);
  assert.equal(row.circuit, null);
  assert.equal(row.checkNote.text, "🔍 보유 중");
  assert.equal(row.exitReasonLabel, "");
  assert.equal(row.enginePulse, null);
  // 바로 위의 「만료 …」 한 줄은 그대로 선다 — 둘이 함께 서는 것이 이 조각의 뜻이다.
  assert.equal(row.expiresLabel, "09/30 15:30 KST");
});

test("같은 사실을 두 번 말하지 않는다 — 끝난 줄은 ⟪왜 끝났는지⟫ 하나다", () => {
  const [row] = scheduledStrategyRows([
    ROW({ status: "expired", exit_reason: "expired" }),
  ]);
  assert.equal(row.statusLabel, "만료");
  assert.equal(row.expiresLabel, "");
  assert.equal(row.expiredHoldingText, "");
});

// ── ⑽ 실자금 ───────────────────────────────────────────────────────────

test("이 한 벌에 `fetch`·주문·`pause`/`resume` 가 0건이다", () => {
  for (const banned of [
    "fetch(",
    "/pause",
    "/resume",
    "method:",
    "_LIVE_ORDER_ENABLED",
  ]) {
    assert.ok(!codeOnly(LIB).includes(banned), `한 벌에 ${banned} 가 들어왔다`);
  }
});

// ── ⑾ 컴플라이언스 ─────────────────────────────────────────────────────

test("이 자리 글자에 금지표현이 0건이다", () => {
  const words = [
    "자동매매",
    "수익보장",
    "원금보장",
    "보장",
    "추천",
    "투자자문",
    "일임",
    "안전",
    "공증",
  ];
  for (const w of words) {
    assert.ok(!SENTENCE.includes(w), `금지표현 「${w}」 가 들어 있다`);
  }
});
