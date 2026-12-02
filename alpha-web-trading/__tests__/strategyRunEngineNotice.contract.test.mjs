/**
 * strategyRunEngineNotice.contract.test.mjs — 웹 「전략」·「서브 전략」 의 [실행] 이
 * ⟪실행 표시를 저장만 한다⟫ 는 사실을 세 자리에서 같게 말한다는 계약(§178).
 *
 * 실행: node --test "__tests__/strategyRunEngineNotice.contract.test.mjs"
 *
 * ★무엇을 지키는가★
 *  ⑴ ★전제⟫ 가 아직 참인가 — 백엔드에서 `MAIN_STRATEGY`·`SUB_STRATEGY` 를 읽는
 *     파일이 ⟪라우트 한 곳⟫ 뿐이다. ★엔진이 붙는 날 이 시험이 깨진다★ —
 *     그때는 이 고지를 거두어야 한다(거짓이 되므로).
 *  ⑵ `running` 에 ⟪초록 「실행중」⟫ 을 주지 않는다.
 *  ⑶ 모르는 상태값은 지어내지 않고 그대로 적는다.
 *  ⑷ 배선 — 두 화면이 그 한 벌을 부르고 문장·색을 제가 짓지 않는다.
 *  ⑸ 저장·실행 경로를 0글자 바꾸지 않았다(라우트·본문 그대로).
 *  ⑹ 컴플라이언스 — '자동매매'·수익보장·자문·일임 어휘가 0건이다.
 */
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

import {
  RUN_ENGINE_MISSING_REASON,
  RUN_ENGINE_WHERE_NOTE,
  RUN_FLAG_STARTED_TEXT,
  RUN_FLAG_STOPPED_TEXT,
  strategyRunEngineNotice,
  strategyRunStatusView,
} from "../src/lib/strategyRunEngineNotice.ts";

const HERE = dirname(fileURLToPath(import.meta.url));
const read = (...p) => readFileSync(join(HERE, "..", ...p), "utf8");
const LIB = read("src", "lib", "strategyRunEngineNotice.ts");
const MAIN = read("src", "components", "StrategyPanel.tsx");
const SUB = read("src", "components", "SubStrategy.tsx");

// ── ⑴ 전제 — 이 고지가 참인 까닭을 시험이 직접 센다 ─────────────────────────

function pyFiles(dir, out = []) {
  for (const name of readdirSync(dir)) {
    const full = join(dir, name);
    if (statSync(full).isDirectory()) {
      if (name === "__pycache__") continue;
      pyFiles(full, out);
    } else if (name.endsWith(".py")) out.push(full);
  }
  return out;
}

test("★전제★ 백엔드에서 두 전략 종류를 읽는 파일은 ⟪라우트 한 곳⟫ 뿐이다 — 엔진이 붙으면 이 시험이 먼저 깨진다", () => {
  const APP = join(HERE, "..", "..", "alpha-backend", "app");
  const hits = pyFiles(APP)
    .filter(f => /SUB_STRATEGY|MAIN_STRATEGY/.test(readFileSync(f, "utf8")))
    .map(f => f.replaceAll(String.fromCharCode(92), "/").replace(/^.*[/]alpha-backend[/]/, "alpha-backend/"));
  assert.deepEqual(hits, ["alpha-backend/app/api/routes/strategy_main_sub.py"],
    `엔진이 생겼거나 읽는 자리가 늘었다 — 이 고지를 다시 재라: ${hits.join(" · ")}`);
});

test("★전제★ [실행] 라우트는 ⟪표시⟫ 만 쓴다 — 주문 전송이 0줄이다", () => {
  const SRC = read("..", "alpha-backend", "app", "api", "routes", "strategy_main_sub.py");
  const start = SRC.slice(SRC.indexOf("def start_main_strategy"));
  assert.ok(/settings\["status"\] = "running"/.test(start), "표시를 쓰는 줄이 사라졌다");
  for (const word of ["send_order", "place_order", "buy_limit", "order_cash"]) {
    assert.ok(!start.includes(word), `라우트에 주문 전송이 생겼다: ${word}`);
  }
});

// ── ⑵ `running` 에 초록 「실행중」 을 주지 않는다 ────────────────────────────

test("running 은 ⟪실행 표시(주문 없음)⟫ 이고 색 갈래가 'flagged' 다", () => {
  const v = strategyRunStatusView("running");
  assert.equal(v.tone, "flagged");
  assert.ok(v.text.includes("실행 표시"), v.text);
  assert.ok(v.text.includes("주문 없음"), v.text);
  assert.ok(!/실행중/.test(v.text), v.text);
});

