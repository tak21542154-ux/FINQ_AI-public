/**
 * instanceListEmpty.contract.test.mjs — 웹 왼쪽 기둥 「계좌 목록」의 ★빈 자리★ 가
 * ⟪못 읽은 것⟫ 과 ⟪정말 0건⟫ 을 가른다는 계약(§178), 그리고 ⟪정말 0건⟫ 인 회에만
 * ⟪어디서 만드는지⟫ 를 짚는다는 계약.
 *
 * 실행: node --test "__tests__/instanceListEmpty.contract.test.mjs"
 *
 * ★종전 결함(2026-10-17 에 소스로 셌다 · 추측 0건)★
 *  ⑴ 그 자리는 `{instances.map(...)}` ★하나★ 였다 — 0건 갈래가 ⟪0줄⟫ 이라
 *    계좌가 한 건도 없는 고객이 처음 보는 화면은 ★아무 글자도 없는 빈 기둥★ 이었다.
 *  ⑵ 목록 씨앗값이 `[]` 이고 `setInstances` 는 ⟪성공했을 때만⟫ 불렸다(401·네트워크
 *    실패는 `catch` 가 ⟪빈 목록 유지⟫ 였다) ⇒ ⟪모르는 회⟫ 와 ⟪정말 0건⟫ 이
 *    화면에서 똑같이 생겼다.
 *  ⑶ 기둥 밑 [새 인스턴스 추가] 단추는 ⟪조건 없이⟫ 서 있었다 — 못 읽은 회의 빈
 *    기둥을 ⟪지워졌다⟫ 로 읽은 고객을 ★또 등록하러⟫ 보낸다(PC 가 겪고 고친 피해다).
 *
 * ★무엇을 지키는가★
 *  ⑴ 네 갈래가 갈린다 — 미로그인 · 불러오는 중 · 못 받음 · 정말 0건.
 *  ⑵ 데이터가 플래그보다 먼저다 — 줄이 있으면 빈 자리를 그리지 않는다.
 *  ⑶ 못 읽은 회에는 ⟪0건⟫ 이라 단정하지 않고, ⟪어디서 만드는지⟫ 도 적지 않는다.
 *  ⑷ 못 읽은 회에는 [새 인스턴스 추가] 단추가 0개다.
 *  ⑸ ⟪정말 0건⟫ 의 글자가 `instanceAddGuide` 한 벌과 ★같은 것⟫ 이다(두 벌이 아니다).
 *  ⑹ 머리줄이 폰 `noInstanceAlert().title` 과 ★한 글자도 같다★.
 *  ⑺ PC 의 '우측 상단에서 추가하세요' 를 베끼지 않는다 — 웹엔 그 자리가 없다.
 *  ⑻ 화면이 글자를 갖지 않고 한 벌을 부른다(손박음 0건) · 실패를 0건으로 뭉개지 않는다.
 *  ⑼ 그 한 벌이 순수하다 · 컴플라이언스 금지표현 0건.
 */
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

import {
  instanceListEmptyView,
  INSTANCE_LIST_NOTE_ANONYMOUS,
  INSTANCE_LIST_NOTE_LOADING,
  INSTANCE_LIST_NOTE_FAILED,
  INSTANCE_LIST_NOTE_EMPTY,
} from "../src/lib/instanceListEmptyState.ts";
import { instanceAddGuide } from "../src/lib/instanceAddGuide.ts";

const HERE = dirname(fileURLToPath(import.meta.url));
const read = (...p) => readFileSync(join(HERE, "..", ...p), "utf8");
const LIST = read("src", "components", "MultiInstancePanel.tsx");
const PC_EMPTY = read("..", "alpha-desktop", "src", "lib", "instanceListEmptyState.ts");
const MOBILE_NO_INSTANCE = read("..", "alpha-mobile", "src", "lib", "noInstanceNotice.ts");

/** 주석을 뺀 코드(주석에는 ⟪종전에 이랬다⟫ 는 기록이 남아 거짓 양성이 난다). */
const codeOf = (src) => src.replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "");

const LOADED = { loggedIn: true, loading: false, failed: false };

// ─────────────────────────────────────────────────────────────────────────────
// ⑴ 네 갈래가 갈린다
// ─────────────────────────────────────────────────────────────────────────────

test("미로그인 회는 ⟪0건⟫ 이 아니라 ⟪로그인하면 보인다⟫ 다", () => {
  const v = instanceListEmptyView({ count: 0, loggedIn: false, loading: true, failed: false });
  assert.equal(v.kind, "anonymous");
  assert.equal(v.text, INSTANCE_LIST_NOTE_ANONYMOUS);
  assert.equal(v.text.includes("없습니다"), false, "미로그인 회에 ⟪없다⟫ 고 단정했다");
});

