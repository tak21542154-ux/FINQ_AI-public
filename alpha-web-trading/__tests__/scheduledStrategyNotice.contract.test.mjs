/**
 * scheduledStrategyNotice.contract.test.mjs — 「전략」 탭의 ★줄마다★, 서버가 조회마다
 * 실어 보내는 ⟪주문이 안 나간다 / 멈춘 줄 알았는데 나간다⟫ 두 사실을 그 줄이
 * 스스로 말한다는 계약(§178).
 *
 * 실행: node --test "__tests__/scheduledStrategyNotice.contract.test.mjs"
 *
 * ★무엇을 지키는가★
 *  ⑴ 판정 — `live_order_supported === false` 인 회에만 적고, 그 밖은 ⟪아무 말도 안 한다⟫.
 *  ⑵ 판정 — `instance_notice` 가 ★서버 문장으로 왔을 때만★ 적는다(짐작해 짓지 않는다).
 *  ⑶ 두 사실이 ⟪함께⟫ 설 수 있다 — 서로 반대 방향이라 하나로 묶지 않는다.
 *  ⑷ 문장을 ★화면·한 벌이 짓지 않는다★ — 전문은 서버가 쓰고, 기본 문장 하나는
 *     ★PC 가 쓰는 그 글자 그대로★ 다.
 *  ⑸ 근거 — 백엔드 목록 응답에 그 네 칸이 실재한다(소스를 읽어 센다).
 *  ⑹ 배선 — 줄에 `notices` 가 실리고 화면이 그것을 편다 · 손박음 문장 0건.
 *  ⑺ 실자금 — 이 한 벌에 `fetch`·pause·resume 이 0건이다.
 *  ⑻ 컴플라이언스 — 이 자리 글자에 금지표현이 0건이다.
 */
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

import {
  STRATEGY_NOTICE_MARK,
  STRATEGY_LIVE_ORDER_FALLBACK,
  strategyRowNotices,
  scheduledStrategyRows,
} from "../src/lib/scheduledStrategyList.ts";

const HERE = dirname(fileURLToPath(import.meta.url));
const read = (...p) => readFileSync(join(HERE, "..", ...p), "utf8");
const readRepo = (...p) => readFileSync(join(HERE, "..", "..", ...p), "utf8");
const NL = String.fromCharCode(10);
const SCREEN = read("src", "components", "OrderPanel.tsx");
const LIB = read("src", "lib", "scheduledStrategyList.ts");
/** 주석을 뺀 ★실행되는 줄★ 만 — 머리말이 근거로 적은 이름을 결함으로 세지 않는다. */
const codeOnly = (src) =>
  src
    .split(NL)
    .filter((l) => !/^\s*(\/\/|\*|\/\*)/.test(l))
    .join(NL);

// ── ⑴ 실주문 미지원 ───────────────────────────────────────────────────────

test("`live_order_supported: false` 면 ⚠ 와 ★서버가 쓴 전문★ 을 적는다", () => {
  const notice = "국내 선물은 실주문 전송이 아직 지원되지 않습니다 — 조건 감시·기록은 동작하지만 주문은 나가지 않습니다.";
  const got = strategyRowNotices({
    live_order_supported: false,
    live_order_notice: notice,
  });
  assert.equal(got.length, 1);
  assert.deepEqual(got[0], {
    mark: STRATEGY_NOTICE_MARK,
    text: notice,
    kind: "live_order",
  });
});

test("구버전 서버가 문장을 비워 보내면 ★PC 와 같은 기본 문장★ 을 적는다", () => {
  for (const raw of [
    { live_order_supported: false },
    { live_order_supported: false, live_order_notice: "   " },
    { live_order_supported: false, live_order_notice: 7 },
  ]) {
    const got = strategyRowNotices(raw);
    assert.equal(got.length, 1);
    assert.equal(got[0].text, STRATEGY_LIVE_ORDER_FALLBACK);
  }
});

