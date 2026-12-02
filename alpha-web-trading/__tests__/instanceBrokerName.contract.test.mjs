/**
 * instanceBrokerName.contract.test.mjs — 웹 ★좌측 계좌 목록★ 이 증권사 자리에
 * ⟪영문 내부 id⟫ 를 그대로 찍지 않는다는 계약(§178).
 *
 * 실행: node --test "__tests__/instanceBrokerName.contract.test.mjs"
 *
 * ★종전 결함★ 화면 안의 폴백 표가 13줄이라 그 밖의 `broker_type` 으로 만들어진 계좌가
 *  뱃지에 「daishin」·「nh」·「mirae」·「binance_spot」·「nxt」 로 섰고, ★같은 값을
 *  머리말로 쓰는 사유 상자★ 도 「nxt 는 …」 이 되었다. 그 폴백은 ⟪죽은 문⟫ 이 아니다 —
 *  백엔드 `GET /api/instances` 가 `broker_label` 칸을 ★0건★ 싣는다.
 *
 * ★무엇을 지키는가★
 *  ⑴ 이름을 ⟪지어내지 않았다⟫ — 백엔드 두 표(`_BROKER_LABEL`·`VENUES`)와 글자까지 같다.
 *  ⑵ 종전 13줄이 ★0글자 바뀌지 않았다★(220px 열에서 지금 서 있는 줄은 0픽셀이다).
 *  ⑶ 서버가 `broker_label` 을 주면 그것이 이긴다 · 모르는 id 는 받은 값 그대로다.
 *  ⑷ 배선 — 화면이 표를 갖지 않고 한 벌을 부른다(손박음 0건).
 *  ⑸ 백엔드가 그 칸을 ⟪정말 안 싣는지⟫ 센다(싣게 되는 날 ★빨강★ → 폴백을 다시 읽게).
 *  ⑹ 사유 상자 머리말이 ⟪막힌 증권사⟫ 에서 한글로 선다(⟪영문 id 로 서던⟫ 그 자리).
 *  ⑺ ★아직 이름이 0건인 id 를 세어 못박는다★ — 이름이 서는 날 빨강이 되어 치우게 한다.
 *  ⑻ 컴플라이언스 — 이 자리 글자에 금지표현이 0건이다.
 */
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

import {
  instanceBrokerName,
  WEB_SHORT_BROKER_NAMES,
  BACKEND_BROKER_NAMES,
  BACKEND_LONG_BROKER_NAMES,
  VENUE_BROKER_NAMES,
  UNNAMED_BROKER_IDS,
} from "../src/lib/instanceBrokerName.ts";
import { brokerConnectSupport } from "../src/lib/brokerConnectSupport.ts";

const HERE = dirname(fileURLToPath(import.meta.url));
const read = (...p) => readFileSync(join(HERE, "..", ...p), "utf8");
const LIST = read("src", "components", "MultiInstancePanel.tsx");
const CANDLES = read("..", "alpha-backend", "app", "api", "routes", "public_candles.py");
const VENUES = read("..", "alpha-backend", "app", "core", "venues.py");
const INSTANCES = read("..", "alpha-backend", "app", "api", "routes", "instances.py");

/** 백엔드 `_BROKER_LABEL = { … }` 한 덩이를 `{id: 이름}` 으로 읽어 온다. */
function backendLabelTable() {
  const at = CANDLES.indexOf("_BROKER_LABEL = {");
  assert.ok(at >= 0, "백엔드 `_BROKER_LABEL` 을 못 찾았다 — 표가 옮겨졌다면 이 시험부터 고쳐라");
  const end = CANDLES.indexOf("\n}", at);
  assert.ok(end > at, "`_BROKER_LABEL` 의 끝을 못 찾았다");
  const body = CANDLES.slice(at, end);
  const out = {};
  for (const m of body.matchAll(/"([a-z_0-9]+)":\s*"([^"]+)"/g)) out[m[1]] = m[2];
  assert.ok(Object.keys(out).length >= 30, "백엔드 표를 너무 적게 읽었다: " + Object.keys(out).length);
  return out;
}

