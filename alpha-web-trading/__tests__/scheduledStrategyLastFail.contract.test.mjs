/**
 * scheduledStrategyLastFail.contract.test.mjs — 「전략」 탭의 ⟪자동 정지된 줄⟫ 이
 * ★왜 멈췄는지와 언제 거절됐는지★ 를 스스로 말한다는 계약(§178).
 *
 * 실행: node --test "__tests__/scheduledStrategyLastFail.contract.test.mjs"
 *
 * ★무엇을 지키는가★
 *  ⑴ 근거 — 서버가 조회마다 `last_fail_reason`·`last_fail_at` 을 싣는다(새 조회 0회).
 *  ⑵ 근거 — `paused` + `circuit_breaker` 를 적는 자리가 엔진에 ★한 곳뿐★ 이다.
 *  ⑶ 판정을 새로 짓지 않았다 — PC `isCircuit`(`isPaused && exit_reason === 'circuit_breaker'`).
 *  ⑷ 낱말을 새로 짓지 않았다 — PC 두 화면의 「📌 마지막 실패 사유: 」·「 거절」·
 *     「연속 실패로 자동 정지되었습니다. 원인 확인 후 재개하세요.」 를 소스로 견준다.
 *  ⑸ 시각 꼴을 새로 짓지 않았다 — PC `scheduledFailAtLabel` 과 같은 `MM/DD HH:MM KST`.
 *  ⑹ ★꼬리표 없는 시각을 고객 벽시계로 단정하지 않는다★ — UTC 로 읽는다.
 *  ⑺ ★모르면 말하지 않는다★ — 서킷 줄이 아니면 `null` · 사유 0글자 · 시각 0글자.
 *  ⑻ 배선 — 줄에 실리고 화면이 세 칸을 읽는다.
 *  ⑼ 컴플라이언스 — 이 자리 글자에 금지표현이 0건이다.
 */
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

import {
  STRATEGY_LAST_FAIL_PREFIX,
  STRATEGY_LAST_FAIL_AT_SUFFIX,
  STRATEGY_CIRCUIT_HINT,
  strategyIsCircuitPaused,
  strategyCircuitView,
  scheduledStrategyRows,
} from "../src/lib/scheduledStrategyList.ts";
import { parseServerInstant, kstShortStamp } from "../src/lib/kstStamp.ts";

const HERE = dirname(fileURLToPath(import.meta.url));
const read = (...p) => readFileSync(join(HERE, "..", ...p), "utf8");
const readRepo = (...p) => readFileSync(join(HERE, "..", "..", ...p), "utf8");

const SCREEN = read("src", "components", "OrderPanel.tsx");
const ENGINE = readRepo(
  "alpha-backend", "app", "engine", "scheduled_strategy_engine.py",
);
const ROUTE = readRepo(
  "alpha-backend", "app", "api", "routes", "scheduled_strategy.py",
);
const PC_RUNLIST = readRepo(
  "alpha-desktop", "src", "components", "trading", "StrategyRunList.tsx",
);
const PC_PANEL = readRepo(
  "alpha-desktop", "src", "components", "trading", "ScheduledStrategyPanel.tsx",
);
const PC_FAILAT = readRepo("alpha-desktop", "src", "lib", "scheduledFailAt.ts");

// ── ⑴ 근거 — 서버가 조회마다 두 칸을 싣는다 ────────────────────────────────

test("서버 목록 응답이 `last_fail_reason`·`last_fail_at` 을 싣는다 — 새 조회 0회", () => {
  assert.ok(
    ROUTE.includes('"last_fail_reason": getattr(s, "last_fail_reason", "") or ""'),
    "_to_dict 가 last_fail_reason 을 싣지 않는다 — 전제가 깨졌다",
  );
  assert.ok(
    ROUTE.includes('"last_fail_at": iso(getattr(s, "last_fail_at", None))'),
    "_to_dict 가 last_fail_at 을 싣지 않는다 — 전제가 깨졌다",
  );
});

// ── ⑵ 근거 — 그 조합을 적는 자리가 엔진에 한 곳뿐이다 ──────────────────────

