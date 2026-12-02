/**
 * instanceStopResult.contract.test.mjs — 웹 트레이딩 ⟪계좌 목록⟫ 의 [정지] 가
 * ★서버가 HTTP 200 으로 내려보내는 「완전히 멈추지 않았다」 를 ⟪버리지 않는다⟫★
 * 는 계약(§178).
 *
 * 실행: node --test "__tests__/instanceStopResult.contract.test.mjs"
 *
 * 무엇을 세는가 ::
 *  ⑴ 판정 — `stopped`·`stop_failed`(두 갈래)·⟪모름⟫ 의 `stopped`·`ok`·`unknown`.
 *  ⑵ 서버가 준 칸 — `reason`·`open_orders_note` 를 그대로 옮기고, 없으면 지어내지 않는다.
 *  ⑶ 글자 — PC `alpha-desktop/src/lib/instanceStopResult.ts` 의 문장과 ★한 글자도 같다★.
 *  ⑷ 백엔드 대조 — 라우트가 실패를 ⟪HTTP 200 본문⟫ 으로 내고, 봇 갈래가 아직 있는가.
 *  ⑸ 배선 — 패널이 `stop` 본문을 읽어 한 벌에 넘기고, 그 글자를 줄 아래에 편다.
 *  ⑹ 지어내지 않음 — 재조회 실패 갈래가 ⟪멈췄다⟫ 를 멋대로 적지 않는다.
 *  ⑺ ★함께 멈춘 예약매매 전략의 ⟪재개는 수동이다⟫★ (2026-10-16 · 조각 `ᵈʳᵛ-ʷᵉᵈᵖˢʳˢᵘᵐ`)
 *     — 세는 규칙 · PC 문장 대조 · ⟪어디서 켜라⟫ 가 ★웹에 없는 자리를 짚지 않는가★ ·
 *     네 갈래 배선 · 0건이면 0글자.
 *  ⑻ ★코인 봇의 결말·거래소에 남은 포지션★ (2026-10-16 · 조각 `ᵈʳᵛ-ʷᵉᵈˢⁿᵖʳᵖᵒˢ`)
 *     — 다섯 갈래 · PC `instanceSniperHalt` 글자 대조 · ⟪어디서 끄라⟫ 가 ★웹에 없는
 *     화면을 짚지 않는가★ · 겹쳐 말하지 않는가 · 백엔드가 그 칸을 싣는가 ·
 *     봇 얘기가 없으면 ★0글자★.
 */

import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

import {
  APP_NAME,
  INSTANCE_STOP_OK_TEXT,
  INSTANCE_STOP_FAIL_LEAD_ENGINE,
  INSTANCE_STOP_FAIL_LEAD_SNIPER,
  INSTANCE_STOP_FAIL_TAIL,
  SCHEDULED_MAIN_TAB_LABEL,
  instanceStopVerdict,
  pausedStrategiesResumeNote,
  sniperHaltText,
  SNIPER_APP_POINTER,
  SNIPER_SCREEN_TAB_LABEL,
  SNIPER_STILL_RUNNING_LEAD,
} from "../src/lib/instanceStopResult.ts";

const HERE = dirname(fileURLToPath(import.meta.url));
const read = (...p) => readFileSync(join(HERE, "..", ...p), "utf8");
const PANEL = read("src", "components", "MultiInstancePanel.tsx");
const WEB_LIB = read("src", "lib", "instanceStopResult.ts");
const PC_LIB = read("..", "alpha-desktop", "src", "lib", "instanceStopResult.ts");
const PC_RESUME = read("..", "alpha-desktop", "src", "lib", "scheduledResumeGuide.ts");
const WEB_QUICK = read("src", "lib", "quickExecutionView.ts");
const WEB_SCHED_LIST = read("src", "lib", "scheduledStrategyList.ts");
const PC_SNIPER = read("..", "alpha-desktop", "src", "lib", "instanceSniperHalt.ts");
const ROUTE = read("..", "alpha-backend", "app", "api", "routes", "instances.py");
const MANAGER = read("..", "alpha-backend", "app", "services", "instance_manager.py");