// ─────────────────────────────────────────────────────────────────────────────
// ⑴ 이름을 지어내지 않았다 — 백엔드 두 표와 ⟪글자까지⟫ 같다
// ─────────────────────────────────────────────────────────────────────────────

test("추가된 이름은 백엔드 공개 표시 이름표(_BROKER_LABEL)와 글자까지 같다", () => {
  const backend = backendLabelTable();
  const fromBackend = { ...BACKEND_BROKER_NAMES, ...BACKEND_LONG_BROKER_NAMES };
  for (const [id, name] of Object.entries(fromBackend)) {
    assert.equal(
      backend[id], name,
      "`" + id + "` 의 이름이 백엔드 표와 다르다(지어낸 글자이거나 백엔드가 바뀌었다)",
    );
  }
});

test("거래소 이름은 백엔드 `VENUES` 의 그 이름이다", () => {
  assert.deepEqual(Object.keys(VENUE_BROKER_NAMES), ["nxt"]);
  // `VENUES["nxt"] = Venue(id="nxt", name="넥스트레이드", …)` 의 그 `name` 한 칸.
  const at = VENUES.indexOf('"nxt": Venue(');
  assert.ok(at >= 0, "백엔드 `VENUES['nxt']` 를 못 찾았다");
  const m = VENUES.slice(at, at + 400).match(/name="([^"]+)"/);
  assert.ok(m, "`VENUES['nxt'].name` 을 못 읽었다");
  assert.equal(VENUE_BROKER_NAMES.nxt, m[1], "거래소 이름이 백엔드와 다르다");
});

test("세 표는 서로 겹치지 않는다 — 한 id 에 두 이름이 서지 않는다", () => {
  const web = Object.keys(WEB_SHORT_BROKER_NAMES);
  const be = Object.keys(BACKEND_BROKER_NAMES).concat(Object.keys(BACKEND_LONG_BROKER_NAMES));
  const ve = Object.keys(VENUE_BROKER_NAMES);
  assert.equal(new Set(be).size, be.length, "백엔드 두 표에 같은 id 가 겹친다");
  for (const id of be) assert.ok(!web.includes(id), "`" + id + "` 가 두 표에 겹친다");
  for (const id of ve) {
    assert.ok(!web.includes(id), "`" + id + "` 가 두 표에 겹친다");
    assert.ok(!be.includes(id), "`" + id + "` 가 두 표에 겹친다");
  }
});

// ─────────────────────────────────────────────────────────────────────────────
// ⑵ 종전 13줄은 ★0글자★ 바뀌지 않았다 (지금 서 있는 줄은 0픽셀이다)
// ─────────────────────────────────────────────────────────────────────────────

test("종전 웹 13줄이 한 글자도 바뀌지 않았다", () => {
  assert.deepEqual(WEB_SHORT_BROKER_NAMES, {
    kiwoom: "키움",
    hantu: "한투",
    mock: "모의",
    db: "DB금투",
    nhana: "NH",
    samsung: "삼성",
    ebest: "LS(이베스트)",
    miraeasset: "미래에셋",
    toss: "토스",
    alpaca: "Alpaca",
    upbit: "업비트",
    bithumb: "빗썸",
    coinone: "코인원",
  });
});

test("종전 13줄은 백엔드 표보다 ⟪먼저⟫ 이긴다 — 뱃지가 넓어지지 않는다", () => {
  // 백엔드 표에는 `kiwoom: 키움증권`·`samsung: 삼성증권` 이 서 있다. 그것이 이기면
  // 220px 열의 모든 줄이 넓어진다 ⇒ ⟪이미 되는 것⟫ 을 건드리지 않는다는 계약이다.
  assert.equal(instanceBrokerName("kiwoom"), "키움");
  assert.equal(instanceBrokerName("samsung"), "삼성");
  assert.equal(instanceBrokerName("toss"), "토스");
});