test("불러오는 중인 회는 ⟪0건⟫ 이 아니라 ⟪불러오는 중⟫ 이다", () => {
  const v = instanceListEmptyView({ count: 0, loggedIn: true, loading: true, failed: false });
  assert.equal(v.kind, "loading");
  assert.equal(v.text, INSTANCE_LIST_NOTE_LOADING);
  assert.equal(v.text.includes("없습니다"), false, "받기 전에 ⟪없다⟫ 고 단정했다");
});

test("못 받은 회는 ⟪0건⟫ 과 ★구분해서★ 적는다", () => {
  const v = instanceListEmptyView({ count: 0, loggedIn: true, loading: false, failed: true });
  assert.equal(v.kind, "failed");
  assert.equal(v.text, INSTANCE_LIST_NOTE_FAILED);
  assert.equal(v.text.includes("없습니다 "), false, "못 받은 것을 ⟪없다⟫ 로 뭉갰다");
  assert.notEqual(v.text, INSTANCE_LIST_NOTE_EMPTY);
});

test("읽었고 정말 0건인 회만 ⟪등록된 계좌가 없습니다⟫ 다", () => {
  const v = instanceListEmptyView({ count: 0, ...LOADED });
  assert.equal(v.kind, "empty");
  assert.equal(v.text, INSTANCE_LIST_NOTE_EMPTY);
});

test("네 갈래의 글자가 서로 다르다(같은 말을 두 원인에 쓰지 않는다)", () => {
  const texts = [
    INSTANCE_LIST_NOTE_ANONYMOUS,
    INSTANCE_LIST_NOTE_LOADING,
    INSTANCE_LIST_NOTE_FAILED,
    INSTANCE_LIST_NOTE_EMPTY,
  ];
  assert.equal(new Set(texts).size, 4, "두 갈래가 같은 글자를 쓴다");
  for (const t of texts) assert.ok(t.length > 0, "빈 글자 갈래가 있다");
});

// ─────────────────────────────────────────────────────────────────────────────
// ⑵ 데이터가 플래그보다 먼저다
// ─────────────────────────────────────────────────────────────────────────────

test("줄이 하나라도 있으면 빈 자리를 그리지 않는다(플래그가 뭐든)", () => {
  for (const flags of [
    { loggedIn: true, loading: false, failed: false },
    { loggedIn: false, loading: true, failed: true },
    { loggedIn: true, loading: true, failed: true },
  ]) {
    const v = instanceListEmptyView({ count: 1, ...flags });
    assert.equal(v.kind, "ready", "실재하는 계좌를 빈 자리로 덮었다");
    assert.equal(v.text, "");
    assert.equal(v.steps.length, 0);
    assert.equal(v.note, "");
    assert.equal(v.showAddButton, true);
  }
});

// ─────────────────────────────────────────────────────────────────────────────
// ⑶⑷ 못 읽은 회 — 단정하지 않고, 단추도 내지 않는다
// ─────────────────────────────────────────────────────────────────────────────

test("못 읽은 세 갈래에는 ⟪어디서 만드는지⟫ 를 적지 않는다", () => {
  for (const flags of [
    { loggedIn: false, loading: false, failed: false },
    { loggedIn: true, loading: true, failed: false },
    { loggedIn: true, loading: false, failed: true },
  ]) {
    const v = instanceListEmptyView({ count: 0, ...flags });
    assert.equal(v.steps.length, 0, v.kind + " 회에 만드는 자리를 짚었다");
    assert.equal(v.note, "", v.kind + " 회에 꼬리말을 적었다");
  }
});

test("못 읽은 세 갈래에는 [새 인스턴스 추가] 단추가 0개다(또 등록하러 가게 된다)", () => {
  for (const flags of [
    { loggedIn: false, loading: false, failed: false },
    { loggedIn: true, loading: true, failed: false },
    { loggedIn: true, loading: false, failed: true },
  ]) {
    const v = instanceListEmptyView({ count: 0, ...flags });
    assert.equal(v.showAddButton, false, v.kind + " 회에 그 단추가 섰다");
  }
});

test("읽은 두 갈래(0건·있음)에는 그 단추가 그대로 선다(기능을 빼지 않았다)", () => {
  assert.equal(instanceListEmptyView({ count: 0, ...LOADED }).showAddButton, true);
  assert.equal(instanceListEmptyView({ count: 3, ...LOADED }).showAddButton, true);
});

// ─────────────────────────────────────────────────────────────────────────────
// ⑸⑹⑺ 글자의 출처 — 새 어휘 0개
// ─────────────────────────────────────────────────────────────────────────────

test("⟪정말 0건⟫ 의 짚는 자리·꼬리말은 `instanceAddGuide` 한 벌 그대로다", () => {
  const v = instanceListEmptyView({ count: 0, ...LOADED });
  const g = instanceAddGuide();
  assert.deepEqual(v.steps, g.steps, "빈 자리가 ⟪다른 벌⟫ 의 자리를 짚는다");
  assert.equal(v.note, g.note, "꼬리말이 그 한 벌과 갈라졌다");
  assert.equal(v.steps.length, 2);
  assert.deepEqual(v.steps.map((s) => s.device), ["PC 앱", "모바일 앱"]);
});