test("stopped·ready·빈 값은 종전 글자를 지킨다", () => {
  assert.deepEqual(strategyRunStatusView("stopped"), { text: "■ 정지", tone: "stopped" });
  assert.deepEqual(strategyRunStatusView("ready"), { text: "◌ 대기", tone: "idle" });
  assert.deepEqual(strategyRunStatusView(""), { text: "◌ 대기", tone: "idle" });
  assert.deepEqual(strategyRunStatusView("  "), { text: "◌ 대기", tone: "idle" });
});

// ── ⑶ 모르는 값을 지어내지 않는다 ───────────────────────────────────────────

test("처음 보는 상태값은 그대로 적는다 — 없는 한국말로 덮지 않는다", () => {
  assert.deepEqual(strategyRunStatusView("paused"), { text: "paused", tone: "idle" });
  for (const bad of [null, undefined, 0, 1, {}, []]) {
    assert.deepEqual(strategyRunStatusView(bad), { text: "◌ 대기", tone: "idle" },
      `값=${String(bad)}`);
  }
});

test("고지·결과 한 줄이 ⟪같은 사유 문장⟫ 을 쓴다 — 두 벌로 갈라지지 않는다", () => {
  for (const kind of ["main", "sub"]) {
    const note = strategyRunEngineNotice(kind);
    assert.ok(note.includes(RUN_ENGINE_MISSING_REASON), note);
    assert.ok(note.includes(RUN_ENGINE_WHERE_NOTE), note);
    assert.ok(note.includes("실행 표시"), note);
  }
  assert.ok(strategyRunEngineNotice("main").includes("[전략실행]"));
  assert.ok(strategyRunEngineNotice("sub").includes("[실행]"));
  assert.ok(RUN_FLAG_STARTED_TEXT.includes(RUN_ENGINE_MISSING_REASON));
  assert.ok(RUN_FLAG_STOPPED_TEXT.includes("주문이 나가지 않았습니다"));
});

test("⟪언제 된다⟫ 를 한 글자도 적지 않는다(§178 — 일정을 재지 못했다)", () => {
  const all = [strategyRunEngineNotice("main"), strategyRunEngineNotice("sub"),
    RUN_FLAG_STARTED_TEXT, RUN_FLAG_STOPPED_TEXT].join(" ");
  for (const word of ["곧", "예정", "준비 중", "조만간", "며칠", "다음 주"]) {
    assert.ok(!all.includes(word), `일정을 적었다: ${word}`);
  }
});

// ── ⑷ 배선 ─────────────────────────────────────────────────────────────────

test("두 화면이 그 한 벌을 부른다 — 상태 글자·색을 제가 짓지 않는다", () => {
  for (const [name, src, kind] of [["StrategyPanel", MAIN, "main"], ["SubStrategy", SUB, "sub"]]) {
    assert.ok(src.includes("strategyRunEngineNotice"), `${name}: 고지를 안 부른다`);
    assert.ok(src.includes(`strategyRunEngineNotice("${kind}")`), `${name}: 갈래가 다르다`);
    assert.ok(src.includes("strategyRunStatusView"), `${name}: 상태 한 벌을 안 부른다`);
    assert.ok(src.includes("RUN_FLAG_STARTED_TEXT"), `${name}: 결과 한 줄을 안 쓴다`);
  }
});

test("종전의 ⟪초록 거짓말⟫ 이 두 화면에 0건이다", () => {
  assert.ok(!MAIN.includes('"● 실행중"'), "StrategyPanel 에 「● 실행중」 손박음이 남았다");
  assert.ok(!MAIN.includes('"✅ 전략 실행"'), "StrategyPanel 에 「✅ 전략 실행」 이 남았다");
  assert.ok(!SUB.includes('"▶ 전략 실행"'), "SubStrategy 에 「▶ 전략 실행」 이 남았다");
  // 목록 카드가 서버 영문을 그대로 찍던 줄
  assert.doesNotMatch(SUB, /\}\}>\{item\.status\}<\/span>/,
    "SubStrategy 목록 카드가 아직 영문 상태값을 그대로 찍는다");
});

// ── ⑸ 저장·실행 경로를 0글자 바꾸지 않았다 ──────────────────────────────────

test("두 화면의 라우트·보내는 칸이 그대로다", () => {
  assert.ok(MAIN.includes("/api/strategy/main"), "메인 라우트가 바뀌었다");
  assert.ok(MAIN.includes("/start"), "메인 start 호출이 사라졌다");
  assert.ok(MAIN.includes("/stop"), "메인 stop 호출이 사라졌다");
  assert.ok(SUB.includes("/api/strategy/sub/${editing.id}/start"), "서브 start 호출이 바뀌었다");
});

test("이 한 벌에 `fetch`·주문 전송이 0건이다", () => {
  for (const word of ["fetch(", "authFetch", "XMLHttpRequest", "order"]) {
    assert.ok(!LIB.includes(word), `순수 한 벌이 아니다: ${word}`);
  }
});

