/**
 * scheduledStrategyEnginePulse.contract.test.mjs — 「전략」 탭의 줄이
 * ★⟪엔진이 지금 살아 있는가⟫★ 를 스스로 말한다는 계약(§178).
 *
 * 실행: node --test "__tests__/scheduledStrategyEnginePulse.contract.test.mjs"
 *
 * ★무엇을 지키는가★
 *  ⑴ 근거 — 서버가 조회마다 `engine_poll_age_sec` 를 ⟪줄마다⟫ 싣는다(새 조회 0회).
 *  ⑵ ★안 실리는 회가 아니라 `None` 이 실리는 회다★ — 백엔드 `try` 갈래를 소스로 센다.
 *  ⑶ 임계값·문장을 새로 짓지 않았다 — PC·폰 `enginePulse.ts` 를 소스로 견준다.
 *  ⑷ 판정이 PC 와 ★모든 값에서 같다★ — 두 쪽 답을 전수로 맞댄다.
 *  ⑸ ★모르면 말하지 않는다★ — `null`·없음·수 아님·음수·NaN.
 *  ⑹ 배선 — 줄에 실리고 화면이 그 토막을 🔍 줄 뒤에 잇는다.
 *  ⑺ ★더하기만 했다★ — 종전 칸(상태·고지·서킷·점검)이 한 글자도 안 바뀐다.
 *  ⑻ 실자금 — 이 한 벌에 `fetch`·주문·`pause`/`resume` 가 0건이다.
 *  ⑼ 컴플라이언스 — 이 자리 글자에 금지표현이 0건이다.
 */
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

import {
  ENGINE_STALE_SEC,
  strategyEnginePulse,
  scheduledStrategyRows,
} from "../src/lib/scheduledStrategyList.ts";

const HERE = dirname(fileURLToPath(import.meta.url));
const read = (...p) => readFileSync(join(HERE, "..", ...p), "utf8");
const readRepo = (...p) => readFileSync(join(HERE, "..", "..", ...p), "utf8");

const LIB = read("src", "lib", "scheduledStrategyList.ts");
const SCREEN = read("src", "components", "OrderPanel.tsx");
const ROUTE = readRepo(
  "alpha-backend", "app", "api", "routes", "scheduled_strategy.py",
);
const PC_PULSE = readRepo("alpha-desktop", "src", "lib", "enginePulse.ts");
const PHONE_PULSE = readRepo("alpha-mobile", "src", "lib", "enginePulse.ts");
const PC_RUNLIST = readRepo(
  "alpha-desktop", "src", "components", "trading", "StrategyRunList.tsx",
);

const ROW = (over = {}) => ({
  id: 1,
  symbol_name: "삼성전자",
  status: "pending_entry",
  last_check_note: "진입 대기",
  ...over,
});

/** 주석을 뺀 ★실행되는 줄★ 만 — 머리말이 근거로 적은 글자를 결함으로 세지 않는다. */
const NL = String.fromCharCode(10);
const codeOnly = (src) =>
  src
    .split(NL)
    .filter((l) => !/^\s*(\/\/|\*|\/\*)/.test(l))
    .join(NL);

const PC_STALE_SEC = Number(/ENGINE_STALE_SEC\s*=\s*(\d+)/.exec(PC_PULSE)[1]);

// ── ⑴⑵ 근거 — 서버가 줄마다 싣는다 · 모르는 회는 `None` 이 실린다 ──────────

