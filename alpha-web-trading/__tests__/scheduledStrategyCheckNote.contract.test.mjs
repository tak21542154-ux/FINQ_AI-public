/**
 * scheduledStrategyCheckNote.contract.test.mjs — 「전략」 탭의 줄이
 * ★⟪왜 아직 안 샀는지⟫★ 를 스스로 말한다는 계약(§178).
 *
 * 실행: node --test "__tests__/scheduledStrategyCheckNote.contract.test.mjs"
 *
 * ★무엇을 지키는가★
 *  ⑴ 근거 — 서버가 조회마다 `last_check_at`·`last_check_note` 를 싣는다(새 조회 0회).
 *  ⑵ 판정을 새로 짓지 않았다 — PC `checkNoteWhileWatching` 의 넷 + `paused`.
 *  ⑶ 낱말을 새로 짓지 않았다 — PC·폰의 「🔍 」·「부터 같은 상태」 를 소스로 견준다.
 *  ⑷ 시각 꼴을 새로 짓지 않았다 — PC `kstTimeLabel` 과 같은 `HH:MM KST`.
 *  ⑸ ★꼬리표 없는 시각을 고객 벽시계로 단정하지 않는다★ — UTC 로 읽는다.
 *  ⑹ ★모르면 말하지 않는다★ — 끝난 줄·빈 문장·못 읽는 시각.
 *  ⑺ 배선 — 줄에 실리고 화면이 두 칸을 읽는다.
 *  ⑻ ★더하기만 했다★ — 종전 칸(상태·고지·서킷)이 한 글자도 안 바뀐다.
 *  ⑼ 컴플라이언스 — 이 자리 글자에 금지표현이 0건이다.
 */
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

import {
  STRATEGY_CHECK_NOTE_MARK,
  STRATEGY_CHECK_AT_SUFFIX,
  STRATEGY_WATCHING_STATUSES,
  strategyCheckNoteView,
  scheduledStrategyRows,
} from "../src/lib/scheduledStrategyList.ts";
import { kstTimeStamp } from "../src/lib/kstStamp.ts";

const HERE = dirname(fileURLToPath(import.meta.url));
const read = (...p) => readFileSync(join(HERE, "..", ...p), "utf8");
const readRepo = (...p) => readFileSync(join(HERE, "..", "..", ...p), "utf8");

const SCREEN = read("src", "components", "OrderPanel.tsx");
const ROUTE = readRepo(
  "alpha-backend", "app", "api", "routes", "scheduled_strategy.py",
);
const PC_RUNLIST = readRepo(
  "alpha-desktop", "src", "components", "trading", "StrategyRunList.tsx",
);
const PC_SUMMARY = readRepo(
  "alpha-desktop", "src", "lib", "strategyRunPausedSummary.ts",
);
const PC_FAILAT = readRepo("alpha-desktop", "src", "lib", "scheduledFailAt.ts");
const PHONE = readRepo("alpha-mobile", "app", "(tabs)", "scheduled.tsx");

// ── ⑴ 근거 — 서버가 조회마다 두 칸을 싣는다 ────────────────────────────────

test("서버 목록 응답이 `last_check_at`·`last_check_note` 를 싣는다 — 새 조회 0회", () => {
  assert.ok(
    ROUTE.includes('"last_check_at": iso(getattr(s, "last_check_at", None))'),
    "_to_dict 가 last_check_at 을 싣지 않는다 — 전제가 깨졌다",
  );
  assert.ok(
    ROUTE.includes('"last_check_note": getattr(s, "last_check_note", "") or ""'),
    "_to_dict 가 last_check_note 를 싣지 않는다 — 전제가 깨졌다",
  );
});

