/**
 * instanceDashboardView.contract.test.mjs — 왼쪽 기둥 「통합 대시보드」 머리줄이
 * ★받은 적도 없는 0★ 을 수로 적지 않는다는 계약(§178).
 *
 * 실행: node --test "__tests__/instanceDashboardView.contract.test.mjs"
 *
 * ★종전 결함★ `MultiInstancePanel.tsx` 가 `useState({ total_asset: 0, total_pnl: 0,
 *   total_pnl_rate: 0, running_instances: 0, total_instances: 0 })` 로 씨앗값 0 을
 *   세우고 그것을 ⟪조건 없이⟫ 그렸다 — ⓐ 미로그인 ⓑ `res.ok` 거짓 ⓒ 네트워크 실패
 *   ⓓ 첫 응답 전, ★넷 다★ 「전체 자산 0원 · 오늘 +0원 · +0.00%」 를 ★상승 빨강★ 으로
 *   적었고, 그 옆 초록 깜빡임은 ★조건이 0개★ 였다.
 *
 * ★무엇을 지키는가★
 *  ⑴ 못 받은 회는 네 칸 전부 `—` · 중립색 · 사유를 쥔다.
 *  ⑵ ⟪받은 0⟫ 은 삼키지 않는다 — 인스턴스 0개 고객의 「0원」 은 참이다.
 *  ⑶ 비율만 따로 가린다 — 전체 자산 0원에 `+0.00%` 는 기준 없는 주장이다.
 *  ⑷ 칸 하나가 없다고 멀쩡히 받은 다른 칸을 버리지 않는다.
 *  ⑸ 백엔드가 내는 칸 이름을 ⟪소스를 읽어⟫ 잠근다(짐작이 아니다).
 *  ⑹ 화면이 글자·색·수서식을 제가 짓지 않는다(한 벌 배선).
 *  ⑺ 컴플라이언스 — 이 한 벌의 글자에 금지표현이 0건이다.
 */
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

import {
  ASSET_COLOR,
  DOWN_COLOR,
  INSTANCE_DASH_RATE_NO_BASIS_NOTE,
  INSTANCE_DASH_UNKNOWN_TEXT,
  INSTANCE_DASH_UNMEASURED_NOTE,
  NEUTRAL_COLOR,
  UP_COLOR,
  instanceDashboardView,
} from "../src/lib/instanceDashboardView.ts";

const HERE = dirname(fileURLToPath(import.meta.url));
const read = (...p) => readFileSync(join(HERE, "..", ...p), "utf8");
const PANEL = read("src", "components", "MultiInstancePanel.tsx");
const BACKEND = read(
  "..",
  "alpha-backend",
  "app",
  "services",
  "instance_manager.py",
);

const NL = String.fromCharCode(10);

/** 머리줄 묶음만 떼어 본다 — 아래 인스턴스 줄들과 섞어 세지 않는다. */
function headerBlock(src) {
  const i = src.indexOf("{/* 통합 대시보드 헤더 */}");
  assert.ok(i > 0, "머리줄 묶음이 있어야 한다");
  const j = src.indexOf("{/* 인스턴스 목록 */}", i);
  assert.ok(j > i, "그 뒤의 인스턴스 목록 묶음을 찾아야 한다");
  return src.slice(i, j);
}

/**
 * 주석을 걷어낸다 — ⟪종전 결함을 적어 둔 글⟫ 과 ⟪그리는 코드⟫ 를 섞어 세지 않는다.
 * JSX 주석(`{/* … *\/}`)·블록 주석·줄 주석 셋 다 여러 줄에 걸칠 수 있다.
 */
