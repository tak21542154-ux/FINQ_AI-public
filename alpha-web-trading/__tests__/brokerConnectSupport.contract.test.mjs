/**
 * brokerConnectSupport.contract.test.mjs — 웹 「증권사 API 연결」 화면이
 * ★붙을 수 없는 증권사⟫ 를 그렇게 적는다는 계약(§178).
 *
 * 실행: node --test "__tests__/brokerConnectSupport.contract.test.mjs"
 *
 * ★무엇을 지키는가★
 *  ⑴ 판정 — 백엔드가 ⟪닿을 곳이 없다⟫ 고 못박은 여덟 id 에만 못 붙는다고 적는다.
 *  ⑵ 백엔드 대조 — 그 여덟이 `unified_registry.STOCK_NO_ENDPOINT` 와 ★같은 집합★ 이다
 *     ⇒ 어댑터가 붙는 날(그 표에서 빠지는 날) ★빨강★ 이 되어 이 고지를 거두게 한다.
 *  ⑶ PC 대조 — 글자를 새로 짓지 않았다. 문장·꼬리표가 PC `brokerSupport.ts` 의 것과 같다.
 *  ⑷ 배선 — 화면이 그 한 벌을 부르고, 글자를 제가 짓지 않는다.
 *     그리고 ★고를 수 있던 증권사 열이 한 줄도 줄지 않았다★(막지 않는다).
 *  ⑸ 컴플라이언스 — 이 고지에 '자동매매'·수익보장·투자자문 어휘가 0건이다.
 */
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

import {
  brokerConnectSupport,
  BROKER_UNSUPPORTED_BADGE,
  OCX_KIWOOM_ONLY_BROKER_IDS,
  OCX_KIWOOM_ONLY_NOTE,
} from "../src/lib/brokerConnectSupport.ts";

const HERE = dirname(fileURLToPath(import.meta.url));
const read = (...p) => readFileSync(join(HERE, "..", ...p), "utf8");
const SCREEN = read("src", "components", "BrokerSetup.tsx");
const PY = read("..", "alpha-backend", "app", "adapters", "unified_registry.py");
const PC = read("..", "alpha-desktop", "src", "lib", "brokerSupport.ts");

// ── ⑴ 판정 ────────────────────────────────────────────────────────────────────

test("백엔드가 못박은 여덟 id 는 ⟪못 붙는다⟫ 고 적는다", () => {
  for (const id of OCX_KIWOOM_ONLY_BROKER_IDS) {
    const r = brokerConnectSupport(id, "삼성증권");
    assert.equal(r.connectable, false, id);
    assert.equal(r.badge, BROKER_UNSUPPORTED_BADGE, id);
    assert.ok(r.note.includes(OCX_KIWOOM_ONLY_NOTE), id);
  }
});

test("붙는 증권사에는 ★한 글자도★ 안 적는다 — 0픽셀이다", () => {
  for (const id of ["kiwoom", "hantu", "ebest", "toss", "db", "mock"]) {
    const r = brokerConnectSupport(id, "키움증권");
    assert.equal(r.connectable, true, id);
    assert.equal(r.badge, "", id);
    assert.equal(r.note, "", id);
  }
});

test("모르는 id·빈 값은 ⟪막지 않는다⟫ — 근거 없이 안 된다고 말하지 않는다", () => {
  for (const id of ["", "   ", null, undefined, "처음보는증권"]) {
    assert.equal(brokerConnectSupport(id, "이름").connectable, true, String(id));
    assert.equal(brokerConnectSupport(id, "이름").note, "", String(id));
  }
});

test("대소문자·공백이 섞여 들어와도 같은 판정이다", () => {
  for (const id of [" Samsung ", "MIRAE", "NhQv", "CYBOS"]) {
    assert.equal(brokerConnectSupport(id, "증권사").connectable, false, id);
  }
});

test("이름을 못 받은 회는 이름을 지어내지 않는다 — 머리말 없이 사유만 적는다", () => {
  for (const name of ["", "  ", null, undefined]) {
    assert.equal(brokerConnectSupport("samsung", name).note, OCX_KIWOOM_ONLY_NOTE, String(name));
  }
  assert.equal(brokerConnectSupport("samsung", "삼성증권").note, `삼성증권 는 ${OCX_KIWOOM_ONLY_NOTE}`);
});

// ── ⑵ 백엔드 대조 — 어댑터가 붙는 날 빨강이 된다 ──────────────────────────────