test("화면이 서버 칸을 ⟪직접⟫ 읽지 않는다 — 사본이 생기면 두 화면이 또 갈린다", () => {
  // 주석이 근거로 칸 이름을 적는 것은 괜찮다 — ★읽는 것★ 이 0건이어야 한다.
  assert.equal(
    (SCREEN.match(/\.last_check_(note|at)\b/g) || []).length,
    0,
    "화면이 서버 칸을 직접 읽는다 — 판정은 한 벌(lib)에만 있어야 한다",
  );
  assert.equal(
    (SCREEN.match(/new Date\(/g) || []).length,
    0,
    "화면이 제 손으로 시각을 짓는다 — `kstStamp.ts` 한 벌을 써야 한다",
  );
});

// ── ⑵ 판정 — PC 의 그 넷 + `paused` ────────────────────────────────────────

test("PC `checkNoteWhileWatching` 의 넷이 웹 `STRATEGY_WATCHING_STATUSES` 와 같다", () => {
  const m = PC_SUMMARY.match(/export function checkNoteWhileWatching[\s\S]*?\n}/);
  assert.ok(m, "PC 한 벌을 못 찾았다 — 전제가 깨졌다");
  for (const st of ["pending_entry", "entered"]) {
    assert.ok(m[0].includes(st), `PC 판정에 ${st} 가 없다`);
  }
  assert.ok(m[0].includes("splitTrancheRunning"), "PC 판정이 분할 둘을 안 쓴다");
  assert.deepEqual(
    [...STRATEGY_WATCHING_STATUSES],
    ["pending_entry", "entered", "entering", "exiting"],
    "웹의 넷이 PC 와 갈렸다",
  );
});

test("PC 화면이 그 넷에 `isPaused` 를 ★또 한 갈래로★ 더한다 — 웹도 같다", () => {
  assert.ok(
    PC_RUNLIST.includes("(isPaused || checkNoteWhileWatching(s.status))"),
    "PC 조건이 바뀌었다 — 웹 합집합의 근거가 깨졌다",
  );
  const row = (status) => ({ status, last_check_note: "조건 충족 대기" });
  for (const st of [...STRATEGY_WATCHING_STATUSES, "paused"]) {
    assert.ok(strategyCheckNoteView(row(st)), `${st} 에서 줄이 서지 않는다`);
  }
});

test("끝난 줄에는 ★0픽셀★ 이다 — 굳은 옛 문장을 지금 일처럼 적지 않는다(§178)", () => {
  for (const st of ["exited", "expired", "cancelled", "", "wat"]) {
    assert.equal(
      strategyCheckNoteView({ status: st, last_check_note: "조건 충족 대기" }),
      null,
      `${st} 에 점검 줄이 섰다`,
    );
  }
});

// ── ⑶ 낱말 — PC·폰과 한 글자도 같다 ────────────────────────────────────────

test("표식과 꼬리말을 새로 짓지 않았다 — PC·폰 소스에 그대로 있다", () => {
  assert.equal(STRATEGY_CHECK_NOTE_MARK, "🔍");
  assert.equal(STRATEGY_CHECK_AT_SUFFIX, "부터 같은 상태");
  assert.ok(
    PC_RUNLIST.includes("🔍 {s.last_check_note}"),
    "PC 가 그 표식을 안 쓴다 — 낱말의 근거가 깨졌다",
  );
  assert.ok(PC_RUNLIST.includes("부터 같은 상태)"), "PC 가 그 꼬리말을 안 쓴다");
  assert.ok(
    PHONE.includes("부터 같은 상태)"),
    "폰이 그 꼬리말을 안 쓴다 — 세 기기가 갈린다",
  );
});

test("서버가 쓴 문장을 ★그대로★ 적는다 — 화면이 한 글자도 짓지 않는다", () => {
  const v = strategyCheckNoteView({
    status: "pending_entry",
    last_check_note: "휴장일 — 다음 거래일 09:00 부터 이어집니다",
  });
  assert.equal(v.text, "🔍 휴장일 — 다음 거래일 09:00 부터 이어집니다");
});

// ── ⑷⑸ 시각 — PC `kstTimeLabel` 과 같은 꼴 · 꼬리표가 없으면 UTC ───────────

test("`HH:MM KST` 한 꼴이다 — PC `kstTimeLabel` 이 내는 그 글자", () => {
  assert.ok(
    PC_FAILAT.includes("return `${p.hour}:${p.minute} KST`"),
    "PC 꼴이 바뀌었다 — 두 화면이 같은 시각을 다르게 적게 된다",
  );
  assert.equal(kstTimeStamp("2026-09-11T06:42:00+00:00"), "15:42 KST");
});

test("★꼬리표가 없으면 UTC 로 읽는다★ — 브라우저 지역 시간으로 단정하지 않는다", () => {
  assert.equal(kstTimeStamp("2026-09-11 06:42:00"), "15:42 KST");
  assert.equal(kstTimeStamp("2026-09-11T06:42:00Z"), "15:42 KST");
});

