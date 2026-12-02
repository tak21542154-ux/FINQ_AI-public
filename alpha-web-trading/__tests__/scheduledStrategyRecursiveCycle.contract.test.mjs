/**
 * scheduledStrategyRecursiveCycle.contract.test.mjs — 「전략」 탭의 줄이
 * ★⟪이 전략이 청산한 뒤 또 들어가는가 · 몇 바퀴 남았는가⟫★ 를 스스로 말한다는
 * 계약(§178).
 *
 * 실행: node --test "__tests__/scheduledStrategyRecursiveCycle.contract.test.mjs"
 *
 * ★무엇을 지키는가★
 *  ⑴ 근거 — 엔진이 그 칸으로 ★실제로 재무장을 그만둔다★(표시용 값이 아니다).
 *  ⑵ 근거 — 목록 응답이 셋을 진작부터 싣는다(새 조회 0회).
 *  ⑶ ★문이 PC·폰과 같은 다섯이다★ — 두 소스를 읽어 견준다.
 *  ⑷ ★세 문장이 PC·폰과 한 글자도 같다★ — 두 소스에서 뽑아 견준다.
 *  ⑸ ★모르면 침묵한다★ — `undefined`·`"true"`·1·소수·범위 밖은 0픽셀이다.
 *  ⑹ ★0 은 「반복 0회」 가 아니다★ — 무제한이라고 적는다.
 *  ⑺ 배선 — 줄에 실리고 화면이 종가청산 줄 아래·고지 묶음 위에 그린다.
 *  ⑻ ★더하기만 했다★ — 종전 칸이 한 글자도 안 바뀐다.
 *  ⑼ 실자금 — 이 한 벌에 `fetch`·주문·`pause`/`resume` 가 0건이다.
 *  ⑽ 컴플라이언스 — 이 자리 글자에 금지표현이 0건이다.
 */
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

