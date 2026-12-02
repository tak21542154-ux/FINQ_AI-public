/**
 * instanceRowView.contract.test.mjs — 왼쪽 기둥 인스턴스 ⟪줄⟫ 이 ★잔고를 읽지도
 * 못한 계좌★ 를 「자산 0원 · 오늘 +0원 (+0.00%)」 로 적지 않는다는 계약(§178).
 *
 * 실행: node --test "__tests__/instanceRowView.contract.test.mjs"
 *
 * ★종전 결함(쟀다 · 소스 · 추측 0건)★
 *  ⑴ `GET /api/instances`(`InstanceResponse`·`_to_response`)에 `total_asset`·
 *    `today_pnl`·`today_pnl_rate` 가 ★한 칸도 없다★ ⇒ `normalizeInstance` 의
 *    `raw.total_asset ?? 0` 은 ⟪죽은 문⟫ 이 아니라 ★언제나 타는 문★ 이었다.
 *  ⑵ 수가 들어오는 유일한 길(`/api/instances/dashboard` 의 `instances[]`)도
 *    ⟪잔고를 읽지 못한 계좌⟫ 에 `0.0` 셋을 실었다 — ⓐ 중지·일시정지(런타임 없음) ·
 *    ⓑ `get_balance()` 가 던진 회 · ⓒ 코인 잔고(손익 칸이 아예 없다).
 *  ⑶ 그 `0` 이 `0 >= 0` 로 ★상승 빨강★ 에 떨어져 「오늘 +0원 (+0.00%)」 로 단정했다.
 *
 * ★무엇을 지키는가★
 *  ⑴ 읽지 못한 칸은 `—` · 중립색 · 사유를 쥔다.
 *  ⑵ ⟪읽어서 0원⟫ 은 삼키지 않는다 — 종전 그대로 「0원」 이다.
 *  ⑶ 비율만 따로 가린다 — 자산 0원에 `+0.00%` 는 기준 없는 주장이다.
 *  ⑷ 칸 하나가 없다고 멀쩡히 읽은 다른 칸을 버리지 않는다.
 *  ⑸ 백엔드가 ⟪재지 못한 칸⟫ 을 `None` 으로 낸다는 것을 ★소스를 읽어★ 잠근다.
 *  ⑹ 화면이 글자·색·수서식을 제가 짓지 않는다(한 벌 배선).
 *  ⑺ 합계(`total_*`)는 ⟪종전과 한 푼도 같다⟫ — 별개 조각을 끌어오지 않았다.
 *  ⑻ 컴플라이언스 — 이 한 벌의 글자에 금지표현이 0건이다.
 */
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

