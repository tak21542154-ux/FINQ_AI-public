/**
 * bridgeGate.contract.test.mjs — 트레이딩 화면의 ★전면 안내막★ 이
 * ⟪브릿지가 떠 있기만 한 회⟫ 에 걷히지 않고, 사실대로 적는다는 계약(§178).
 *
 * 실행: node --test "__tests__/bridgeGate.contract.test.mjs"
 *
 * ★무엇을 지키는가★
 *  ⑴ 판정 — `ok && connected` 일 때만 막이 걷힌다(`ok:true · connected:false` 는 막이 선다).
 *  ⑵ 글자 — ⟪로그인 전⟫ 에는 「실행해 주세요」·실행 명령이 0건이다(떠 있는데 거짓이 된다).
 *  ⑶ 닫기 — 막이 뷰포트를 통째로 덮으므로 닫을 길이 있다.
 *  ⑷ 배선 — 화면이 그 한 벌을 부르고, 종전의 ⟪또는⟫ 판정·손박음 글자가 0건이다.
 *  ⑸ 실자금 — 이 조각에 주문 경로가 0줄이다.
 *  ⑹ 컴플라이언스 — 이 글자들에 금지표현이 0건이다.
 */
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

import {
  bridgeGateView,
  GATE_DISMISS_LABEL,
  GATE_DISMISS_NOTE,
} from "../src/lib/bridgeGateView.ts";
import { bridgeLinkView } from "../src/lib/statusBarView.ts";

const HERE = dirname(fileURLToPath(import.meta.url));
const read = (...p) => readFileSync(join(HERE, "..", ...p), "utf8");
const APP = read("src", "App.tsx");
const GATE = read("src", "lib", "bridgeGateView.ts");
const BRIDGE = read("..", "broker_bridge", "bridge_server.py");

// ── ⑴ 판정 ──────────────────────────────────────────────────────────────

test("브릿지 프로세스만 떠 있는 회(`ok:true · connected:false`)에 막이 ★선다★", () => {
  // 종전 결함: `Boolean(d.ok || d.connected)` 가 참이 되어 막이 걷혔고,
  // 조회는 전부 `not connected` 인데 고객은 ⟪연결됐다⟫ 고 읽었다.
  const v = bridgeGateView(true, { ok: true, connected: false });
  assert.equal(v.show, true);
  assert.equal(v.kind, "idle");
});

test("닿지 못한 회에 막이 선다", () => {
  const v = bridgeGateView(false, null);
  assert.equal(v.show, true);
  assert.equal(v.kind, "unreachable");
});

test("`ok && connected` 인 회에만 막이 걷힌다", () => {
  const v = bridgeGateView(true, { ok: true, connected: true });
  assert.equal(v.show, false);
  assert.equal(v.kind, "connected");
  assert.equal(v.heading, "");
  assert.equal(v.detail, "");
});

test("판정은 상태바와 ★같은 한 벌★ 이다 — 갈래가 어긋나지 않는다", () => {
  const cases = [
    [false, null],
    [true, null],
    [true, {}],
    [true, { ok: true, connected: false }],
    [true, { ok: false, connected: true }],
    [true, { ok: true, connected: true }],
    [true, { ok: "true", connected: "true" }],
  ];
  for (const [reached, body] of cases) {
    assert.equal(
      bridgeGateView(reached, body).kind,
      bridgeLinkView(reached, body).kind,
      JSON.stringify([reached, body]),
    );
  }
});

// ── ⑵ 글자 ──────────────────────────────────────────────────────────────

test("⟪로그인 전⟫ 에는 「실행해 주세요」·실행 명령이 0건이다", () => {
  const v = bridgeGateView(true, { ok: true, connected: false });
  assert.equal(v.command, "");
  assert.equal(v.detail.includes("실행해 주세요"), false);
  assert.match(v.heading, /로그인/);
  assert.match(v.detail, /로그인/);
});

test("⟪끊김⟫ 에는 종전 글자와 실행 명령이 그대로 있다", () => {
  const v = bridgeGateView(false, null);
  assert.equal(v.heading, "브릿지 연결 대기 중");
  assert.equal(v.detail, "키움 OpenAPI 브릿지를 실행해 주세요");
  assert.equal(v.command, "bridge_server.py --ws");
});