import {
  STRATEGY_RECURSIVE_CYCLE_MARK,
  STRATEGY_RECURSIVE_CYCLE_DONE_MARK,
  STRATEGY_LIVE_STATUSES,
  strategyRecursiveCycleView,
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
const PC = readRepo("alpha-desktop", "src", "lib", "recursiveCycleNote.ts");
const PHONE = readRepo("alpha-mobile", "src", "lib", "recursiveCycleNote.ts");
const PC_SCREEN = readRepo(
  "alpha-desktop", "src", "components", "trading", "ScheduledStrategyPanel.tsx",
);
const PHONE_SCREEN = readRepo("alpha-mobile", "app", "(tabs)", "scheduled.tsx");
const PC_GROUP = readRepo(
  "alpha-desktop", "src", "lib", "strategyRunPausedSummary.ts",
);

const NL = String.fromCharCode(10);

/**
 * 주석을 뺀 ★실행되는 줄★ 만 — 머리말이 근거로 적은 글자를 결함으로 세지 않는다.
 * JSX 주석까지 걷어 낸다(형제 시험들과 같은 한 벌이다).
 */
const codeOnly = (src) =>
  src
    .replace(/\{\/\*[\s\S]*?\*\/\}/g, "")
    .split(NL)
    .filter((l) => !/^\s*(\/\/|\*|\/\*)/.test(l))
    .join(NL);

/** 이 한 벌의 본문만 — 머리말을 결함으로 세지 않는다. */
const BODY = /export function strategyRecursiveCycleView\([\s\S]*?\n}/.exec(LIB)[0];

/**
 * PC·폰 한 벌의 ⟪세 문장⟫ 을 ★소스에서 뽑는다★ — 베낀 것이 아니라 ★같은 것★ 임을
 * 글자로 센다. 템플릿의 구멍만 수로 메워 견준다(해석기를 쓰지 않는다).
 */
const fillTemplate = (tpl, { max, done }) =>
  tpl
    .replace(/\$\{max - done\}/g, String(max - done))
    .replace(/\$\{max\}/g, String(max))
    .replace(/\$\{done\}/g, String(done));

const pcTemplate = (src, head) => {
  const re = new RegExp("`(" + head + "[^`]*)`");
  const m = re.exec(src);
  assert.ok(m, `PC·폰 소스에서 「${head}…」 문장을 못 찾았다 — 두 기기가 갈렸다`);
  return m[1];
};

const TPL_UNLIMITED = pcTemplate(PC, "반복매매 재진입 누적");
const TPL_DONE = pcTemplate(PC, "반복매매 \\$\\{max\\}회를 다 채웠습니다");
const TPL_LEFT = pcTemplate(PC, "반복매매 \\$\\{max\\}회 중");

const ROW = (over = {}) => ({
  id: 1,
  symbol_name: "삼성전자",
  status: "entered",
  recursive: true,
  recursive_max_cycles: 3,
  cycle_count: 1,
  ...over,
});

// ── ⑴⑵ 근거 — 엔진이 그 값으로 재무장을 그만두고 · 응답에 이미 있다 ───────

test("엔진은 `cycle_count` 를 올리고 한도에 닿으면 ★재진입하지 않는다★", () => {
  assert.ok(
    /s\.cycle_count = \(s\.cycle_count or 0\) \+ 1/.test(ENGINE),
    "엔진이 바퀴를 세는 자리가 사라졌다 — 이 줄의 근거가 없다",
  );
  assert.ok(
    /if s\.recursive_max_cycles and s\.cycle_count >= s\.recursive_max_cycles:[\s\S]{0,200}?\n\s*return/
      .test(ENGINE),
    "엔진의 한도 문이 바뀌었다 — 이 줄의 근거가 사라졌다",
  );
});

test("★0 은 「반복 0회」 가 아니다★ — `and` 앞이 falsy 면 한도 비교를 아예 안 한다", () => {
  // 엔진의 그 문이 `if s.recursive_max_cycles and …` 꼴인 것 자체가 근거다.
  assert.ok(/if s\.recursive_max_cycles and /.test(ENGINE));
});

test("목록 응답은 셋을 진작부터 싣는다 — 새 조회 0회", () => {
  assert.ok(/"recursive":\s*getattr\(s,\s*"recursive"/.test(ROUTE));
  assert.ok(/"recursive_max_cycles":\s*getattr\(s,\s*"recursive_max_cycles"/.test(ROUTE));
  assert.ok(/"cycle_count":\s*getattr\(s,\s*"cycle_count"/.test(ROUTE));
});

test("이 한 벌은 새 조회를 0회 한다 — `fetch` 가 0건이다", () => {
  assert.equal(/\bfetch\s*\(/.test(codeOnly(LIB)), false);
});

// ── ⑶ 문이 PC·폰과 같은 다섯 ─────────────────────────────────────────────

test("PC·폰이 이 줄에 쓰는 문은 ⟪살아 있는 다섯⟫ 이다", () => {
  assert.ok(
    /ACTIVE_STATUSES = \['pending_entry', 'entered', 'entering', 'exiting', 'paused'\]/
      .test(PC_GROUP),
    "PC 의 그 다섯이 바뀌었다 — 세 기기가 갈린다",
  );
  assert.ok(
    /if \(scheduledGroup\(s\.status\) !== 'active'\) return null/.test(PC_SCREEN),
    "PC 가 이 줄에 쓰는 문이 바뀌었다",
  );
  assert.ok(
    /scheduledGroup\(s\.status\) === 'active' && \(\(\) => \{[\s\S]{0,600}recursiveCycleNote\(cyc\)/
      .test(PHONE_SCREEN),
    "폰이 이 줄에 쓰는 문이 바뀌었다",
  );
});

test("이 한 벌의 문도 그 다섯이다 — 새 판정 0개", () => {
  assert.deepEqual(
    [...STRATEGY_LIVE_STATUSES],
    ["pending_entry", "entered", "entering", "exiting", "paused"],
  );
  assert.ok(BODY.includes("STRATEGY_LIVE_STATUSES"));
});

test("일시정지된 줄에도 적는다 — 되돌릴 수 있는 정지라 한도가 남는다", () => {
  const v = strategyRecursiveCycleView("paused", true, 3, 1);
  assert.ok(v && v.text.length > 0);
});

// ── ⑷ 세 문장이 PC·폰과 한 글자도 같다 ───────────────────────────────────

test("⟪남은 바퀴⟫ 문장이 PC 한 벌과 한 글자도 같다", () => {
  const v = strategyRecursiveCycleView("entered", true, 3, 1);
  assert.equal(v.text, fillTemplate(TPL_LEFT, { max: 3, done: 1 }));
  assert.equal(v.text, "반복매매 3회 중 1회 끝 — 2회 더 재진입합니다");
});

test("⟪다 채웠다⟫ 문장이 PC 한 벌과 한 글자도 같다", () => {
  const v = strategyRecursiveCycleView("entered", true, 3, 3);
  assert.equal(v.text, fillTemplate(TPL_DONE, { max: 3, done: 3 }));
  assert.equal(v.text, "반복매매 3회를 다 채웠습니다 — 청산해도 다시 진입하지 않습니다");
});

test("⟪무제한⟫ 문장이 PC 한 벌과 한 글자도 같다", () => {
  const v = strategyRecursiveCycleView("entered", true, 0, 2);
  assert.equal(v.text, fillTemplate(TPL_UNLIMITED, { max: 0, done: 2 }));
  assert.equal(v.text, "반복매매 재진입 누적 2회 — 만료 전까지 횟수 제한이 없습니다");
});

test("폰 한 벌도 같은 세 문장을 쓴다", () => {
  for (const tpl of [TPL_UNLIMITED, TPL_DONE, TPL_LEFT]) {
    assert.ok(PHONE.includes(tpl), `폰 쪽 문장이 갈렸다: ${tpl}`);
  }
});

test("글머리 둘이 PC·폰이 쓰는 그것이다 — 새 표식 0개", () => {
  assert.equal(STRATEGY_RECURSIVE_CYCLE_MARK, "↻");
  assert.equal(STRATEGY_RECURSIVE_CYCLE_DONE_MARK, "✓");
  assert.ok(PC_SCREEN.includes("'✓ ' : '↻ '"), "PC 의 글머리 둘이 바뀌었다");
  assert.ok(PHONE_SCREEN.includes("'✓ ' : '↻ '"), "폰의 글머리 둘이 바뀌었다");
});

test("글머리는 ⟪다 채웠는가⟫ 로 갈린다 — 화면이 고르지 않는다", () => {
  assert.equal(strategyRecursiveCycleView("entered", true, 3, 1).mark, "↻");
  assert.equal(strategyRecursiveCycleView("entered", true, 3, 3).mark, "✓");
  assert.equal(strategyRecursiveCycleView("entered", true, 0, 2).mark, "↻");
});

test("★다 채웠는가★ 판정이 PC 와 같다 — 무제한은 끝난 것이 아니다", () => {
  assert.equal(strategyRecursiveCycleView("entered", true, 3, 3).exhausted, true);
  assert.equal(strategyRecursiveCycleView("entered", true, 3, 4).exhausted, true);
  assert.equal(strategyRecursiveCycleView("entered", true, 3, 2).exhausted, false);
  assert.equal(strategyRecursiveCycleView("entered", true, 0, 9).exhausted, false);
});

test("★금액·수익을 한 글자도 말하지 않는다★", () => {
  for (const v of [
    strategyRecursiveCycleView("entered", true, 3, 1),
    strategyRecursiveCycleView("entered", true, 3, 3),
    strategyRecursiveCycleView("entered", true, 0, 2),
  ]) {
    for (const bad of ["원", "수익", "손익", "%"]) {
      assert.equal(v.text.includes(bad), false, `금액·수익 낱말: ${bad}`);
    }
  }
});

test("★만료일을 겹쳐 적지 않는다★ — 날짜·시각이 0글자다", () => {
  for (const v of [
    strategyRecursiveCycleView("entered", true, 3, 1),
    strategyRecursiveCycleView("entered", true, 0, 2),
  ]) {
    assert.equal(/\d{2}\/\d{2}|KST|:\d{2}/.test(v.text), false);
  }
});

// ── ⑸ 모르면 침묵한다 ────────────────────────────────────────────────────

test("반복매매를 안 쓴 전략에는 ★0픽셀★ 이다", () => {
  assert.equal(strategyRecursiveCycleView("entered", false, 3, 1), null);
  assert.equal(strategyRecursiveCycleView("entered", undefined, 3, 1), null);
  assert.equal(strategyRecursiveCycleView("entered", null, 3, 1), null);
});

test("`true` 를 흉내낸 값들은 참이 아니다 — PC·폰과 같은 잣대", () => {
  for (const v of ["true", 1, {}, [], "1"]) {
    assert.equal(
      strategyRecursiveCycleView("entered", v, 3, 1),
      null,
      `값: ${JSON.stringify(v)}`,
    );
  }
});

test("`cycle_count` 를 안 주는 구버전 서버에는 0픽셀이다 — 0 으로 가정하지 않는다", () => {
  for (const v of [undefined, null, "1", 1.5, -1, NaN, {}]) {
    assert.equal(
      strategyRecursiveCycleView("entered", true, 3, v),
      null,
      `cycle_count: ${String(v)}`,
    );
  }
});

test("서버가 낼 수 없는 한도에는 0픽셀이다 — 범위는 `ge=0, le=100` 이다", () => {
  for (const v of [undefined, null, -1, 101, 2.5, "3", NaN, {}]) {
    assert.equal(
      strategyRecursiveCycleView("entered", true, v, 1),
      null,
      `max: ${String(v)}`,
    );
  }
  assert.ok(strategyRecursiveCycleView("entered", true, 100, 1));
});

test("한도 0(무제한) + 재진입 0회는 침묵한다 — 적을 사실이 없다", () => {
  assert.equal(strategyRecursiveCycleView("entered", true, 0, 0), null);
});

test("끝난 줄에는 ★0픽셀★ 이다 — 앞날의 이야기를 적지 않는다", () => {
  for (const st of ["exited", "expired", "cancelled", "", "뭔지모름"]) {
    assert.equal(
      strategyRecursiveCycleView(st, true, 3, 1),
      null,
      `status: ${st}`,
    );
  }
  assert.equal(strategyRecursiveCycleView(null, true, 3, 1), null);
});

// ── ⑹ 0 은 「반복 0회」 가 아니다 ─────────────────────────────────────────

test("한도 0 은 ⟪만료 전까지 제한 없음⟫ 이라고 적는다 — 「0회」 라고 적지 않는다", () => {
  const v = strategyRecursiveCycleView("entered", true, 0, 2);
  assert.ok(v.text.includes("만료 전까지 횟수 제한이 없습니다"));
  assert.equal(v.text.includes("0회"), false);
});

// ── ⑺ 배선 — 줄에 실리고 화면이 그린다 ───────────────────────────────────

test("줄이 그 칸을 들고 온다", () => {
  const [row] = scheduledStrategyRows([ROW()]);
  assert.equal(row.recursiveCycle.text, "반복매매 3회 중 1회 끝 — 2회 더 재진입합니다");
  assert.equal(row.recursiveCycle.exhausted, false);
});

test("반복매매를 안 쓴 옛 행의 줄은 `null` 이다", () => {
  const [row] = scheduledStrategyRows([ROW({ recursive: undefined })]);
  assert.equal(row.recursiveCycle, null);
});

test("한도를 다 채운 줄은 ⟪다시 진입하지 않는다⟫ 를 들고 온다", () => {
  const [row] = scheduledStrategyRows([ROW({ cycle_count: 3 })]);
  assert.ok(row.recursiveCycle.text.includes("다시 진입하지 않습니다"));
  assert.equal(row.recursiveCycle.exhausted, true);
});

test("줄 만드는 자리가 그 한 벌을 부른다 — 글자를 다시 짓지 않는다", () => {
  assert.ok(
    /recursiveCycle: strategyRecursiveCycleView\(\s*status,\s*o\.recursive,\s*o\.recursive_max_cycles,\s*o\.cycle_count,\s*\)/
      .test(LIB),
  );
});

test("화면이 그 칸을 그린다", () => {
  assert.ok(/\{s\.recursiveCycle && \(/.test(SCREEN));
  assert.ok(/\{s\.recursiveCycle\.mark\} \{s\.recursiveCycle\.text\}/.test(SCREEN));
});

test("화면은 문장·글머리를 짓지 않는다 — 손으로 적은 JSX 가 0건이다", () => {
  const code = codeOnly(SCREEN);
  assert.equal(code.includes("반복매매"), false);
  assert.equal(code.includes("재진입"), false);
  assert.equal(code.includes("↻"), false);
});

test("★새 색 0개★ — 두 색은 이 패널이 이미 쓰던 그 둘이다", () => {
  const code = codeOnly(SCREEN);
  assert.ok(/s\.recursiveCycle\.exhausted \? "text-\[#9999bb\]" : "text-\[#38bdf8\]"/.test(code));
  // 그 둘이 이 화면의 ⟪다른 자리⟫ 에도 이미 서 있다(새 색이 아니다).
  assert.ok(code.split("text-[#9999bb]").length > 2);
  assert.ok(code.split("text-[#38bdf8]").length > 2);
});

test("자리 — 종가청산 줄 ★아래★ · 고지 묶음 ★위★ 다", () => {
  const sac = SCREEN.indexOf("{s.sellAtCloseText}");
  const rec = SCREEN.indexOf("{s.recursiveCycle.text}");
  const notices = SCREEN.indexOf("s.notices.map(");
  assert.ok(sac > 0 && rec > 0 && notices > 0);
  assert.ok(sac < rec, "종가청산 줄보다 위에 섰다");
  assert.ok(rec < notices, "고지 묶음보다 아래에 섰다");
});

// ── ⑻⑼⑽ 더하기만 · 실자금 0줄 · 컴플라이언스 ────────────────────────────

test("종전 칸들이 그대로 있다 — 더하기만 했다", () => {
  const [row] = scheduledStrategyRows([ROW()]);
  for (const k of [
    "id", "name", "status", "statusLabel", "watching", "notices",
    "exitReasonLabel", "entryFillHint", "exitFillHint", "circuit", "checkNote",
    "enginePulse", "expiresLabel", "expiredHoldingText", "creditText",
    "sellAtCloseText", "splitNextAtLabel",
  ]) {
    assert.ok(k in row, `사라진 칸: ${k}`);
  }
});

test("이웃 칸의 글자가 한 글자도 안 바뀐다", () => {
  const [row] = scheduledStrategyRows([
    ROW({ use_credit: true, sell_at_close: true, asset_class: "stock", close_time_kst: "15:20" }),
  ]);
  assert.ok(row.creditText.includes("신용융자"));
  assert.ok(row.sellAtCloseText.includes("종가청산"));
  assert.ok(row.statusLabel.length > 0);
});

test("이 한 벌에 주문·멈춤/재개 호출이 0건이다", () => {
  for (const bad of ["fetch", "order", "pause", "resume", "POST"]) {
    assert.equal(BODY.includes(bad), false, `실자금 낱말: ${bad}`);
  }
});

test("컴플라이언스 — 이 자리 글자에 금지표현이 0건이다", () => {
  const all = [
    strategyRecursiveCycleView("entered", true, 3, 1).text,
    strategyRecursiveCycleView("entered", true, 3, 3).text,
    strategyRecursiveCycleView("entered", true, 0, 2).text,
  ].join(" ");
  for (const bad of ["자동매매", "자동 매매", "수익보장", "투자자문", "일임", "원금보장"]) {
    assert.equal(all.includes(bad), false, `금지표현: ${bad}`);
  }
});
