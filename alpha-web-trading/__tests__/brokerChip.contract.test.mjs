/**
 * brokerChip.contract.test.mjs — 상단 툴바의 ★증권사 점등 칩★ 이 ⟪못 잰 회⟫ 에
 * 직전 값을 들고 서 있지 않고, ★하단 상태바와 같은 한 벌·같은 갈래★ 를 본다는 계약(§178).
 *
 * 실행: node --test "__tests__/brokerChip.contract.test.mjs"
 *
 * ★종전 결함 셋★
 *  ⑴ `checkBrokerSession` 이 `if (res.ok)` 안에서만 상태를 쓰고 `catch {}` 가 비어
 *    있었다 ⇒ 브릿지가 ⟪꺼져도⟫ 칩이 「✅ 연결됨」 으로 영원히 남았다
 *    (같은 화면 하단 상태바는 그 회에 「브리지 끊김」 — 한 화면이 서로 반대를 말했다).
 *  ⑵ 판정이 `data.connected` 뿐이라 이 앱의 한 벌(`ok && connected`)과 갈라져 있었다.
 *  ⑶ 글자를 `data.broker_code` 로 지었는데 `/health` 본문에 그 칸이 ★0건★ 이다.
 *
 * ★무엇을 지키는가★
 *  ⑴ 판정 — `ok && connected` 인 회에만 붙었다고 적는다.
 *  ⑵ 갈래·사유 — 상태바(`bridgeLinkView`)와 ★같은 갈래·같은 문장★ 이다.
 *  ⑶ 글자 — 붙은 회에 어느 증권사인지 적고, 안 붙은 회엔 ⟪할 일⟫ 을 적는다.
 *  ⑷ 배선 — 화면이 그 한 벌을 부르고, 종전의 손박음·빈 `catch` 가 0건이다.
 *  ⑸ 없는 칸 — 브릿지 `/health` 에 `broker_code` 가 0건임을 센다(생기면 빨강).
 *  ⑹ 두 출처 — `BrokerLoginModal` 이 `onSessionChange` 를 부르는 곳이 0건임을 센다.
 *  ⑺ 실자금 — 이 조각에 주문 경로가 0줄이다.
 *  ⑻ 컴플라이언스 — 이 자리 글자에 금지표현이 0건이다.
 */
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

import {
  brokerChipView,
  BRIDGE_BROKER_LABEL,
  CHIP_OFF_LABEL,
  CHIP_OFF_ICON,
  CHIP_ON_ICON,
} from "../src/lib/brokerChipView.ts";
import { bridgeLinkView } from "../src/lib/statusBarView.ts";

const HERE = dirname(fileURLToPath(import.meta.url));
const read = (...p) => readFileSync(join(HERE, "..", ...p), "utf8");
const TOP = read("src", "components", "TopToolbar.tsx");
const APP = read("src", "App.tsx");
const CHIP = read("src", "lib", "brokerChipView.ts");
const MODAL = read("src", "components", "BrokerLoginModal.tsx");
const BRIDGE = read("..", "broker_bridge", "bridge_server.py");

/** 상단 툴바의 ⟪증권사 로그인 버튼⟫ 묶음만 떼어 본다. */
function chipBlock(src) {
  const i = src.indexOf("{/* 증권사 로그인 버튼 */}");
  assert.notEqual(i, -1, "툴바에서 증권사 칩 묶음을 찾지 못했다");
  const j = src.indexOf("{/* 멀티 버튼 */}", i);
  assert.notEqual(j, -1, "증권사 칩 묶음의 끝을 찾지 못했다");
  return src.slice(i, j);
}

// ── ⑴ 판정 ──────────────────────────────────────────────────────────────

test("브릿지 프로세스만 떠 있는 회(`ok:true · connected:false`)에 칩이 ★안 붙었다고★ 적는다", () => {
  const v = brokerChipView(true, { ok: true, connected: false });
  assert.equal(v.connected, false);
  assert.equal(v.kind, "idle");
});

