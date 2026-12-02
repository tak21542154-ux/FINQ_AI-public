/**
 * statusBarView.contract.test.mjs — 하단 상태바가 ★모르는 것을 수로 적지 않고★,
 * ★실재하는 라우트★ 를 두드린다는 계약(§178).
 *
 * 실행: node --test "__tests__/statusBarView.contract.test.mjs"
 *
 * ★무엇을 지키는가★
 *  ⑴ 지수 — 잰 값이 아니면 수를 0글자 적고 `—` 와 사유를 쥔다(⟪잰 0⟫ 은 그대로 적는다).
 *  ⑵ 색 — 모르는 회에 ⟪상승 빨강⟫ 이 0건이다.
 *  ⑶ 브리지 — `ok && connected` 일 때만 「연결됨」 이다(앱의 한 벌과 같은 규칙).
 *  ⑷ 라우트 — 화면이 두드리는 주소가 ★브릿지 소스에 실재한다★. `/market` 은 0건이다.
 *  ⑸ 배선 — 화면이 그 한 벌을 부르고, 글자·색·씨앗값 0 을 제가 짓지 않는다.
 *  ⑹ 컴플라이언스 — 이 글자들에 금지표현이 0건이다.
 */
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

import {
  BRIDGE_HEALTH_PATH,
  INDEX_UNKNOWN_TEXT,
  INDEX_UNMEASURED_NOTE,
  MARKET_INDICES_ROUTE,
  UP_COLOR,
  NEUTRAL_COLOR,
  marketIndexView,
  marketIndicesView,
  bridgeLinkView,
} from "../src/lib/statusBarView.ts";

const HERE = dirname(fileURLToPath(import.meta.url));
const read = (...p) => readFileSync(join(HERE, "..", ...p), "utf8");
const SCREEN = read("src", "components", "StatusBar.tsx");
const APP = read("src", "App.tsx");
const BRIDGE = read("..", "broker_bridge", "bridge_server.py");
const BRIDGE_API = read("src", "lib", "bridgeApi.ts");
const STORE = read("src", "lib", "marketIndicesStore.ts");
const HOOK = read("src", "hooks", "useMarketIndices.ts");
const MARKET_PY = read("..", "alpha-backend", "app", "api", "routes", "market.py");
const SCHEMAS_PY = read("..", "alpha-backend", "app", "schemas", "schemas.py");

// ── ⑴ 지수 — 잰 값이 아니면 수를 적지 않는다 ────────────────────────────

test("잰 적 없는 지수는 `0.00` 이 아니라 `—` 다", () => {
  // 종전 결함: 씨앗값 {0,0,0} 이 그대로 그려져 `KOSPI 0.00 ▲0.00 (+0.00%)` 였다.
  for (const idx of [null, undefined]) {
    const v = marketIndexView(idx);
    assert.equal(v.known, false);
    assert.equal(v.valueText, INDEX_UNKNOWN_TEXT);
    assert.equal(v.changeText, "");
    assert.equal(v.rateText, "");
  }
});

test("셋 중 하나라도 수가 아니면 통째로 모른다", () => {
  const bad = [
    { value: NaN, change: 0, changeRate: 0 },
    { value: 2500, change: Infinity, changeRate: 0 },
    { value: 2500, change: 1, changeRate: null },
    { value: "2500", change: 1, changeRate: 0.1 },
    { value: 2500, change: undefined, changeRate: 0.1 },
  ];
  for (const idx of bad) {
    assert.equal(marketIndexView(idx).known, false, JSON.stringify(idx));
    assert.equal(marketIndexView(idx).valueText, INDEX_UNKNOWN_TEXT);
  }
});

test("모르는 회에는 사유를 쥐고, 아는 회에는 사유가 0글자다", () => {
  assert.equal(marketIndexView(null).title, INDEX_UNMEASURED_NOTE);
  assert.equal(marketIndexView({ value: 2500, change: 1, changeRate: 0.04 }).title, "");
});

test("⟪잰 0⟫(보합)은 삼키지 않는다 — 종전 글자 그대로 적는다", () => {
  const v = marketIndexView({ value: 2500.5, change: 0, changeRate: 0 });
  assert.equal(v.known, true);
  assert.equal(v.valueText, "2500.50");
  assert.equal(v.changeText, "▲0.00");
  assert.equal(v.rateText, "(+0.00%)");
});

