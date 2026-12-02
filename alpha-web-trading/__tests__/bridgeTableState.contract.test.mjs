/**
 * bridgeTableState.contract.test.mjs — 웹 트레이딩 「잔고」·「체결」·「미체결」 표가
 * ⟪브릿지에 못 물어본 것⟫ 을 ⟪없는 것⟫ 이라고 적지 않는다는 계약.
 *
 * 실행: node --test __tests__/bridgeTableState.contract.test.mjs
 *
 * ★이 테스트가 지키는 것★
 *  ⑴ 브릿지가 안 떠 있는 회(`catch`)·키움 로그인 전(`{"ok":false}`)·모양을 못 읽은 회는
 *     ★「…없습니다」 라고 적지 않는다★ — 사유를 적고, ⟪0건이 아니다⟫ 를 말한다.
 *  ⑵ ⟪물어봤고 0건⟫ 인 회는 ★종전 글자·아이콘과 한 글자도 같다★.
 *  ⑶ `/balance` 캐시 갈래(`ok:true` 인데 `holdings` 칸 없음)를 ⟪0건⟫ 으로 읽지 않는다.
 *  ⑷ 안심 아이콘(✅·📦·🧾)은 ⟪정말 0건인 회⟫ 에만 붙는다.
 *  ⑸ 요약 한 벌에 넘길 꼴은 `null`(못 받았다)과 `[]`(받았고 0건)을 가른다.
 *  ⑹ 배선 — `Portfolio.tsx` 에 `?? []` 로 뭉개는 자리와 손박음 빈 상태가 0건이고,
 *     브릿지 주소·헤더는 0글자 바뀌지 않았다.
 *  ⑺ 백엔드 소스 대조 — 브릿지가 실제로 그 칸 이름·`ok:false` 꼴로 답한다.
 *  ⑻ 컴플라이언스 — 새 글자에 금지표현이 0건이다.
 */
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

import {
  BRIDGE_TABLE_EMPTY,
  BRIDGE_TABLE_FIELD,
  BRIDGE_UNKNOWN_ICON,
  bridgeRows,
  bridgeTableView,
  readBridgeTable,
} from "../src/lib/bridgeTableState.ts";

const HERE = dirname(fileURLToPath(import.meta.url));
const read = (...p) => readFileSync(join(HERE, "..", ...p), "utf8");
const KEYS = ["balance", "executed", "pending"];

// ── ⑴ 못 받은 회 ───────────────────────────────────────────────────────────
test("브릿지가 안 떠 있는 회 — 「없습니다」 가 아니라 사유를 적는다", () => {
  for (const key of KEYS) {
    const v = bridgeTableView(key, { kind: "offline" });
    assert.equal(v.rows.length, 0);
    assert.notEqual(v.empty.title, BRIDGE_TABLE_EMPTY[key].title);
    assert.match(v.empty.title, /가져오지 못했습니다/);
    assert.match(v.empty.hint, /브릿지를 실행한 뒤/);
    assert.match(v.empty.hint, /0건이라는 뜻이 아닙니다/);
  }
});

test("키움 로그인 전 — 브릿지가 적어 보낸 사유를 그대로 적는다", () => {
  for (const key of KEYS) {
    const v = bridgeTableView(key, { kind: "refused", reason: "not connected" });
    assert.notEqual(v.empty.title, BRIDGE_TABLE_EMPTY[key].title);
    assert.match(v.empty.hint, /브릿지가 답한 사유: not connected/);
    assert.match(v.empty.hint, /0건이라는 뜻이 아닙니다/);
  }
});

test("사유가 없으면 지어내지 않는다", () => {
  const v = bridgeTableView("executed", { kind: "refused" });
  assert.doesNotMatch(v.empty.hint, /사유:/);
  assert.match(v.empty.hint, /0건이라는 뜻이 아닙니다/);
});