test("`exit_reason = \"circuit_breaker\"` 를 적는 자리가 엔진에 ★1곳★ 이다", () => {
  const hits = ENGINE.split('s.exit_reason = "circuit_breaker"').length - 1;
  assert.equal(hits, 1, `서킷 사유를 적는 자리가 ${hits}곳이다 — 판정을 다시 재라`);
  // 그 바로 앞에서 `paused` 로 세운다 — 둘이 나란히 적히므로 PC 판정이 성립한다.
  const at = ENGINE.indexOf('s.exit_reason = "circuit_breaker"');
  const before = ENGINE.slice(Math.max(0, at - 300), at);
  assert.ok(before.includes('s.status = "paused"'), "paused 와 나란히 적히지 않는다");
});

test("서버는 ⟪1회 실패에도⟫ 사유와 시각을 함께 적는다 — 둘이 어긋나지 않는다", () => {
  assert.ok(ENGINE.includes("s.last_fail_reason = reason_short"));
  assert.ok(ENGINE.includes("s.last_fail_at = datetime.now(timezone.utc)"));
});

// ── ⑶ 판정 — PC `isCircuit` 그대로 ─────────────────────────────────────────

test("판정이 PC `isCircuit` 과 같은 꼴이다", () => {
  assert.ok(
    PC_RUNLIST.includes("isPaused && s.exit_reason === 'circuit_breaker'"),
    "PC 판정이 바뀌었다 — 웹도 같이 고쳐야 한다",
  );
});

test("`paused` + `circuit_breaker` 인 회만 참이다", () => {
  assert.equal(strategyIsCircuitPaused("paused", "circuit_breaker"), true);
  assert.equal(strategyIsCircuitPaused(" paused ", " circuit_breaker "), true);
  // 멈췄지만 고객이 스스로 누른 회 — 서킷이 아니다.
  assert.equal(strategyIsCircuitPaused("paused", ""), false);
  assert.equal(strategyIsCircuitPaused("paused", null), false);
  assert.equal(strategyIsCircuitPaused("paused", "stop_loss"), false);
  // 사유는 서킷인데 아직 돌고 있는 회(재무장 전) — 지나간 일을 지금 일처럼 적지 않는다.
  assert.equal(strategyIsCircuitPaused("entered", "circuit_breaker"), false);
  assert.equal(strategyIsCircuitPaused("exited", "circuit_breaker"), false);
  assert.equal(strategyIsCircuitPaused(null, "circuit_breaker"), false);
});

// ── ⑷ 낱말 — PC 소스에서 읽어 견준다(사본을 여기 적어 두지 않는다) ─────────

test("「📌 마지막 실패 사유: 」 가 PC 두 화면과 한 글자도 같다", () => {
  const word = STRATEGY_LAST_FAIL_PREFIX.trimEnd();
  assert.ok(PC_RUNLIST.includes(word), "PC 목록의 글자와 다르다");
  assert.ok(PC_PANEL.includes(word), "PC 예약매매 패널의 글자와 다르다");
  // 서버 알림 본문도 같은 말을 쓴다 — 알림과 화면이 어긋나지 않는다.
  assert.ok(ENGINE.includes("📌 마지막 실패 사유:"), "서버 알림 글자와 다르다");
});

test("「 거절」 꼬리와 「원인 확인 후 재개하세요.」 가 PC 와 한 글자도 같다", () => {
  assert.ok(
    PC_RUNLIST.includes(`${STRATEGY_LAST_FAIL_AT_SUFFIX})`),
    "PC 가 쓰는 거절 꼬리와 다르다",
  );
  assert.ok(PC_RUNLIST.includes(STRATEGY_CIRCUIT_HINT), "PC 가 쓰는 그 문장이 아니다");
});

test("서버가 ⟪자동 재개 없음⟫ 이라고 적는다 — 그 문장이 거짓이 아니다", () => {
  assert.ok(
    ENGINE.includes("자동 재개 없음, 원인 확인 후 수동 재개 필요"),
    "서버가 자동 재개를 열었다면 이 문장을 고쳐야 한다",
  );
});

// ── ⑸⑹ 시각 — PC 와 같은 꼴 · 꼬리표 없으면 UTC ───────────────────────────