test("⟪재지 않은⟫ 표에는 지금 서 있는 가장 긴 이름(8자)보다 긴 이름이 0건이다", () => {
  // ★긴 이름은 ⟪한 표에 섞지 않는다⟫★ 긴 이름을 또 넣으려면 하네스를 다시 돌려야
  //   하므로, ⟪재지 않고 들어오는 자리⟫ 에는 긴 이름이 설 수 없게 못박는다.
  const longest = Math.max(...Object.values(WEB_SHORT_BROKER_NAMES).map((s) => s.length));
  assert.equal(longest, 8, "종전 가장 긴 이름이 바뀌었다 — 이 계약을 다시 세라");
  for (const [id, name] of Object.entries({ ...BACKEND_BROKER_NAMES, ...VENUE_BROKER_NAMES })) {
    assert.ok(
      name.length <= longest,
      "`" + id + "`(" + name + ") 가 종전 최대(" + longest + "자)보다 길다 — 픽셀을 재고 `BACKEND_LONG_BROKER_NAMES` 에 넣어라",
    );
  }
});

test("⟪긴 이름⟫ 표는 ★재어 둔 넷★ 그대로다 — 재지 않은 이름이 섞이지 않는다", () => {
  // 하네스 `_measure_webbrkwide.cjs` 가 220px 열에서 이 넷만 재었다(그 표 머리말에
  // 수치가 있다). 다섯째가 들어오는 날 ★빨강★ 이 되어 다시 재게 한다.
  assert.deepEqual(
    Object.keys(BACKEND_LONG_BROKER_NAMES).sort(),
    ["ibkr", "kis_us", "schwab", "tdameritrade"],
  );
  const longest = Math.max(...Object.values(WEB_SHORT_BROKER_NAMES).map((s) => s.length));
  for (const [id, name] of Object.entries(BACKEND_LONG_BROKER_NAMES)) {
    assert.ok(
      name.length > longest,
      "`" + id + "`(" + name + ") 는 길지 않다 — 재지 않아도 되는 표로 옮겨라",
    );
    assert.equal(instanceBrokerName(id), name, "`" + id + "` 에 이름이 서지 않는다");
  }
});

// ─────────────────────────────────────────────────────────────────────────────
// ⑶ 서버 값이 이긴다 · 모르는 id 는 지어내지 않는다
// ─────────────────────────────────────────────────────────────────────────────

test("서버가 `broker_label` 을 주면 화면이 그것을 덮지 않는다", () => {
  assert.equal(instanceBrokerName("kiwoom", "키움증권(서버)"), "키움증권(서버)");
  assert.equal(instanceBrokerName("nxt", "넥스트레이드(서버)"), "넥스트레이드(서버)");
});

test("빈 문자열·공백만 온 회는 폴백으로 떨어진다(빈 뱃지를 세우지 않는다)", () => {
  assert.equal(instanceBrokerName("daishin", ""), "대신증권");
  assert.equal(instanceBrokerName("daishin", "   "), "대신증권");
  assert.equal(instanceBrokerName("daishin", null), "대신증권");
  assert.equal(instanceBrokerName("daishin", undefined), "대신증권");
});

test("모르는 id 는 ⟪받은 값 그대로⟫ 다 — 이름을 지어내지 않는다(§178)", () => {
  assert.equal(instanceBrokerName("몰라요_broker"), "몰라요_broker");
  assert.equal(instanceBrokerName(""), "");
  assert.equal(instanceBrokerName(null), "");
  assert.equal(instanceBrokerName(undefined), "");
});

test("대문자로 와도 같은 이름이 선다", () => {
  assert.equal(instanceBrokerName("NXT"), "넥스트레이드");
  assert.equal(instanceBrokerName("Daishin"), "대신증권");
});

test("종전에 영문 id 가 찍히던 자리가 ⟪한글 이름⟫ 으로 선다", () => {
  const was = {
    daishin: "대신증권", nh: "NH투자증권", nhqv: "NH투자증권",
    samsungpop: "삼성증권", mirae: "미래에셋증권", korea: "한국투자증권",
    nxt: "넥스트레이드", binance: "바이낸스", binance_spot: "바이낸스(현물)",
    bybit: "바이빗", okx: "OKX", tapbit: "탭비트", coinbase: "코인베이스",
  };
  for (const [id, name] of Object.entries(was)) {
    assert.equal(instanceBrokerName(id), name, "`" + id + "` 가 아직 영문 id 로 선다");
    assert.notEqual(instanceBrokerName(id), id);
  }
});