import {
  ASSET_COLOR,
  DOWN_COLOR,
  INSTANCE_DASH_UNKNOWN_TEXT,
  INSTANCE_ROW_RATE_NO_BASIS_NOTE,
  INSTANCE_ROW_UNMEASURED_NOTE,
  NEUTRAL_COLOR,
  UP_COLOR,
  instanceRowView,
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

/** 인스턴스 줄 묶음만 떼어 본다 — 위 머리줄과 섞어 세지 않는다. */
function rowBlock(src) {
  const i = src.indexOf("{/* 인스턴스 목록 */}");
  assert.ok(i > 0, "인스턴스 목록 묶음이 있어야 한다");
  return src.slice(i);
}

/** 주석을 걷어낸다 — ⟪종전 결함을 적어 둔 글⟫ 과 ⟪그리는 코드⟫ 를 섞어 세지 않는다. */
function codeOnly(block) {
  return block
    .replace(/\{\s*\/\*[\s\S]*?\*\/\s*\}/g, "")
    .replace(/\/\*[\s\S]*?\*\//g, "")
    .split(NL)
    .filter((l) => !l.trim().startsWith("//"))
    .join(NL);
}

const ROW_CODE = codeOnly(rowBlock(PANEL));
const PANEL_CODE = codeOnly(PANEL);

// ── ⑴ 읽지 못한 회 ──────────────────────────────────────────────────────

test("읽지 못한 회(null·undefined)는 두 칸 전부 `—` 이고 중립색이며 사유를 쥔다", () => {
  for (const raw of [null, undefined, {}]) {
    const v = instanceRowView(raw);
    assert.equal(v.assetKnown, false);
    assert.equal(v.pnlKnown, false);
    assert.equal(v.rateKnown, false);
    assert.equal(v.assetText, INSTANCE_DASH_UNKNOWN_TEXT);
    assert.equal(v.pnlText, INSTANCE_DASH_UNKNOWN_TEXT);
    assert.equal(v.rateText, `(${INSTANCE_DASH_UNKNOWN_TEXT})`);
    assert.equal(v.assetColor, NEUTRAL_COLOR);
    assert.equal(v.pnlColor, NEUTRAL_COLOR);
    assert.equal(v.title, INSTANCE_ROW_UNMEASURED_NOTE);
  }
});

test("백엔드가 보내는 `null` 셋(중지 중·조회 실패)은 읽지 못한 회다", () => {
  const v = instanceRowView({ asset: null, pnl: null, pnlRate: null });
  assert.equal(v.assetKnown, false);
  assert.equal(v.pnlKnown, false);
  assert.equal(v.title, INSTANCE_ROW_UNMEASURED_NOTE);
});

test("수가 아닌 것(NaN·Infinity·문자열)도 읽지 못한 회다 — 지어내지 않는다", () => {
  for (const bad of [NaN, Infinity, -Infinity, "0", "1,234", true]) {
    const v = instanceRowView({ asset: bad, pnl: bad, pnlRate: bad });
    assert.equal(v.assetKnown, false, `asset=${String(bad)}`);
    assert.equal(v.pnlKnown, false, `pnl=${String(bad)}`);
    assert.equal(v.rateKnown, false, `rate=${String(bad)}`);
  }
});

test("단위 글자(`원`)는 ⟪수를 적은 회⟫ 에만 붙는다 — 「— 원」 이 서지 않는다", () => {
  const v = instanceRowView(null);
  assert.ok(!v.assetText.includes("원"));
  assert.ok(!v.pnlText.includes("원"));
});

// ── ⑵ ⟪읽어서 0원⟫ 은 삼키지 않는다 ────────────────────────────────────

test("잔고를 읽어서 0원인 계좌는 종전 그대로 「0원」 이고 색도 종전과 같다", () => {
  const v = instanceRowView({ asset: 0, pnl: 0, pnlRate: 0 });
  assert.equal(v.assetKnown, true);
  assert.equal(v.assetText, "0원");
  assert.equal(v.assetColor, ASSET_COLOR);
  assert.equal(v.pnlKnown, true);
  assert.equal(v.pnlText, "+0원");
  assert.equal(v.pnlColor, UP_COLOR);
});

test("수·쉼표·부호·색이 종전 화면과 같다", () => {
  const up = instanceRowView({ asset: 12345678, pnl: 1234, pnlRate: 1.234 });
  assert.equal(up.assetText, "12,345,678원");
  assert.equal(up.pnlText, "+1,234원");
  assert.equal(up.rateText, "(+1.23%)");
  assert.equal(up.pnlColor, UP_COLOR);

  const down = instanceRowView({ asset: 1000000, pnl: -5678, pnlRate: -0.57 });
  assert.equal(down.pnlText, "-5,678원");
  assert.equal(down.rateText, "(-0.57%)");
  assert.equal(down.pnlColor, DOWN_COLOR);
});

// ── ⑶ 비율만 따로 가린다 ────────────────────────────────────────────────

test("그 계좌의 자산이 0원이면 비율을 적지 않고 ⟪기준이 없다⟫ 고 말한다", () => {
  const v = instanceRowView({ asset: 0, pnl: 0, pnlRate: 0 });
  assert.equal(v.rateKnown, false);
  assert.equal(v.rateText, `(${INSTANCE_DASH_UNKNOWN_TEXT})`);
  assert.equal(v.title, INSTANCE_ROW_RATE_NO_BASIS_NOTE);
});

test("자산을 읽지 못했으면 비율도 설 수 없다", () => {
  const v = instanceRowView({ asset: null, pnl: 100, pnlRate: 1.5 });
  assert.equal(v.rateKnown, false);
  assert.equal(v.pnlKnown, true, "멀쩡히 읽은 수익 칸은 버리지 않는다");
  assert.equal(v.pnlText, "+100원");
});

// ── ⑷ 칸마다 따로 가린다 ────────────────────────────────────────────────

test("코인 계좌(자산은 읽었고 손익 칸이 없는 회)는 자산만 적는다", () => {
  const v = instanceRowView({ asset: 5000000, pnl: null, pnlRate: null });
  assert.equal(v.assetKnown, true);
  assert.equal(v.assetText, "5,000,000원");
  assert.equal(v.assetColor, ASSET_COLOR);
  assert.equal(v.pnlKnown, false);
  assert.equal(v.pnlText, INSTANCE_DASH_UNKNOWN_TEXT);
  assert.equal(v.pnlColor, NEUTRAL_COLOR);
  assert.equal(v.rateKnown, false);
  assert.equal(v.title, INSTANCE_ROW_UNMEASURED_NOTE);
});

// ── ⑸ 백엔드 소스 대조 ──────────────────────────────────────────────────

test("백엔드는 ⟪재지 못한 칸⟫ 을 `None` 으로 낸다", () => {
  assert.match(BACKEND, /"asset": asset if asset_measured else None/);
  assert.match(BACKEND, /"pnl": pnl if pnl_measured else None/);
  assert.match(BACKEND, /"pnl_rate": pnl_rate if pnl_measured else None/);
});

test("`asset_measured`·`pnl_measured` 는 ⟪잔고를 실제로 읽은 회⟫ 에만 참이다", () => {
  const i = BACKEND.indexOf("async def get_dashboard");
  assert.ok(i > 0);
  const body = BACKEND.slice(i, i + 4500);
  // 씨앗은 거짓이고, 참으로 바뀌는 자리는 `get_balance()` 를 지난 뒤뿐이다.
  assert.match(body, /asset_measured = False/);
  assert.match(body, /pnl_measured = False/);
  const trueAt = body.indexOf("asset_measured = True");
  const balanceAt = body.indexOf("await rt.broker.get_balance()");
  assert.ok(balanceAt > 0 && trueAt > balanceAt, "잔고를 읽은 뒤에만 참이 된다");
  // 코인 갈래에서는 손익을 참으로 돌리지 않는다(`CryptoBalance` 에 그 칸이 없다).
  assert.equal((body.match(/pnl_measured = True/g) ?? []).length, 1);
});

test("`pnl` 이 `None` 인 줄이 섞여도 정렬이 수를 지어내지 않는다", () => {
  assert.match(BACKEND, /key=lambda x: x\.get\("pnl"\) or 0/);
});

// ── ⑹ 배선 ──────────────────────────────────────────────────────────────

test("줄이 한 벌을 부른다", () => {
  assert.match(PANEL_CODE, /instanceRowView/);
  assert.match(ROW_CODE, /row\.assetText/);
  assert.match(ROW_CODE, /row\.pnlText/);
  assert.match(ROW_CODE, /row\.rateText/);
  assert.match(ROW_CODE, /row\.assetColor/);
  assert.match(ROW_CODE, /row\.pnlColor/);
});

test("줄이 글자·색·수서식을 제가 짓지 않는다", () => {
  assert.ok(!/toFixed/.test(ROW_CODE), "줄에서 `toFixed` 가 0건이어야 한다");
  assert.ok(!/toLocaleString/.test(ROW_CODE));
  assert.ok(!/inst\.today_pnl\s*>=\s*0/.test(ROW_CODE), "⟪상승 빨강⟫ 분기가 0건");
  assert.ok(!/inst\.today_pnl_rate\s*>=\s*0/.test(ROW_CODE));
  // 그 세 칸이 줄에 서는 자리는 ★한 벌에 넘기는 한 곳★ 뿐이다(그리는 곳 0개).
  assert.equal((ROW_CODE.match(/inst\.total_asset/g) ?? []).length, 1);
  assert.equal((ROW_CODE.match(/inst\.today_pnl/g) ?? []).length, 2);
  assert.equal((ROW_CODE.match(/inst\.today_pnl_rate/g) ?? []).length, 1);
  assert.ok(!/#FF231F/.test(ROW_CODE), "색코드를 줄에서 짓지 않는다");
  assert.ok(!/#007AFF/.test(ROW_CODE));
});

test("사유를 `title` 로 쥔다 — 형제 머리줄과 같은 꼴", () => {
  assert.match(ROW_CODE, /title=\{row\.title \|\| undefined\}/);
});

test("정규화가 ⟪받지 않은 칸⟫ 을 0 으로 메우지 않는다", () => {
  assert.match(PANEL_CODE, /total_asset: raw\.total_asset \?\? null/);
  assert.match(PANEL_CODE, /today_pnl: raw\.today_pnl \?\? null/);
  assert.match(PANEL_CODE, /today_pnl_rate: raw\.today_pnl_rate \?\? null/);
  assert.ok(!/raw\.total_asset \?\? 0/.test(PANEL_CODE));
  assert.ok(!/raw\.today_pnl \?\? 0/.test(PANEL_CODE));
  assert.ok(!/raw\.today_pnl_rate \?\? 0/.test(PANEL_CODE));
});

test("백엔드가 `GET /api/instances` 에 그 세 칸을 안 싣는다는 전제를 잠근다", () => {
  const routes = read("..", "alpha-backend", "app", "api", "routes", "instances.py");
  const i = routes.indexOf("def _to_response(");
  assert.ok(i > 0);
  const body = routes.slice(i, routes.indexOf("# ── 자산군 조합 게이트", i));
  assert.ok(body.length > 0);
  for (const key of ["total_asset", "today_pnl", "today_pnl_rate"]) {
    assert.ok(
      !body.includes(`"${key}"`),
      `_to_response 가 ${key} 를 싣게 되면 이 줄의 전제가 바뀐다`,
    );
  }
});

// ── ⑺ 합계는 종전과 같다 ────────────────────────────────────────────────

test("합계(`total_*`)는 한 푼도 안 바뀌었다 — 별개 조각을 끌어오지 않았다", () => {
  assert.match(BACKEND, /total_asset \+= asset/);
  assert.match(BACKEND, /total_pnl \+= pnl/);
  assert.match(BACKEND, /if total_asset > 0 and total_pnl != 0:/);
});

// ── ⑻ 컴플라이언스 ──────────────────────────────────────────────────────

test("이 한 벌의 글자에 금지표현이 0건이다", () => {
  const BANNED = [
    "자동매매", "수익보장", "보장", "추천", "자문", "일임", "안전", "원금", "공증",
  ];
  for (const note of [INSTANCE_ROW_UNMEASURED_NOTE, INSTANCE_ROW_RATE_NO_BASIS_NOTE]) {
    for (const w of BANNED) {
      assert.ok(!note.includes(w), `금지표현 「${w}」 가 들어 있다: ${note}`);
    }
  }
});