test("서버가 줄마다 `engine_poll_age_sec` 를 싣는다 — 새 조회 0회", () => {
  assert.ok(
    ROUTE.includes('d["engine_poll_age_sec"] = age'),
    "_with_engine_pulse 가 줄마다 그 칸을 넣지 않는다 — 전제가 깨졌다",
  );
  assert.ok(
    /def _with_engine_pulse\(/.test(ROUTE),
    "_with_engine_pulse 가 사라졌다 — 전제가 깨졌다",
  );
});

test("조회가 깨져도 ⟪칸이 사라지지 않고⟫ `None` 이 실린다 — 그래서 `null` 한 갈래만 보면 된다", () => {
  const body = ROUTE.slice(ROUTE.indexOf("def _with_engine_pulse("));
  assert.ok(body.includes("age = None"), "except 갈래가 age = None 을 안 둔다");
  // 칸을 넣는 `for` 가 `except` ★뒤★ 라야 ⟪늘 실린다⟫ 가 참이다.
  assert.ok(
    body.indexOf("for d in rows:") > body.indexOf("age = None"),
    "칸을 넣는 루프가 except 보다 앞이다 — ⟪안 실리는 회⟫ 가 생긴다",
  );
});

// ── ⑶ 임계값·문장을 새로 짓지 않았다 ──────────────────────────────────────

test("임계값 90초가 PC·폰과 같다", () => {
  assert.equal(ENGINE_STALE_SEC, 90);
  assert.equal(
    PC_STALE_SEC, ENGINE_STALE_SEC,
    "PC 와 임계값이 갈렸다 — 같은 전략이 기기마다 다른 판정을 받는다",
  );
  const phone = Number(/ENGINE_STALE_SEC\s*=\s*(\d+)/.exec(PHONE_PULSE)[1]);
  assert.equal(phone, ENGINE_STALE_SEC, "폰 과 임계값이 갈렸다");
});

test("세 문장꼴이 PC·폰과 한 글자도 같다", () => {
  const shapes = [
    "`엔진 정상 ${age}초 전 확인`",
    "`엔진 응답 없음 ${min}분째`",
    "`엔진 응답 없음 ${age}초째`",
  ];
  for (const s of shapes) {
    assert.ok(LIB.includes(s), `이 한 벌에 ${s} 가 없다`);
    assert.ok(PC_PULSE.includes(s), `PC 와 ${s} 가 갈렸다`);
    assert.ok(PHONE_PULSE.includes(s), `폰 과 ${s} 가 갈렸다`);
  }
});

// ── ⑷ 판정이 PC 와 모든 값에서 같다 ──────────────────────────────────────

test("PC 함수와 ★모든 값에서★ 같은 답을 낸다", () => {
  const pcText = (age) => {
    if (age === null || age === undefined) return null;
    if (!Number.isFinite(age) || age < 0) return null;
    const a = Math.floor(age);
    if (a >= PC_STALE_SEC) {
      const min = Math.floor(a / 60);
      return {
        text: min >= 1 ? `엔진 응답 없음 ${min}분째` : `엔진 응답 없음 ${a}초째`,
        stale: true,
      };
    }
    return { text: `엔진 정상 ${a}초 전 확인`, stale: false };
  };
  assert.ok(
    PC_PULSE.includes("Math.floor(ageSec)"),
    "PC 가 내림을 안 한다 — 전제가 깨졌다",
  );
  for (const age of [0, 1, 29, 30, 59, 89, 89.9, 90, 91, 119, 120, 599, 3600, 7200]) {
    assert.deepEqual(
      strategyEnginePulse(age), pcText(age),
      `나이 ${age} 초에서 PC 와 답이 갈렸다`,
    );
  }
});

test("90초 전에는 「정상」 · 그 뒤에는 「응답 없음」 이고 분이 차면 분으로 센다", () => {
  assert.deepEqual(strategyEnginePulse(12), {
    text: "엔진 정상 12초 전 확인",
    stale: false,
  });
  assert.deepEqual(strategyEnginePulse(89.9), {
    text: "엔진 정상 89초 전 확인",
    stale: false,
  });
  // 90초는 ★이미 1분이 찬다★ — PC 도 그 자리에서 분으로 센다(위 전수 대조가 센다).
  assert.deepEqual(strategyEnginePulse(90), {
    text: "엔진 응답 없음 1분째",
    stale: true,
  });
  assert.deepEqual(strategyEnginePulse(120), {
    text: "엔진 응답 없음 2분째",
    stale: true,
  });
});

// ── ⑸ 모르면 말하지 않는다 ───────────────────────────────────────────────

test("나이를 모르는 회는 ★0픽셀★ 이다 — 「정상」 을 지어내지 않는다", () => {
  const unknown = [
    null, undefined, -1, -0.5, NaN, Infinity, -Infinity,
    "30", "", {}, [], true, false,
  ];
  for (const v of unknown) {
    assert.equal(
      strategyEnginePulse(v), null,
      `${String(v)} 에 말을 지어냈다`,
    );
  }
});

test("루프가 막 한 바퀴 돈 회(0초)는 ⟪잰 값⟫ 이라 적는다 — 0 을 삼키지 않는다", () => {
  assert.deepEqual(strategyEnginePulse(0), {
    text: "엔진 정상 0초 전 확인",
    stale: false,
  });
});

// ── ⑹ 배선 ──────────────────────────────────────────────────────────────

test("줄에 `enginePulse` 가 실린다", () => {
  const [row] = scheduledStrategyRows([ROW({ engine_poll_age_sec: 12 })]);
  assert.deepEqual(row.enginePulse, {
    text: "엔진 정상 12초 전 확인",
    stale: false,
  });
  const [none] = scheduledStrategyRows([ROW()]);
  assert.equal(none.enginePulse, null, "칸이 없는 줄에 말을 지어냈다");
});

test("화면이 그 토막을 🔍 줄 ★안에서★ 뒤에 잇는다 — PC 와 같은 자리다", () => {
  assert.ok(
    LIB.includes("strategyEnginePulse(o.engine_poll_age_sec)"),
    "한 벌 배선이 없다",
  );
  assert.ok(SCREEN.includes("{s.enginePulse && ("), "화면이 그 토막을 안 읽는다");
  assert.ok(SCREEN.includes("· {s.enginePulse.text}"), "이음말(· )이 PC 와 갈렸다");
  assert.ok(
    PC_RUNLIST.includes("· {pulse.text}"),
    "PC 의 이음말이 바뀌었다 — 함께 고쳐라",
  );
  // 🔍 줄 블록 ★안★ 이어야 한다 — 점검 문장이 없는 줄에 이 토막만 뜨면 ⟪· ⟫ 가 혼자 선다.
  const open = SCREEN.indexOf("{s.checkNote && (");
  const mine = SCREEN.indexOf("{s.enginePulse && (");
  assert.ok(open > 0 && mine > open, "🔍 줄 블록 밖에 섰다");
});

test("색은 ⟪멈춘 것처럼 보이는 회⟫ 에만 갈린다 — 새 색 0개", () => {
  assert.ok(
    /s\.enginePulse\.stale[\s\S]{0,160}text-\[#f59e0b\][\s\S]{0,120}opacity-70/.test(SCREEN),
    "stale 갈림이 색을 고르지 않는다",
  );
  // 이 화면이 ★이미 쓰는 색★ 이다 — 새 색을 들이지 않았다.
  assert.ok(
    SCREEN.split("#f59e0b").length - 1 >= 2,
    "경고색이 이 화면의 기존 색이 아니다",
  );
});

// ── ⑺ 더하기만 했다 ─────────────────────────────────────────────────────

test("종전 칸이 한 글자도 안 바뀐다", () => {
  const [row] = scheduledStrategyRows([
    ROW({ status: "pending_entry", engine_poll_age_sec: 12, last_check_at: null }),
  ]);
  assert.equal(row.statusLabel, "진입 대기");
  assert.equal(row.watching, true);
  assert.deepEqual(row.notices, []);
  assert.equal(row.circuit, null);
  assert.equal(row.checkNote.text, "🔍 진입 대기");
  assert.equal(row.checkNote.atText, "");
  assert.equal(row.exitReasonLabel, "");
});

test("점검 문장이 없는 줄은 화면에서 ⟪이 토막까지⟫ 0픽셀이다 — PC 와 같은 갈래", () => {
  const [row] = scheduledStrategyRows([
    ROW({ last_check_note: "", engine_poll_age_sec: 300 }),
  ]);
  assert.equal(row.checkNote, null);
  // 줄에는 실리지만 화면은 🔍 블록 ★안에서만★ 그린다(위 배선 시험이 그 자리를 못 박는다).
  assert.equal(row.enginePulse.stale, true);
});

// ── ⑻ 실자금 ────────────────────────────────────────────────────────────

test("이 한 벌에 `fetch`·주문·`pause`/`resume` 가 0건이다", () => {
  for (const banned of [
    "fetch(", "/pause", "/resume", "method:", "_LIVE_ORDER_ENABLED",
  ]) {
    assert.ok(!codeOnly(LIB).includes(banned), `한 벌에 ${banned} 가 들어왔다`);
  }
});

// ── ⑼ 컴플라이언스 ──────────────────────────────────────────────────────

test("이 자리 글자에 금지표현이 0건이다", () => {
  const words = [
    "자동매매", "수익보장", "원금보장", "보장", "추천", "투자자문", "일임", "안전", "공증",
  ];
  const texts = [
    strategyEnginePulse(12).text,
    strategyEnginePulse(90).text,
    strategyEnginePulse(600).text,
  ].join(" ");
  for (const w of words) {
    assert.ok(!texts.includes(w), `금지표현 「${w}」 가 들어 있다`);
  }
});