test("★모르면 말하지 않는다★ `false` 가 아닌 모든 회는 ⟪주문⟫ 고지가 0건이다", () => {
  for (const raw of [
    {},
    { live_order_supported: true },
    // ★문장만 와도 단정하지 않는다★ 플래그가 `false` 가 아니면 아무 말도 안 한다.
    { live_order_notice: "주문이 나가지 않습니다." },
    { live_order_supported: "false" },
    { live_order_supported: 0 },
    { live_order_supported: null },
  ]) {
    assert.deepEqual(
      strategyRowNotices(raw).filter((n) => n.kind === "live_order"),
      [],
      `${JSON.stringify(raw)} 에 없는 고지를 적었다`,
    );
  }
  for (const raw of [null, undefined, "뭐라도", 3, []]) {
    assert.deepEqual(strategyRowNotices(raw), []);
  }
});

// ── ⑵ 인스턴스 사정 ───────────────────────────────────────────────────────

test("`instance_notice` 는 ★서버 문장이 왔을 때만★ 적는다 — 짐작해 짓지 않는다", () => {
  const notice =
    "이 전략이 연결된 인스턴스는 '정지됨' 상태입니다 — 그래도 예약매매는 인스턴스 상태와 무관하게 계속 조건을 감시하고, 조건이 맞으면 주문을 시도합니다. 멈추려면 이 전략을 일시정지하세요.";
  assert.deepEqual(strategyRowNotices({ instance_notice: notice }), [
    { mark: STRATEGY_NOTICE_MARK, text: notice, kind: "instance" },
  ]);
  // ★`instance_status` 만으로 사정을 지어내지 않는다★
  for (const raw of [
    { instance_status: "정지됨" },
    { instance_status: "오류", instance_notice: "" },
    { instance_notice: "   " },
    { instance_notice: 1 },
  ]) {
    assert.deepEqual(
      strategyRowNotices(raw).filter((n) => n.kind === "instance"),
      [],
      `${JSON.stringify(raw)} 에 없는 고지를 적었다`,
    );
  }
});

// ── ⑶ 두 사실은 함께 선다 ─────────────────────────────────────────────────

test("두 사실이 ⟪함께⟫ 서고, 순서는 주문 → 인스턴스다", () => {
  const got = strategyRowNotices({
    live_order_supported: false,
    live_order_notice: "주문은 나가지 않습니다.",
    instance_notice: "인스턴스는 '정지됨' 상태입니다.",
  });
  assert.equal(got.length, 2);
  assert.deepEqual(got.map((n) => n.kind), ["live_order", "instance"]);
  // ★서로 다른 말이다★ 하나로 묶으면 한쪽 사실이 사라진다.
  assert.notEqual(got[0].text, got[1].text);
});

// ── ⑷ 문장을 짓지 않는다 ─────────────────────────────────────────────────

test("기본 문장이 ★PC `SCHEDULED_ROW_LIVE_ORDER_FALLBACK` 과 한 글자도 같다★", () => {
  const pc = readRepo(
    "alpha-desktop",
    "src",
    "lib",
    "scheduledRowLiveOrder.ts",
  );
  const m = pc.match(/SCHEDULED_ROW_LIVE_ORDER_FALLBACK\s*=\s*$/m)
    ? pc.match(/SCHEDULED_ROW_LIVE_ORDER_FALLBACK\s*=\s*[\r\n]+\s*'([^']+)'/)
    : pc.match(/SCHEDULED_ROW_LIVE_ORDER_FALLBACK\s*=\s*'([^']+)'/);
  assert.ok(m, "PC 기본 문장을 못 찾았다");
  assert.equal(STRATEGY_LIVE_ORDER_FALLBACK, m[1]);
  // 표식도 PC 가 쓰는 그 글자다.
  const mark = pc.match(/SCHEDULED_ROW_LIVE_ORDER_MARK\s*=\s*'([^']+)'/);
  assert.ok(mark, "PC 표식을 못 찾았다");
  assert.equal(STRATEGY_NOTICE_MARK, mark[1]);
});