// ── ⑹ 컴플라이언스 ─────────────────────────────────────────────────────────

test("금지 어휘가 0건이다", () => {
  const all = [LIB, strategyRunEngineNotice("main"), strategyRunEngineNotice("sub"),
    RUN_FLAG_STARTED_TEXT, RUN_FLAG_STOPPED_TEXT].join(" ");
  for (const word of ["자동매매", "수익보장", "수익 보장", "투자자문", "일임", "원금보장"]) {
    assert.ok(!all.includes(word), `금지 어휘: ${word}`);
  }
});

// ── ⑺ ★「서브 전략」 에 [⏹ 정지] 가 생겼다(2026-10-17)★ ───────────────────────
//
// 종전에는 이 화면의 단추가 [백테스트]·[저장]·[실행] ★셋뿐★ 이었고, 백엔드에
// `/api/strategy/sub/{id}/stop` 이 ★0개★ 였다(메인에는 있었다) ⇒ 고객이 한 번 켠
// ⟪실행 표시⟫ 를 내릴 길이 0곳이었다.

test("서브 전략 화면이 [⏹ 정지] 를 띄우고 그 라우트를 부른다", () => {
  assert.ok(SUB.includes('"⏹ 정지"'), "SubStrategy 에 [⏹ 정지] 단추가 없다");
  assert.ok(SUB.includes("/api/strategy/sub/${editing.id}/stop"),
    "SubStrategy 가 서브 stop 라우트를 부르지 않는다");
  assert.ok(SUB.includes("RUN_FLAG_STOPPED_TEXT"),
    "정지 뒤 글자가 ⟪한 벌⟫ 이 아니다 — 화면이 제 문장을 지었다");
});

test("[⏹ 정지] 는 ⟪표시가 켜진 회⟫ 에만 눌린다", () => {
  assert.ok(SUB.includes('editing.status !== "running"'),
    "표시가 꺼진 전략에도 [⏹ 정지] 가 눌린다");
});

test("★전제★ 백엔드에 서브 stop 라우트가 ⟪있다⟫ · 메인 stop 과 같은 키를 쓴다", () => {
  const SRC = read("..", "alpha-backend", "app", "api", "routes", "strategy_main_sub.py");
  assert.ok(SRC.includes('@router.post("/api/strategy/sub/{strategy_id}/stop"'),
    "서브 stop 라우트가 사라졌다");
  const stop = SRC.slice(SRC.indexOf("def stop_sub_strategy"));
  assert.ok(/settings\["status"\] = "stopped"/.test(stop), "표시를 내리는 줄이 없다");
  assert.ok(/settings\["stopped_at"\]/.test(stop), "내린 시각을 적지 않는다");
  assert.ok(/strategy\.is_active = False/.test(stop), "`is_active` 를 내리지 않는다");
  assert.ok(/strategy_type == "SUB_STRATEGY"/.test(stop), "전략 종류 필터가 없다");
  assert.ok(/Strategy\.user_id == current_user\.id/.test(stop), "소유자 필터가 없다");
  for (const word of ["send_order", "place_order", "order_cash"]) {
    assert.ok(!stop.includes(word), `정지 라우트에 주문 전송이 생겼다: ${word}`);
  }
});

test("★서버도 같은 말을 한다★ 네 라우트가 `engine_connected:false` + 사유를 싣는다", () => {
  const SRC = read("..", "alpha-backend", "app", "api", "routes", "strategy_main_sub.py");
  assert.ok(SRC.includes("RUN_FLAG_ENGINE_CONNECTED = False"),
    "엔진이 붙었는가를 말하는 상수가 없다");
  // 종전의 ⟪실행 시작⟫ 단정이 0건이다
  assert.ok(!SRC.includes('"메인 전략 실행 시작"'), "메인 start 가 아직 「실행 시작」 이라 적는다");
  assert.ok(!SRC.includes('"서브 전략 실행 시작"'), "서브 start 가 아직 「실행 시작」 이라 적는다");
  // 네 라우트가 같은 한 벌을 쓴다
  const occurrences = (SRC.match(/"engine_connected": RUN_FLAG_ENGINE_CONNECTED/g) || []).length;
  assert.equal(occurrences, 4,
    `[실행]·[정지] 네 라우트가 모두 사유를 싣지 않는다(${occurrences}/4)`);
  // 화면과 서버가 ⟪같은 말⟫ 인가
  const reason = SRC.slice(SRC.indexOf("RUN_FLAG_MISSING_REASON = ("));
  assert.ok(reason.includes("주문은 한 건도 나가지 않습니다"),
    "서버 사유가 화면 사유와 갈라졌다");
  assert.ok(RUN_ENGINE_MISSING_REASON.includes("주문은 한 건도 나가지 않습니다"),
    "화면 사유가 서버 사유와 갈라졌다");
});