test("★닿지 못한 회★ 에 칩이 내려간다 — 직전 값을 들고 서 있지 않는다", () => {
  // 종전 결함 ⑴: `catch {}` 가 비어 있어 이 회에 아무도 상태를 내리지 않았다.
  const v = brokerChipView(false, null);
  assert.equal(v.connected, false);
  assert.equal(v.kind, "unreachable");
});

test("`ok && connected` 인 회에만 붙었다고 적는다", () => {
  const v = brokerChipView(true, { ok: true, connected: true });
  assert.equal(v.connected, true);
  assert.equal(v.kind, "connected");
});

test("본문의 `ok` 가 거짓이면 `connected:true` 라도 붙지 않았다", () => {
  // 종전 결함 ⑵: `data.connected` 만 읽어서 이 회에 ★초록★ 이 됐다.
  const v = brokerChipView(true, { ok: false, connected: true });
  assert.equal(v.connected, false);
});

test("본문이 비었거나 깨져도 ★붙었다고 말하지 않는다★", () => {
  for (const body of [null, undefined, {}, "", 0, { ok: true }, { connected: true }]) {
    assert.equal(brokerChipView(true, body).connected, false);
  }
});

// ── ⑵ 갈래·사유가 상태바와 같은 한 벌 ─────────────────────────────────────

test("갈래가 하단 상태바와 ★한 글자도 어긋나지 않는다★", () => {
  const cases = [
    [false, null],
    [true, { ok: true, connected: false }],
    [true, { ok: true, connected: true }],
    [true, { ok: false, connected: false }],
  ];
  for (const [reached, body] of cases) {
    assert.equal(brokerChipView(reached, body).kind, bridgeLinkView(reached, body).kind);
  }
});

test("사유(`title`)를 칩이 ★제가 짓지 않는다★ — 상태바와 같은 문장이다", () => {
  const cases = [
    [false, null],
    [true, { ok: true, connected: false }],
    [true, { ok: true, connected: true }],
  ];
  for (const [reached, body] of cases) {
    const v = brokerChipView(reached, body);
    assert.equal(v.title, bridgeLinkView(reached, body).title);
    assert.notEqual(v.title, "", "사유가 비어 있으면 고객이 왜인지 모른다");
  }
});

// ── ⑶ 글자 ──────────────────────────────────────────────────────────────

test("붙은 회에 ★어느 증권사인지★ 적는다 — 「연결됨」 으로 뭉개지 않는다", () => {
  // 종전 결함 ⑶: `/health` 에 없는 `broker_code` 를 읽어 늘 「연결됨」 이었다.
  const v = brokerChipView(true, { ok: true, connected: true });
  assert.equal(v.label, BRIDGE_BROKER_LABEL);
  assert.equal(v.icon, CHIP_ON_ICON);
  assert.notEqual(v.label, "연결됨");
});

test("안 붙은 두 갈래 모두 ⟪할 일⟫ 을 적는다", () => {
  for (const [reached, body] of [[false, null], [true, { ok: true, connected: false }]]) {
    const v = brokerChipView(reached, body);
    assert.equal(v.label, CHIP_OFF_LABEL);
    assert.equal(v.icon, CHIP_OFF_ICON);
  }
});

// ── ⑷ 배선 ──────────────────────────────────────────────────────────────

test("화면이 그 한 벌을 import 해서 쓴다", () => {
  assert.match(TOP, /import \{ brokerChipView \} from '@\/lib\/brokerChipView'/);
  assert.match(TOP, /brokerChipView\(bridgeReached,\s*bridgeHealth\)/);
});

