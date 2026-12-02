/**
 * brokerConnectVenueNotBroker.contract.test.mjs — 웹 ★좌측 계좌 목록★ 이
 * ⟪증권사가 아니라 ⟨거래소⟩(NXT)로 이미 만들어져 있는 계좌⟫ 를 그렇게 적는다는 계약(§178).
 *
 * 실행: node --test "__tests__/brokerConnectVenueNotBroker.contract.test.mjs"
 *
 * ★무엇을 지키는가★
 *  ⑴ 판정 — 백엔드 `VENUES` 의 거래소 id 에만 적는다.
 *  ⑵ 백엔드 대조 — `nxt` 가 ⟪거래소 표⟫ 에 있고 ⟪어댑터 표⟫ 에는 0건이다 ⇒
 *     어느 한쪽이 바뀌는 날 ★빨강★ 이 되어 이 고지를 다시 세게 한다.
 *  ⑶ PC·폰 대조 — 글자를 새로 짓지 않았다(두 소스를 읽어 견준다).
 *  ⑷ ★사유를 ⟪넷으로⟫ 갈라 적는다★ — 「연동되면 열립니다」 를 거래소에 적으면
 *     ★영영 오지 않을 것을 기다리게 한다★.
 *  ⑸ ★뒷토막을 뗀 근거★ — 웹에 전략의 `venue` 를 고르는 칸이 ★0건★ 이다.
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
  OCX_KIWOOM_ONLY_BROKER_IDS,
  OCX_KIWOOM_ONLY_NOTE,
  US_STOCK_NO_ADAPTER_BROKER_IDS,
  US_STOCK_NO_ADAPTER_NOTE,
  VENUE_NOT_BROKER_IDS,
  VENUE_NOT_BROKER_BADGE,
  VENUE_NOT_BROKER_NOTE,
  VENUE_NOT_BROKER_START_TITLE,
} from "../src/lib/brokerConnectSupport.ts";

const HERE = dirname(fileURLToPath(import.meta.url));
// CRLF 체크아웃(core.autocrlf=true)이 아래 codeOnly() 의 줄끝 주석 제거(`$` 앵커)를
// 깨뜨린다 — 읽을 때 정규화한다(production 코드 0줄, readSourceForWiring.ts 전례).
const read = (...p) => readFileSync(join(HERE, "..", ...p), "utf8").replace(/\r\n/g, "\n");
const LIST = read("src", "components", "MultiInstancePanel.tsx");
const SETUP = read("src", "components", "BrokerSetup.tsx");
const PC = read("..", "alpha-desktop", "src", "lib", "brokerSupport.ts");
const PC_NOTICE = read("..", "alpha-desktop", "src", "lib", "deadInstanceNotice.ts");
const PHONE = read("..", "alpha-mobile", "src", "lib", "brokerSupport.ts");
const VENUES = read("..", "alpha-backend", "app", "core", "venues.py");
const ROUTE = read("..", "alpha-backend", "app", "api", "routes", "instances.py");

/**
 * 머리말 뒤의 `text:` 에 `'…' + '…'` 꼴로 쪼개 적힌 문장을 이어 붙인다(그 `}` 까지).
 * ★`text:` 를 따로 짚는 까닭★ 그 앞에 `kind: 'venue'`·`badge: '거래소'` 가 같은 꼴로
 *  서 있어서, 블록을 통째로 긁으면 그 둘이 문장 앞에 섞여 들어온다.
 */
function joinedFrom(src, head, key = "text:") {
  const at = src.indexOf(head);
  assert.ok(at >= 0, head + " 를 못 찾았다 — 한 벌이 옮겨졌다면 이 시험부터 고쳐라");
  const block = src.slice(at + head.length);
  const kat = block.indexOf(key);
  assert.ok(kat >= 0, head + " 뒤에 " + key + " 가 없다 — 한 벌의 꼴이 바뀌었다");
  const body = block.slice(kat, block.indexOf("}", kat));
  return (body.match(/'([^']*)'/g) || []).map((s) => s.slice(1, -1)).join("");
}

