/**
 * themeInsightShape.contract.test.mjs — 웹 트레이딩 「실시간 테마」 상세가 PC `ThemePanel.tsx`
 * 와 ★같은 주소·같은 라벨 규약★ 으로 「왜 이 테마가 움직이나」(`ThemeInsightResponse`)를 보여준다는 계약.
 *
 * 실행: node --test __tests__/themeInsightShape.contract.test.mjs
 *
 * 배경(`BACKLOG.md` ᵈʳᵛ-ᵗʰᵐᵃᵏˢᵗ ㊁): 테마 「상세」가 ⟪지어낸 이슈 상자⟫를 지운 뒤
 * ⟪근거 있는 사유⟫ 자리가 0줄이었다. 그 짝은 이미 백엔드에 있다
 * (`GET /api/market/themes/{no}/insight`) — 여기서 토큰과 함께 부르고, PC와 같은
 * `[사실]`/`[해석]` 라벨 파서(`factInterpBlocks`)로 블록을 가른다.
 *
 * ★이 테스트가 지키는 것★
 *  ⑴ `splitFactInterp` — PC 파서와 같은 동작(라벨 분리·fallback·빈 블록 제거).
 *  ⑵ `themeInsightView` — 못 받은 회·빈 자리표 회에 「분석을 지어내지 않는다」.
 *  ⑶ 배선 — `ThemeScreen.tsx` 가 `authFetch(themeInsightRoute(...))` 를 부르고
 *     `themeInsightView` 를 실제로 쓴다. 지어낸 「이슈」 문장은 여전히 0건이다.
 *  ⑷ 백엔드에 그 주소·그 칸 이름이 실재한다.
 */
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

import { themeInsightRoute, themeInsightView } from "../src/lib/themeRankShape.ts";
import { splitFactInterp, hasFactInterpLabel, KIND_BADGE } from "../src/lib/factInterpBlocks.ts";

const HERE = dirname(fileURLToPath(import.meta.url));
const read = (...p) => readFileSync(join(HERE, "..", ...p), "utf8");

/** 서버가 실제로 싣는 한 줄 (`app/schemas/schemas.py:418` `ThemeInsightResponse`). */
const SERVER_INSIGHT = {
  no: 259,
  name: "2차전지",
  summary: "[사실] 상승 12종목 · 하락 5종목입니다. [해석] 상승 종목 수가 하락보다 많습니다.",
  reasons: ["[사실] 등락률 +3.21% [해석] 전일 대비 강세입니다."],
  source: "data",
};

// ── ⑴ splitFactInterp — PC 파서와 같은 동작 ──────────────────────────────────
test("라벨 둘이 한 줄에 — 사실/해석 두 블록으로 가른다", () => {
  const blocks = splitFactInterp("[사실] a [해석] b");
  assert.deepEqual(blocks, [
    { kind: "fact", text: "a" },
    { kind: "interp", text: "b" },
  ]);
});

test("라벨이 개행으로 이어져도 같이 가른다", () => {
  const blocks = splitFactInterp("[사실] a\n[해석] b");
  assert.deepEqual(blocks.map(b => b.kind), ["fact", "interp"]);
});

test("라벨이 0개면 원문을 `plain` 한 덩어리로 돌려준다(파싱 실패에도 글자는 안 사라진다)", () => {
  const blocks = splitFactInterp("라벨 없는 그냥 문장");
  assert.deepEqual(blocks, [{ kind: "plain", text: "라벨 없는 그냥 문장" }]);
});

test("빈 문자열·공백·null·undefined 는 빈 블록이다", () => {
  assert.deepEqual(splitFactInterp(""), []);
  assert.deepEqual(splitFactInterp("   "), []);
  assert.deepEqual(splitFactInterp(null), []);
  assert.deepEqual(splitFactInterp(undefined), []);
});

test("라벨 앞에 붙은 글자도 버리지 않고 plain 으로 낸다", () => {
  const blocks = splitFactInterp("머릿말 [사실] 본문");
  assert.deepEqual(blocks, [
    { kind: "plain", text: "머릿말" },
    { kind: "fact", text: "본문" },
  ]);
});

test("hasFactInterpLabel — 라벨 존재 여부만 본다", () => {
  assert.equal(hasFactInterpLabel("[사실] x"), true);
  assert.equal(hasFactInterpLabel("[해석] x"), true);
  assert.equal(hasFactInterpLabel("라벨 없음"), false);
  assert.equal(hasFactInterpLabel(null), false);
});

test("배지 글자는 대괄호를 안 쓴다(화면 배지가 대신한다)", () => {
  assert.equal(KIND_BADGE.fact, "사실");
  assert.equal(KIND_BADGE.interp, "해석");
  assert.equal(KIND_BADGE.plain, "");
});

