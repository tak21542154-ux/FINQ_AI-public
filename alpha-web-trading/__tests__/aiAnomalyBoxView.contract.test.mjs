/**
 * aiAnomalyBoxView.contract.test.mjs — 「🔍 이상 감지 알림」 상자는 ★살펴봤을 때만★
 * 「이상 없음」 이라고 말한다는 계약(§178).
 *
 * 실행: node --test "__tests__/aiAnomalyBoxView.contract.test.mjs"
 *
 * ★무엇을 지키는가★
 *  ⑴ 다섯 갈래 — 줄 있음 · 불러오는 중 · 못 받음 · 서버가 못 살펴봄 · 정말 0건.
 *  ⑵ ★초록 ✓ 는 ⟪정말 0건⟫ 인 회에만★ (나머지 넷은 `allClear === false`).
 *  ⑶ 백엔드 대조 — `source: "unavailable"`·`unavailable[]`·`total_anomalies` 가
 *     정말로 그 라우트가 보내는 칸이다(`app/api/routes/ai.py`).
 *  ⑷ 배선 — 화면이 그 한 벌을 부르고, 실패 갈래에서 ⟪초록 글자⟫ 를 쓰지 않는다.
 */
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

import {
  aiAnomalyBoxView,
  anomalyUncheckedCodes,
  anomalyNotChecked,
  anomalyServerTotal,
  anomalyShapeKnown,
  ANOMALY_NOTE_CLEAR,
  ANOMALY_NOTE_FAILED,
  ANOMALY_NOTE_LOADING,
  ANOMALY_NOTE_NOT_CHECKED,
  ANOMALY_NOTE_ROWS_DROPPED,
} from "../src/lib/aiAnomalyBoxView.ts";

const HERE = dirname(fileURLToPath(import.meta.url));
const read = (...p) => readFileSync(join(HERE, "..", ...p), "utf8");
const SCREEN = read("src", "components", "AIReport.tsx");
const ROUTE = read("..", "alpha-backend", "app", "api", "routes", "ai.py");

/** 2026-10-15 운영 응답의 꼴(값은 그 날 실물). */
const OK_EMPTY = {
  checked_at: "2026-10-17T09:00:00+00:00",
  source: "fdr",
  unavailable: [],
  total_anomalies: 0,
  high_count: 0,
  medium_count: 0,
  anomalies: [],
};

// ── ⑴⑵ 다섯 갈래 · 초록 체크는 하나뿐 ──────────────────────────────────────

test("그릴 줄이 있으면 안내를 그리지 않는다(데이터가 플래그보다 먼저)", () => {
  const v = aiAnomalyBoxView({ rowCount: 3, load: { kind: "failed", status: 500 } });
  assert.equal(v.kind, "rows");
  assert.equal(v.text, "");
  assert.equal(v.allClear, false);
});

test("불러오는 중에는 ⟪이상 없음⟫ 이라 말하지 않는다", () => {
  const v = aiAnomalyBoxView({ rowCount: 0, load: { kind: "loading" } });
  assert.equal(v.kind, "loading");
  assert.equal(v.text, ANOMALY_NOTE_LOADING);
  assert.equal(v.allClear, false);
});

test("★종전 결함 ⑴ — 조회가 실패한 회에 초록 ✓ 가 뜨지 않는다★", () => {
  for (const status of [401, 403, 500, 502]) {
    const v = aiAnomalyBoxView({ rowCount: 0, load: { kind: "failed", status } });
    assert.equal(v.kind, "failed");
    assert.equal(v.allClear, false);
    assert.match(v.text, /불러오지 못했습니다/);
    // 아는 것(상태코드)은 적고, 모르는 사유는 지어내지 않는다.
    assert.match(v.text, new RegExp(`HTTP ${status}`));
    assert.equal(v.text.includes(ANOMALY_NOTE_CLEAR), false);
  }
});