/** 주석을 걷어낸다 — ⟪종전 결함을 적어 둔 글⟫ 과 ⟪그리는 코드⟫ 를 섞어 세지 않는다. */
function codeOnly(src) {
  return src
    .replace(/\/\*[\s\S]*?\*\//g, "")
    .replace(/\{\/\*[\s\S]*?\*\/\}/g, "")
    .split(/\r?\n/)
    .filter((l) => !/^\s*\/\//.test(l))
    .join("\n");
}

/** 여러 줄로 끊어 적은 문자열 이음매를 붙인다 — PC 소스와 ⟪한 글자⟫ 로 견주기 위해. */
function joinConcat(src) {
  return src.replace(/["'] \+\s*\r?\n\s*["']/g, "");
}
const PC_JOINED = joinConcat(PC_LIB);

// ── ⑴ 판정 ────────────────────────────────────────────────────────────────
test("`stopped` 는 ⟪멈췄다⟫ 고, 남은 주문이 없으면 쪽지가 0픽셀이다", () => {
  assert.deepEqual(instanceStopVerdict({ status: "stopped" }), {
    stopped: true,
    ok: true,
    unknown: false,
    text: "인스턴스를 중지했습니다.",
  });
});

test("★`stop_failed`(엔진 갈래)는 HTTP 200 이어도 ⟪안 멈췄다⟫ 다★", () => {
  const v = instanceStopVerdict({
    status: "stop_failed",
    reason: "매매 엔진 실행이 취소 신호를 받고도 5초 안에 끝나지 않았습니다",
  });
  assert.equal(v.stopped, false, "목록을 멈춘 것으로 바꾸면 안 된다");
  assert.equal(v.ok, false);
  assert.equal(v.unknown, false);
  assert.ok(v.text.startsWith(INSTANCE_STOP_FAIL_LEAD_ENGINE), v.text);
  assert.ok(v.text.includes("사유: 매매 엔진 실행이 취소 신호를 받고도"), v.text);
  assert.ok(v.text.endsWith(INSTANCE_STOP_FAIL_TAIL), v.text);
});

test("★`stop_failed`(봇 갈래)는 ⟪엔진⟫ 을 탓하지 않는다 — 봇이 아직 돈다고 적는다★", () => {
  const v = instanceStopVerdict({
    status: "stop_failed",
    reason: "코인 자동 봇이 멈추지 않았습니다",
    sniper: { still_running: true },
  });
  assert.equal(v.stopped, false);
  assert.ok(v.text.startsWith(INSTANCE_STOP_FAIL_LEAD_SNIPER), v.text);
  assert.ok(!v.text.includes("매매 엔진 실행이 끊기지 않아"), "엉뚱한 곳을 짚게 한다");
});

test("봇 칸이 ⟪모를 때⟫ 는 ⟪아직 돈다⟫ 고 하지 않는다(§178)", () => {
  const unknownSniper = [
    undefined,
    null,
    {},
    [],
    "running",
    { still_running: "true" },
    { still_running: false },
  ];
  for (const sniper of unknownSniper) {
    const v = instanceStopVerdict({ status: "stop_failed", sniper });
    assert.ok(
      v.text.startsWith(INSTANCE_STOP_FAIL_LEAD_ENGINE),
      `모르는 봇 칸을 ⟪아직 돈다⟫ 로 읽었다: ${JSON.stringify(sniper)}`,
    );
  }
});

test("모르는 응답·빈 응답을 ⟪성공으로 읽지 않는다⟫(§178)", () => {
  for (const res of [null, undefined, {}, { status: "" }, { status: 7 }]) {
    const v = instanceStopVerdict(res);
    assert.equal(v.stopped, false, JSON.stringify(res));
    assert.equal(v.ok, false);
    assert.equal(v.unknown, true);
    assert.equal(v.text, "중지 결과를 알 수 없습니다.");
  }
  const odd = instanceStopVerdict({ status: "account_locked" });
  assert.equal(odd.unknown, true);
  assert.equal(odd.text, "중지 결과를 알 수 없습니다(서버 응답: account_locked).");
});

// ── ⑵ 서버가 준 칸 ────────────────────────────────────────────────────────
test("★멈췄어도 증권사에 남은 미체결은 ⟪조용히 끝내지 않는다⟫★", () => {
  const v = instanceStopVerdict({
    status: "stopped",
    open_orders_note: "증권사에 미체결 주문 2건이 남아 있습니다.",
  });
  assert.equal(v.stopped, true, "멈춘 것은 멈춘 것이다");
  assert.equal(v.ok, false, "창을 닫으면 그 주문은 아무도 안 본다");
  assert.equal(v.text, "인스턴스를 중지했습니다. 증권사에 미체결 주문 2건이 남아 있습니다.");
});

test("사유·미체결 칸이 없거나 빈 값·숫자면 ⟪지어내지 않는다⟫", () => {
  for (const res of [
    { status: "stop_failed" },
    { status: "stop_failed", reason: "   ", open_orders_note: "  " },
    { status: "stop_failed", reason: 7, open_orders_note: 3 },
    { status: "stop_failed", reason: null, open_orders_note: null },
  ]) {
    const v = instanceStopVerdict(res);
    assert.ok(!v.text.includes("사유:"), JSON.stringify(res));
    assert.equal(
      v.text,
      INSTANCE_STOP_FAIL_LEAD_ENGINE + INSTANCE_STOP_FAIL_TAIL,
      JSON.stringify(res),
    );
  }
  assert.equal(instanceStopVerdict({ status: "stopped", open_orders_note: 5 }).ok, true);
});

// ── ⑶ PC 글자 대조 (사본이 아니라 ★못질★) ───────────────────────────────
test("★네 문장이 PC 소스와 한 글자도 같다★", () => {
  const sentences = [
    INSTANCE_STOP_OK_TEXT,
    INSTANCE_STOP_FAIL_LEAD_ENGINE,
    INSTANCE_STOP_FAIL_LEAD_SNIPER,
    INSTANCE_STOP_FAIL_TAIL,
    "중지 결과를 알 수 없습니다.",
    "중지 결과를 알 수 없습니다(서버 응답: ${status}).",
  ];
  for (const s of sentences) {
    assert.ok(PC_JOINED.includes(s), `PC 에 없는 글자를 웹이 새로 지었다: ${s}`);
  }
});

test("★봇 칸을 읽는 규칙이 PC `instanceSniperHalt` 와 같다★", () => {
  assert.ok(
    PC_SNIPER.includes("still_running === true"),
    "PC 가 그 칸을 다른 규칙으로 읽기 시작했다 — 웹도 같이 고쳐야 한다",
  );
  assert.ok(codeOnly(WEB_LIB).includes("still_running === true"));
});

test("★아직 말하지 않는 두 토막을 ⟪적어 두었다⟫(§178) — 다음 회차가 못 보면 영영 묻힌다★", () => {
  // PC 는 같은 자리에서 이 둘을 더 잇는다. 웹에 그 한 벌이 0파일이라 이 조각은 안 했고,
  // 그 사실이 머리주석에 남아 있어야 한다.
  assert.ok(PC_LIB.includes("pausedStrategiesResumeNote"));
  assert.ok(PC_LIB.includes("sniperText"));
  assert.ok(WEB_LIB.includes("pausedStrategiesResumeNote"), "⒜ 를 적어 두지 않았다");
  assert.ok(WEB_LIB.includes("instanceSniperHalt.sniperText"), "⒝ 를 적어 두지 않았다");
});

// ── ⑷ 백엔드 대조 ─────────────────────────────────────────────────────────
test("★정지 라우트가 아직 ⟪실패를 HTTP 200 본문⟫ 으로 낸다★ — 이 한 벌이 필요한 까닭", () => {
  const i = ROUTE.indexOf('@router.post("/{instance_id}/stop"');
  assert.ok(i > 0, "정지 라우트가 있어야 한다");
  const block = ROUTE.slice(i, i + 700);
  assert.match(block, /result = await instance_manager\.stop_instance\(/);
  assert.match(block, /return result/);
});

test("★두 갈래가 아직 ⟪stop_failed⟫ 로 나오고, 봇 갈래는 DB 를 'stopped' 로 커밋한다★", () => {
  assert.match(MANAGER, /"status": "stop_failed"[\s\S]{0,200}STOP_TIMEOUT_REASON/);
  assert.match(MANAGER, /SNIPER_STOP_FAILED_REASON/);
  // 봇 갈래는 `inst_db.status = "stopped"` 뒤에 있다 — 목록만 보면 멈춘 것처럼 보인다.
  const iStopped = MANAGER.indexOf('inst_db.status = "stopped"');
  const iSniperFail = MANAGER.indexOf("SNIPER_STOP_FAILED_REASON,");
  assert.ok(iStopped > 0 && iSniperFail > iStopped, "이 조각의 전제가 바뀌었다");
});

// ── ⑸ 배선 ────────────────────────────────────────────────────────────────
test("패널이 `stop` 본문을 읽어 한 벌에 넘기고, 그 글자를 줄 아래에 편다", () => {
  const code = codeOnly(PANEL);
  assert.match(PANEL, /import \{ instanceStopVerdict \} from "@\/lib\/instanceStopResult"/);
  assert.match(code, /await res\.json\(\)/, "본문을 읽어야 한다");
  assert.match(code, /instanceStopVerdict\(/);
  assert.match(code, /\{startNote\.text\}/, "글자가 화면에 서야 한다");
  assert.match(code, /startNote\.id === inst\.id/, "그 줄에 적어야 한다");
  // ★화면이 문장을 짓지 않는다★
  assert.ok(
    !code.includes("중지했습니다") && !code.includes("완전히 멈추지"),
    "패널이 제 문장을 지으면 두 벌이 되어 한쪽이 낡는다",
  );
});

// ── ⑹ 지어내지 않음 ──────────────────────────────────────────────────────
test("★재조회가 실패한 회에 ⟪멈췄다⟫ 를 지어내지 않는다★", () => {
  const code = codeOnly(PANEL);
  assert.match(code, /if \(stopStopped\)/, "한 벌의 판정으로만 멈춘 것으로 적어야 한다");
  // 종전: `setInstances(... status: "paused")` 가 ⟪조건 없이⟫ 서 있었다.
  const i = code.indexOf('status: "paused"');
  assert.ok(i > 0);
  assert.ok(
    code.slice(Math.max(0, i - 220), i).includes("if (stopStopped)"),
    "서버가 「완전히 멈추지 않았다」 고 답한 계좌까지 멈춘 것으로 세우던 갈래가 남아 있다",
  );
});

test("★[정지] 를 ⟪막지 않았다⟫ — 이 한 벌은 주문도 보내지 않는다★", () => {
  const code = codeOnly(WEB_LIB);
  for (const f of ["fetch(", "authFetch", "/order", "_LIVE_ORDER_ENABLED"]) {
    assert.ok(!code.includes(f), `순수함수에 ${f} 가 들어왔다`);
  }
});


// ── ⑺ 함께 멈춘 예약매매 전략 — ⟪재개는 수동이다⟫ ────────────────────────────
test("세는 규칙은 PC 와 같다 — 배열이면 길이, 아니면 0건(=0글자)", () => {
  // 0건·칸 없음·꼴이 틀린 값은 ★한 글자도 안 적는다★ — 옛 서버를 쓰는 고객은 종전과 같다.
  for (const bad of [undefined, null, 0, 3, "3", {}, { length: 3 }, ""]) {
    const v = instanceStopVerdict({ status: "stopped", paused_strategies: bad });
    assert.equal(v.text, INSTANCE_STOP_OK_TEXT, `꼴이 틀린 값(${JSON.stringify(bad)})에 지어냈다`);
    assert.equal(v.ok, true);
  }
  assert.equal(instanceStopVerdict({ status: "stopped", paused_strategies: [] }).text,
    INSTANCE_STOP_OK_TEXT);
});

test("`paused_strategies` 가 N건이면 ⟪재개는 수동이다⟫ 를 그 줄에 적고 쪽지를 세운다", () => {
  const v = instanceStopVerdict({ status: "stopped", paused_strategies: [7, 8, 9] });
  assert.equal(v.stopped, true);
  // ★0픽셀이면 말한 적이 없는 것과 같다★ — 깨끗이 멈춘 회라도 이 사실은 보여야 한다.
  assert.equal(v.ok, false, "전략이 함께 멈췄는데 쪽지가 0픽셀이었다");
  assert.equal(v.text, `${INSTANCE_STOP_OK_TEXT}${pausedStrategiesResumeNote(3)}`);
  assert.match(v.text, /예약매매 전략 3건도 함께 멈췄습니다/);
  assert.match(v.text, /자동으로 재개되지 않으니/);
});

test("못 멈춘 두 갈래도 같은 토막을 잇는다 — PC 와 ⟪같은 순서⟫(머리 → 전략 → 미체결 → 사유 → 꼬리)", () => {
  const v = instanceStopVerdict({
    status: "stop_failed",
    reason: "엔진이 아직 돌고 있습니다",
    paused_strategies: [1, 2],
    open_orders_note: "미체결 주문 2건이 남아 있습니다.",
  });
  assert.equal(v.text,
    INSTANCE_STOP_FAIL_LEAD_ENGINE +
    pausedStrategiesResumeNote(2) +
    " 미체결 주문 2건이 남아 있습니다." +
    " 사유: 엔진이 아직 돌고 있습니다" +
    INSTANCE_STOP_FAIL_TAIL);
  const bot = instanceStopVerdict({
    status: "stop_failed", sniper: { still_running: true }, paused_strategies: [1],
  });
  assert.ok(bot.text.startsWith(INSTANCE_STOP_FAIL_LEAD_SNIPER + pausedStrategiesResumeNote(1)));
});

test("문장의 앞 토막은 PC `scheduledResumeGuide` 와 ★한 글자도 같다★", () => {
  // PC 는 그 문장을 ⟪템플릿 리터럴 둘⟫ 로 끊어 적는다 — 이음매를 붙여 센다
  // (위 `joinConcat` 은 `'`·`"` 만 본다 — 백틱까지 보는 한 줄이 여기 필요하다).
  const pc = PC_RESUME.replace(/[`"'] \+\s*\r?\n\s*[`"']/g, "");
  const head = "예약매매 전략 ${count}건도 함께 멈췄습니다 — 다시 [시작] 을 눌러도 전략은 자동으로 재개되지 않으니";
  assert.ok(pc.includes(head), "PC 문장이 바뀌었다 — 웹 글자를 함께 맞춰야 한다");
  assert.ok(pausedStrategiesResumeNote(5).includes(
    "예약매매 전략 5건도 함께 멈췄습니다 — 다시 [시작] 을 눌러도 전략은 자동으로 재개되지 않으니"),
    "웹이 PC 앞 토막을 다시 지었다");
  // 탭 이름도 PC 상수 그대로다 — 한쪽만 바뀌면 같은 전략을 다른 이름으로 가리킨다.
  assert.ok(pc.includes(`SCHEDULED_MAIN_TAB_LABEL = '${SCHEDULED_MAIN_TAB_LABEL}'`),
    "PC 탭 이름과 갈렸다");
});

test("⟪어디서 켜라⟫ 가 ★웹에 없는 자리를 짚지 않는다★ — 이 앱에는 전략을 켜는 길이 0곳이다", () => {
  const note = pausedStrategiesResumeNote(1);
  // ⑴ 웹에 `resume` 을 보내는 자리가 0건임을 센다(있게 되는 날 이 시험이 빨강이 된다).
  const wired = codeOnly(read("src", "components", "MultiInstancePanel.tsx")) + codeOnly(WEB_SCHED_LIST);
  assert.equal(/\/resume/.test(wired), false, "웹에 전략 재개 길이 생겼다 — 이 문장을 다시 정해야 한다");
  // ⑵ 그래서 ⟪앱⟫ 을 짚는다 — 이 앱이 ⟪못 하는 일⟫ 에 이미 쓰는 그 글자다.
  assert.ok(WEB_QUICK.includes(`${APP_NAME}에서 해주세요`), "앱 짚는 글자가 이 앱의 말과 갈렸다");
  assert.ok(note.includes(`${APP_NAME}의 「${SCHEDULED_MAIN_TAB_LABEL}」 에서 직접 켜 주세요.`));
  // ⑶ ★PC 탭 이름만 홀로 적지 않는다★ — 웹 고객은 그 탭줄이 없다.
  assert.equal(note.includes(`「${SCHEDULED_MAIN_TAB_LABEL}」`) && !note.includes(APP_NAME), false);
});

test("백엔드가 `paused_strategies` 를 ★네 갈래 모두★ 싣는다 — 세는 칸이 사라지면 빨강이다", () => {
  const code = MANAGER;
  const hits = (code.match(/"paused_strategies":\s*paused/g) || []).length;
  assert.ok(hits >= 4, `응답에 전략 목록을 싣는 자리가 ${hits}곳이다 — 줄었다`);
  // 다시 [시작] 이 전략을 켜지 않는다는 사실 — 이 문장의 전제다.
  const start = code.slice(code.indexOf("async def start_instance"));
  assert.equal(/resume_strategies_for_instance/.test(start.slice(0, 20000)), false,
    "start_instance 가 전략을 되살리게 됐다 — 이 문장은 더 이상 참이 아니다");
});

test("이 한 벌은 여전히 ⟪아무것도 보내지 않는다⟫ — 순수함수다", () => {
  const code = codeOnly(WEB_LIB);
  for (const bad of ["fetch(", "authFetch", "/order", "_LIVE_ORDER_ENABLED", "/resume"]) {
    assert.equal(code.includes(bad), false, `새 토막이 ${bad} 를 들였다`);
  }
});

// ── ⑻ 코인 봇의 결말·거래소에 남은 포지션 ────────────────────────────────
test("서버가 봇 얘기를 하지 않은 회는 ★0글자★ 다 — 옛 서버 고객은 종전과 같다", () => {
  for (const sniper of [undefined, null, [], "x", 1]) {
    assert.equal(sniperHaltText({ status: "stopped", sniper }), "");
  }
  // 봇이 뜬 적 없는 계좌(`was_running:false` · `error` 없음)도 0글자다.
  assert.equal(sniperHaltText({ sniper: { checked: true, stopped: false, still_running: false } }), "");
  assert.deepEqual(instanceStopVerdict({ status: "stopped" }), {
    stopped: true, ok: true, unknown: false, text: INSTANCE_STOP_OK_TEXT,
  });
});

test("★멈춤은 청산이 아니다★ — 남은 포지션을 반드시 말하고, 그 회는 초록으로 끝내지 않는다", () => {
  const v = instanceStopVerdict({
    status: "stopped",
    sniper: { checked: true, stopped: true, still_running: false, open_positions: ["BTC/USDT", "ETH/USDT"] },
  });
  assert.equal(v.stopped, true);
  assert.equal(v.ok, false, "포지션이 남았는데 쪽지를 안 세웠다");
  assert.ok(v.text.includes("거래소에 포지션 2건이 그대로 남아 있습니다(BTC/USDT, ETH/USDT)"));
  assert.ok(v.text.includes("멈추기만 했을 뿐 청산하지 않았습니다."));
  // 넷 이상은 셋만 적고 나머지는 세어 말한다(PC 와 같은 규칙).
  const many = sniperHaltText({
    sniper: { checked: true, stopped: true, open_positions: ["A", "B", "C", "D", "E"] },
  });
  assert.ok(many.includes("포지션 5건이 그대로 남아 있습니다(A, B, C 외 2건)"));
});

test("★봇만 못 멈춘 회★ 는 ⟪지금도 늘거나 바뀐다⟫ 고 말한다 — 「그대로 남았다」 가 아니다", () => {
  const t = sniperHaltText({ sniper: { checked: true, still_running: true, open_positions: ["BTC/USDT"] } });
  assert.ok(t.startsWith(SNIPER_STILL_RUNNING_LEAD));
  assert.ok(t.includes("더 늘거나 바뀔 수 있습니다."));
  assert.equal(t.includes("그대로 남아 있습니다"), false, "아직 도는 회에 「그대로」 라고 적었다");
});

test("⟪겹쳐 말하지 않는다⟫ — [정지] 머리가 이미 봇을 앞세운 회는 그 문장을 빼고 잇는다", () => {
  const v = instanceStopVerdict({ status: "stop_failed", sniper: { checked: true, still_running: true } });
  assert.equal(v.stopped, false);
  assert.ok(v.text.startsWith(INSTANCE_STOP_FAIL_LEAD_SNIPER));
  assert.equal(v.text.includes(SNIPER_STILL_RUNNING_LEAD.trim()), false, "같은 말을 두 번 했다");
  assert.ok(v.text.includes(`${SNIPER_APP_POINTER}에서 [정지] 를 눌러 직접 멈춰 주세요.`));
  assert.ok(v.text.endsWith(INSTANCE_STOP_FAIL_TAIL));
  // 엔진 갈래(봇은 멈춘 회)에서는 봇 얘기를 ⟪앞세우지 않았으므로⟫ 그 문장이 선다.
  const eng = instanceStopVerdict({
    status: "stop_failed", reason: "엔진이 안 끊겼다",
    sniper: { checked: true, stopped: true, still_running: false },
  });
  assert.ok(eng.text.startsWith(INSTANCE_STOP_FAIL_LEAD_ENGINE));
  assert.ok(eng.text.includes("코인 자동 봇(WILD_SNIPER)도 함께 멈췄습니다"));
  assert.ok(eng.text.indexOf("사유: 엔진이 안 끊겼다") < eng.text.indexOf("코인 자동 봇"),
    "PC 와 순서가 갈렸다 — 사유 뒤에 봇 토막이 와야 한다");
});

test("서버가 실은 ⟪왜 못 멈췄나⟫ 를 삼키지 않는다 — 세 갈래 모두", () => {
  assert.ok(sniperHaltText({ sniper: { checked: false, error: "sniper_registry 로드 실패: boom" } })
    .includes("멈췄는지는 확인하지 못했습니다 (사유: sniper_registry 로드 실패: boom)"));
  assert.ok(sniperHaltText({ sniper: { checked: true, stopped: true, error: "boom" } })
    .includes("다만 정지 과정에서 오류가 있었습니다 (사유: boom)"));
  assert.ok(sniperHaltText({ sniper: { checked: true, stopped: false, still_running: false, error: "boom" } })
    .includes("멈추는 중 오류가 있었습니다 (사유: boom)"));
  // 빈 사유는 「(사유: )」 를 짓지 않는다.
  assert.equal(sniperHaltText({ sniper: { checked: true, stopped: false, error: "   " } }), "");
});

test("다섯 갈래의 문장이 PC `instanceSniperHalt` 와 ★한 글자도 같다★(짚음 한 토막만 다르다)", () => {
  // PC 는 이 문장들을 ⟪' + 백틱⟫ 이음매로도 끊어 적는다 — 백틱까지 보는 이음매가 필요하다.
  const pc = PC_SNIPER.replace(/['"`] \+\s*\n\s*['"`]/g, "");
  for (const frag of [
    "코인 자동 봇(WILD_SNIPER)은 멈추지 않았습니다 — 거래소에서 계속 주문이 나갈 수 있습니다.",
    "코인 자동 봇(WILD_SNIPER)이 멈췄는지는 확인하지 못했습니다${why} — ",
    "코인 자동 봇(WILD_SNIPER)도 함께 멈췄습니다 — 다시 [시작] 을 눌러도 봇은 자동으로 켜지지 않으니 ",
    "코인 자동 봇(WILD_SNIPER)을 멈추는 중 오류가 있었습니다${why} — ",
    "멈추기만 했을 뿐 청산하지 않았습니다. 거래소에서 직접 확인해 주세요.",
    "봇이 아직 돌고 있어 이 포지션은 더 늘거나 바뀔 수 있습니다. 거래소에서 직접 확인해 주세요.",
  ]) {
    assert.ok(pc.includes(frag), `PC 문장이 바뀌었다 — 웹 글자를 함께 맞춰야 한다 :: ${frag}`);
  }
  assert.ok(SNIPER_STILL_RUNNING_LEAD.trim().startsWith("코인 자동 봇(WILD_SNIPER)은 멈추지 않았습니다"));
});

test("⟪어디서 끄라⟫ 가 ★웹에 없는 화면을 짚지 않는다★ — 이 앱에 그 봇 화면은 0곳이다", () => {
  // ⑴ 웹 소스에 봇 화면이 0곳임을 센다(생기는 날 이 시험이 빨강이 된다).
  const webSrc = read("src", "components", "MultiInstancePanel.tsx") + WEB_SCHED_LIST + WEB_QUICK;
  assert.equal(/WILD_SNIPER|sniper/i.test(codeOnly(webSrc)), false,
    "웹에 봇 화면·호출이 생겼다 — 이 짚음을 다시 정해야 한다");
  // ⑵ 그래서 ⟪앱⟫ 을 짚는다 — `pausedStrategiesResumeNote` 가 세운 그 선례다.
  assert.equal(SNIPER_APP_POINTER, `${APP_NAME}의 「${SNIPER_SCREEN_TAB_LABEL}」`);
  // ⑶ ★PC 탭 이름만 홀로 적지 않는다★
  const t = sniperHaltText({ sniper: { checked: true, stopped: true } });
  assert.ok(t.includes(APP_NAME), "앱을 짚지 않고 PC 탭 이름만 적었다");
  // ⑷ 탭 이름은 PC 탭줄이 ⟪실제로 그리는⟫ 그 글자다.
  const pcTabs = read("..", "alpha-desktop", "src", "screens", "TradingScreen.tsx");
  assert.ok(pcTabs.includes(`label: '${SNIPER_SCREEN_TAB_LABEL}'`),
    "PC 탭 라벨과 갈렸다 — 고객이 못 찾는 이름을 짚고 있다");
  // ⑸ ★PC 화면 이름 한 벌을 그대로 옮기지 않았다★ (웹에 「패널」 이라는 자리가 없다)
  assert.equal(t.includes("「WILD_SNIPER」 패널"), false);
});

test("백엔드가 `sniper` 를 ⟪정지 응답에⟫ 싣는다 — 그 칸이 사라지면 빨강이다", () => {
  assert.ok(/def halt_sniper_for_instance/.test(MANAGER), "봇을 함께 멈추는 함수가 사라졌다");
  assert.ok(/"sniper":\s*sniper/.test(MANAGER) || /sniper["']\]?\s*[:=]/.test(MANAGER),
    "정지 응답에서 봇 결말 칸이 사라졌다");
  // ★청산하지 않는다★ 이 문장들의 전제다 — 바뀌면 「청산하지 않았습니다」 가 거짓이 된다.
  assert.ok(/sniper_registry\.stop\(instance_id,\s*liquidate=False\)/.test(MANAGER),
    "봇 정지가 청산을 하게 됐다 — 「멈추기만 했을 뿐」 이 거짓이 된다");
  // 라우트는 여전히 그 dict 를 HTTP 200 으로 그대로 낸다.
  assert.ok(ROUTE.includes("stop_instance"));
});

test("쪽지를 ⟪그리는 자리⟫ 가 그대로다 — 한 벌의 글자를 줄 아래에 편다", () => {
  const panel = codeOnly(PANEL);
  assert.ok(panel.includes("instanceStopVerdict"), "패널이 한 벌을 안 부른다");
  assert.equal(/sniperHaltText/.test(panel), false, "화면이 한 벌을 우회해 직접 문장을 골랐다");
});
