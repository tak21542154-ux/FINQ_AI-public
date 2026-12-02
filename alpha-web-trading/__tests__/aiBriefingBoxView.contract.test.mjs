/**
 * aiBriefingBoxView.contract.test.mjs — 「📊 오늘 시장 브리핑」·「📈 AI 분석 종목」 두
 * 상자는 ★살펴봤을 때만★ 「데이터 없음」·「추천 종목 없음」 이라고 말한다는 계약(§178).
 *
 * 실행: node --test "__tests__/aiBriefingBoxView.contract.test.mjs"
 *
 * ★무엇을 지키는가★
 *  ⑴ 여섯 갈래 — 그릴 것 있음 · 불러오는 중 · 못 받음 · 서버가 못 살펴봄 ·
 *     본문 꼴 모름 · 정말 0개.
 *  ⑵ ★종전 글자(「데이터 없음」·「추천 종목 없음」)는 ⟪정말 0개⟫ 인 회에만★.
 *  ⑶ ⟪일부만 살펴본⟫ 회의 범위를 서버가 적어 보낸 `unavailable[]` 로만 적는다.
 *  ⑷ 백엔드 대조 — `source: "unavailable"`·`unavailable`·`top_recommendations` 가
 *     정말로 그 라우트가 보내는 칸이다(`app/api/routes/ai.py`).
 *  ⑸ 배선 — 화면이 그 한 벌을 부르고, 실패 사정을 버리지 않는다.
 */
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

import {
  aiBriefingBoxView,
  briefingUncheckedCodes,
  briefingNotChecked,
  briefingShapeKnown,
  briefingNoteLoading,
  briefingNoteFailed,
  briefingNoteNotChecked,
  briefingNoteShapeUnknown,
  briefingNoteEmpty,
} from "../src/lib/aiBriefingBoxView.ts";

const HERE = dirname(fileURLToPath(import.meta.url));
const read = (...p) => readFileSync(join(HERE, "..", ...p), "utf8");
const SCREEN = read("src", "components", "AIReport.tsx");
const ROUTE = read("..", "alpha-backend", "app", "api", "routes", "ai.py");

/** 서버가 ⟪한 종목도 못 받은⟫ 회에 보내는 본문(`ai.py:169~177` 그대로). */
const RAW_UNAVAILABLE = {
  generated_at: "2026-10-17T00:00:00+00:00",
  source: "unavailable",
  notice: "시세 실데이터를 가져오지 못했습니다 — 추정치로 대체하지 않습니다.",
  unavailable: ["005930", "000660", "035420", "051910", "005380"],
  top_recommendations: [],
  anomalies: [],
};

/** 성공한 회(추천 0건 · 일부 종목은 시세를 못 받음). */
const RAW_OK_EMPTY = {
  report_date: "2026-10-17",
  market_sentiment: "BEARISH",
  top_recommendations: [],
  sector_highlights: [],
  summary: "",
  source: "fdr",
  unavailable: ["051910", "005380"],
};

const BOXES = ["briefing", "stocks"];

// ── ⑴⑵ 갈래 판정 ───────────────────────────────────────────────────────────

test("그릴 것이 있으면 안내를 그리지 않는다 — ⟪데이터가 플래그보다 먼저⟫", () => {
  for (const box of BOXES) {
    const v = aiBriefingBoxView({
      hasContent: true,
      load: { kind: "failed", status: 500 },
      box,
    });
    assert.equal(v.kind, "rows");
    assert.equal(v.text, "");
  }
});

test("불러오는 중인 회는 ⟪없다⟫ 고 말하지 않는다", () => {
  for (const box of BOXES) {
    const v = aiBriefingBoxView({ hasContent: false, load: { kind: "loading" }, box });
    assert.equal(v.kind, "loading");
    assert.equal(v.text, briefingNoteLoading(box));
    assert.equal(v.text.includes("없음"), false);
  }
});