test("상태코드를 모르는 실패(네트워크 끊김)는 코드를 지어내지 않는다", () => {
  const v = aiAnomalyBoxView({ rowCount: 0, load: { kind: "failed", status: null } });
  assert.equal(v.text, ANOMALY_NOTE_FAILED);
  assert.equal(/HTTP/.test(v.text), false);
  assert.equal(aiAnomalyBoxView({ rowCount: 0, load: { kind: "failed" } }).text, ANOMALY_NOTE_FAILED);
});

test("★종전 결함 ⑵ — 서버가 「못 살펴봤다」 고 말한 HTTP 200 에도 초록 ✓ 가 없다★", () => {
  const raw = { ...OK_EMPTY, source: "unavailable", unavailable: ["005930", "000660"] };
  const v = aiAnomalyBoxView({ rowCount: 0, load: { kind: "ok", raw } });
  assert.equal(v.kind, "notChecked");
  assert.equal(v.allClear, false);
  assert.equal(v.text, ANOMALY_NOTE_NOT_CHECKED);
  // ⟪어느 종목을 못 살펴봤는지⟫ 는 서버가 적어 보낸 것만 적는다.
  assert.match(v.note, /005930/);
  assert.match(v.note, /000660/);
  assert.match(v.note, /2개/);
});

test("★종전 결함 ⑶ — 일부만 살펴본 회는 ⟪0건⟫ 의 범위를 적는다★", () => {
  const raw = { ...OK_EMPTY, unavailable: ["035720"] };
  const v = aiAnomalyBoxView({ rowCount: 0, load: { kind: "ok", raw } });
  assert.equal(v.kind, "clear");
  assert.equal(v.allClear, true); // 살펴본 범위에서는 정말 0건이다
  assert.match(v.note, /살펴보지 못한 종목 1개: 035720/);
});

test("★종전 결함 ⑷ — 서버는 이상이 있다는데 줄이 0개면 ⟪없다⟫ 가 아니다★", () => {
  const raw = { ...OK_EMPTY, total_anomalies: 9, high_count: 4, anomalies: [{ severity: "HIGH" }] };
  const v = aiAnomalyBoxView({ rowCount: 0, load: { kind: "ok", raw } });
  assert.equal(v.kind, "rowsDropped");
  assert.equal(v.allClear, false);
  assert.equal(v.text, ANOMALY_NOTE_ROWS_DROPPED);
});

test("★종전 결함 ⑸ — ⟪살펴봤고 0건⟫ 인 회에만 초록 ✓ 다★ 글자는 종전 그대로", () => {
  const v = aiAnomalyBoxView({ rowCount: 0, load: { kind: "ok", raw: OK_EMPTY } });
  assert.equal(v.kind, "clear");
  assert.equal(v.allClear, true);
  assert.equal(v.text, ANOMALY_NOTE_CLEAR);
  assert.equal(v.note, "");
});

test("본문이 ⟪이상 목록⟫ 꼴이 아니면 초록 ✓ 를 찍지 않는다", () => {
  for (const bad of [null, undefined, 0, "<html>502</html>", {}, { anomalies: "x" }]) {
    const v = aiAnomalyBoxView({ rowCount: 0, load: { kind: "ok", raw: bad } });
    assert.equal(v.allClear, false, `${JSON.stringify(bad)} 가 초록을 통과했다`);
    assert.equal(v.kind, "rowsDropped");
  }
  // 배열을 그대로 보내는 서버도 ⟪꼴을 안다⟫ 로 센다(`aiAnomalyRows` 와 같은 규칙).
  assert.equal(anomalyShapeKnown([]), true);
  assert.equal(aiAnomalyBoxView({ rowCount: 0, load: { kind: "ok", raw: [] } }).kind, "clear");
});

test("`load` 가 아예 없어도 터지지 않고 ⟪불러오는 중⟫ 이다", () => {
  const v = aiAnomalyBoxView({ rowCount: 0, load: undefined });
  assert.equal(v.kind, "loading");
  assert.equal(v.allClear, false);
});