test("머리줄이 폰 `noInstanceAlert().title` 과 한 글자도 같다", () => {
  const m = MOBILE_NO_INSTANCE.match(/title:\s*'([^']+)'/);
  assert.ok(m, "폰 쪽 그 글자를 못 찾았다 — 옮겨졌다면 이 시험부터 고쳐라");
  assert.equal(
    INSTANCE_LIST_NOTE_EMPTY, m[1],
    "폰과 웹이 같은 사실을 다른 말로 한다",
  );
});

test("PC 의 '우측 상단에서 추가하세요' 를 베끼지 않는다 — 웹엔 그 자리가 없다", () => {
  // PC 문장이 거기 그대로 있는지부터 센다(없어졌으면 이 시험의 전제가 바뀐 것이다).
  const pc = PC_EMPTY.match(/'(등록된 포트폴리오가 없습니다[^']*)'/);
  assert.ok(pc, "PC 쪽 그 문장을 못 찾았다 — 옮겨졌다면 이 시험부터 고쳐라");
  const web = read("src", "lib", "instanceListEmptyState.ts");
  assert.equal(
    codeOf(web).includes("우측 상단에서 추가하세요"), false,
    "웹이 ⟪여기서 추가하라⟫ 는 거짓을 적었다 — 웹에 그 자리가 0건이다(§178)",
  );
  assert.equal(codeOf(LIST).includes("우측 상단에서 추가하세요"), false);
});

// ─────────────────────────────────────────────────────────────────────────────
// ⑻ 화면이 글자를 짓지 않고, 실패를 0건으로 뭉개지 않는다
// ─────────────────────────────────────────────────────────────────────────────

test("화면이 그 한 벌을 부르고 네 칸을 그린다(손박음 0건)", () => {
  assert.ok(LIST.includes('from "@/lib/instanceListEmptyState"'), "화면이 그 한 벌을 부르지 않는다");
  const code = codeOf(LIST);
  for (const frag of [
    "instanceListEmptyView({",
    "listEmpty.kind !== \"ready\"",
    "{listEmpty.text}",
    "listEmpty.steps.map",
    "{listEmpty.note}",
    "listEmpty.showAddButton &&",
  ]) {
    assert.ok(code.includes(frag), "화면에 `" + frag + "` 이 0건이다");
  }
  // 한 벌의 문장이 화면에 ⟪손으로⟫ 박혀 있지 않다(둘이 갈라지면 또 갈린다).
  const g = instanceAddGuide();
  for (const text of [
    INSTANCE_LIST_NOTE_ANONYMOUS,
    INSTANCE_LIST_NOTE_LOADING,
    INSTANCE_LIST_NOTE_FAILED,
    INSTANCE_LIST_NOTE_EMPTY,
    g.note,
  ]) {
    assert.equal(code.includes(text), false, "화면이 그 문장을 손으로 박았다: " + text);
  }
});

test("목록 조회의 실패 갈래가 ⟪모른다⟫ 를 남긴다(빈 목록으로 삼키지 않는다)", () => {
  const code = codeOf(LIST);
  // 401·HTTP 실패·배열 아님·네트워크 끊김 — 네 갈래가 전부 깃발을 세운다.
  const failed = code.match(/setInstancesFailed\(true\)/g) ?? [];
  assert.ok(
    failed.length >= 3,
    "실패 갈래가 " + failed.length + "곳뿐이다 — 조회 실패를 ⟪0건⟫ 으로 뭉개고 있다",
  );
  assert.ok(code.includes("setInstancesLoading(false)"), "⟪불러오는 중⟫ 이 끝나지 않는다");
  assert.ok(
    /status === 401 \|\| res\.status === 403/.test(code),
    "목록 조회가 401 을 ⟪0건⟫ 과 가르지 않는다",
  );
});

// ─────────────────────────────────────────────────────────────────────────────
// ⑼ 순수함 · 컴플라이언스
// ─────────────────────────────────────────────────────────────────────────────

test("그 한 벌은 서버를 0회 부른다(순수하다)", () => {
  const src = read("src", "lib", "instanceListEmptyState.ts");
  for (const p of [/fetch\s*\(/, /authFetch/, /useState/, /Date\s*\.\s*now/]) {
    assert.equal(p.test(src), false, "그 한 벌이 순수하지 않다: " + p);
  }
});

test("이 자리 글자에 금지표현이 0건이다", () => {
  const all = [
    INSTANCE_LIST_NOTE_ANONYMOUS,
    INSTANCE_LIST_NOTE_LOADING,
    INSTANCE_LIST_NOTE_FAILED,
    INSTANCE_LIST_NOTE_EMPTY,
    instanceListEmptyView({ count: 0, ...LOADED }).note,
  ].join(" ");
  for (const bad of ["자동매매", "수익보장", "투자자문", "일임", "원금보장"]) {
    assert.equal(all.includes(bad), false, "금지표현이 있다: " + bad);
  }
});