test("상승·하락 글자와 소수 두 자리가 종전과 같다", () => {
  const up = marketIndexView({ value: 2500, change: 12.345, changeRate: 0.496 });
  assert.equal(up.valueText, "2500.00");
  assert.equal(up.changeText, "▲12.35");
  assert.equal(up.rateText, "(+0.50%)");
  const down = marketIndexView({ value: 700, change: -3.21, changeRate: -0.456 });
  assert.equal(down.changeText, "▼3.21");
  assert.equal(down.rateText, "(-0.46%)");
});

// ── ⑵ 색 — 모르는 회에 상승 빨강이 0건 ──────────────────────────────────

test("모르는 회의 색은 중립이다 — ⟪상승 빨강⟫ 으로 떨어지지 않는다", () => {
  assert.equal(marketIndexView(null).color, NEUTRAL_COLOR);
  assert.notEqual(marketIndexView(null).color, UP_COLOR);
  // 아는 회의 색은 종전 그대로다.
  assert.equal(marketIndexView({ value: 1, change: 1, changeRate: 1 }).color, UP_COLOR);
});

// ── ⑶ 브리지 — `ok && connected` 일 때만 연결됨 ─────────────────────────

test("붙은 회에만 「브리지 연결됨」 이다", () => {
  const v = bridgeLinkView(true, { ok: true, connected: true });
  assert.equal(v.kind, "connected");
  assert.equal(v.label, "브리지 연결됨");
  assert.equal(v.pulse, true);
});

test("브릿지는 떴지만 OCX 로그인 전이면 ⟪연결됨⟫ 이라고 적지 않는다", () => {
  const v = bridgeLinkView(true, { ok: true, connected: false });
  assert.equal(v.kind, "idle");
  assert.notEqual(v.label, "브리지 연결됨");
  assert.equal(v.pulse, false);
});

test("브릿지가 ⟪실패도 200⟫ 으로 답한 회를 ⟪연결됨⟫ 으로 읽지 않는다", () => {
  // 본문의 ok 를 안 읽으면 여기서 「연결됨」 이 된다.
  for (const body of [{ ok: false, error: "not connected" }, {}, null, "nope"]) {
    assert.notEqual(bridgeLinkView(true, body).kind, "connected", JSON.stringify(body));
  }
});

test("닿지 못한 회는 「브리지 끊김」 이고 사유를 쥔다", () => {
  const v = bridgeLinkView(false, null);
  assert.equal(v.kind, "unreachable");
  assert.equal(v.label, "브리지 끊김");
  assert.ok(v.title.length > 0);
});

test("세 갈래가 저마다 다른 사유를 쥔다 — 한 문장으로 뭉개지 않는다", () => {
  const t = [
    bridgeLinkView(false, null).title,
    bridgeLinkView(true, { ok: true, connected: false }).title,
    bridgeLinkView(true, { ok: true, connected: true }).title,
  ];
  assert.equal(new Set(t).size, 3);
});

test("판정 규칙이 앱의 한 벌(`bridgeApi.checkBridge`)과 같다", () => {
  // 그 한 벌이 `ok && connected` 를 쓴다 — 바뀌면 이 시험이 빨강이 된다.
  assert.match(BRIDGE_API, /bridgeAvailable\s*=\s*Boolean\(data\.ok\s*&&\s*data\.connected\)/);
});

// ── ⑷ 라우트 — 실재하는 주소를 두드린다 ─────────────────────────────────

test("브릿지에 `/health` 가 실재한다", () => {
  assert.equal(BRIDGE_HEALTH_PATH, "/health");
  assert.ok(BRIDGE.includes('p == "/health"'), "브릿지 GET 갈래에 /health 가 있어야 한다");
});

test("브릿지에 `/market` 라우트는 ★0건★ 이다 — 그래서 화면도 안 부른다", () => {
  assert.equal(BRIDGE.includes('p == "/market"'), false);
  assert.equal(/BRIDGE_URL\}\/market/.test(SCREEN), false, "화면이 없는 라우트를 두드리면 안 된다");
});

