/**
 * instanceStrategyCount.contract.test.mjs — 웹 「계좌」 카드의 ⟪전략 …⟫ 한 줄이
 * ★엔진이 0곳에서 읽는 표★ 로 되돌아가지 않는다는 계약.
 *
 * 실행: node --test __tests__/instanceStrategyCount.contract.test.mjs
 *
 * ★이 테스트가 지키는 것★
 *  ⑴ 모르는 회(미로그인·불러오는 중·못 받은 회·배열이 아닌 답)에는 ★수가 0건★ 이고
 *     `—` 와 사유가 선다 — 「0/0」 이 다시 서면 깨진다.
 *  ⑵ 계좌별로 ⟪그 계좌의 줄만⟫ 센다. 끝난 셋(`exited`·`expired`·`cancelled`)은 빠지고
 *     `paused` 는 분모에만 든다.
 *  ⑶ 서버 상한(200줄)에 닿은 회는 ★「이상」★ 을 붙여 ⟪일부만 센 수⟫ 를 말한다.
 *  ⑷ 「실행중」 이라 단정하지 않는다 — 낱말은 「감시중」 이다.
 *  ⑸ 배선 — `MultiInstancePanel.tsx` 가 그 한 벌을 쓰고, ⟪엔진이 0곳에서 읽는⟫
 *     `strategies_count`·`strategies_running` 이 그 화면에서 사라졌다.
 */
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

import {
  INSTANCE_STRATEGY_COUNT_CAPPED_SUFFIX,
  INSTANCE_STRATEGY_COUNT_EMPTY,
  INSTANCE_STRATEGY_COUNT_UNKNOWN,
  INSTANCE_STRATEGY_WATCHING_LABEL,
  SCHEDULED_LIST_LIMIT,
  instanceStrategyCountView,
} from "../src/lib/instanceStrategyCount.ts";
import {
  STRATEGY_NOTE_ANONYMOUS,
  STRATEGY_NOTE_FAILED,
  STRATEGY_NOTE_LOADING,
} from "../src/lib/scheduledStrategyList.ts";

const HERE = dirname(fileURLToPath(import.meta.url));
const read = (...p) => readFileSync(join(HERE, "..", ...p), "utf8");