test("못 받은 회는 상태코드를 적고 ⟪없다⟫ 고 말하지 않는다", () => {
  for (const box of BOXES) {
    const v = aiBriefingBoxView({
      hasContent: false,
      load: { kind: "failed", status: 401 },
      box,
    });
    assert.equal(v.kind, "failed");
    assert.equal(v.text, `${briefingNoteFailed(box)} (HTTP 401)`);
    assert.equal(v.text.includes("없음"), false);
  }
});

test("상태코드를 모르면 지어내지 않는다 — 꼬리가 0글자다", () => {
  const v = aiBriefingBoxView({
    hasContent: false,
    load: { kind: "failed", status: null },
    box: "stocks",
  });
  assert.equal(v.text, briefingNoteFailed("stocks"));
  assert.equal(/HTTP/.test(v.text), false);
});

test("★서버가 ⟪한 종목도 못 살펴봤다⟫ 고 말한 HTTP 200 은 ⟪없다⟫ 가 아니다★", () => {
  for (const box of BOXES) {
    const v = aiBriefingBoxView({
      hasContent: false,
      load: { kind: "ok", raw: RAW_UNAVAILABLE },
      box,
    });
    assert.equal(v.kind, "notChecked");
    assert.equal(v.text, briefingNoteNotChecked(box));
    assert.equal(v.text.includes("없음"), false);
    // 빠진 종목 다섯을 서버가 적어 보냈다 — 그 범위를 꼬리말에 적는다.
    assert.match(v.note, /살펴보지 못한 종목 5개: 005930, 000660, 035420, 051910, 005380/);
  }
});

test("본문 꼴을 모르는 200 도 ⟪없다⟫ 가 아니다(프록시 HTML·빈 본문)", () => {
  for (const raw of ["<html>502</html>", null, [], {}, 42]) {
    const v = aiBriefingBoxView({ hasContent: false, load: { kind: "ok", raw }, box: "briefing" });
    assert.equal(v.kind, "shapeUnknown");
    assert.equal(v.text, briefingNoteShapeUnknown("briefing"));
  }
});

test("★종전 글자는 ⟪살펴봤고 0개⟫ 인 회에만 선다★", () => {
  const b = aiBriefingBoxView({ hasContent: false, load: { kind: "ok", raw: RAW_OK_EMPTY }, box: "briefing" });
  const s = aiBriefingBoxView({ hasContent: false, load: { kind: "ok", raw: RAW_OK_EMPTY }, box: "stocks" });
  assert.equal(b.kind, "empty");
  assert.equal(s.kind, "empty");
  // ⟪한 글자도 바꾸지 않았다⟫ — 종전 화면의 그 글자다.
  assert.equal(b.text, "데이터 없음");
  assert.equal(s.text, "추천 종목 없음");
  assert.equal(briefingNoteEmpty("briefing"), "데이터 없음");
  assert.equal(briefingNoteEmpty("stocks"), "추천 종목 없음");
});

test("⟪일부만 살펴본⟫ 회는 0건인 회에도·줄이 있는 회에도 그 범위를 적는다", () => {
  const empty = aiBriefingBoxView({ hasContent: false, load: { kind: "ok", raw: RAW_OK_EMPTY }, box: "stocks" });
  assert.match(empty.note, /살펴보지 못한 종목 2개: 051910, 005380/);
  const rows = aiBriefingBoxView({ hasContent: true, load: { kind: "ok", raw: RAW_OK_EMPTY }, box: "stocks" });
  assert.equal(rows.kind, "rows");
  assert.match(rows.note, /살펴보지 못한 종목 2개/);
});

test("`load` 가 없으면 ⟪불러오는 중⟫ 이다 — ⟪없다⟫ 로 떨어지지 않는다", () => {
  const v = aiBriefingBoxView({ hasContent: false, load: undefined, box: "stocks" });
  assert.equal(v.kind, "loading");
});

// ── ⑶ 칸 읽기 ──────────────────────────────────────────────────────────────

test("`unavailable` 에서 ⟪글자인 종목코드⟫ 만 꺼낸다", () => {
  assert.deepEqual(briefingUncheckedCodes({ unavailable: ["005930", " 000660 ", "", 7, null] }), [
    "005930",
    "000660",
  ]);
  assert.deepEqual(briefingUncheckedCodes({ unavailable: "005930" }), []);
  assert.deepEqual(briefingUncheckedCodes(null), []);
});