// ─────────────────────────────────────────────────────────────────────────────
// ⑷ 배선 — 화면이 표를 갖지 않는다
// ─────────────────────────────────────────────────────────────────────────────

test("계좌 목록이 한 벌을 부르고, 종전 손박음 표가 0건이다", () => {
  assert.ok(
    LIST.includes('import { instanceBrokerName } from "@/lib/instanceBrokerName"'),
    "계좌 목록이 그 한 벌을 부르지 않는다",
  );
  assert.ok(
    LIST.includes("instanceBrokerName(brokerType, raw.broker_label)"),
    "폴백이 그 한 벌을 타지 않는다",
  );
  // ★주석을 뺀 코드로 센다★ 주석에는 「종전 표가 13줄이었다」 는 기록이 남아 있다.
  const code = LIST.replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "");
  assert.equal(
    /BROKER_LABELS\s*:\s*Record/.test(code), false,
    "화면이 다시 제 이름표를 갖고 있다 — 한 벌이 둘로 갈라지면 또 갈린다",
  );
  // ★종전에는 ⟪계좌 줄⟫ 만 셀 수밖에 없었다★ 「새 인스턴스 추가」 창이 손박은 증권사
  //   `<option>` 아홉을 들고 있어서 그 글자를 피해 앞쪽만 떼어 세었다. ★그 창이
  //   ⟪안내⟫ 로 바뀌어(조각 `ᵈʳᵛ-ʷᵉᵇᵃᵈᵈᶠᵃᵏᵉ`) 손박은 이름이 0건이 되었으므로, 이제
  //   ⟪이 파일 전체⟫ 를 센다 — 더 센 계약이다(그 창의 계약은
  //   `__tests__/instanceAddGuide.contract.test.mjs` 가 따로 못박는다).
  for (const name of ["대신증권", "NH투자증권", "넥스트레이드", "바이낸스", "키움증권"]) {
    assert.equal(
      code.includes(name), false,
      "이 화면이 `" + name + "` 을 손으로 박았다 — 글자는 한 벌이 낸다",
    );
  }
  assert.ok(code.includes("{inst.broker_label}"), "뱃지가 그 한 값을 그리지 않는다");
});

test("「새 인스턴스 추가」 창이 ⟪손박은 증권사 열⟫ 을 다시 세우지 않는다", () => {
  // ★종전 결함★ 그 창은 손박은 `<option>` 아홉(키움증권·한국투자증권…)을 들고
  //   아무것도 만들지 않았다 — 조각 `ᵈʳᵛ-ʷᵉᵇᵃᵈᵈᶠᵃᵏᵉ` 가 ⟪안내⟫ 로 바꾸었다.
  //   그 창이 다시 ⟪고르는 열⟫ 을 세우는 날, 그 글자는 ★이 한 벌에서 나야 한다★.
  assert.equal(/<option/.test(LIST), false, "그 창이 다시 `<option>` 을 세웠다 — 이름은 한 벌이 낸다");
});

// ─────────────────────────────────────────────────────────────────────────────
// ⑸ 백엔드는 그 칸을 ⟪정말 안 싣는다⟫ — 싣게 되는 날 빨강
// ─────────────────────────────────────────────────────────────────────────────

test("백엔드 `GET /api/instances` 는 `broker_label` 칸을 0건 싣는다", () => {
  // 폴백이 ⟪언제나 타는 문⟫ 이라는 근거다. 백엔드가 그 칸을 싣기 시작하면 이 시험이
  // 빨강이 되어 ⟪서버 이름과 이 표가 갈라지지 않는지⟫ 를 다시 세게 한다.
  assert.equal(
    /broker_label\s*=/.test(INSTANCES), false,
    "백엔드가 `broker_label` 을 싣기 시작했다 — 이 표와 서버 이름을 견주어라",
  );
});

// ─────────────────────────────────────────────────────────────────────────────
// ⑹ 사유 상자 머리말 — ⟪막힌 증권사⟫ 에서 한글로 선다
// ─────────────────────────────────────────────────────────────────────────────