// ── ⑸ 근거 — 서버가 그 네 칸을 실어 보낸다 ────────────────────────────────

test("★근거★ 백엔드 목록 응답에 그 네 칸이 실재한다", () => {
  const be = readRepo(
    "alpha-backend",
    "app",
    "api",
    "routes",
    "scheduled_strategy.py",
  );
  for (const key of [
    '"live_order_supported"',
    '"live_order_notice"',
    '"instance_status"',
    '"instance_notice"',
  ]) {
    assert.ok(be.includes(key), `백엔드에 ${key} 가 0건이다`);
  }
  // 목록 라우트가 `_to_dict` 와 `_with_instance_state` 를 함께 거친다.
  assert.match(be, /def list_scheduled\(/);
  assert.match(be, /_with_instance_state\(db, \[_to_dict\(s\) for s in rows\]\)/);
});

// ── ⑹ 배선 ───────────────────────────────────────────────────────────────

test("줄에 `notices` 가 실리고, 손박음 문장이 화면에 0건이다", () => {
  const rows = scheduledStrategyRows([
    {
      id: 1,
      symbol_name: "삼성전자",
      status: "pending_entry",
      live_order_supported: false,
      live_order_notice: "주문은 나가지 않습니다.",
    },
    { id: 2, symbol_name: "카카오", status: "entered" },
  ]);
  assert.equal(rows.length, 2);
  assert.equal(rows[0].notices.length, 1);
  assert.equal(rows[0].notices[0].kind, "live_order");
  // ★사정이 없는 줄은 빈 배열★ — 없는 경고를 띄우지 않는다.
  assert.deepEqual(rows[1].notices, []);
});

test("화면이 그 한 벌이 낸 것만 편다 — 글자를 제가 짓지 않는다", () => {
  const code = codeOnly(SCREEN);
  assert.match(code, /s\.notices\.map/, "화면이 `notices` 를 펴지 않는다");
  assert.match(code, /\{n\.mark\} \{n\.text\}/, "표식·전문을 그대로 적지 않는다");
  // ★화면에 그 사실을 적는 ⟪손박음 문장⟫ 이 0건이다★
  for (const bad of [
    "주문이 나가지 않습니다",
    "실주문 전송 미지원",
    "인스턴스",
    "정지됨",
  ]) {
    assert.equal(
      code.includes(bad),
      false,
      `화면에 손박음 문장 「${bad}」 이 있다`,
    );
  }
  // 색을 새로 짓지 않았다 — 형제(현물 고지 줄)가 이미 쓰는 그 색이다.
  assert.match(code, /text-\[#f59e0b\]/);
  assert.match(read("src", "components", "CryptoTrading.tsx"), /text-\[#f59e0b\]/);
});

// ── ⑺ 실자금 ─────────────────────────────────────────────────────────────

test("이 한 벌이 ⟪보내는 일⟫ 을 0건 한다", () => {
  const code = codeOnly(LIB);
  for (const bad of ["fetch(", "/pause", "/resume", "method:", "_LIVE_ORDER_ENABLED"]) {
    assert.equal(code.includes(bad), false, `한 벌에 ${bad} 가 있다`);
  }
});

// ── ⑻ 컴플라이언스 ───────────────────────────────────────────────────────

test("이 자리 글자에 금지표현이 0건이다", () => {
  const texts = [
    STRATEGY_NOTICE_MARK,
    STRATEGY_LIVE_ORDER_FALLBACK,
  ].join(" ");
  for (const bad of [
    "자동매매",
    "수익보장",
    "원금보장",
    "보장",
    "추천",
    "투자자문",
    "일임",
    "공증",
    "안전",
  ]) {
    assert.equal(texts.includes(bad), false, `금지표현 「${bad}」 이 있다`);
  }
});