test("`source` 가 `unavailable` 일 때만 ⟪못 살펴봤다⟫ 다", () => {
  assert.equal(briefingNotChecked({ source: "unavailable" }), true);
  assert.equal(briefingNotChecked({ source: "fdr" }), false);
  assert.equal(briefingNotChecked({}), false);
});

test("브리핑 꼴은 `source`·`top_recommendations`·구버전 `recommendations` 로 센다", () => {
  assert.equal(briefingShapeKnown({ source: "fdr" }), true);
  assert.equal(briefingShapeKnown({ top_recommendations: [] }), true);
  assert.equal(briefingShapeKnown({ recommendations: [] }), true);
  assert.equal(briefingShapeKnown({ anything: 1 }), false);
  assert.equal(briefingShapeKnown([]), false);
});

// ── ⑷ 백엔드가 정말로 그 칸을 보낸다 ───────────────────────────────────────

test("백엔드 `/report/morning` 이 `source`·`unavailable`·`top_recommendations` 를 보낸다", () => {
  const block = ROUTE.slice(ROUTE.indexOf('@router.get("/report/morning")'));
  const body = block.slice(0, block.indexOf("# ── /api/ai/report/closing"));
  // ★한 종목도 못 받으면 추천·이상감지를 아예 돌리지 않는다★ — 그 회의
  //   `top_recommendations: []` 는 ⟪추천 없음⟫ 이 아니라 ⟪살펴보지 않음⟫ 이다.
  assert.match(body, /"source": "unavailable"/);
  assert.match(body, /"top_recommendations": \[\]/);
  assert.match(body, /"unavailable": unavailable/);
  assert.match(body, /unavailable = \[c for c in codes if c not in ohlcv\]/);
  // 성공한 회에도 ⟪빠진 종목⟫ 을 적어 보낸다(부분 범위).
  assert.match(body, /briefing\["unavailable"\] = unavailable/);
  assert.match(body, /briefing\["source"\] = "fdr"/);
});

// ── ⑸ 배선 ─────────────────────────────────────────────────────────────────

test("화면이 그 한 벌을 두 상자에 부르고, 실패 사정을 버리지 않는다", () => {
  assert.match(SCREEN, /aiBriefingBoxView\(\{[\s\S]{0,200}?box: "briefing",/);
  assert.match(SCREEN, /aiBriefingBoxView\(\{[\s\S]{0,200}?box: "stocks",/);
  assert.match(SCREEN, /setBriefingLoad\(\{ kind: "ok", raw: briefingData\.value \}\)/);
  assert.match(SCREEN, /setBriefingLoad\(\{\s*kind: "failed"/);
  // 상태코드를 버리지 않는다(`apiFetch` 가 던지는 오류에 실어 보낸다).
  assert.match(SCREEN, /err\.status = res\.status/);
});

test("★화면에 ⟪조건 없는 「없음」 글자⟫ 가 0곳이다★", () => {
  // ★상자 머리글로 자른다★ 화면 윗머리 주석에도 같은 낱말이 있어 `indexOf` 만으로는
  //   빈 조각이 잘린다(이 시험이 한 번 걸렸다).
  const start = SCREEN.indexOf('<Card title="📊 오늘 시장 브리핑">');
  const end = SCREEN.indexOf('<Card title="🔍 이상 감지 알림">');
  assert.ok(start > 0 && end > start, "두 상자의 머리글을 찾지 못했다");
  const card = SCREEN.slice(start, end);
  // 종전의 그 두 줄(손으로 박은 「데이터 없음」·「추천 종목 없음」)이 돌아오면 빨강이 된다.
  assert.equal(/>데이터 없음</.test(card), false);
  assert.equal(/>추천 종목 없음</.test(card), false);
  assert.match(card, /\{briefingBox\.text\}/);
  assert.match(card, /\{stocksBox\.text\}/);
});