/** 주석을 뺀 소스 — ⟪화면이 글자를 손으로 박았는가⟫ 는 주석이 아니라 코드로 센다. */
function codeOnly(src) {
  return src
    .replace(/\/\*[\s\S]*?\*\//g, "")
    .split("\n")
    .map((line) => line.replace(/\/\/.*$/, ""))
    .join("\n");
}

// ── ⑴ 판정 ────────────────────────────────────────────────────────────────────

test("거래소 id 는 ⟪못 붙는다⟫ 고 적고, 꼬리표가 「거래소」 다 — 「미연동」 이 아니다", () => {
  for (const id of VENUE_NOT_BROKER_IDS) {
    const r = brokerConnectSupport(id, "넥스트레이드 (NXT)");
    assert.equal(r.connectable, false, id);
    assert.equal(r.badge, VENUE_NOT_BROKER_BADGE, id);
    assert.notEqual(r.badge, BROKER_UNSUPPORTED_BADGE, id);
    assert.ok(r.note.includes(VENUE_NOT_BROKER_NOTE), id);
  }
});

test("대소문자·공백이 섞여 들어와도 같은 판정이다", () => {
  for (const id of [" nxt ", "NXT", "Nxt "]) {
    const r = brokerConnectSupport(id, "넥스트레이드 (NXT)");
    assert.equal(r.connectable, false, id);
    assert.equal(r.badge, VENUE_NOT_BROKER_BADGE, id);
  }
});

test("이름을 못 받은 회는 이름을 지어내지 않는다 — 머리말 없이 사유만 적는다", () => {
  for (const name of ["", "  ", null, undefined]) {
    assert.equal(brokerConnectSupport("nxt", name).note, VENUE_NOT_BROKER_NOTE, String(name));
  }
  assert.equal(
    brokerConnectSupport("nxt", "넥스트레이드 (NXT)").note,
    "넥스트레이드 (NXT) 는 " + VENUE_NOT_BROKER_NOTE,
  );
});

test("붙는 증권사에는 ★한 글자도★ 안 적는다 — 0픽셀이다", () => {
  for (const id of ["kiwoom", "hantu", "upbit", "mock", "krx", "auto"]) {
    const r = brokerConnectSupport(id, "키움증권");
    assert.equal(r.connectable, true, id);
    assert.equal(r.badge, "", id);
    assert.equal(r.note, "", id);
  }
});

test("그 계좌의 [시작] 은 잠근다 — 그런데 ⟪이미 켜진 계좌를 멈추는 길⟫ 은 연다", () => {
  for (const id of VENUE_NOT_BROKER_IDS) {
    const stopped = instanceStartLock({ brokerId: id, status: "stopped" });
    assert.equal(stopped.locked, true, id);
    assert.equal(stopped.title, VENUE_NOT_BROKER_START_TITLE, id);
    assert.equal(instanceStartLock({ brokerId: id, status: "running" }).locked, false, id);
  }
});

test("[시작] 사유도 ⟪갈라 적는다⟫ — 「아직 연동되지 않아」 는 거래소에 거짓이다", () => {
  assert.notEqual(VENUE_NOT_BROKER_START_TITLE, BROKER_UNSUPPORTED_START_TITLE);
  assert.ok(!VENUE_NOT_BROKER_START_TITLE.includes("연동"));
  // 나머지 세 갈래는 ⟪종전 글자 그대로⟫ 다 — 이 회차가 바꾼 것이 0글자다.
  const others = [
    ...OCX_KIWOOM_ONLY_BROKER_IDS,
    ...US_STOCK_NO_ADAPTER_BROKER_IDS,
    ...NO_ADAPTER_BROKER_IDS,
  ];
  for (const id of others) {
    assert.equal(
      instanceStartLock({ brokerId: id, status: "stopped" }).title,
      BROKER_UNSUPPORTED_START_TITLE,
      id,
    );
  }
});

test("모르는 id 와 빈 id 는 막지 않는다 — 근거 없이 「안 된다」 고 하지 않는다", () => {
  for (const id of ["", "  ", null, undefined, "someday_broker"]) {
    const lock = instanceStartLock({ brokerId: id, status: "stopped" });
    assert.equal(lock.locked, false, String(id));
    assert.equal(lock.title, "", String(id));
  }
});

// ── ⑵ 백엔드 대조 — 전제가 바뀌는 날 빨강이 된다 ──────────────────────────────

test("`nxt` 가 백엔드 ⟪거래소 표⟫ 에 있다 — 증권사가 아니라는 근거다", () => {
  const m = VENUES.match(/VenueId\s*=\s*Literal\[([^\]]*)\]/);
  assert.ok(m, "백엔드 `VenueId` 를 못 찾았다");
  const ids = (m[1].match(/"([a-z_]+)"/g) || []).map((s) => s.replace(/"/g, ""));
  for (const id of VENUE_NOT_BROKER_IDS) {
    assert.ok(ids.includes(id), id + " 가 거래소 표에서 빠졌다 — 이 고지의 전제가 무너졌다");
  }
});

test("`nxt` 는 어댑터 표 어디에도 ★0건★ 이다 — 생기는 날 이 고지를 거둬야 한다", () => {
  const files = [
    ["..", "alpha-backend", "app", "adapters", "broker_registry.py"],
    ["..", "alpha-backend", "app", "services", "broker_factory.py"],
    ["..", "alpha-backend", "app", "adapters", "unified_registry.py"],
  ];
  for (const f of files) {
    const src = read(...f);
    for (const id of VENUE_NOT_BROKER_IDS) {
      assert.ok(
        !src.includes('"' + id + '":') && !src.includes("'" + id + "':"),
        f[f.length - 1] + " 에 " + id + " 어댑터가 생겼다 — 이 고지를 다시 세라",
      );
    }
  }
});

test("백엔드가 ⟪새로 만드는 것⟫ 은 이미 막는다 — 그것도 ⟪거래소⟫ 로 갈라 막는다", () => {
  assert.ok(ROUTE.includes("_VENUES"), "생성 게이트가 거래소 표를 안 읽는다");
  assert.ok(
    ROUTE.includes("증권사가 아니라 대체거래소(ATS)입니다"),
    "게이트의 거래소 사유가 사라졌다",
  );
  // ★웹이 맡는 것은 그 게이트 ⟪이전⟫ 에 만들어진 행이다★
  assert.ok(ROUTE.includes("adapter_missing"), "게이트 판정이 사라졌다");
});

// ── ⑶ PC·폰 대조 — 글자를 새로 짓지 않았다 ────────────────────────────────────

const PHONE_VENUE_HEAD = "const VENUE_NOT_BROKER: Record<string, BrokerSupport> = {";

test("사유가 폰 `VENUE_NOT_BROKER.nxt.text` 의 ⟪앞 세 문장⟫ 과 글자까지 같다", () => {
  const phone = joinedFrom(PHONE, PHONE_VENUE_HEAD);
  assert.ok(
    phone.startsWith(VENUE_NOT_BROKER_NOTE),
    "폰 문장과 웹 문장이 갈라졌다 — 폰이 바뀌었으면 웹도 따라가라",
  );
});

test("PC·폰·백엔드 셋이 ⟪같은 첫 문장⟫ 으로 이 사실을 말한다 — 웹도 그 문장으로 시작한다", () => {
  const head = "증권사가 아니라 대체거래소(ATS)입니다";
  assert.ok(PC.includes(head), "PC 문장이 사라졌다");
  assert.ok(PHONE.includes(head), "폰 문장이 사라졌다");
  assert.ok(ROUTE.includes(head), "백엔드 문장이 사라졌다");
  assert.ok(VENUE_NOT_BROKER_NOTE.startsWith(head));
});

test("꼬리표가 PC·폰 두 벌과 글자까지 같다", () => {
  assert.ok(PC.includes("badge: '" + VENUE_NOT_BROKER_BADGE + "'"), "PC 꼬리표가 갈라졌다");
  assert.ok(PHONE.includes("badge: '" + VENUE_NOT_BROKER_BADGE + "'"), "폰 꼬리표가 갈라졌다");
});

test("[시작] 사유가 PC `deadInstanceNotice` 의 ⟪`venue` 갈래⟫ 와 글자까지 같다", () => {
  assert.ok(
    PC_NOTICE.includes(VENUE_NOT_BROKER_START_TITLE),
    "PC `venue` buttonTitle 과 갈라졌다 — PC 가 바뀌었으면 웹도 따라가라",
  );
});

test("거래소 id 목록이 PC `VENUE_NOT_BROKER_IDS` 와 같다", () => {
  const m = PC.match(/VENUE_NOT_BROKER_IDS[^=]*=\s*\[([^\]]*)\]/);
  assert.ok(m, "PC 목록을 못 찾았다");
  const pc = (m[1].match(/'([a-z_]+)'/g) || []).map((s) => s.replace(/'/g, ""));
  assert.deepEqual([...pc].sort(), [...VENUE_NOT_BROKER_IDS].sort());
});

// ── ⑷ 사유를 ⟪넷으로⟫ 갈라 적는다 ───────────────────────────────────────────

test("네 사유가 ★서로 다른 문장★ 이다 — 뭉뚱그리면 셋이 거짓이 된다", () => {
  const four = [
    VENUE_NOT_BROKER_NOTE,
    US_STOCK_NO_ADAPTER_NOTE,
    NO_ADAPTER_NOTE,
    OCX_KIWOOM_ONLY_NOTE,
  ];
  assert.equal(new Set(four).size, 4);
});

test("거래소 문장은 ⟪연동⟫ 을 한 글자도 말하지 않는다 — 연동될 일이 없다", () => {
  for (const bad of ["연동", "어댑터", "앱키", "OCX", "해외"]) {
    assert.ok(!VENUE_NOT_BROKER_NOTE.includes(bad), bad);
  }
  // 나머지 셋은 반대로 ⟪연동⟫ 을 말한다 — 그래서 한 문장으로 묶을 수 없다.
  for (const note of [US_STOCK_NO_ADAPTER_NOTE, NO_ADAPTER_NOTE, OCX_KIWOOM_ONLY_NOTE]) {
    assert.ok(note.includes("연동되지 않"));
  }
});

test("거래소 한 벌과 나머지 셋이 ⟪섞이지 않는다⟫", () => {
  for (const id of VENUE_NOT_BROKER_IDS) {
    const note = brokerConnectSupport(id, "넥스트레이드 (NXT)").note;
    for (const other of [US_STOCK_NO_ADAPTER_NOTE, NO_ADAPTER_NOTE, OCX_KIWOOM_ONLY_NOTE]) {
      assert.ok(!note.includes(other), id);
    }
  }
  const others = [
    ...US_STOCK_NO_ADAPTER_BROKER_IDS,
    ...NO_ADAPTER_BROKER_IDS,
    ...OCX_KIWOOM_ONLY_BROKER_IDS,
  ];
  for (const id of others) {
    const r = brokerConnectSupport(id, "증권사");
    assert.ok(!r.note.includes(VENUE_NOT_BROKER_NOTE), id);
    assert.equal(r.badge, BROKER_UNSUPPORTED_BADGE, id);
  }
});

test("거래소를 ⟪맨 앞⟫ 에서 가린다 — 「연동 안 된 증권사」 문장이 걸릴 틈이 0이다", () => {
  for (const id of VENUE_NOT_BROKER_IDS) {
    assert.ok(!US_STOCK_NO_ADAPTER_BROKER_IDS.includes(id), id);
    assert.ok(!NO_ADAPTER_BROKER_IDS.includes(id), id);
    assert.ok(!OCX_KIWOOM_ONLY_BROKER_IDS.includes(id), id);
  }
});

// ── ⑸ 뒷토막을 뗀 근거 — 없는 칸으로 보내지 않는다 ───────────────────────────

test("웹에 전략의 `venue` 를 고르거나 바꾸는 칸이 ★0건★ 이다 — 그래서 뒷토막을 뗐다", () => {
  const pcOnly = [
    "StrategyForm",
    "ScheduledStrategyPanel",
    "scheduledVenue",
    "nxtVenueNote",
    "retargetScheduledVenue",
  ];
  for (const f of pcOnly) {
    assert.ok(!LIST.includes(f), f + " 가 웹 목록에 생겼다 — 뒷토막을 다시 세울 때다");
  }
  assert.ok(!SETUP.includes("'nxt'"), "웹 증권사 목록에 nxt 가 생겼다 — 위와 같다");
  // ★웹 문장에는 그 칸 이름이 0글자다★ 없는 칸을 가리키면 고객이 못 찾는다.
  for (const name of ["주문 접수", "거래소」 칸", "KRX", "자동 중에", "고르시면"]) {
    assert.ok(!VENUE_NOT_BROKER_NOTE.includes(name), name);
  }
});

test("PC·폰이 붙이는 ⟪뒷토막⟫ 은 ⟪있다⟫ — 웹이 뗀 것이 지어낸 이야기가 아니다", () => {
  const phone = joinedFrom(PHONE, PHONE_VENUE_HEAD);
  const tail = phone.slice(VENUE_NOT_BROKER_NOTE.length);
  assert.ok(tail.includes("NXT 로 주문을"), "폰 뒷토막이 사라졌다 — 웹 주석의 전제를 다시 세라");
  assert.ok(tail.includes("고르시면 됩니다"));
  assert.ok(PC.includes("주문 접수"), "PC 가 가리키는 칸 이름이 사라졌다 — 위와 같다");
});

// ── ⑹ 배선 — 계좌 목록이 한 벌을 그대로 쓴다 ─────────────────────────────────

test("계좌 목록이 한 벌을 부른다 — 글자·판정을 제가 짓지 않는다", () => {
  assert.ok(LIST.includes("brokerConnectSupport(inst.broker_type, inst.broker_label)"));
  assert.ok(
    LIST.includes("instanceStartLock({ brokerId: inst.broker_type, status: inst.status })"),
  );
  const code = codeOnly(LIST);
  assert.ok(!code.includes("대체거래소"), "화면이 사유를 손으로 적었다");
  assert.ok(!code.includes('"nxt"') && !code.includes("'nxt'"), "화면이 id 를 손으로 박았다");
});

test("꼬리표를 화면이 ⟪한 벌에서 받아⟫ 그린다 — 「미연동」 을 박아 두지 않았다", () => {
  assert.ok(LIST.includes("connect.badge"), "화면이 꼬리표를 한 벌에서 안 받는다");
  // ★주석을 뺀 코드로 센다★ 꼬리표 글자가 코드에 박히면 거래소 줄도 「미연동」 이 된다.
  const code = codeOnly(LIST);
  for (const bad of ["미연동", "거래소"]) {
    assert.ok(!code.includes(bad), "화면이 꼬리표를 손으로 박았다 — " + bad);
  }
});

test("판정 한 벌이 실자금 주문 경로를 ★한 글자도★ 모른다", () => {
  const LIB = read("src", "lib", "brokerConnectSupport.ts");
  assert.ok(!LIB.includes("_LIVE_ORDER_ENABLED"));
});

// ── ⑺ 컴플라이언스 ───────────────────────────────────────────────────────────

test("고지 문장에 금지표현이 0건이다", () => {
  for (const bad of ["자동매매", "수익보장", "수익 보장", "투자자문", "일임", "원금", "추천", "확정"]) {
    assert.ok(!VENUE_NOT_BROKER_NOTE.includes(bad), bad);
    assert.ok(!VENUE_NOT_BROKER_START_TITLE.includes(bad), bad);
  }
});