test("괄호 한 토막이 PC 가 적는 그 글자다", () => {
  const v = strategyCheckNoteView({
    status: "entered",
    last_check_note: "조건 충족 대기",
    last_check_at: "2026-09-11T06:42:00",
  });
  assert.equal(v.atText, "(15:42 KST부터 같은 상태)");
});

// ── ⑹ 모르면 말하지 않는다 ─────────────────────────────────────────────────

test("문장이 비면 `null` 이다 — 「점검 기록 없음」 을 지어 적지 않는다", () => {
  for (const note of ["", "   ", null, undefined, 7, {}]) {
    assert.equal(
      strategyCheckNoteView({ status: "pending_entry", last_check_note: note }),
      null,
      `${JSON.stringify(note)} 에 줄이 섰다`,
    );
  }
});

test("시각을 못 읽으면 ★괄호째 빈 글자★ 다 — `Invalid Date` 가 안 찍힌다", () => {
  for (const at of [undefined, null, "", "어제", 123]) {
    const v = strategyCheckNoteView({
      status: "pending_entry",
      last_check_note: "조건 충족 대기",
      last_check_at: at,
    });
    assert.equal(v.atText, "", `${JSON.stringify(at)} 에 괄호가 섰다`);
    assert.equal(v.text, "🔍 조건 충족 대기", "문장까지 사라졌다");
  }
});

test("줄이 아닌 것을 받으면 `null` 이다", () => {
  for (const raw of [null, undefined, 1, "x", []]) {
    assert.equal(strategyCheckNoteView(raw), null);
  }
});

// ── ⑺ 배선 ─────────────────────────────────────────────────────────────────

test("줄에 `checkNote` 가 실린다", () => {
  const rows = scheduledStrategyRows([
    {
      id: 1,
      symbol_name: "삼성전자",
      status: "pending_entry",
      last_check_note: "조건 충족 대기",
      last_check_at: "2026-09-11T06:42:00",
    },
    { id: 2, symbol_name: "카카오", status: "exited", last_check_note: "청산" },
  ]);
  assert.equal(rows[0].checkNote.text, "🔍 조건 충족 대기");
  assert.equal(rows[0].checkNote.atText, "(15:42 KST부터 같은 상태)");
  assert.equal(rows[1].checkNote, null);
});

test("화면이 그 두 칸을 읽고, 없으면 그리지 않는다", () => {
  assert.ok(SCREEN.includes("{s.checkNote && ("), "화면이 점검 줄을 안 그린다");
  assert.ok(SCREEN.includes("{s.checkNote.text}"), "문장을 안 읽는다");
  assert.ok(
    SCREEN.includes("{s.checkNote.atText && ("),
    "시각을 ⟪있을 때만⟫ 그리지 않는다",
  );
});

test("색을 새로 짓지 않았다 — 이 패널이 이미 쓰는 글자색이다", () => {
  const before = SCREEN.split("{s.checkNote && (")[0];
  assert.ok(
    before.includes("text-[#9999bb]"),
    "점검 줄의 글자색이 이 패널에 종전부터 있던 색이 아니다",
  );
});

// ── ⑻ 더하기만 했다 ────────────────────────────────────────────────────────

test("종전 칸이 한 글자도 안 바뀐다 — 상태·고지·서킷", () => {
  assert.ok(SCREEN.includes("{s.statusLabel}"), "상태 글자가 사라졌다");
  assert.ok(SCREEN.includes("{n.mark} {n.text}"), "고지 줄이 사라졌다");
  assert.ok(SCREEN.includes("{s.circuit.hint}"), "서킷 줄이 사라졌다");
  const rows = scheduledStrategyRows([
    { id: 3, symbol_name: "네이버", status: "pending_entry" },
  ]);
  assert.equal(rows[0].statusLabel, "진입 대기");
  assert.equal(rows[0].checkNote, null, "점검 문장이 없는 줄에 뭔가 섰다");
});

// ── ⑼ 컴플라이언스 ─────────────────────────────────────────────────────────

test("이 자리 글자에 금지표현이 0건이다", () => {
  const words = ["자동매매", "수익보장", "원금보장", "투자자문", "일임"];
  for (const t of [STRATEGY_CHECK_NOTE_MARK, STRATEGY_CHECK_AT_SUFFIX]) {
    for (const w of words) {
      assert.ok(!t.includes(w), `금지표현 「${w}」 가 「${t}」 에 있다`);
    }
  }
});