test("여덟 id 가 백엔드 `STOCK_NO_ENDPOINT` 와 ★같은 집합★ 이다", () => {
  const m = PY.match(/STOCK_NO_ENDPOINT\s*=\s*\{([\s\S]*?)\}/);
  assert.ok(m, "백엔드에서 STOCK_NO_ENDPOINT 를 못 찾았다 — 표가 옮겨졌다면 이 시험부터 고쳐라");
  const backend = (m[1].match(/"([a-z]+)"/g) || []).map((s) => s.replace(/"/g, ""));
  assert.deepEqual([...backend].sort(), [...OCX_KIWOOM_ONLY_BROKER_IDS].sort());
});

test("백엔드가 그 표에 걸리면 어댑터를 ⟪None 으로⟫ 돌려준다는 근거가 그 파일에 있다", () => {
  assert.ok(PY.includes("if bt in cls.STOCK_NO_ENDPOINT:"));
});

test("화면이 세우는 네 증권사가 전부 그 표 안이다 — 하나라도 빠지면 그 칸이 침묵한다", () => {
  for (const id of ["nh", "samsung", "mirae", "daishin"]) {
    assert.ok(SCREEN.includes(`id: '${id}'`), `화면에 ${id} 가 없다`);
    assert.equal(brokerConnectSupport(id, "증권사").connectable, false, id);
  }
});

// ── ⑶ PC 대조 — 글자를 새로 짓지 않았다 ──────────────────────────────────────

test("사유 문장이 PC `brokerSupport.ts` 의 그것과 ⟪글자까지⟫ 같다", () => {
  // PC 는 문자열을 `+` 로 이어 적는다 — 토막을 떼어 이어 붙여 견준다.
  const block = PC.slice(PC.indexOf("const OCX_KIWOOM_ONLY: BrokerSupport"));
  const body = block.slice(0, block.indexOf("\n}"));
  const joined = (body.match(/'([^']*)'/g) || []).map((s) => s.slice(1, -1)).join("");
  assert.ok(joined.includes("아직 연동되지 않았습니다"), "PC 문장을 못 떴다");
  assert.ok(joined.includes(OCX_KIWOOM_ONLY_NOTE), "PC 문장과 웹 문장이 갈라졌다");
});

test("꼬리표가 PC 와 같은 글자다", () => {
  assert.ok(PC.includes(`badge: '${BROKER_UNSUPPORTED_BADGE}'`));
});

test("여덟 id 목록이 PC `OCX_KIWOOM_ONLY_BROKER_IDS` 와 같다", () => {
  const block = PC.slice(PC.indexOf("export const OCX_KIWOOM_ONLY_BROKER_IDS"));
  const body = block.slice(0, block.indexOf("as const"));
  const pcIds = (body.match(/'([a-z]+)'/g) || []).map((s) => s.slice(1, -1));
  assert.deepEqual([...pcIds].sort(), [...OCX_KIWOOM_ONLY_BROKER_IDS].sort());
});

// ── ⑷ 배선 ───────────────────────────────────────────────────────────────────

test("화면이 그 한 벌을 부른다", () => {
  assert.ok(SCREEN.includes("from '@/lib/brokerConnectSupport'"));
  assert.ok(SCREEN.includes("brokerConnectSupport(broker?.id, broker?.name)"));
});

test("화면이 사유 문장을 제가 짓지 않는다 — 손박음 0건", () => {
  assert.ok(!SCREEN.includes("아직 연동되지 않았습니다"));
  assert.ok(!SCREEN.includes("키움 OpenAPI+ 에만"));
});

test("고지는 ⟪글자가 있는 회에만⟫ 선다 — 붙는 증권사에서는 0픽셀이다", () => {
  assert.ok(SCREEN.includes("connectSupport.note !== '' && ("));
});

test("★고를 수 있던 증권사 열이 한 줄도 줄지 않았다★ — 막지 않는다(소유자 판단)", () => {
  for (const id of ["kiwoom", "daishin", "ebest", "hantu", "nh", "samsung", "mirae", "toss", "db", "mock"]) {
    assert.ok(SCREEN.includes(`id: '${id}'`), `${id} 가 열에서 사라졌다`);
  }
  // 고른 증권사로 단추를 잠그는 줄이 0건이다(종전과 같은 동작).
  assert.ok(!SCREEN.includes("!connectSupport.connectable"));
});

test("실자금 주문 경로·저장 경로를 건드리지 않았다", () => {
  assert.ok(SCREEN.includes("brokerSetupShouldSave"), "저장 판정이 종전 한 벌 그대로다");
  assert.ok(!SCREEN.includes("_LIVE_ORDER_ENABLED"));
});

// ── ⑸ 컴플라이언스 ───────────────────────────────────────────────────────────

test("고지 문장에 금지표현이 0건이다", () => {
  for (const bad of ["자동매매", "수익보장", "수익 보장", "투자자문", "일임", "원금", "추천", "확정"]) {
    assert.ok(!OCX_KIWOOM_ONLY_NOTE.includes(bad), bad);
  }
});