test("★`catch` 가 비어 있지 않다★ — 닿지 못한 회에도 상태를 내린다", () => {
  const i = APP.indexOf("fetch(`${BRIDGE_URL}${BRIDGE_HEALTH_PATH}`");
  assert.notEqual(i, -1, "App.tsx 에서 브릿지 /health 폴림을 찾지 못했다");
  const fn = APP.slice(i, APP.indexOf("};", i));
  assert.equal(/catch\s*\(\s*\(\s*\)\s*=>\s*\{\s*\}\s*\)/.test(fn), false, "빈 catch 가 남아 있다");
  assert.match(fn, /catch\s*\(\s*\(\s*\)\s*=>\s*\{\s*setBridgeReached\(false\);\s*setBridgeHealth\(null\)/);
});

test("칩 묶음에 ⟪손박음 판정·손박음 글자⟫ 가 0건이다", () => {
  const block = chipBlock(TOP);
  for (const gone of ["brokerConnected", "connectedBroker", "broker_code", "'연결됨'", "'✅'", "'🔐'"]) {
    assert.equal(block.includes(gone), false, `칩 묶음에 ⟪${gone}⟫ 이 남아 있다`);
  }
  assert.match(block, /brokerChip\.(connected|icon|label|title)/);
});

test("종전의 ⟪또는⟫·손박음 상태 칸이 파일 전체에서 0건이다", () => {
  assert.equal(/\bsetBrokerConnected\b/.test(TOP), false);
  assert.equal(/\bsetConnectedBroker\b/.test(TOP), false);
  assert.equal(/data\.broker_code/.test(TOP), false);
});

test("두드리는 주소는 종전과 같은 `/health` 하나이고 ★상수★ 로 쓴다 — 새 조회 0회", () => {
  assert.match(APP, /\$\{BRIDGE_URL\}\$\{BRIDGE_HEALTH_PATH\}/);
  assert.equal((APP.match(/\$\{BRIDGE_URL\}\$\{BRIDGE_HEALTH_PATH\}/g) || []).length, 1, "브릿지 /health 폴림이 여러 곳이다");
  assert.doesNotMatch(TOP, /\$\{BRIDGE_URL\}\$\{BRIDGE_HEALTH_PATH\}/, "툴 바가 따로 /health 를 두드린다");
  // 멈춘 브릿지에 영원히 매달리지 않는다(상태바와 같은 2초).
  assert.match(APP, /AbortSignal\.timeout\(2000\)/);
  assert.match(APP, /setInterval\(checkBridge,\s*5000\)/);
});

// ── ⑸ 없는 칸 ───────────────────────────────────────────────────────────

test("브릿지 `/health` 본문에 `broker_code` 가 ★0건★ 이다", () => {
  // 생기는 날 이 시험이 먼저 빨강이 된다 — 그때 칩이 그 이름을 읽게 고치면 된다.
  assert.equal((BRIDGE.match(/broker_code/g) || []).length, 0);
});

// ── ⑹ 두 출처 ───────────────────────────────────────────────────────────

test("`BrokerLoginModal` 이 `onSessionChange` 를 부르는 곳이 ★0건★ 이다", () => {
  // 부르기 시작하면 ⟪백엔드 세션⟫ 과 ⟪브릿지 /health⟫ 두 출처가 한 칸을 덮어써서
  // 칩이 30초마다 뒤집힌다 — 그날 이 시험이 먼저 빨강이 된다.
  assert.equal(/onSessionChange\s*(\?\.)?\s*\(/.test(MODAL), false);
  assert.equal(/_onSessionChange\s*(\?\.)?\s*\(/.test(MODAL), false);
  // 그래서 툴바도 그 콜백을 넘기지 않는다.
  assert.equal(/onSessionChange=/.test(TOP), false);
});

// ── ⑺ 실자금 ────────────────────────────────────────────────────────────

test("이 조각에 ★주문 경로가 0줄★ 이다", () => {
  for (const word of ["/order", "_LIVE_ORDER_ENABLED", "send_order", "sendOrder"]) {
    assert.equal(CHIP.includes(word), false, `브릿지 칩 한 벌에 ⟪${word}⟫ 가 있다`);
  }
});

// ── ⑻ 컴플라이언스 ──────────────────────────────────────────────────────

test("칩 글자에 금지표현이 0건이다", () => {
  const texts = [
    BRIDGE_BROKER_LABEL,
    CHIP_OFF_LABEL,
    brokerChipView(false, null).title,
    brokerChipView(true, { ok: true, connected: false }).title,
    brokerChipView(true, { ok: true, connected: true }).title,
  ].join(" ");
  for (const banned of ["자동매매", "수익보장", "원금보장", "투자자문", "일임"]) {
    assert.equal(texts.includes(banned), false, `금지표현 ⟪${banned}⟫`);
  }
});