test("시각 꼴이 PC `scheduledFailAtLabel` 과 같다 — `MM/DD HH:MM KST`", () => {
  assert.ok(
    PC_FAILAT.includes("${p.month}/${p.day} ${p.hour}:${p.minute} KST"),
    "PC 꼴이 바뀌었다 — 웹도 같이 고쳐야 한다",
  );
  // 2026-09-11 06:42 UTC = 15:42 KST.
  assert.equal(kstShortStamp("2026-09-11T06:42:00+00:00"), "09/11 15:42 KST");
});

test("★꼬리표가 없으면 UTC 로 읽는다★ — 고객 벽시계로 단정하지 않는다", () => {
  // 꼬리표 없는 글자와 `Z` 가 붙은 글자가 ★같은 순간★ 이어야 한다.
  assert.equal(
    parseServerInstant("2026-09-11T06:42:00").getTime(),
    parseServerInstant("2026-09-11T06:42:00Z").getTime(),
  );
  assert.equal(kstShortStamp("2026-09-11T06:42:00"), "09/11 15:42 KST");
  // 공백 구분(서버가 낼 수 있는 꼴)도 같은 답이다.
  assert.equal(kstShortStamp("2026-09-11 06:42:00"), "09/11 15:42 KST");
  // `+09:00` 이 붙어 오면 그 꼬리표를 따른다.
  assert.equal(kstShortStamp("2026-09-11T15:42:00+09:00"), "09/11 15:42 KST");
});

test("읽을 수 없는 시각은 ★빈 글자★ 다 — 지어내지 않는다", () => {
  for (const bad of [null, undefined, "", "   ", "어제", 17, {}, NaN]) {
    assert.equal(kstShortStamp(bad), "", `${String(bad)} 에 글자가 섰다`);
    assert.equal(parseServerInstant(bad), null);
  }
});

// ── ⑺ 모르면 말하지 않는다 ────────────────────────────────────────────────

test("서킷 줄이 아니면 `null` 이다 — ★0픽셀★", () => {
  assert.equal(strategyCircuitView(null), null);
  assert.equal(strategyCircuitView("paused"), null);
  assert.equal(
    strategyCircuitView({ status: "paused", last_fail_reason: "증거금 부족" }),
    null,
    "고객이 스스로 눌러 둔 일시정지에 서킷 문장을 적었다",
  );
  assert.equal(
    strategyCircuitView({ status: "entered", exit_reason: "circuit_breaker" }),
    null,
  );
});

test("서킷 줄은 ⟪사유·시각이 없어도⟫ ⟪자동 재개가 없다⟫ 는 말한다", () => {
  const v = strategyCircuitView({ status: "paused", exit_reason: "circuit_breaker" });
  assert.equal(v.hint, STRATEGY_CIRCUIT_HINT);
  assert.equal(v.failText, "", "사유가 없는데 「사유 미상」 을 지어 적었다");
  assert.equal(v.failAtText, "");
});

test("사유가 있으면 ★브로커가 쓴 그대로★ 적는다 — 화면이 고쳐 쓰지 않는다", () => {
  const v = strategyCircuitView({
    status: "paused",
    exit_reason: "circuit_breaker",
    last_fail_reason: "  주문가능금액 부족 (40310000)  ",
    last_fail_at: "2026-09-11T06:42:00",
  });
  assert.equal(v.failText, "📌 마지막 실패 사유: 주문가능금액 부족 (40310000)");
  assert.equal(v.failAtText, "(09/11 15:42 KST 거절)");
});

test("시각만 모르면 ★괄호째 0픽셀★ 이고 사유는 그대로 선다", () => {
  const v = strategyCircuitView({
    status: "paused",
    exit_reason: "circuit_breaker",
    last_fail_reason: "사유 미상(브로커 응답 없음)",
    last_fail_at: null,
  });
  assert.equal(v.failText, "📌 마지막 실패 사유: 사유 미상(브로커 응답 없음)");
  assert.equal(v.failAtText, "", "모르는 시각에 괄호를 그렸다");
});

test("사유가 없으면 시각만 따로 적지 않는다 — 빈 사유 옆의 시각은 뜻이 없다", () => {
  const v = strategyCircuitView({
    status: "paused",
    exit_reason: "circuit_breaker",
    last_fail_reason: "   ",
    last_fail_at: "2026-09-11T06:42:00Z",
  });
  assert.equal(v.failText, "");
  assert.equal(v.failAtText, "");
});

