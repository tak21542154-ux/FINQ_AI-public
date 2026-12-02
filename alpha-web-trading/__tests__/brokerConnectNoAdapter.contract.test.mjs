/**
 * brokerConnectNoAdapter.contract.test.mjs — 웹 ★좌측 계좌 목록★ 이
 * ⟪어댑터가 아예 없는 증권사로 이미 만들어져 있는 계좌⟫ 를 그렇게 적는다는 계약(§178).
 *
 * 실행: node --test "__tests__/brokerConnectNoAdapter.contract.test.mjs"
 *
 * ★무엇을 지키는가★
 *  ⑴ 판정 — 백엔드 세 파일 어디에도 이름이 0건인 두 id(`yuanta`·`kb`)에만 적는다.
 *  ⑵ 백엔드 대조 — 그 둘이 세 파일에 ★0건★ 이다 ⇒ 어댑터가 붙는 날 ★빨강★ 이 되어
 *     이 고지를 거두게 한다.
 *  ⑶ PC·폰 대조 — 글자를 새로 짓지 않았다. 세 앱이 ⟪한 글자도 다르지 않게⟫ 말한다.
 *  ⑷ 사유를 갈라 적는다 — 「어댑터는 있는데 닿을 곳이 없다」(넷)와
 *     「어댑터 자체가 없다」(둘)는 ★다른 문장★ 이다.
 *  ⑸ 배선 — 계좌 목록이 그 한 벌을 부르고 글자를 제가 짓지 않는다.
 *  ⑹ 컴플라이언스 — 이 고지에 금지표현이 0건이다.
 */
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

import {
  brokerConnectSupport,
  instanceStartLock,
  BROKER_UNSUPPORTED_BADGE,
  BROKER_UNSUPPORTED_START_TITLE,
  NO_ADAPTER_BROKER_IDS,
  NO_ADAPTER_NOTE,
  OCX_KIWOOM_ONLY_NOTE,
} from "../src/lib/brokerConnectSupport.ts";

const HERE = dirname(fileURLToPath(import.meta.url));
const read = (...p) => readFileSync(join(HERE, "..", ...p), "utf8");
const LIST = read("src", "components", "MultiInstancePanel.tsx");
const PC = read("..", "alpha-desktop", "src", "lib", "brokerSupport.ts");
const PHONE = read("..", "alpha-mobile", "src", "lib", "brokerSupport.ts");
const BACKEND_FILES = [
  ["..", "alpha-backend", "app", "adapters", "broker_registry.py"],
  ["..", "alpha-backend", "app", "services", "broker_factory.py"],
  ["..", "alpha-backend", "app", "adapters", "unified_registry.py"],
];

/** PC·폰은 문자열을 `+` 로 이어 적는다 — 토막을 떼어 이어 붙여 견준다. */
function joinedBlock(src, head) {
  const at = src.indexOf(head);
  assert.ok(at >= 0, `${head} 를 못 찾았다 — 한 벌이 옮겨졌다면 이 시험부터 고쳐라`);
  const block = src.slice(at);
  const body = block.slice(0, block.indexOf("\n}"));
  return (body.match(/'([^']*)'/g) || []).map((s) => s.slice(1, -1)).join("");
}

// ── ⑴ 판정 ────────────────────────────────────────────────────────────────────

test("어댑터가 0건인 두 id 는 ⟪못 붙는다⟫ 고 적는다", () => {
  for (const id of NO_ADAPTER_BROKER_IDS) {
    const r = brokerConnectSupport(id, "유안타증권");
    assert.equal(r.connectable, false, id);
    assert.equal(r.badge, BROKER_UNSUPPORTED_BADGE, id);
    assert.ok(r.note.includes(NO_ADAPTER_NOTE), id);
  }
});

test("대소문자·공백이 섞여 들어와도 같은 판정이다", () => {
  for (const id of [" Yuanta ", "KB", "Kb "]) {
    assert.equal(brokerConnectSupport(id, "증권사").connectable, false, id);
  }
});

test("이름을 못 받은 회는 이름을 지어내지 않는다 — 머리말 없이 사유만 적는다", () => {
  for (const name of ["", "  ", null, undefined]) {
    assert.equal(brokerConnectSupport("yuanta", name).note, NO_ADAPTER_NOTE, String(name));
  }
  assert.equal(brokerConnectSupport("kb", "KB증권").note, `KB증권 는 ${NO_ADAPTER_NOTE}`);
});

test("붙는 증권사에는 ★한 글자도★ 안 적는다 — 0픽셀이다", () => {
  for (const id of ["kiwoom", "hantu", "ebest", "toss", "db", "mock", "alpaca", "upbit"]) {
    assert.equal(brokerConnectSupport(id, "키움증권").connectable, true, id);
    assert.equal(brokerConnectSupport(id, "키움증권").note, "", id);
  }
});

test("모르는 id 는 ⟪막지 않는다⟫ — 근거 없이 안 된다고 말하지 않는다", () => {
  for (const id of ["", "처음보는증권", "shinhan", "hana"]) {
    assert.equal(brokerConnectSupport(id, "이름").connectable, true, String(id));
  }
});

test("그 계좌의 [시작] 은 잠근다 — 그런데 ⟪이미 켜진 계좌를 멈추는 길⟫ 은 연다", () => {
  for (const id of NO_ADAPTER_BROKER_IDS) {
    const stopped = instanceStartLock({ brokerId: id, status: "stopped" });
    assert.equal(stopped.locked, true, id);
    assert.equal(stopped.title, BROKER_UNSUPPORTED_START_TITLE, id);
    // [정지] 로 쓰이는 회 — 멈출 길을 막지 않는다.
    assert.equal(instanceStartLock({ brokerId: id, status: "running" }).locked, false, id);
  }
});