test("불러오는 중 — 아직 아무것도 단정하지 않는다", () => {
  for (const key of KEYS) {
    const v = bridgeTableView(key, { kind: "loading" });
    assert.match(v.empty.title, /불러오는 중입니다/);
    assert.notEqual(v.empty.title, BRIDGE_TABLE_EMPTY[key].title);
  }
});

// ── ⑵ 잰 0 은 삼키지 않는다 ────────────────────────────────────────────────
test("받았고 0건 — 종전 글자·아이콘과 한 글자도 같다", () => {
  const was = {
    balance: ["📦", "보유 종목이 없습니다", "매수가 체결되면 보유 종목과 실시간 손익이 표시됩니다."],
    executed: ["🧾", "체결 내역이 없습니다", "오늘 체결된 주문이 여기에 시간순으로 표시됩니다."],
    pending: ["✅", "미체결 주문이 없습니다", "체결 대기 중인 주문이 있으면 여기에 표시됩니다."],
  };
  for (const key of KEYS) {
    const v = bridgeTableView(key, { kind: "ok", rows: [] });
    assert.deepEqual([v.empty.icon, v.empty.title, v.empty.hint], was[key]);
  }
});

test("행이 있으면 아무 말도 안 한다", () => {
  const v = bridgeTableView("balance", { kind: "ok", rows: [{ shcode: "005930" }] });
  assert.equal(v.empty, null);
  assert.equal(v.rows.length, 1);
});

// ── ⑶ 응답 읽기 ────────────────────────────────────────────────────────────
test("`ok:true` + 칸이 배열 — 받았다", () => {
  const l = readBridgeTable({ ok: true, holdings: [{ shcode: "005930" }] }, "balance");
  assert.equal(l.kind, "ok");
  assert.equal(l.rows.length, 1);
});

test("`/balance` 캐시 갈래(`ok:true` · `holdings` 칸 없음)를 ⟪0건⟫ 으로 읽지 않는다", () => {
  const l = readBridgeTable({ ok: true, account_no: "123", market_closed: true }, "balance");
  assert.equal(l.kind, "unreadable");
  const v = bridgeTableView("balance", l);
  assert.notEqual(v.empty.title, BRIDGE_TABLE_EMPTY.balance.title);
  assert.match(v.empty.hint, /목록 칸이 응답에 없습니다/);
  assert.match(v.empty.hint, /0건이라는 뜻이 아닙니다/);
});

test("`ok:false` — 거절이고, 브릿지가 쓴 `error` 를 쥔다", () => {
  const l = readBridgeTable({ ok: false, error: "not connected" }, "executed");
  assert.equal(l.kind, "refused");
  assert.equal(l.reason, "not connected");
});

test("본문이 객체가 아니면 모양을 못 읽은 것이다", () => {
  for (const raw of [null, undefined, "", 0, "not json"]) {
    assert.equal(readBridgeTable(raw, "pending").kind, "unreadable");
  }
});

test("칸이 배열이 아니면 ⟪0건⟫ 이 아니다", () => {
  assert.equal(readBridgeTable({ ok: true, executions: {} }, "executed").kind, "unreadable");
});

// ── ⑷ 안심 아이콘은 정말 0건인 회에만 ────────────────────────────────────
test("못 받은 회에는 ✅·📦·🧾 가 0건이다", () => {
  for (const key of KEYS) {
    for (const load of [{ kind: "offline" }, { kind: "refused" }, { kind: "unreadable" }, { kind: "loading" }]) {
      const icon = bridgeTableView(key, load).empty.icon;
      assert.equal(icon, BRIDGE_UNKNOWN_ICON);
      assert.ok(!["✅", "📦", "🧾"].includes(icon));
    }
  }
});

