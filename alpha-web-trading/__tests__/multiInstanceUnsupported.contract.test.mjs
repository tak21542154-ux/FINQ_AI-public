/**
 * multiInstanceUnsupported.contract.test.mjs — 좌측 계좌 목록(`MultiInstancePanel`)이
 * ★이미 만들어져 있는 ⟪닿을 곳이 없는⟫ 계좌★ 를 여느 계좌와 똑같이 그리지 않는다는
 * 계약(§178).
 *
 * 실행: node --test "__tests__/multiInstanceUnsupported.contract.test.mjs"
 *
 * ★왜 있는가(2026-10-17 에 소스로 셌다 · 추측 0건)★
 *  ⑴ 백엔드는 2026-09-10 부터 그 증권사로 ⟪새 계좌를 만드는 것⟫ 을 400 으로 막는다
 *    (`routes/instances.py:335` — `STOCK_NO_ENDPOINT` 게이트). ★그 게이트 이전에
 *    만들어진 행은 남아 있고★ 목록은 웹·PC·폰이 `GET /api/instances` 한 벌이다.
 *  ⑵ 그 계좌에서 [시작] 을 누르면 `_init_broker()` 가 터지는데 `except Exception` 이
 *    삼키고 ★HTTP 200 + `status:"running"`★ 이 돌아온다(PC `deadInstanceNotice` 가
 *    그 경로를 끝까지 따라가 적어 둔 그 자리다) ⇒ 초록 「실행중」 이 켜지지만
 *    broker 가 `None` 이라 시세·잔고·주문이 ★한 건도★ 닿지 않는다.
 *  ⑶ ★그런데 이 패널은 0글자였다★ `BROKER_LABELS`·`BROKER_COLORS` 가 `samsung`·
 *    `miraeasset` 를 ⟪브랜드색까지⟫ 쥐고 여느 증권사와 0픽셀 다르지 않게 그렸다.
 *
 * ★무엇을 지키는가★
 *  ⑴ 판정·글자를 ⟪제가 짓지 않는다⟫ — `lib/brokerConnectSupport` 한 벌에서만 받는다.
 *  ⑵ 꼬리표가 ⟪누르기 전에⟫ 보인다 — 증권사 뱃지 옆, 상태 토글 단추보다 앞.
 *  ⑶ 사유 전문이 `noOrder` 상자 ⟪위⟫ 에 선다(더 근본인 사실이 먼저다).
 *  ⑷ 붙는 증권사에는 ★0픽셀★ 이다.
 *  ⑸ ★새 색 0개★ — 이 패널이 이미 쓰는 두 값 그대로다.
 *  ⑹ `nhana` 는 ⟪일부러 안 넣었다⟫ — 백엔드에 0건인 웹 전용 별칭이다(§178).
 */
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

import {
  brokerConnectSupport,
  instanceStartLock,
  OCX_KIWOOM_ONLY_BROKER_IDS,
  OCX_KIWOOM_ONLY_NOTE,
  BROKER_UNSUPPORTED_BADGE,
  BROKER_UNSUPPORTED_START_TITLE,
} from "../src/lib/brokerConnectSupport.ts";

const HERE = dirname(fileURLToPath(import.meta.url));
const read = (...p) => readFileSync(join(HERE, "..", ...p), "utf8");
const PANEL = read("src", "components", "MultiInstancePanel.tsx");
const PY_REG = read("..", "alpha-backend", "app", "adapters", "unified_registry.py");
const PY_INST = read("..", "alpha-backend", "app", "api", "routes", "instances.py");
const PC_DEAD = read("..", "alpha-desktop", "src", "lib", "deadInstanceNotice.ts");