test("브릿지 HTTP 갈래에 ⟪로그인 라우트⟫ 가 0개다 — 그래서 ⟪브릿지 창에서⟫ 라고 적는다", () => {
  assert.equal(/p == "\/login"/.test(BRIDGE), false);
  assert.equal(/p == "\/connect"/.test(BRIDGE), false);
  assert.match(bridgeGateView(true, { ok: true, connected: false }).detail, /브릿지 창/);
});

// ── ⑶ 닫기 ──────────────────────────────────────────────────────────────

test("막이 서는 두 갈래 모두 ⟪닫을 길⟫ 과 사유를 쥔다", () => {
  for (const v of [bridgeGateView(false, null), bridgeGateView(true, { ok: true, connected: false })]) {
    assert.equal(v.dismissLabel, GATE_DISMISS_LABEL);
    assert.equal(v.dismissNote, GATE_DISMISS_NOTE);
  }
});

test("닫기 사유가 ⟪무엇이 비어 있는지⟫ 를 적는다", () => {
  assert.match(GATE_DISMISS_NOTE, /비어 있습니다/);
});

// ── ⑷ 배선 ──────────────────────────────────────────────────────────────

test("화면이 그 한 벌을 import 해서 쓴다", () => {
  assert.match(APP, /from "@\/lib\/bridgeGateView"/);
  // ★그 한 벌이 ⟪그대로⟫ 쓰여야 한다★ 뒤에 덧싴움면(스프레드로 `show` 를 다시 지는 꼴)
  // 판정이 또 갈라진다 — 그래서 ⟪줄 하나가 그것만인지⟫ 를 샀다.
  const gateLines = APP.split(String.fromCharCode(10))
    .map(l => l.trim())
    .filter(l => l.startsWith("const bridgeGate ="));
  assert.deepEqual(gateLines, ["const bridgeGate = bridgeGateView(bridgeReached, bridgeHealth);"]);
  assert.match(APP, /\$\{BRIDGE_URL\}\$\{BRIDGE_HEALTH_PATH\}/);
});

test("종전의 ⟪또는⟫ 판정이 0건이다", () => {
  assert.equal(/d\.ok \|\| d\.connected/.test(APP), false);
  assert.equal(/bridgeConnected/.test(APP), false);
});

test("화면이 막의 글자를 제가 짓지 않는다", () => {
  for (const t of ["브릿지 연결 대기 중", "키움 OpenAPI 브릿지를 실행해 주세요", "bridge_server.py --ws"]) {
    assert.equal(APP.includes(t), false, t);
  }
  assert.match(APP, /\{bridgeGate\.heading\}/);
  assert.match(APP, /\{bridgeGate\.detail\}/);
});

test("막은 `show` 와 ⟪고객이 닫았는가⟫ 두 칸으로만 선다", () => {
  assert.match(APP, /\{bridgeGate\.show && !gateDismissed && \(/);
  assert.match(APP, /setGateDismissed\(true\)/);
  // 갈래가 바뀌면 다시 선다.
  assert.match(APP, /useEffect\(\(\) => \{ setGateDismissed\(false\); \}, \[bridgeGate\.kind\]\)/);
});

// ── ⑸ 실자금 ────────────────────────────────────────────────────────────

test("이 한 벌에 주문 경로가 0줄이다", () => {
  for (const w of ["_LIVE_ORDER_ENABLED", "/order/", "order_buy", "order_sell"]) {
    assert.equal(GATE.includes(w), false, w);
  }
});

// ── ⑹ 컴플라이언스 ──────────────────────────────────────────────────────

test("이 한 벌의 글자에 금지표현이 0건이다", () => {
  const words = ["자동매매", "수익", "보장", "추천", "자문", "일임", "안전", "원금", "공증"];
  const texts = [
    bridgeGateView(false, null),
    bridgeGateView(true, { ok: true, connected: false }),
  ]
    .flatMap(v => [v.heading, v.detail, v.command, v.dismissLabel, v.dismissNote])
    .join(" ");
  for (const w of words) assert.equal(texts.includes(w), false, w);
});