function codeOnly(block) {
  return block
    .replace(/\{\s*\/\*[\s\S]*?\*\/\s*\}/g, "")
    .replace(/\/\*[\s\S]*?\*\//g, "")
    .split(NL)
    .filter((l) => !l.trim().startsWith("//"))
    .join(NL);
}

const HEADER_CODE = codeOnly(headerBlock(PANEL));
const PANEL_CODE = codeOnly(PANEL);

// ── ⑴ 못 받은 회 ────────────────────────────────────────────────────────

test("못 받은 회(null)는 네 칸 전부 `—` 이고 중립색이며 사유를 쥔다", () => {
  for (const raw of [null, undefined]) {
    const v = instanceDashboardView(raw);
    assert.equal(v.assetKnown, false);
    assert.equal(v.pnlKnown, false);
    assert.equal(v.rateKnown, false);
    assert.equal(v.runKnown, false);
    assert.equal(v.assetText, INSTANCE_DASH_UNKNOWN_TEXT);
    assert.equal(v.pnlText, INSTANCE_DASH_UNKNOWN_TEXT);
    assert.equal(v.rateText, INSTANCE_DASH_UNKNOWN_TEXT);
    assert.equal(v.runText, INSTANCE_DASH_UNKNOWN_TEXT);
    assert.equal(v.assetColor, NEUTRAL_COLOR);
    assert.equal(v.pnlColor, NEUTRAL_COLOR);
    assert.equal(v.rateColor, NEUTRAL_COLOR);
    assert.equal(v.title, INSTANCE_DASH_UNMEASURED_NOTE);
  }
});

test("못 받은 회에 ⟪상승 빨강⟫ 이 0건이다 — 종전 결함의 핵심", () => {
  const v = instanceDashboardView(null);
  assert.notEqual(v.pnlColor, UP_COLOR);
  assert.notEqual(v.rateColor, UP_COLOR);
  assert.equal(v.pnlText.includes("+"), false);
  assert.equal(v.rateText.includes("+"), false);
});

test("수가 아닌 값(문자열·NaN·null)은 ⟪받은 것⟫ 으로 보지 않는다", () => {
  const v = instanceDashboardView({
    total_asset: "1000",
    total_pnl: Number.NaN,
    total_pnl_rate: null,
    running_count: "2",
    instance_count: 3,
  });
  assert.equal(v.assetKnown, false);
  assert.equal(v.pnlKnown, false);
  assert.equal(v.rateKnown, false);
  assert.equal(v.runKnown, false);
  assert.equal(v.title.includes(INSTANCE_DASH_UNMEASURED_NOTE), true);
});

// ── ⑵ ⟪받은 0⟫ 은 삼키지 않는다 ─────────────────────────────────────────

test("서버가 답한 0(인스턴스 0개 고객)은 종전 그대로 수로 적는다", () => {
  const v = instanceDashboardView({
    total_asset: 0,
    total_pnl: 0,
    total_pnl_rate: 0,
    running_count: 0,
    instance_count: 0,
  });
  assert.equal(v.assetKnown, true);
  assert.equal(v.assetText, "0");
  assert.equal(v.pnlKnown, true);
  assert.equal(v.pnlText, "+0");
  assert.equal(v.pnlColor, UP_COLOR); // 실제로 받은 보합은 종전 색 그대로
  assert.equal(v.runKnown, true);
  assert.equal(v.runText, "0/0 실행");
});

test("정상 회는 천단위 쉼표·부호·색이 종전과 같다", () => {
  const v = instanceDashboardView({
    total_asset: 12345678,
    total_pnl: 234567,
    total_pnl_rate: 1.93,
    running_count: 2,
    instance_count: 3,
  });
  assert.equal(v.assetText, (12345678).toLocaleString("ko-KR"));
  assert.equal(v.assetColor, ASSET_COLOR);
  assert.equal(v.pnlText, `+${(234567).toLocaleString("ko-KR")}`);
  assert.equal(v.pnlColor, UP_COLOR);
  assert.equal(v.rateText, "+1.93%");
  assert.equal(v.rateColor, UP_COLOR);
  assert.equal(v.runText, "2/3 실행");
  assert.equal(v.title, "");
});

test("손실 회는 파랑이고 부호를 지어내지 않는다", () => {
  const v = instanceDashboardView({
    total_asset: 1000000,
    total_pnl: -50000,
    total_pnl_rate: -4.76,
    running_count: 1,
    instance_count: 1,
  });
  assert.equal(v.pnlText, `-${(50000).toLocaleString("ko-KR")}`);
  assert.equal(v.pnlColor, DOWN_COLOR);
  assert.equal(v.rateText, "-4.76%");
  assert.equal(v.rateColor, DOWN_COLOR);
});

// ── ⑶ 비율만 따로 가린다 ────────────────────────────────────────────────

test("전체 자산 0원이면 비율은 `—` + 기준 없음 사유다(자산·손익은 적는다)", () => {
  const v = instanceDashboardView({
    total_asset: 0,
    total_pnl: 0,
    total_pnl_rate: 0,
    running_count: 0,
    instance_count: 0,
  });
  assert.equal(v.rateKnown, false);
  assert.equal(v.rateText, INSTANCE_DASH_UNKNOWN_TEXT);
  assert.equal(v.rateColor, NEUTRAL_COLOR);
  assert.equal(v.title, INSTANCE_DASH_RATE_NO_BASIS_NOTE);
  // 그 회에 ⟪못 받았다⟫ 는 사유를 적지 않는다 — 받긴 받았다.
  assert.equal(v.title.includes(INSTANCE_DASH_UNMEASURED_NOTE), false);
});

// ── ⑷ 칸 하나만 없는 회 ────────────────────────────────────────────────

test("칸 하나가 없다고 멀쩡히 받은 다른 칸을 버리지 않는다", () => {
  const v = instanceDashboardView({
    total_asset: 5000000,
    total_pnl: 10000,
    total_pnl_rate: 0.2,
    // running_count·instance_count 가 없다
  });
  assert.equal(v.assetKnown, true);
  assert.equal(v.pnlKnown, true);
  assert.equal(v.rateKnown, true);
  assert.equal(v.runKnown, false);
  assert.equal(v.runText, INSTANCE_DASH_UNKNOWN_TEXT);
  assert.equal(v.title, INSTANCE_DASH_UNMEASURED_NOTE);
});

test("구 이름(`running_instances`·`total_instances`)도 읽는다 — 폴백이 한 벌 안에 있다", () => {
  const v = instanceDashboardView({
    total_asset: 1,
    total_pnl: 0,
    total_pnl_rate: 0.1,
    running_instances: 4,
    total_instances: 7,
  });
  assert.equal(v.runKnown, true);
  assert.equal(v.runText, "4/7 실행");
});

// ── ⑸ 백엔드 소스 대조 ─────────────────────────────────────────────────

test("백엔드가 `running_count`·`instance_count` 를 낸다 — 소스를 읽어 잠근다", () => {
  assert.match(BACKEND, /"running_count":/);
  assert.match(BACKEND, /"instance_count":/);
  assert.match(BACKEND, /"total_asset":/);
  assert.match(BACKEND, /"total_pnl":/);
  assert.match(BACKEND, /"total_pnl_rate":/);
});

test("백엔드는 전체 자산이 0인 회의 비율을 ⟪재지 않고 0을 넣는다⟫ — 가리는 근거다", () => {
  assert.match(BACKEND, /if total_asset > 0 and total_pnl != 0:/);
});

// ── ⑹ 화면 배선 ────────────────────────────────────────────────────────

test("화면이 한 벌을 import 해서 쓴다", () => {
  assert.match(PANEL, /from "@\/lib\/instanceDashboardView"/);
  assert.match(PANEL, /const dash = instanceDashboardView\(dashboard\)/);
});

test("씨앗값이 수가 아니다 — `null` 로 세운다", () => {
  assert.equal(PANEL_CODE.includes("total_asset: 0,"), false);
  assert.match(
    PANEL_CODE,
    /useState<InstanceDashboardRaw \| null>\(null\)/,
  );
});

test("받은 답을 `?? 0` 으로 메우지 않는다", () => {
  assert.equal(PANEL_CODE.includes("data.total_asset ?? 0"), false);
  assert.equal(PANEL_CODE.includes("data.total_pnl ?? 0"), false);
  assert.equal(PANEL_CODE.includes("data.total_pnl_rate ?? 0"), false);
});

test("머리줄이 글자·색·수서식을 제가 짓지 않는다", () => {
  for (const banned of [
    "toFixed",
    "#FF231F",
    "#007AFF",
    "fmt(dashboard",
    ">= 0 ?",
  ]) {
    assert.equal(HEADER_CODE.includes(banned), false, banned);
  }
});

test("머리줄 네 칸이 모두 한 벌의 글자를 그린다", () => {
  for (const wired of [
    "{dash.assetText}",
    "{dash.pnlText}",
    "{dash.rateText}",
    "{dash.runText}",
  ]) {
    assert.ok(HEADER_CODE.includes(wired), wired);
  }
});

test("⟪초록 깜빡임⟫ 이 ⟪실행 수를 받은 회⟫ 에만 선다 — 종전엔 조건이 0개였다", () => {
  const i = HEADER_CODE.indexOf("animate-pulse");
  assert.ok(i > 0, "머리줄에 깜빡이는 점이 있어야 한다");
  const gate = HEADER_CODE.lastIndexOf("dash.runKnown &&", i);
  assert.ok(gate > 0 && gate < i, "그 점이 `dash.runKnown &&` 뒤에 있어야 한다");
});

test("사유를 `title` 로 쥔다 — 형제 두 화면과 같은 꼴", () => {
  assert.ok(HEADER_CODE.includes("title={dash.title || undefined}"));
});

test("단위 글자(원)는 ⟪수를 적은 회⟫ 에만 붙는다 — `— 원` 이 서지 않는다", () => {
  assert.ok(HEADER_CODE.includes("{dash.assetKnown && <span"));
  assert.ok(HEADER_CODE.includes("{dash.pnlKnown && <span"));
});

// ── ⑺ 컴플라이언스 ─────────────────────────────────────────────────────

test("이 한 벌의 글자에 금지표현이 0건이다", () => {
  const words = ["자동매매", "수익", "보장", "추천", "자문", "일임", "안전", "원금", "공증"];
  const texts = [
    INSTANCE_DASH_UNKNOWN_TEXT,
    INSTANCE_DASH_UNMEASURED_NOTE,
    INSTANCE_DASH_RATE_NO_BASIS_NOTE,
    instanceDashboardView(null).runText,
    instanceDashboardView({ total_asset: 1, total_pnl: 0, total_pnl_rate: 1, running_count: 1, instance_count: 1 }).runText,
  ].join(" ");
  for (const w of words) assert.equal(texts.includes(w), false, w);
});