// ── 칸 읽기 ────────────────────────────────────────────────────────────────

test("`unavailable` 은 글자인 원소만 세고, 배열이 아니면 0개다", () => {
  assert.deepEqual(anomalyUncheckedCodes({ unavailable: ["005930", " ", 7, null, " 000660 "] }),
    ["005930", "000660"]);
  for (const bad of [null, {}, { unavailable: "005930" }, [], 3]) {
    assert.deepEqual(anomalyUncheckedCodes(bad), []);
  }
});

test("`total_anomalies` 를 모르면 `null` 이다 — 0 으로 바꿔 적지 않는다", () => {
  assert.equal(anomalyServerTotal({ total_anomalies: 9 }), 9);
  assert.equal(anomalyServerTotal({ total_anomalies: 0 }), 0);
  for (const bad of [{}, { total_anomalies: "9" }, { total_anomalies: NaN }, null]) {
    assert.equal(anomalyServerTotal(bad), null);
  }
});

test("`source` 가 `unavailable` 일 때만 ⟪못 살펴봤다⟫ 다", () => {
  assert.equal(anomalyNotChecked({ source: "unavailable" }), true);
  assert.equal(anomalyNotChecked({ source: "fdr" }), false);
  assert.equal(anomalyNotChecked({}), false);
  assert.equal(anomalyNotChecked(null), false);
});

// ── ⑶ 백엔드가 정말로 그 칸을 보낸다 ───────────────────────────────────────

test("백엔드 `/anomalies` 가 `source`·`unavailable`·`total_anomalies` 를 보낸다", () => {
  const block = ROUTE.slice(ROUTE.indexOf('@router.get("/anomalies")'));
  const body = block.slice(0, block.indexOf("# ── /api/ai/optimization/history"));
  assert.match(body, /"source": "fdr" if stocks else "unavailable"/);
  assert.match(body, /"unavailable": unavailable/);
  assert.match(body, /"total_anomalies": len\(all_anomalies\)/);
  // ★한 종목도 못 받으면 감지를 아예 돌리지 않는다★ — 그 회의 `anomalies: []` 는
  //   ⟪이상 없음⟫ 이 아니라 ⟪살펴보지 않음⟫ 이다(이 조각이 없앤 거짓말).
  assert.match(body, /detect_batch\([^)]*\) if stocks else \[\]/);
});

// ── ⑷ 배선 ─────────────────────────────────────────────────────────────────

test("화면이 그 한 벌을 부르고, 실패 사정을 버리지 않는다", () => {
  assert.match(SCREEN, /aiAnomalyBoxView\(\{ rowCount: anomalies\.length, load: anomalyLoad \}\)/);
  assert.match(SCREEN, /setAnomalyLoad\(\{ kind: "ok", raw: anomalyData\.value \}\)/);
  assert.match(SCREEN, /setAnomalyLoad\(\{\s*kind: "failed"/);
  // 상태코드를 버리지 않는다(`apiFetch` 가 던지는 오류에 실어 보낸다).
  assert.match(SCREEN, /err\.status = res\.status/);
});

test("★화면에 ⟪조건 없는 초록 글자⟫ 가 0곳이다★", () => {
  const box = SCREEN.slice(SCREEN.indexOf('🔍 이상 감지 알림'));
  const card = box.slice(0, box.indexOf("🧭 시장 감성"));
  // 종전의 그 한 줄(조건 없이 초록 ✓)이 돌아오면 빨강이 된다.
  assert.equal(/text-\[#00cc88\]">✓ 현재 이상 감지 없음/.test(card), false);
  assert.match(card, /anomalyBox\.allClear \? "text-\[#00cc88\]" : "text-\[#9999bb\]"/);
  assert.match(card, /anomalyBox\.allClear \? "✓ " : ""/);
});
