/**
 * brokerConnectNoAdapterUs.contract.test.mjs — 웹 ★좌측 계좌 목록★ 이
 * ⟪어댑터가 아예 없는 ⟨해외주식⟩ 증권사(IBKR·Schwab·TD)로 이미 만들어져 있는 계좌⟫ 를
 * 그렇게 적는다는 계약(§178).
 *
 * 실행: node --test "__tests__/brokerConnectNoAdapterUs.contract.test.mjs"
 *
 * ★무엇을 지키는가★
 *  ⑴ 판정 — 백엔드 `US_STOCK_NO_ADAPTER` 의 세 id 에만 적는다.
 *  ⑵ 백엔드 대조 — 그 셋이 그 집합에 ★그대로★ 있다 ⇒ 어댑터가 붙어 집합에서 빠지는 날
 *     ★빨강★ 이 되어 이 고지를 거두게 한다.
 *  ⑶ PC·폰 대조 — 글자를 새로 짓지 않았다(폰 소스를 읽어 앞 두 문장을 견준다).
 *  ⑷ ★뒷토막을 뗀 근거★ — 웹 `BROKERS` 열에 해외주식 증권사가 ★0건★ 이라
 *     「해외주식은 ⟨이름⟩ 으로 연결하실 수 있습니다」 를 적으면 없는 곳으로 보낸다.
 *  ⑸ 사유를 ⟪셋으로⟫ 갈라 적는다 — 해외주식에는 OCX 경로 자체가 없다.
 *  ⑹ 배선 — 계좌 목록이 그 한 벌을 부르고 글자를 제가 짓지 않는다.
 *  ⑺ 컴플라이언스 — 이 고지에 금지표현이 0건이다.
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
  US_STOCK_NO_ADAPTER_BROKER_IDS,
  US_STOCK_NO_ADAPTER_NOTE,
} from "../src/lib/brokerConnectSupport.ts";

const HERE = dirname(fileURLToPath(import.meta.url));
const read = (...p) => readFileSync(join(HERE, "..", ...p), "utf8");
const LIST = read("src", "components", "MultiInstancePanel.tsx");
const SETUP = read("src", "components", "BrokerSetup.tsx");
const PC = read("..", "alpha-desktop", "src", "lib", "brokerSupport.ts");
const PHONE = read("..", "alpha-mobile", "src", "lib", "brokerSupport.ts");
const REGISTRY = read("..", "alpha-backend", "app", "adapters", "unified_registry.py");

/** `const X = '…' + '…';` 꼴의 토막을 떼어 이어 붙인다. */
function joinedConst(src, head) {
  const at = src.indexOf(head);
  assert.ok(at >= 0, `${head} 를 못 찾았다 — 한 벌이 옮겨졌다면 이 시험부터 고쳐라`);
  const block = src.slice(at);
  const body = block.slice(0, block.indexOf(";"));
  return (body.match(/['`]([^'`]*)['`]/g) || []).map((s) => s.slice(1, -1)).join("");
}

// ── ⑴ 판정 ────────────────────────────────────────────────────────────────────

test("해외주식 어댑터가 0건인 세 id 는 ⟪못 붙는다⟫ 고 적는다", () => {
  for (const id of US_STOCK_NO_ADAPTER_BROKER_IDS) {
    const r = brokerConnectSupport(id, "Interactive Brokers");
    assert.equal(r.connectable, false, id);
    assert.equal(r.badge, BROKER_UNSUPPORTED_BADGE, id);
    assert.ok(r.note.includes(US_STOCK_NO_ADAPTER_NOTE), id);
  }
});

test("대소문자·공백이 섞여 들어와도 같은 판정이다", () => {
  for (const id of [" IBKR ", "Schwab", "TDAmeritrade "]) {
    assert.equal(brokerConnectSupport(id, "증권사").connectable, false, id);
  }
});

test("이름을 못 받은 회는 이름을 지어내지 않는다 — 머리말 없이 사유만 적는다", () => {
  for (const name of ["", "  ", null, undefined]) {
    assert.equal(
      brokerConnectSupport("ibkr", name).note,
      US_STOCK_NO_ADAPTER_NOTE,
      String(name),
    );
  }
  assert.equal(
    brokerConnectSupport("schwab", "Charles Schwab").note,
    `Charles Schwab 는 ${US_STOCK_NO_ADAPTER_NOTE}`,
  );
});