// ── ⑵ 백엔드 대조 — 어댑터가 붙는 날 빨강이 된다 ──────────────────────────────

test("두 id 가 백엔드 세 파일 어디에도 ★0건★ 이다 — 생기는 날 이 시험이 먼저 깨진다", () => {
  for (const parts of BACKEND_FILES) {
    const src = read(...parts);
    for (const id of NO_ADAPTER_BROKER_IDS) {
      for (const lit of [`"${id}"`, `'${id}'`]) {
        assert.ok(
          !src.includes(lit),
          `${parts.join("/")} 에 ${lit} 가 생겼다 — 어댑터가 붙었다면 이 고지를 거둬라`,
        );
      }
    }
  }
});

test("백엔드가 ⟪표 어디에도 이름이 없는⟫ id 를 만드는 자리에서 막는다는 근거가 있다", () => {
  const src = read("..", "alpha-backend", "app", "api", "routes", "instances.py");
  assert.ok(src.includes("adapter_missing"), "생성 게이트가 그 판정을 안 읽는다");
  assert.ok(src.includes("yuanta"), "그 게이트의 근거 주석이 사라졌다");
});

// ── ⑶ PC·폰 대조 — 글자를 새로 짓지 않았다 ────────────────────────────────────

test("사유 문장이 PC `brokerSupport.ts` 의 `NO_ADAPTER.text` 와 ⟪글자까지⟫ 같다", () => {
  const joined = joinedBlock(PC, "const NO_ADAPTER: BrokerSupport");
  assert.ok(joined.includes(NO_ADAPTER_NOTE), "PC 문장과 웹 문장이 갈라졌다");
});

test("사유 문장이 폰 `brokerSupport.ts` 의 그것과도 ⟪글자까지⟫ 같다", () => {
  const joined = joinedBlock(PHONE, "const NO_ADAPTER: Record<string, BrokerSupport>");
  assert.ok(joined.includes(NO_ADAPTER_NOTE), "폰 문장과 웹 문장이 갈라졌다");
});

test("두 id 목록이 PC `UNSUPPORTED_BROKER_IDS` 와 같다", () => {
  const m = PC.match(/UNSUPPORTED_BROKER_IDS[^=]*=\s*\[([^\]]*)\]/);
  assert.ok(m, "PC 목록을 못 찾았다");
  const pc = (m[1].match(/'([a-z_]+)'/g) || []).map((s) => s.replace(/'/g, ""));
  assert.deepEqual([...pc].sort(), [...NO_ADAPTER_BROKER_IDS].sort());
});

// ── ⑷ 사유를 갈라 적는다 ─────────────────────────────────────────────────────

test("두 사유가 ★다른 문장★ 이다 — 뭉뚱그리면 한쪽이 거짓이 된다", () => {
  assert.notEqual(NO_ADAPTER_NOTE, OCX_KIWOOM_ONLY_NOTE);
  // 넷은 어댑터가 ⟪있다⟫ — 「두 방식 모두 해당」 이라고 적으면 안 된다.
  assert.ok(!OCX_KIWOOM_ONLY_NOTE.includes("두 방식 모두 해당됩니다"));
  // 둘은 닿을 주소 문제가 아니다 — 「주소가 실재하지 않아」 라고 적으면 안 된다.
  assert.ok(!NO_ADAPTER_NOTE.includes("접속 주소가 실재하지"));
  assert.equal(brokerConnectSupport("samsung", "삼성증권").note.includes(OCX_KIWOOM_ONLY_NOTE), true);
  assert.equal(brokerConnectSupport("yuanta", "유안타증권").note.includes(OCX_KIWOOM_ONLY_NOTE), false);
});

// ── ⑸ 배선 — 계좌 목록이 한 벌을 그대로 쓴다 ─────────────────────────────────

test("계좌 목록이 한 벌을 부른다 — 글자·판정을 제가 짓지 않는다", () => {
  assert.ok(LIST.includes("brokerConnectSupport(inst.broker_type, inst.broker_label)"));
  assert.ok(LIST.includes("instanceStartLock({ brokerId: inst.broker_type, status: inst.status })"));
  assert.ok(!LIST.includes("아직 연동되지 않았습니다"), "화면이 사유를 손으로 적었다");
  assert.ok(!LIST.includes("yuanta"), "화면이 id 를 손으로 박았다");
});

test("판정 한 벌이 실자금 주문 경로를 ★한 글자도★ 모른다", () => {
  // ★화면 쪽은 세지 않는다(§178)★ `MultiInstancePanel` 에는 이 회차 ⟪전부터⟫
  //   국내 선물·옵션 고지 주석에 그 이름이 서 있다 — 이 조각이 0줄 건드린 자리다.
  const LIB = read("src", "lib", "brokerConnectSupport.ts");
  assert.ok(!LIB.includes("_LIVE_ORDER_ENABLED"));
  assert.ok(!LIB.includes("order"), "판정 한 벌에 주문 경로가 섞였다");
});

// ── ⑹ 컴플라이언스 ───────────────────────────────────────────────────────────

test("고지 문장에 금지표현이 0건이다", () => {
  for (const bad of ["자동매매", "수익보장", "수익 보장", "투자자문", "일임", "원금", "추천", "확정"]) {
    assert.ok(!NO_ADAPTER_NOTE.includes(bad), bad);
  }
});