test("사유 상자 머리말이 영문 id 로 서지 않는다(계좌 목록과 같은 한 값이다)", () => {
  for (const id of ["nxt", "daishin", "nhqv", "samsungpop", "mirae"]) {
    const name = instanceBrokerName(id);
    const note = brokerConnectSupport(id, name).note;
    assert.ok(note.startsWith(name + " 는 "), "`" + id + "` 의 사유 머리말이 " + name + " 가 아니다");
    assert.equal(note.startsWith(id + " 는 "), false, "`" + id + "` 의 사유가 아직 영문 id 로 선다");
  }
});

test("붙는 증권사에는 사유가 0글자다(없는 경고를 만들지 않는다)", () => {
  for (const id of ["kiwoom", "hantu", "upbit", "binance"]) {
    const s = brokerConnectSupport(id, instanceBrokerName(id));
    assert.equal(s.connectable, true, "`" + id + "` 를 막고 있다");
    assert.equal(s.badge, "");
    assert.equal(s.note, "");
  }
});

// ─────────────────────────────────────────────────────────────────────────────
// ⑺ 아직 이름이 0건인 id — 세어서 못박는다
// ─────────────────────────────────────────────────────────────────────────────

test("이름이 아직 0건인 둘은 ⟪받은 값 그대로⟫ 선다 — 세어서 적어 둔 그대로다", () => {
  assert.deepEqual([...UNNAMED_BROKER_IDS].sort(), ["kb", "yuanta"]);
  for (const id of UNNAMED_BROKER_IDS) {
    assert.equal(instanceBrokerName(id), id, "`" + id + "` 에 이름이 섰다 — 목록에서 빼라");
  }
});

test("그 넷은 더는 영문 id 로 서지 않는다 — 백엔드 표의 그 글자다", () => {
  const backend = backendLabelTable();
  for (const id of ["ibkr", "schwab", "tdameritrade", "kis_us"]) {
    assert.ok(backend[id], "백엔드 표에 `" + id + "` 가 없다 — 이름의 근거가 사라졌다");
    assert.equal(instanceBrokerName(id), backend[id], "`" + id + "` 가 백엔드 이름으로 서지 않는다");
    assert.notEqual(instanceBrokerName(id), id, "`" + id + "` 가 아직 영문 id 로 선다");
  }
  // ⟪사유 상자 머리말⟫ 도 같은 한 값에서 갈라져 나간다 — 영문으로 서던 그 자리다.
  const s = brokerConnectSupport("schwab", instanceBrokerName("schwab"));
  assert.ok(s.note.startsWith("Charles Schwab "), "사유 머리말이 이름으로 서지 않는다: " + s.note);
  assert.ok(!s.note.startsWith("schwab"), "사유 머리말이 아직 영문 id 다");
});

test("`yuanta`·`kb` 는 백엔드 ⟪표시 이름표⟫ 에 0건이다 — 주석에만 있다", () => {
  const backend = backendLabelTable();
  for (const id of ["yuanta", "kb"]) {
    assert.equal(backend[id], undefined, "백엔드 표에 `" + id + "` 가 섰다 — 이제 옮겨라");
  }
  // 백엔드가 ⟪주석으로만⟫ 적어 둔 그 자리(이름표가 아니라서 옮기지 않았다).
  assert.ok(INSTANCES.includes("유안타증권"), "백엔드 주석의 그 자리가 바뀌었다");
});

// ─────────────────────────────────────────────────────────────────────────────
// ⑻ 컴플라이언스
// ─────────────────────────────────────────────────────────────────────────────

test("이 자리 글자에 금지표현이 0건이다", () => {
  const all = [
    ...Object.values(WEB_SHORT_BROKER_NAMES),
    ...Object.values(BACKEND_BROKER_NAMES),
    ...Object.values(VENUE_BROKER_NAMES),
  ].join(" ");
  for (const bad of ["자동매매", "수익보장", "투자자문", "일임", "원금보장"]) {
    assert.equal(all.includes(bad), false, "금지표현이 있다: " + bad);
  }
});