// ── ⑸ 요약 한 벌에 넘길 꼴 ────────────────────────────────────────────────
test("`bridgeRows` 는 `null`(못 받았다)과 `[]`(받았고 0건)을 가른다", () => {
  assert.equal(bridgeRows({ kind: "ok", rows: [] }).length, 0);
  for (const load of [{ kind: "loading" }, { kind: "offline" }, { kind: "refused" }, { kind: "unreadable" }]) {
    assert.equal(bridgeRows(load), null);
  }
});

// ── ⑹ 배선 ────────────────────────────────────────────────────────────────
test("배선 — `Portfolio.tsx` 가 세 표를 이 한 벌로 그린다", () => {
  const src = read("src", "components", "Portfolio.tsx");
  assert.match(src, /from "@\/lib\/bridgeTableState"/);
  for (const box of ["balanceBox", "executedBox", "pendingBox"]) {
    // ★행 수로 갈라서는 안 된다★ `rows.length === 0` 은 ⟪못 받은 회⟫ 와 ⟪0건인 회⟫ 를
    //   다시 같은 것으로 만든다 — 갈림은 `empty` 가 쥔다(그것이 이 조각의 몸통이다).
    assert.ok(src.includes(`{${box}.empty ? (`), box);
    assert.ok(!src.includes(`${box}.rows.length === 0`), box);
  }
  assert.match(src, /balanceSummaryView\(bridgeRows\(balanceLoad\)\)/);
});

test("배선 — ⟪못 받은 것⟫ 을 `?? []` 로 뭉개는 자리가 0건이다", () => {
  const src = read("src", "components", "Portfolio.tsx");
  for (const dead of ["liveBalance ??", "liveExecuted ??", "livePending ??"]) {
    assert.ok(!src.includes(dead), dead);
  }
});

test("배선 — 손박음 빈 상태 문장이 화면에 0건이다", () => {
  const src = read("src", "components", "Portfolio.tsx");
  for (const s of ["보유 종목이 없습니다", "체결 내역이 없습니다", "미체결 주문이 없습니다"]) {
    assert.ok(!src.includes(s), s);
  }
});

test("배선 — 브릿지 주소·헤더는 0글자 바뀌지 않았다", () => {
  const src = read("src", "components", "Portfolio.tsx");
  for (const p of ["${BRIDGE_URL}/balance", "${BRIDGE_URL}/executions", "${BRIDGE_URL}/chejan"]) {
    assert.ok(src.includes(p), p);
  }
  // 브릿지는 Bearer 를 요구하지 않는다 — 세고 나서 붙이지 않았다(모듈 머리말 참조).
  assert.ok(!/BRIDGE_URL\}\/(balance|executions|chejan)`[^)]*Authorization/.test(src));
});

// ── ⑺ 백엔드(브릿지) 소스 대조 ───────────────────────────────────────────
test("브릿지가 실제로 그 칸 이름으로 답한다", () => {
  const b = read("..", "broker_bridge", "bridge_server.py");
  for (const key of KEYS) {
    assert.ok(b.includes(`"${BRIDGE_TABLE_FIELD[key]}"`), BRIDGE_TABLE_FIELD[key]);
  }
});

test("브릿지가 미연결에 `{\"ok\": False, \"error\": \"not connected\"}` 를 낸다", () => {
  const b = read("..", "broker_bridge", "bridge_server.py");
  assert.match(b, /"ok":\s*False,\s*"error":\s*"not connected"/);
});

test("`/balance` 캐시 갈래가 `ok` 를 참으로 세운다 — 이 한 벌의 전제다", () => {
  const b = read("..", "broker_bridge", "bridge_server.py");
  assert.match(b, /bal\["ok"\]\s*=\s*True/);
});

// ── ⑻ 컴플라이언스 ───────────────────────────────────────────────────────
test("새 글자에 금지표현이 0건이다", () => {
  const mod = read("src", "lib", "bridgeTableState.ts");
  for (const bad of ["자동매매", "수익보장", "원금보장", "투자자문", "일임", "추천", "안전", "확실"]) {
    assert.ok(!mod.includes(bad), bad);
  }
});