/** 주석·머리말을 세지 않는다 — ⟪그려지는 코드⟫ 에서만 센다. */
const codeOnly = (src) =>
  src
    .replace(/\/\*[\s\S]*?\*\//g, "")
    .replace(/\{\/\*[\s\S]*?\*\/\}/g, "")
    .replace(/^\s*\/\/.*$/gm, "");
const CODE = codeOnly(PANEL);

// ── ⑴ 판정을 제가 짓지 않는다 ────────────────────────────────────────────────

test("이 패널은 판정을 ⟪한 벌⟫ 에서만 받는다", () => {
  assert.ok(PANEL.includes('from "@/lib/brokerConnectSupport"'));
  // 줄마다 ⟪그 줄의 증권사⟫ 로 묻는다 — 화면 전체에 한 번 묻는 것이 아니다.
  assert.match(CODE, /brokerConnectSupport\(inst\.broker_type,\s*inst\.broker_label\)/);
});

test("글자를 ⟪베껴 적지⟫ 않았다 — 사유 문장·꼬리표·id 목록이 이 파일에 0건이다", () => {
  assert.equal(PANEL.includes(OCX_KIWOOM_ONLY_NOTE), false);
  assert.equal(PANEL.includes("키움 OpenAPI+ 에만 붙습니다"), false);
  // 머리말·주석은 ⟪근거⟫ 라 셀 자리가 아니다 — ⟪그려지는 코드⟫ 에서만 센다.
  assert.equal(CODE.includes("STOCK_NO_ENDPOINT"), false);
  // 꼬리표 글자를 손으로 적지 않았다 — 한 벌의 `badge` 를 그대로 찍는다.
  assert.equal(CODE.includes(`"${BROKER_UNSUPPORTED_BADGE}"`), false);
  assert.match(CODE, /\{connect\.badge\}/);
  assert.match(CODE, /\{connect\.note\}/);
  // 못 붙는 id 를 이 화면이 ⟪제 손으로⟫ 묶는 배열이 0건이다.
  assert.equal(/\[\s*["']samsung["']/.test(CODE), false);
});

// ── ⑵ 꼬리표는 ⟪누르기 전에⟫ 보여야 뜻이 있다 ───────────────────────────────

test("꼬리표가 증권사 뱃지 옆 · 상태 토글 단추보다 ★앞★ 이다", () => {
  const brokerBadge = CODE.indexOf("{inst.broker_label}");
  const badge = CODE.indexOf("{connect.badge}");
  const toggle = CODE.indexOf("toggleStatus(inst.id)");
  assert.ok(brokerBadge > 0 && badge > 0 && toggle > 0);
  assert.ok(badge > brokerBadge, "꼬리표가 증권사 뱃지보다 앞에 있다");
  assert.ok(badge < toggle, "꼬리표가 상태 토글 단추보다 ⟪뒤⟫ 에 있다");
});

test("사유 전문이 `noOrder` 상자 ★위★ 에 선다 — 더 근본인 사실이 먼저다", () => {
  const note = CODE.indexOf("{connect.note}");
  const noOrder = CODE.indexOf("{noOrder.text}");
  assert.ok(note > 0 && noOrder > 0);
  assert.ok(note < noOrder);
});

test("두 조각 다 ⟪글자가 있을 때만⟫ 선다 — 빈 상자를 그리지 않는다", () => {
  assert.match(CODE, /connect\.badge !== ""/);
  assert.match(CODE, /connect\.note !== ""/);
});

// ── ⑶ 붙는 증권사에는 0픽셀 ─────────────────────────────────────────────────

test("붙는 증권사 계좌에는 두 조각이 ★0픽셀★ 이다", () => {
  for (const id of ["kiwoom", "hantu", "ebest", "toss", "db", "mock", "upbit"]) {
    const r = brokerConnectSupport(id, "키움");
    assert.equal(r.badge, "");
    assert.equal(r.note, "");
  }
});

test("못 붙는 계좌에는 ⟪그 계좌의 증권사 이름⟫ 으로 사유가 선다", () => {
  const r = brokerConnectSupport("samsung", "삼성");
  assert.equal(r.badge, BROKER_UNSUPPORTED_BADGE);
  assert.match(r.note, /^삼성 는 /);
  assert.match(r.note, /한 건도 닿지 않고/);
});

// ── ⑷ 새 색 0개 — 이 패널이 이미 쓰는 두 값이다 ─────────────────────────────

test("★새 색 0개★ — 호박색 두 값이 이 패널에 ⟪전부터⟫ 있던 그것이다", () => {
  // `#3a2f0a`(⊘ 자산군 뱃지) · `#2a230a`·`#e5b94e`·`#4a3b10`(`noOrder` 상자)
  for (const hex of ["#3a2f0a", "#2a230a", "#e5b94e", "#4a3b10"]) {
    assert.ok(CODE.split(hex).length - 1 >= 2, `${hex} 가 ⟪새 색⟫ 이다`);
  }
});

// ── ⑸ 근거가 백엔드에 실재한다 — 어느 한쪽이 바뀌는 날 ★빨강★ ────────────────

test("백엔드가 그 표의 계좌를 ⟪만들지 못하게⟫ 막는다는 근거가 실재한다", () => {
  assert.match(PY_INST, /if _bt_stock in _UR\.STOCK_NO_ENDPOINT:/);
  assert.match(PY_INST, /계좌는 만들 수 없습니다/);
});

test("그 표에 걸리면 어댑터가 ⟪None⟫ 이라는 근거가 실재한다", () => {
  assert.match(PY_REG, /STOCK_NO_ENDPOINT\s*=\s*\{/);
  assert.match(PY_REG, /if bt in cls\.STOCK_NO_ENDPOINT:/);
});

// ── ⑹ `nhana` — ⟪일부러 안 넣었다⟫(§178 · 세어 보고 뺐다) ───────────────────

test("`nhana` 는 ⟪웹 전용 별칭⟫ 이라 한 벌에 0건이다 — 근거 없이 막지 않는다", () => {
  // 이 패널의 폴백 표에는 있다(화면이 이름을 그릴 수 있어야 하므로).
  assert.ok(PANEL.includes("nhana:"));
  // 그런데 백엔드 두 파일에 ★0건★ 이다 ⇒ 「안 붙는다」 고 말할 근거가 없다.
  assert.equal(PY_REG.includes("nhana"), false);
  assert.equal(PY_INST.includes("nhana"), false);
  // 그래서 한 벌이 ⟪막지 않는다⟫ — 이 줄은 여느 계좌처럼 그려진다.
  assert.equal(OCX_KIWOOM_ONLY_BROKER_IDS.includes("nhana"), false);
  assert.equal(brokerConnectSupport("nhana", "NH").note, "");
});

// ── ⑻ [시작] 을 ⟪잠근다⟫ — 그런데 [정지] 는 막지 않는다 ─────────────────────

test("못 붙는 증권사 계좌의 [시작] 은 ★잠긴다★", () => {
  for (const id of OCX_KIWOOM_ONLY_BROKER_IDS) {
    for (const st of ["stopped", "paused", "error", "", null, undefined]) {
      const lock = instanceStartLock({ brokerId: id, status: st });
      assert.equal(lock.locked, true, `${id}/${st} 가 안 잠겼다`);
      assert.equal(lock.title, BROKER_UNSUPPORTED_START_TITLE);
    }
  }
});

test("★이미 켜져 있는 계좌는 ⟪잠그지 않는다⟫★ — 고객이 멈출 수 있어야 한다", () => {
  for (const id of OCX_KIWOOM_ONLY_BROKER_IDS) {
    const lock = instanceStartLock({ brokerId: id, status: "running" });
    assert.equal(lock.locked, false, `${id} 의 [정지] 가 막혔다`);
    assert.equal(lock.title, "");
  }
});

test("붙는 증권사·모르는 id 는 ★어느 상태에서도 0픽셀★ 이다(근거 없이 막지 않는다)", () => {
  for (const id of ["kiwoom", "hantu", "ebest", "toss", "db", "mock", "upbit", "nhana", "", null]) {
    for (const st of ["running", "stopped", "paused", "error"]) {
      const lock = instanceStartLock({ brokerId: id, status: st });
      assert.equal(lock.locked, false, `${id}/${st} 가 잠겼다`);
      assert.equal(lock.title, "");
    }
  }
});

test("잠금 사유가 ⟪PC 한 벌의 글자⟫ 와 같다 — 한쪽이 바뀌는 날 ★빨강★", () => {
  assert.ok(
    PC_DEAD.includes(BROKER_UNSUPPORTED_START_TITLE),
    "PC `deadInstanceNotice` 의 buttonTitle 과 글자가 갈라졌다",
  );
});

test("이 패널은 잠금 판정·사유를 ⟪제가 짓지 않는다⟫", () => {
  assert.match(CODE, /instanceStartLock\(\{\s*brokerId: inst\.broker_type,\s*status: inst\.status\s*\}\)/);
  assert.match(CODE, /disabled=\{startLock\.locked\}/);
  assert.match(CODE, /title=\{startLock\.title \|\| undefined\}/);
  // 사유 글자를 베껴 적지 않았다.
  assert.equal(PANEL.includes(BROKER_UNSUPPORTED_START_TITLE), false);
  // 잠그는 단추는 ⟪그 토글 하나⟫ 다 — 다른 단추를 덤으로 막지 않았다.
  assert.equal(CODE.split("disabled={startLock.locked}").length - 1, 1);
  // 토글 자체는 그대로 눌린다(한 벌이 잠그지 않은 회).
  assert.match(CODE, /toggleStatus\(inst\.id\)/);
});

test("잠근 회에만 사유가 붙는다 — 붙는 계좌의 단추에는 `title` 이 0개다", () => {
  assert.equal(instanceStartLock({ brokerId: "kiwoom", status: "stopped" }).title, "");
  assert.equal(instanceStartLock({ brokerId: "samsung", status: "running" }).title, "");
});

// ── ⑼ 컴플라이언스 ──────────────────────────────────────────────────────────

test("금지표현이 0건이다", () => {
  for (const w of ["자동매매", "수익보장", "투자자문", "일임", "원금보장"]) {
    assert.equal(PANEL.includes(w), false, `금지표현 「${w}」 가 있다`);
    assert.equal(brokerConnectSupport("samsung", "삼성").note.includes(w), false);
  }
});