test("붙는 해외주식 증권사에는 ★한 글자도★ 안 적는다 — 0픽셀이다", () => {
  // 백엔드 `US_STOCK_BROKERS` 에서 그 셋을 뺀 나머지 — 어댑터가 ⟪있는⟫ 둘이다.
  for (const id of ["alpaca", "kis_us"]) {
    assert.equal(brokerConnectSupport(id, "Alpaca (미국)").connectable, true, id);
    assert.equal(brokerConnectSupport(id, "Alpaca (미국)").note, "", id);
  }
});

test("그 계좌의 [시작] 은 잠근다 — 그런데 ⟪이미 켜진 계좌를 멈추는 길⟫ 은 연다", () => {
  for (const id of US_STOCK_NO_ADAPTER_BROKER_IDS) {
    const stopped = instanceStartLock({ brokerId: id, status: "stopped" });
    assert.equal(stopped.locked, true, id);
    assert.equal(stopped.title, BROKER_UNSUPPORTED_START_TITLE, id);
    assert.equal(instanceStartLock({ brokerId: id, status: "running" }).locked, false, id);
  }
});

// ── ⑵ 백엔드 대조 — 어댑터가 붙는 날 빨강이 된다 ──────────────────────────────

test("세 id 가 백엔드 `US_STOCK_NO_ADAPTER` 집합과 ★같다★ — 빠지는 날 먼저 깨진다", () => {
  const m = REGISTRY.match(/US_STOCK_NO_ADAPTER\s*=\s*\{([^}]*)\}/);
  assert.ok(m, "백엔드 집합을 못 찾았다");
  const be = (m[1].match(/"([a-z_]+)"/g) || []).map((s) => s.replace(/"/g, ""));
  assert.deepEqual([...be].sort(), [...US_STOCK_NO_ADAPTER_BROKER_IDS].sort());
});

test("백엔드가 ⟪새로 만드는 것⟫ 은 이미 막는다 — 남은 행만 이 고지가 맡는다", () => {
  const src = read("..", "alpha-backend", "app", "api", "routes", "instances.py");
  assert.ok(
    src.includes("UnifiedRegistry.US_STOCK_NO_ADAPTER"),
    "생성 게이트가 그 집합을 안 읽는다",
  );
  assert.ok(src.includes("아직 연동되지 않은 해외 증권사입니다"), "게이트 사유가 사라졌다");
});

// ── ⑶ PC·폰 대조 — 글자를 새로 짓지 않았다 ────────────────────────────────────

test("사유가 폰 `US_STOCK_NO_ADAPTER_TEXT` 의 ⟪앞 두 문장⟫ 과 글자까지 같다", () => {
  const phone = joinedConst(PHONE, "const US_STOCK_NO_ADAPTER_TEXT =");
  assert.ok(
    phone.startsWith(US_STOCK_NO_ADAPTER_NOTE),
    "폰 문장과 웹 문장이 갈라졌다 — 폰이 바뀌었으면 웹도 따라가라",
  );
});

test("PC·폰이 ⟪같은 첫 문장⟫ 으로 이 사실을 말한다 — 웹도 그 문장으로 시작한다", () => {
  const head = "아직 연동되지 않은 해외 증권사입니다";
  assert.ok(PC.includes(head), "PC 문장이 사라졌다");
  assert.ok(PHONE.includes(head), "폰 문장이 사라졌다");
  assert.ok(US_STOCK_NO_ADAPTER_NOTE.startsWith(head));
});

test("세 id 목록이 PC `US_STOCK_NO_ADAPTER_BROKER_IDS` 와 같다", () => {
  const m = PC.match(/US_STOCK_NO_ADAPTER_BROKER_IDS[^=]*=\s*\[([^\]]*)\]/);
  assert.ok(m, "PC 목록을 못 찾았다");
  const pc = (m[1].match(/'([a-z_]+)'/g) || []).map((s) => s.replace(/'/g, ""));
  assert.deepEqual([...pc].sort(), [...US_STOCK_NO_ADAPTER_BROKER_IDS].sort());
});

// ── ⑷ 뒷토막을 뗀 근거 — 없는 곳으로 보내지 않는다 ───────────────────────────

test("웹 `BROKERS` 열에 해외주식 증권사가 ★0건★ 이다 — 그래서 뒷토막을 뗐다", () => {
  for (const id of [...US_STOCK_NO_ADAPTER_BROKER_IDS, "alpaca", "kis_us"]) {
    assert.ok(
      !SETUP.includes(`id: '${id}'`),
      `${id} 가 웹 목록에 생겼다 — 뒷토막을 다시 세울 때다`,
    );
  }
  assert.ok(!SETUP.includes("us_stock"), "웹 목록에 자산군 개념이 생겼다 — 위와 같다");
});

test("폰·백엔드가 붙이는 ⟪뒷토막⟫ 을 웹은 적지 않는다 — 이름을 지어내지 않는다", () => {
  const phone = joinedConst(PHONE, "const US_STOCK_NO_ADAPTER_TEXT =");
  const tail = phone.slice(US_STOCK_NO_ADAPTER_NOTE.length);
  // 폰에는 그 토막이 ⟪있다⟫ — 없어졌다면 이 시험의 전제가 바뀐 것이다.
  assert.ok(tail.includes("해외주식은"), "폰 뒷토막이 사라졌다 — 웹 주석의 전제를 다시 세라");
  assert.ok(tail.includes("연결하실 수 있습니다"));
  // ★웹에는 0글자다★ 이 앱 목록에 없는 증권사 이름을 적으면 없는 곳으로 보낸다.
  for (const name of ["Alpaca", "한국투자", "IBKR", "Schwab", "연결하실 수 있습니다"]) {
    assert.ok(!US_STOCK_NO_ADAPTER_NOTE.includes(name), name);
  }
});

// ── ⑸ 사유를 ⟪셋으로⟫ 갈라 적는다 ───────────────────────────────────────────

test("세 사유가 ★서로 다른 문장★ 이다 — 뭉뚱그리면 하나가 거짓이 된다", () => {
  const three = [US_STOCK_NO_ADAPTER_NOTE, NO_ADAPTER_NOTE, OCX_KIWOOM_ONLY_NOTE];
  assert.equal(new Set(three).size, 3);
  // ★해외주식에는 OCX 경로 자체가 없다★ 국내용 문장을 쓰면 없는 방식을 두고 거짓을 말한다.
  assert.ok(NO_ADAPTER_NOTE.includes("HTS 로그인(OCX)"));
  assert.ok(!US_STOCK_NO_ADAPTER_NOTE.includes("OCX"));
  assert.ok(!US_STOCK_NO_ADAPTER_NOTE.includes("앱키"));
});

test("국내 두 벌과 해외 한 벌이 ⟪섞이지 않는다⟫", () => {
  for (const id of US_STOCK_NO_ADAPTER_BROKER_IDS) {
    const note = brokerConnectSupport(id, "증권사").note;
    assert.ok(!note.includes(NO_ADAPTER_NOTE), id);
    assert.ok(!note.includes(OCX_KIWOOM_ONLY_NOTE), id);
  }
  for (const id of NO_ADAPTER_BROKER_IDS) {
    assert.ok(
      !brokerConnectSupport(id, "증권사").note.includes(US_STOCK_NO_ADAPTER_NOTE),
      id,
    );
  }
  assert.ok(!brokerConnectSupport("samsung", "삼성증권").note.includes(US_STOCK_NO_ADAPTER_NOTE));
});

// ── ⑹ 배선 — 계좌 목록이 한 벌을 그대로 쓴다 ─────────────────────────────────

test("계좌 목록이 한 벌을 부른다 — 글자·판정을 제가 짓지 않는다", () => {
  assert.ok(LIST.includes("brokerConnectSupport(inst.broker_type, inst.broker_label)"));
  assert.ok(
    LIST.includes("instanceStartLock({ brokerId: inst.broker_type, status: inst.status })"),
  );
  assert.ok(!LIST.includes("해외 증권사입니다"), "화면이 사유를 손으로 적었다");
  assert.ok(!LIST.includes("ibkr"), "화면이 id 를 손으로 박았다");
});

test("판정 한 벌이 실자금 주문 경로를 ★한 글자도★ 모른다", () => {
  const LIB = read("src", "lib", "brokerConnectSupport.ts");
  assert.ok(!LIB.includes("_LIVE_ORDER_ENABLED"));
});

// ── ⑺ 컴플라이언스 ───────────────────────────────────────────────────────────

test("고지 문장에 금지표현이 0건이다", () => {
  for (const bad of ["자동매매", "수익보장", "수익 보장", "투자자문", "일임", "원금", "추천", "확정"]) {
    assert.ok(!US_STOCK_NO_ADAPTER_NOTE.includes(bad), bad);
  }
});