// ── ⑻ 배선 — 줄에 실리고 화면이 읽는다 ────────────────────────────────────

test("줄에 `circuit` 이 실린다 — 서킷 줄만", () => {
  const rows = scheduledStrategyRows([
    {
      id: 1, symbol_name: "삼성전자", status: "paused",
      exit_reason: "circuit_breaker",
      last_fail_reason: "증거금 부족", last_fail_at: "2026-09-11T06:42:00",
    },
    { id: 2, symbol_name: "카카오", status: "paused" },
    { id: 3, symbol_name: "네이버", status: "pending_entry" },
  ]);
  assert.equal(rows.length, 3);
  assert.equal(rows[0].circuit.failText, "📌 마지막 실패 사유: 증거금 부족");
  assert.equal(rows[0].circuit.failAtText, "(09/11 15:42 KST 거절)");
  assert.equal(rows[1].circuit, null);
  assert.equal(rows[2].circuit, null);
});

test("종전 칸은 ★한 글자도 안 바뀐다★ — 이 조각은 더하기만 했다", () => {
  const [r] = scheduledStrategyRows([
    {
      id: 7, symbol_name: "삼성전자", status: "paused",
      exit_reason: "circuit_breaker", buy_halted: true,
    },
  ]);
  assert.equal(r.statusLabel, "일시정지");
  assert.equal(r.watching, false);
  assert.equal(r.exitReasonLabel, "서킷브레이커 정지(주문 연속 실패)");
  assert.equal(r.notices.length, 1);
  assert.equal(r.notices[0].kind, "buy_halted");
});

test("화면이 세 칸을 읽는다 — 한 칸이라도 빠지면 고객이 못 본다", () => {
  for (const token of ["s.circuit", "s.circuit.hint", "s.circuit.failText", "s.circuit.failAtText"]) {
    assert.ok(SCREEN.includes(token), `화면이 ${token} 를 안 읽는다`);
  }
});

test("화면이 제 손으로 시각을 찍지 않는다 — 꼴이 두 벌로 갈라지지 않게", () => {
  // ★`toLocaleString` 전부를 막지 않는다★ 이 화면은 ⟪금액⟫ 에 그것을 쓴다
  //   (`price.toLocaleString("ko-KR")`) — 시각만 한 벌로 묶는다.
  assert.ok(
    !SCREEN.includes("last_fail_at") && !SCREEN.includes("toLocaleTimeString"),
    "화면이 시각 날값을 제 손으로 찍는다 — `kstStamp` 한 벌을 쓰라",
  );
  assert.ok(
    !SCREEN.includes("Asia/Seoul"),
    "화면 안에 시간대 규칙 사본이 생겼다 — `kstStamp` 한 벌을 쓰라",
  );
});

test("이 한 벌에 `fetch`·주문 전송·전략 변경이 ★0건★ 이다", () => {
  const lib = read("src", "lib", "scheduledStrategyList.ts") + read("src", "lib", "kstStamp.ts");
  // ★`POST` 는 못 센다★ 머리말이 ⟪열지 않은 길⟫ 을 설명하며 그 낱말을 쓴다
  //   (`POST …/{id}/pause`) — 글자가 아니라 ⟪보내는 자리⟫ 가 0건인지를 센다.
  for (const bad of ["fetch(", "XMLHttpRequest", "method:", "localStorage"]) {
    assert.ok(!lib.includes(bad), `순수 한 벌에 ${bad} 가 들어왔다`);
  }
});

// ── ⑼ 컴플라이언스 ────────────────────────────────────────────────────────

test("이 자리 글자에 금지표현이 0건이다", () => {
  const words = [STRATEGY_LAST_FAIL_PREFIX, STRATEGY_LAST_FAIL_AT_SUFFIX, STRATEGY_CIRCUIT_HINT].join(" ");
  for (const bad of ["자동매매", "수익보장", "원금보장", "투자자문", "일임"]) {
    assert.ok(!words.includes(bad), `금지표현 「${bad}」 가 들어 있다`);
  }
});