// ── ⑸ 배선 — 화면이 한 벌을 부르고 제가 짓지 않는다 ──────────────────────

test("화면이 그 한 벌을 import 해서 쓴다", () => {
  assert.match(SCREEN, /from "@\/lib\/statusBarView"/);
  assert.match(SCREEN, /marketIndexView\(/);
  assert.match(SCREEN, /bridgeLinkView\(/);
  assert.match(APP, /\$\{BRIDGE_URL\}\$\{BRIDGE_HEALTH_PATH\}/);
  assert.doesNotMatch(SCREEN, /\$\{BRIDGE_URL\}\$\{BRIDGE_HEALTH_PATH\}/, "하단 바가 따로 /health 를 두드린다");
});

test("화면에 ⟪씨앗값 0 지수⟫ 가 0개다", () => {
  assert.equal(/DEFAULT_INDEX/.test(SCREEN), false);
  assert.equal(/changeRate:\s*0/.test(SCREEN), false);
});

test("화면이 지수 글자·색·화살표를 제가 짓지 않는다", () => {
  assert.equal(/toFixed\(2\)/.test(SCREEN), false, "수 서식은 한 벌에만 있어야 한다");
  assert.equal(/"▲"/.test(SCREEN), false);
  assert.equal(/"▼"/.test(SCREEN), false);
  // 브리지 라벨도 한 벌에서 온다.
  assert.equal(/"브리지 연결됨"/.test(SCREEN), false);
  assert.equal(/"브리지 끊김"/.test(SCREEN), false);
});

test("모르는 회에 등락 두 칸이 0픽셀이 되도록 조건부로 그린다", () => {
  assert.match(SCREEN, /\{v\.changeText && \(/);
  assert.match(SCREEN, /\{v\.rateText && \(/);
});

// ── ⑹ 컴플라이언스 ──────────────────────────────────────────────────────

test("이 한 벌의 글자에 금지표현이 0건이다", () => {
  const words = ["자동매매", "수익", "보장", "추천", "자문", "일임", "안전", "원금", "공증"];
  const texts = [
    INDEX_UNMEASURED_NOTE,
    bridgeLinkView(false, null).title,
    bridgeLinkView(true, { ok: true, connected: false }).title,
    bridgeLinkView(true, { ok: true, connected: true }).title,
    bridgeLinkView(true, { ok: true, connected: true }).label,
  ].join(" ");
  for (const w of words) assert.equal(texts.includes(w), false, w);
});

// ── ⑦ 지수 — ★서버가 진각부터 싣는 것을 화면이 받아 그린다★ ──────────
//
// ★지어낸 문제가 아니다 · 소스로 셀다★ 종전엔 이 바가 `KOSPI —`·`KOSDAQ —` 를
// 『지수를 받는 경로가 이 앱에 0개』 라는 사유와 함기 영우한 받았는냐 — 그런데
// 백엔드에는 `GET /api/market/indices` 가 ★진각부터★ 있었다. 아무도 물지 않았던 것이다.

test("지수 라우트가 백엔드에 ★실재한다★ — 없는 주소를 두드리지 않는다", () => {
  assert.equal(MARKET_INDICES_ROUTE, "/api/market/indices");
  assert.match(MARKET_PY, /APIRouter\(prefix="\/api\/market"/);
  assert.match(MARKET_PY, /@router\.get\("\/indices"/);
});

test("그 라우트는 로그인을 요구한다 ⇒ 화면은 ★토큰을 싣는 한 벌★ 로 물어본다", () => {
  // 이 단정의 근거는 백엔드 소스다 — 바뀔면 이 시험이 발간이 된다.
  assert.match(MARKET_PY, /def get_indices\(current_user: User = Depends\(get_current_user\)\)/);
  // `6020857cb` 가 ⟪묻는 쪽⟫ 을 화면에서 `lib/marketIndicesStore` 한 벌로 옮겼다 —
  // 위·아래 두 바가 ★한 번의 조회★ 를 나눠 본다. 토큰은 거기서 싣는다.
  assert.match(STORE, /authFetch\(MARKET_INDICES_ROUTE/);
  assert.equal(/authFetch\(MARKET_INDICES_ROUTE/.test(SCREEN), false, "화면이 다시 제가 묻는다");
  // 맨바닥 `fetch` 로 그 경로를 부르는 자리가 0개다(한 건도 나갈 수 없는 호출이 된다).
  for (const src of [SCREEN, STORE, HOOK]) {
    assert.equal(/fetch\(`\$\{API_BASE\}\/api\/market\/indices/.test(src), false);
    // 경로를 손으로 베껴 적지 않는다 — 상수 한 벌만 쓴다.
    assert.equal(src.includes('"/api/market/indices"'), false);
  }
});

test("아직 물어보지 않은 회는 두 칸이 모두 모른다", () => {
  const v = marketIndicesView({ kind: "idle" });
  assert.equal(v.kospi, null);
  assert.equal(v.kosdaq, null);
  assert.equal(v.note, INDEX_UNMEASURED_NOTE);
  assert.equal(v.stale, false);
});

test("사유가 없는 문장은 더 이상 『경로가 없다』 고 말하지 않는다", () => {
  // 그 문장은 라우트가 실재하는 지금 ★거짓★ 이다.
  assert.equal(INDEX_UNMEASURED_NOTE.includes("경로가 아직 없"), false);
  assert.ok(INDEX_UNMEASURED_NOTE.includes("아직 받지 못"));
});

test("못 닿은 회·로그인 전·서버가 못 받은 회가 ★제각각 다른 사유★ 를 적는다", () => {
  const notes = [
    marketIndicesView({ kind: "idle" }).note,
    marketIndicesView({ kind: "network" }).note,
    marketIndicesView({ kind: "http", status: 401, body: null }).note,
    marketIndicesView({ kind: "http", status: 503, body: { detail: "x" } }).note,
    marketIndicesView({ kind: "http", status: 500, body: null }).note,
    marketIndicesView({ kind: "http", status: 200, body: {} }).note,
  ];
  assert.equal(new Set(notes).size, notes.length);
  for (const n of notes) assert.ok(n.length > 0);
});

test("로그인 전(401·403)엔 ★무엇을 하면 보이는지★ 를 적는다", () => {
  for (const status of [401, 403]) {
    const v = marketIndicesView({ kind: "http", status, body: null });
    assert.equal(v.kospi, null);
    assert.ok(v.note.includes("로그인"), v.note);
  }
});

test("서버가 503 으로 답한 회를 수로 적지 않는다", () => {
  // 라우트는 못 받은 회에 ★가짜를 만들지 않고★ 503 을 던진다 — 그 사유를 옮긴다.
  assert.match(MARKET_PY, /status_code=503/);
  const v = marketIndicesView({ kind: "http", status: 503, body: { detail: "시세 연결 안 됨" } });
  assert.equal(v.kospi, null);
  assert.equal(v.kosdaq, null);
});

test("서버가 진 수를 그대로 싣는다 — `change_rate`→`changeRate` 한 글자를 맞춘다", () => {
  const v = marketIndicesView({
    kind: "http",
    status: 200,
    body: {
      kospi: { name: "KOSPI", value: 2501.23, change: -12.34, change_rate: -0.49, volume: 1 },
      kosdaq: { name: "KOSDAQ", value: 701.5, change: 3.2, change_rate: 0.46, volume: 2 },
      updated_at: "2026-10-16T13:00:00",
      stale: false,
    },
  });
  assert.deepEqual(v.kospi, { value: 2501.23, change: -12.34, changeRate: -0.49 });
  assert.deepEqual(v.kosdaq, { value: 701.5, change: 3.2, changeRate: 0.46 });
  assert.equal(v.note, "");
  assert.equal(v.stale, false);
  // 그 값이 그려지는 글자도 종전 한 벌 그대로다.
  const cell = marketIndexView(v.kospi, v.note);
  assert.equal(cell.known, true);
  assert.equal(cell.valueText, "2501.23");
  assert.equal(cell.changeText, "▼12.34");
  assert.equal(cell.rateText, "(-0.49%)");
});

test("서버의 칸 이름이 이 시험이 및어 둔 그것이다", () => {
  // `IndexData` 가 `change_rate` 로 싣는다 — 바뀔면 이 시험이 발간이 된다.
  assert.match(SCHEMAS_PY, /class IndexData\(BaseModel\):[\s\S]{0,200}?change_rate: float/);
  assert.match(SCHEMAS_PY, /class IndicesResponse\(BaseModel\):[\s\S]{0,400}?stale: bool/);
});

test("`stale` 회는 수를 적으면서도 ★지금 값이 아니라고 밝혀 둔다★", () => {
  const v = marketIndicesView({
    kind: "http",
    status: 200,
    body: {
      kospi: { value: 2500, change: 0, change_rate: 0 },
      kosdaq: { value: 700, change: 0, change_rate: 0 },
      stale: true,
    },
  });
  assert.equal(v.stale, true);
  assert.ok(v.note.length > 0);
  // 아는 회에도 그 쪽지가 칸의 `title` 로 간다.
  assert.equal(marketIndexView(v.kospi, v.note).title, v.note);
});

test("HTTP 200 을 『받았다』 로 읽지 않는다 — 본문에 수가 없으면 모른다", () => {
  for (const body of [{}, null, "nope", { kospi: {}, kosdaq: {} },
                      { kospi: { value: "2500", change: 1, change_rate: 1 } }]) {
    const v = marketIndicesView({ kind: "http", status: 200, body });
    assert.equal(v.kospi, null, JSON.stringify(body));
    assert.equal(v.kosdaq, null);
    assert.ok(v.note.length > 0);
  }
});

test("한 칸만 올 회엔 ★올 칸은 그리고★ 모를 칸만 비운다", () => {
  const v = marketIndicesView({
    kind: "http",
    status: 200,
    body: { kospi: { value: 2500, change: 1, change_rate: 0.04 }, kosdaq: { value: null } },
  });
  assert.ok(v.kospi);
  assert.equal(v.kosdaq, null);
  // 모를 칸은 사유가 빈 회에도 종전 문장으로 돌아간다 — 번 칸이 말없이 남지 않는다.
  assert.equal(marketIndexView(v.kosdaq, v.note).title, INDEX_UNMEASURED_NOTE);
});

test("화면이 그 한 벌을 부르고 ★지수 칸에 그 값을 넘긴다★", () => {
  // 판정·글자는 여전히 `marketIndicesView` 한 벌이 낸다 — 부르는 자리만
  // `hooks/useMarketIndices` 로 옮겨졌고(`6020857cb`), 화면은 그 훅을 쓴다.
  assert.match(HOOK, /marketIndicesView\(/);
  assert.match(SCREEN, /useMarketIndices\(\)/);
  assert.equal(/marketIndicesView\(/.test(SCREEN), false, "화면이 해석을 제가 또 짓는다");
  assert.match(SCREEN, /renderIndex\("KOSPI", indices\.kospi, indices\.note\)/);
  assert.match(SCREEN, /renderIndex\("KOSDAQ", indices\.kosdaq, indices\.note\)/);
  // 종전엔 두 칸에 `null` 이 못바힐 듯이 박혀 있었다.
  assert.equal(/renderIndex\("KOSPI", null\)/.test(SCREEN), false);
  assert.equal(/renderIndex\("KOSDAQ", null\)/.test(SCREEN), false);
});

test("지수 사유 글자에 금지표현이 0건이다", () => {
  const words = ["자동매매", "수익", "보장", "추천", "자방", "일임", "안전", "원금", "공증"];
  const texts = [
    marketIndicesView({ kind: "idle" }).note,
    marketIndicesView({ kind: "network" }).note,
    marketIndicesView({ kind: "http", status: 401, body: null }).note,
    marketIndicesView({ kind: "http", status: 503, body: null }).note,
    marketIndicesView({ kind: "http", status: 500, body: null }).note,
    marketIndicesView({ kind: "http", status: 200, body: {} }).note,
    marketIndicesView({
      kind: "http", status: 200,
      body: { kospi: { value: 1, change: 1, change_rate: 1 }, stale: true },
    }).note,
  ].join(" ");
  for (const w of words) assert.equal(texts.includes(w), false, w);
});