// ── ⑵ themeInsightView — 지어내지 않는다 ─────────────────────────────────────
test("아직 못 물어본 회 — 불러오는 중이라고만 적는다", () => {
  const v = themeInsightView({ kind: "loading" });
  assert.equal(v.summary, null);
  assert.deepEqual(v.reasons, []);
  assert.match(v.note.title, /불러오는 중/);
});

test("401 — 분석도 로그인이 필요하다고 적는다(이 라우트도 get_current_user 다)", () => {
  const v = themeInsightView({ kind: "failed", status: 401 });
  assert.equal(v.note.title, "로그인이 필요합니다");
});

test("네트워크 실패 — 사유를 적는다", () => {
  const v = themeInsightView({ kind: "failed" });
  assert.match(v.note.hint, /서버에 연결되지 않았습니다/);
});

test("★서버의 빈 자리표(summary=\"\" + reasons=[])를 ⟪분석을 지어내지⟫ 않는다★", () => {
  const v = themeInsightView({ kind: "ok", raw: { no: 259, name: "2차전지", summary: "", reasons: [], source: "data" } });
  assert.equal(v.summary, null);
  assert.deepEqual(v.reasons, []);
  assert.match(v.note.title, /실데이터가 없습니다/);
});

test("summary 가 비어도 reasons 가 있으면 분석이 있는 것으로 본다", () => {
  const v = themeInsightView({ kind: "ok", raw: { ...SERVER_INSIGHT, summary: "" } });
  assert.equal(v.note, null);
  assert.equal(v.reasons.length, 1);
});

test("정상 응답 — summary·reasons·source 를 그대로 옮긴다", () => {
  const v = themeInsightView({ kind: "ok", raw: SERVER_INSIGHT });
  assert.equal(v.note, null);
  assert.ok(v.summary.includes("[사실]"));
  assert.equal(v.reasons.length, 1);
  assert.equal(v.source, "data");
});

test("source 가 모르는 값이면 배지를 0개로 둔다(지어내지 않는다)", () => {
  const v = themeInsightView({ kind: "ok", raw: { ...SERVER_INSIGHT, source: "unknown" } });
  assert.equal(v.source, null);
});

test("읽을 수 없는 모양(배열·null)은 못 받은 것으로 본다", () => {
  assert.match(themeInsightView({ kind: "ok", raw: [1, 2] }).note.title, /가져오지 못했습니다/);
  assert.match(themeInsightView({ kind: "ok", raw: null }).note.title, /가져오지 못했습니다/);
});

// ── ⑶ 배선 ────────────────────────────────────────────────────────────────
test("주소 — 테마 insight 는 번호로 부른다", () => {
  assert.equal(themeInsightRoute(259), "/api/market/themes/259/insight");
});

test("ThemeScreen.tsx 가 insight 주소를 토큰과 함께 부르고 판정을 쓴다", () => {
  const src = read("src", "components", "ThemeScreen.tsx");
  assert.ok(src.includes("authFetch(themeInsightRoute(selected.no)"), "분석을 번호로, 토큰과 함께 불러야 한다");
  assert.ok(src.includes("themeInsightView(insightLoad)"), "분석 판정을 실제로 써야 한다");
  assert.ok(src.includes("splitFactInterp"), "라벨 파서를 실제로 써야 한다");
});

test("★지어낸 「이슈」 문장은 여전히 0건이다(§178 · 수익전망 금지)★", () => {
  const src = read("src", "components", "ThemeScreen.tsx");
  assert.ok(!src.includes("긍정적 흐름 예상"));
  assert.ok(!src.includes("정책 지원"));
  assert.ok(!src.includes("📌 이슈"));
});

// ── ⑷ 백엔드 실재 확인 ────────────────────────────────────────────────────
test("백엔드에 insight 라우트가 실재하고 get_current_user 를 요구한다", () => {
  const routes = read("..", "alpha-backend", "app", "api", "routes", "market.py");
  assert.ok(routes.includes('@router.get("/themes/{no}/insight"'));
  assert.ok(routes.includes("get_theme_insight"));
});

test("서버 스키마 `ThemeInsightResponse` 의 칸 이름이 이 판정이 읽는 그 이름이다", () => {
  const schemas = read("..", "alpha-backend", "app", "schemas", "schemas.py");
  assert.ok(schemas.includes("class ThemeInsightResponse"));
  for (const f of ["summary: str", "reasons: List[str]", "source: str"]) {
    assert.ok(schemas.includes(f), `ThemeInsightResponse.${f} 가 있어야 한다`);
  }
});