/** 주석을 걷어낸 ⟪실제로 도는 줄⟫ 만 본다 — 머리말이 종전 결함을 그 이름대로 적는다. */
const code = (...p) =>
  read(...p)
    .replace(/\/\*[\s\S]*?\*\//g, "")
    .split("\n")
    .filter((l) => !l.trim().startsWith("//"))
    .join("\n");

const base = { loggedIn: true, loading: false, failed: false, instanceId: "7" };
const row = (instance_id, status) => ({ id: 1, instance_id, status });

test("⑴ 모르는 회에는 수를 적지 않는다 — `—` 와 사유", () => {
  const cases = [
    [{ ...base, loggedIn: false, raw: [] }, STRATEGY_NOTE_ANONYMOUS],
    [{ ...base, loading: true, raw: null }, STRATEGY_NOTE_LOADING],
    [{ ...base, failed: true, raw: null }, STRATEGY_NOTE_FAILED],
    [{ ...base, raw: null }, STRATEGY_NOTE_FAILED],
    [{ ...base, raw: { detail: "nope" } }, STRATEGY_NOTE_FAILED],
  ];
  for (const [input, reason] of cases) {
    const v = instanceStrategyCountView(input);
    assert.equal(v.known, false);
    assert.equal(v.text, INSTANCE_STRATEGY_COUNT_UNKNOWN);
    assert.equal(v.reason, reason);
    assert.equal(v.watching, null);
    assert.equal(v.live, null);
    assert.equal(v.barVisible, false);
    assert.equal(v.barWidth, "0%");
    assert.ok(!/\d\s*\/\s*\d/.test(v.text), "모르는 회에 「N/M」 이 서면 안 된다");
  }
});

test("⑵ 그 계좌의 줄만 센다 · 끝난 셋은 빠지고 `paused` 는 분모에만 든다", () => {
  const raw = [
    row(7, "pending_entry"),
    row(7, "entered"),
    row(7, "paused"),
    row(7, "exited"),
    row(7, "expired"),
    row(7, "cancelled"),
    row(9, "entered"), // 다른 계좌
    row(null, "entered"), // 계좌를 모르는 줄
  ];
  const v = instanceStrategyCountView({ ...base, raw });
  assert.equal(v.known, true);
  assert.equal(v.watching, 2);
  assert.equal(v.live, 3);
  assert.equal(v.text, `전략 2/3 ${INSTANCE_STRATEGY_WATCHING_LABEL}`);
  assert.equal(v.barVisible, true);
  assert.equal(v.barWidth, `${(2 / 3) * 100}%`);
});

test("⑵′ 서버가 id 를 글자로 싣는 회도 같은 계좌로 본다", () => {
  const v = instanceStrategyCountView({ ...base, raw: [row("7", "entered")] });
  assert.equal(v.live, 1);
  assert.equal(v.watching, 1);
});

test("⑵″ 등록이 0건인 계좌는 ⟪0개가 돌고 있다⟫ 가 아니라 「전략 0건」 이고 막대가 0픽셀", () => {
  const v = instanceStrategyCountView({ ...base, raw: [row(9, "entered")] });
  assert.equal(v.known, true);
  assert.equal(v.text, INSTANCE_STRATEGY_COUNT_EMPTY);
  assert.equal(v.barVisible, false);
});

test("⑶ 200줄 상한에 닿으면 ⟪일부만 센 수⟫ 라고 적는다", () => {
  const many = Array.from({ length: SCHEDULED_LIST_LIMIT }, () => row(7, "entered"));
  const v = instanceStrategyCountView({ ...base, raw: many });
  assert.equal(v.capped, true);
  assert.ok(v.text.endsWith(INSTANCE_STRATEGY_COUNT_CAPPED_SUFFIX), v.text);

  const few = [row(7, "entered")];
  assert.equal(instanceStrategyCountView({ ...base, raw: few }).capped, false);
});

test("⑶′ 서버 상한 수가 라우트와 같다 — 어긋나면 깨진다", () => {
  const route = read("..", "alpha-backend", "app", "api", "routes", "scheduled_strategy.py");
  const listBlock = route.slice(route.indexOf('@router.get("", summary="내 예약 매매 목록")'));
  const m = /\.limit\((\d+)\)/.exec(listBlock.slice(0, 1200));
  assert.ok(m, "목록 라우트에서 `.limit(N)` 을 찾지 못했다");
  assert.equal(Number(m[1]), SCHEDULED_LIST_LIMIT);
});

test("⑷ 「실행중」 이라 단정하지 않는다", () => {
  const v = instanceStrategyCountView({ ...base, raw: [row(7, "entered")] });
  assert.ok(!v.text.includes("실행중"), v.text);
  assert.ok(v.text.includes(INSTANCE_STRATEGY_WATCHING_LABEL));
});

test("⑸ 배선 — 화면이 한 벌을 쓰고, 엔진이 0곳에서 읽는 두 칸이 사라졌다", () => {
  const panel = code("src", "components", "MultiInstancePanel.tsx");
  assert.ok(panel.includes("instanceStrategyCountView("), "한 벌을 부르지 않는다");
  assert.ok(panel.includes("SCHEDULED_STRATEGY_LIST_PATH"), "엔진 목록을 묻지 않는다");
  assert.equal(
    panel.includes("strategies_running"),
    false,
    "엔진이 0곳에서 읽는 `strategies_running` 이 화면에 되돌아왔다",
  );
  assert.ok(
    !/전략 \{[^}]*\}\/\{[^}]*\} 실행중/.test(panel),
    "「전략 N/M 실행중」 손박음 줄이 되돌아왔다",
  );
});

test("⑸′ 엔진은 `instance_strategies` 를 0곳에서 읽는다 — 그 전제가 깨지면 이 조각을 다시 센다", () => {
  const engineDir = join(HERE, "..", "..", "alpha-backend", "app", "engine");
  let hits = 0;
  for (const f of readdirSync(engineDir)) {
    if (!f.endsWith(".py")) continue;
    const src = readFileSync(join(engineDir, f), "utf8");
    if (/instance_strategies|InstanceStrategy/.test(src)) hits += 1;
  }
  assert.equal(hits, 0, "엔진이 `instance_strategies` 를 읽기 시작했다");
});
