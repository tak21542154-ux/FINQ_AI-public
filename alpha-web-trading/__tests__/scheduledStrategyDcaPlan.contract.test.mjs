/**
 * scheduledStrategyDcaPlan.contract.test.mjs — 「전략」 탭의 줄이
 * ★⟪차수를 다 채우면 내 돈이 최대 얼마 들어가는가⟫★ 를 스스로 말한다는 계약(§178).
 *
 * 실행: node --test "__tests__/scheduledStrategyDcaPlan.contract.test.mjs"
 *
 * ★무엇을 지키는가★
 *  ⑴ 근거 — 엔진이 차수마다 `entry_size_value × 배수^(차수-1)` 을 ★추가로★ 산다.
 *  ⑵ 근거 — 목록 응답이 `dca_multiplier` 를 진작부터 싣는다(새 조회 0회 · 새 라우트 0개).
 *  ⑶ ★셈·문장·클램프가 폰 한 벌(`dcaPlan.dcaPlanNote`)과 한 글자도 같다★ — 폰 소스를 읽어 견준다.
 *  ⑷ ★금액이 아닌 회(계약 수·잔고 %)에 금액을 한 글자도 붙이지 않는다★(§178).
 *  ⑸ ★하락 트리거가 0 인 회는 침묵한다★ — 엔진이 2차를 안 사므로 총액은 없는 지출이다.
 *     그리고 같은 자리의 사유 줄과 ★배타적★ 이다.
 *  ⑹ ★문이 형제 줄들과 같다★ — ⟪살아 있는 다섯⟫ 뿐.
 *  ⑺ 배선 — 줄에 실리고 화면이 「1회 투입 …」 ★바로 아래★ 에 그린다.
 *  ⑻ ★더하기만 했다★ — 종전 칸이 한 글자도 안 바뀐다.
 *  ⑼ 실자금 0줄 · 컴플라이언스 — 이 자리 글자에 금지표현이 0건이다.
 */
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

import {
  STRATEGY_ENTRY_SIZE_LABEL,
  STRATEGY_LIVE_STATUSES,
  STRATEGY_NOTICE_MARK,
  strategyDcaAmountKnown,
  strategyDcaDropGateApplies,
  strategyDcaPlanText,
  strategyDcaPlannedTotal,
  strategyEntrySizeText,
  scheduledStrategyRows,
} from "../src/lib/scheduledStrategyList.ts";

const HERE = dirname(fileURLToPath(import.meta.url));
const read = (...p) => readFileSync(join(HERE, "..", ...p), "utf8");
const readRepo = (...p) => readFileSync(join(HERE, "..", "..", ...p), "utf8");

const LIB = read("src", "lib", "scheduledStrategyList.ts");
const SCREEN = read("src", "components", "OrderPanel.tsx");
const ENGINE = readRepo(
  "alpha-backend", "app", "engine", "scheduled_strategy_engine.py",
);
const ROUTE = readRepo(
  "alpha-backend", "app", "api", "routes", "scheduled_strategy.py",
);
const PHONE_LIB = readRepo("alpha-mobile", "src", "lib", "dcaPlan.ts");
const PHONE_SCREEN = readRepo("alpha-mobile", "app", "(tabs)", "scheduled.tsx");
const PC_PREVIEW = readRepo("alpha-desktop", "src", "lib", "dcaPreview.ts");

const NL = String.fromCharCode(10);

/** 주석을 뺀 ★실행되는 줄★ 만 — 머리말이 근거로 적은 글자를 결함으로 세지 않는다. */
const codeOnly = (src) =>
  src
    .replace(/\{\/\*[\s\S]*?\*\/\}/g, "")
    .split(NL)
    .filter((l) => !/^\s*(\/\/|\*|\/\*)/.test(l))
    .join(NL);

/** 이 한 벌의 ★본문만★ — 머리말을 결함으로 세지 않는다. */
const bodyOf = (src, name) => {
  const at = src.indexOf("export function " + name);
  assert.ok(at > 0, name + " 한 벌이 없다");
  return codeOnly(src.slice(at, src.indexOf(NL + "}", at)));
};

const BODY = bodyOf(LIB, "strategyDcaPlanText");

/**
 * 폰·PC 한 벌의 ★글자★ 를 읽는다.
 *
 * ★`
}` 로 끝을 잡지 않는다★ 폰의 `dcaPlannedTotal` 은 인자 형을 여러 줄로
 * 적어 `}): number {` 가 ★1열에 서는 회★ 가 있다 — 그걸 끝으로 잡으면
 * 본부를 한 줄도 읽지 못하고 시험이 ⟪갈라진 적 없는냐⟫ 고 말한다.
 */
const fnOf = (src, head) => {
  const at = src.indexOf(head);
  assert.ok(at > 0, head + " 한 벌이 사라졌다");
  return src.slice(at, at + 1200);
};

/**
 * ★`??` 로 기본값을 주지 않는다★ 이 시험은 `undefined`·`null` 자신을
 * 견드는 회가 있다 — 기본값을 주면 그 회가 조용히 다른 값으로 바뀜다.
 */
const say = (o) =>
  strategyDcaPlanText({
    status: "status" in o ? o.status : "pending_entry",
    entrySizeType: "type" in o ? o.type : "krw",
    entrySizeValue: o.value,
    tiers: o.tiers,
    multiplier: o.mult,
    dropPct: "drop" in o ? o.drop : 3,
    assetClass: "ac" in o ? o.ac : "stock",
  });

// ── ⑴⑵ 근거 — 엔진이 그 배수만큼 더 사고, 응답은 이미 싣고 있었다 ─────────

test("엔진의 추가 차수는 `배수^체결차수` 로 1회 투입을 키운다", () => {
  const at = ENGINE.indexOf("async def _execute_dca_add(");
  assert.ok(at > 0, "`_execute_dca_add` 가 사라졌다");
  const blk = ENGINE.slice(at, at + 1200);
  assert.ok(
    /mult\s*=\s*\(strategy\.dca_multiplier\s+or\s+1\.0\)\s*\*\*\s*tier/.test(blk),
    "배수 셈이 바뀌었다 — 이 줄의 총액 근거를 다시 세라",
  );
  assert.ok(
    /size_value\s*=\s*strategy\.entry_size_value\s*\*\s*mult/.test(blk),
    "물타기가 1회 투입 × 배수를 안 쓰게 바뀌었다",
  );
  // ★`tier` 는 ⟪이미 체결된 차수⟫ 다★ — 그래서 2차가 `배수^1` 이고, 1차부터
  //   n차까지의 합이 `strategyDcaPlannedTotal` 의 그 수다.
  assert.ok(
    /tier\s*=\s*\(strategy\.dca_current_tier\s+or\s+1\)/.test(blk),
    "차수의 뜻이 바뀌었다 — 지수(배수^(차수-1))를 다시 세라",
  );
});

test("엔진은 하락 트리거가 0 이면 2차 이후를 평가조차 하지 않는다", () => {
  const at = ENGINE.indexOf("def _dca_should_add(");
  assert.ok(at > 0, "`_dca_should_add` 가 사라졌다");
  const blk = ENGINE.slice(at, at + 900);
  assert.ok(
    /\(strategy\.dca_drop_pct\s+or\s+0\)\s*<=\s*0/.test(blk),
    "하락 0 문이 사라졌다 — 이 줄의 ⟪침묵⟫ 근거를 다시 세라",
  );
});

test("목록 응답이 네 칸을 진작부터 싣는다 — 새 조회 0회 · 새 라우트 0개", () => {
  for (const k of [
    '"dca_multiplier"',
    '"dca_max_tiers"',
    '"dca_drop_pct"',
    '"entry_size_value"',
    '"entry_size_type"',
  ]) {
    assert.ok(ROUTE.includes(k), k + " 칸이 응답에서 사라졌다");
  }
  // 이 회차가 새 호출을 만들지 않았다 — 화면이 쓰는 경로는 종전 그 하나다.
  assert.ok(!BODY.includes("fetch("), "한 벌이 조회를 한다 — 순수 함수가 아니다");
});

test("서버가 받는 배수 범위가 1~10 이다 — 클램프의 근거", () => {
  assert.ok(
    /dca_multiplier:\s*float\s*=\s*Field\(default=1\.0,\s*ge=1,\s*le=10\)/.test(ROUTE),
    "배수 범위가 바뀌었다 — 클램프를 다시 세라",
  );
  assert.ok(
    /dca_max_tiers:\s*int\s*=\s*Field\(default=1,\s*ge=1,\s*le=10\)/.test(ROUTE),
    "회차 범위가 바뀌었다 — 클램프를 다시 세라",
  );
});

// ── ⑶ 셈·문장·클램프가 폰 한 벌과 한 글자도 같다 ───────────────────────────

test("문장 틀이 폰 `dcaPlanNote` 의 그 글자다 (폰 소스를 읽어 견준다)", () => {
  const phone = fnOf(PHONE_LIB, "export function dcaPlanNote(");
  const m = phone.match(/return `([^`]+)`;/);
  assert.ok(m, "폰 문장 틀을 못 읽었다");
  // 폰 틀의 ⟪변수 이름⟫ 만 이 파일의 그것으로 바꿔 견준다 — 글자는 그대로다.
  const webWant = m[1]
    .replace("${totalText}", "${totalText}")
    .replace("${perTierText}", "${perTierText}");
  assert.ok(
    BODY.includes("`" + webWant + "`"),
    "폰과 웹의 문장이 갈라졌다 — 같은 전략에 다른 말을 한다" + NL + "폰: " + m[1],
  );
  // 두 꼬리말도 폰의 그 글자다.
  assert.ok(phone.includes("차수마다 같은 금액"), "폰 꼬리말이 바뀌었다");
  assert.ok(BODY.includes("차수마다 같은 금액"), "웹이 폰 꼬리말을 안 쓴다");
  assert.ok(phone.includes("`차수마다 ×${"), "폰 배수말이 바뀌었다");
  assert.ok(BODY.includes("`차수마다 ×${"), "웹이 폰 배수말을 안 쓴다");
});

test("총액 셈이 PC·폰 한 벌과 같다 — Σ 1차 × 배수^(차수-1)", () => {
  // 10만 · 3차 · 배수2 ⇒ 10만 + 20만 + 40만 = 70만
  assert.equal(strategyDcaPlannedTotal(100000, 2, 3), 700000);
  // 배수 1 ⇒ 차수만큼 같은 금액
  assert.equal(strategyDcaPlannedTotal(100000, 1, 3), 300000);
  // ★클램프★ 회차는 1~10 정수 · 배수는 최소 1 (PC·폰과 같다)
  assert.equal(strategyDcaPlannedTotal(100000, 2, 99), strategyDcaPlannedTotal(100000, 2, 10));
  assert.equal(strategyDcaPlannedTotal(100000, 0.5, 3), 300000);
  assert.equal(strategyDcaPlannedTotal(100000, 2, 0), 100000);
  // 1차가 없거나 0 이하면 0 이다(화면은 그 회에 침묵한다).
  assert.equal(strategyDcaPlannedTotal(0, 2, 3), 0);
  assert.equal(strategyDcaPlannedTotal(-1, 2, 3), 0);
  // PC·폰 두 한 벌이 같은 식을 들고 있다.
  for (const [src, who] of [[PHONE_LIB, "폰"], [PC_PREVIEW, "PC"]]) {
    assert.ok(
      src.includes("export function dcaPlannedTotal("),
      who + " 한 벌이 사라졌다 — 웹이 혼자 셈을 들고 있다",
    );
  }
});

test("클램프 글자가 폰 한 벌과 같다", () => {
  const phone = fnOf(PHONE_LIB, "export function dcaPlannedTotal(");
  assert.ok(/Math\.max\(1,\s*Math\.min\(10,\s*Math\.round\(Number\(/.test(phone));
  assert.ok(
    /Math\.max\(1,\s*Math\.min\(10,\s*Math\.round\(Number\(/.test(
      bodyOf(LIB, "strategyDcaPlannedTotal"),
    ),
    "웹의 회차 클램프가 폰과 갈라졌다",
  );
  assert.ok(/Math\.max\(1,\s*Number\(input\.multiplier\)\s*\|\|\s*1\)/.test(phone));
  assert.ok(
    BODY.includes("Math.max(1, Number(input.multiplier) || 1)"),
    "웹의 배수 클램프가 폰과 갈라졌다",
  );
});

test("실제로 적는 글자 — 원화·달러 두 꼴", () => {
  assert.equal(
    say({ value: 100000, tiers: 3, mult: 2 }),
    "3차까지 다 채우면 최대 700,000원이 들어갑니다 — 1차 100,000원 · 차수마다 ×2",
  );
  assert.equal(
    say({ value: 100000, tiers: 2, mult: 1 }),
    "2차까지 다 채우면 최대 200,000원이 들어갑니다 — 1차 100,000원 · 차수마다 같은 금액",
  );
  assert.equal(
    say({ type: "usdt", value: 250.5, tiers: 2, mult: 1.5, ac: "spot" }),
    "2차까지 다 채우면 최대 $626.25이 들어갑니다 — 1차 $250.50 · 차수마다 ×1.5",
  );
});

test("금액 꼴이 바로 위 「1회 투입」 줄과 한 글자도 같다", () => {
  // ★같은 전략의 같은 수를 두 줄이 다르게 적으면 안 된다★
  for (const [value, ac] of [[100000, "stock"], [250.5, "spot"], [1000, "us_stock"]]) {
    const one = strategyEntrySizeText("pending_entry", "krw", value, ac);
    const line = say({ value, tiers: 2, mult: 1, ac, type: ac === "stock" ? "krw" : "usdt" });
    assert.ok(
      line.includes("1차 " + one),
      "두 줄의 금액 꼴이 갈라졌다: " + one + " vs " + line,
    );
  }
});

// ── ⑷ 금액이 아닌 회에는 금액을 한 글자도 붙이지 않는다(§178) ──────────────

test("계약 수·잔고 %·모르는 타입은 ★0픽셀★ 이다", () => {
  for (const t of ["shares", "percent_balance", "", "weird", undefined, null]) {
    assert.equal(
      say({ type: t, value: 3, tiers: 3, mult: 2, ac: "kr_futures" }),
      "",
      t + " 회에 금액을 적었다 — 승수·잔고를 이 탭이 쥐고 있지 않다(§178)",
    );
  }
  assert.equal(strategyDcaAmountKnown("krw"), true);
  assert.equal(strategyDcaAmountKnown("USDT"), true);
  assert.equal(strategyDcaAmountKnown("shares"), false);
  assert.equal(strategyDcaAmountKnown("percent_balance"), false);
  assert.equal(strategyDcaAmountKnown(""), false);
  assert.equal(strategyDcaAmountKnown(undefined), false);
});

test("그 갈림이 폰 `dcaAmountKnown` 과 같다 (폰 소스를 읽어 견준다)", () => {
  const phone = fnOf(PHONE_LIB, "export function dcaAmountKnown(");
  assert.ok(
    /st\s*===\s*'krw'\s*\|\|\s*st\s*===\s*'usdt'/.test(phone),
    "폰의 금액 갈림이 바뀌었다 — 웹의 그것을 다시 세라",
  );
  assert.ok(
    bodyOf(LIB, "strategyDcaAmountKnown").includes('st === "krw" || st === "usdt"'),
    "웹의 금액 갈림이 폰과 갈라졌다",
  );
});

// ── ⑸ 하락 트리거가 0 인 회는 침묵하고, 사유 줄과 배타적이다 ────────────────

test("하락 트리거가 0 이면 총액을 적지 않는다 — 없는 지출을 지어내지 않는다(§178)", () => {
  assert.equal(say({ value: 100000, tiers: 3, mult: 2, drop: 0 }), "");
  // ★모르는 회(구버전 서버)는 단정하지 않는다★ — 종전대로 적는다.
  assert.ok(say({ value: 100000, tiers: 3, mult: 2, drop: undefined }) !== "");
  assert.ok(say({ value: 100000, tiers: 3, mult: 2, drop: null }) !== "");
});

test("사유 줄과 ★배타적★ 이다 — 같은 자리에서 두 줄이 다른 말을 하지 않는다", () => {
  for (const drop of [0, 1, 3, undefined, null]) {
    for (const tiers of [1, 2, 3, 10]) {
      const gated = strategyDcaDropGateApplies(tiers, drop);
      const line = say({ value: 100000, tiers, mult: 2, drop });
      assert.ok(
        !(gated && line !== ""),
        "하락 0 인 회에 총액이 섰다 (tiers=" + tiers + " drop=" + drop + ")",
      );
    }
  }
  // ★같은 문을 쓴다 — 새 판정 0개★
  assert.ok(
    BODY.includes("strategyDcaDropGateApplies("),
    "이 한 벌이 하락 문을 따로 지었다 — 형제 줄과 갈라질 수 있다",
  );
});

// ── ⑹ 문이 형제 줄들과 같다 · ⟪더할 사실이 0개⟫ 인 회는 침묵 ───────────────

test("⟪살아 있는 다섯⟫ 에만 적는다 — 끝난 줄에 「들어갑니다」 는 앞날이다", () => {
  assert.deepEqual([...STRATEGY_LIVE_STATUSES].sort(), [
    "entered", "entering", "exiting", "paused", "pending_entry",
  ]);
  for (const st of STRATEGY_LIVE_STATUSES) {
    assert.ok(say({ status: st, value: 100000, tiers: 3, mult: 2 }) !== "", st);
  }
  for (const st of ["exited", "expired", "cancelled", "failed", "", undefined]) {
    assert.equal(say({ status: st, value: 100000, tiers: 3, mult: 2 }), "", String(st));
  }
  // ★새 판정 0개★ 형제 줄들이 쓰는 그 묶음 하나를 쓴다.
  assert.ok(BODY.includes("STRATEGY_LIVE_STATUSES"), "이 한 벌이 제 문을 따로 지었다");
});

test("회차 1 이하·값이 0 이하는 ★0픽셀★ 이다 — 위 줄에 더할 사실이 0개다", () => {
  for (const tiers of [1, 0, -1, undefined, null, "x"]) {
    assert.equal(say({ value: 100000, tiers, mult: 2 }), "", String(tiers));
  }
  for (const value of [0, -1, undefined, null, "x"]) {
    assert.equal(say({ value, tiers: 3, mult: 2 }), "", String(value));
  }
});

// ── ⑺ 배선 — 줄에 실리고 화면이 「1회 투입 …」 바로 아래에 그린다 ───────────

test("목록 응답의 줄이 그 글자를 들고 온다", () => {
  const rows = scheduledStrategyRows([
    {
      id: 1,
      status: "pending_entry",
      symbol: "005930",
      asset_class: "stock",
      entry_size_type: "krw",
      entry_size_value: 100000,
      dca_max_tiers: 3,
      dca_multiplier: 2,
      dca_drop_pct: 3,
    },
    {
      id: 2,
      status: "exited",
      symbol: "000660",
      asset_class: "stock",
      entry_size_type: "krw",
      entry_size_value: 100000,
      dca_max_tiers: 3,
      dca_multiplier: 2,
      dca_drop_pct: 3,
    },
  ]);
  assert.equal(
    rows[0].dcaPlanText,
    "3차까지 다 채우면 최대 700,000원이 들어갑니다 — 1차 100,000원 · 차수마다 ×2",
  );
  assert.equal(rows[1].dcaPlanText, "", "끝난 줄에 적었다");
  // 바로 위 줄도 같은 응답에서 함께 선다(두 줄이 한 자리에서 이어진다).
  assert.equal(rows[0].entrySizeText, "100,000원");
});

test("화면이 「1회 투입 …」 ★바로 아래★ 에 그린다", () => {
  const above = SCREEN.indexOf("{STRATEGY_ENTRY_SIZE_LABEL} {s.entrySizeText}");
  const mine = SCREEN.indexOf("{STRATEGY_NOTICE_MARK} {s.dcaPlanText}");
  assert.ok(above > 0, "위 줄이 사라졌다");
  assert.ok(mine > above, "「1회 투입 …」 줄보다 위에 섰다");
  // 사이에 다른 ⟪줄⟫ 이 끼지 않았다 — `<div` 가 이 둘 사이에 하나(내 줄)뿐이다.
  const between = SCREEN.slice(above, mine);
  assert.equal(
    (between.match(/<div className="mt-1 text-\[9px\]/g) || []).length,
    1,
    "두 줄 사이에 다른 줄이 끼었다",
  );
});

test("폰도 같은 사실을 같은 자리에서 말한다 — 웹만 0글자였다", () => {
  assert.ok(
    PHONE_SCREEN.includes("dcaPlanNote({"),
    "폰 목록 카드가 그 줄을 안 그린다 — 「폰은 적는다」 근거를 다시 세라",
  );
  assert.ok(
    PHONE_SCREEN.includes("multiplier: s.dca_multiplier"),
    "폰이 배수를 안 읽는다 — 이 조각의 근거를 다시 세라",
  );
});

test("★새 색·새 표식 0개★ — 이 탭이 이미 쓰는 경고색·⚠ 그대로다", () => {
  const at = SCREEN.indexOf("{STRATEGY_NOTICE_MARK} {s.dcaPlanText}");
  const blk = SCREEN.slice(at - 200, at);
  assert.ok(blk.includes("text-[#f59e0b]"), "새 색을 썼다");
  assert.equal(STRATEGY_NOTICE_MARK, "⚠");
  // 폰도 이 문장을 경고로 적는다(같은 무게).
  assert.ok(
    /⚠️ \{note\}/.test(PHONE_SCREEN) || PHONE_SCREEN.includes("⚠️ {note}"),
    "폰이 이 문장을 경고로 안 적는다 — 무게를 다시 세라",
  );
});

// ── ⑻ 더하기만 했다 ──────────────────────────────────────────────────────

test("바로 위 「1회 투입」 줄이 한 글자도 안 바뀌었다", () => {
  assert.equal(STRATEGY_ENTRY_SIZE_LABEL, "1회 투입");
  assert.equal(strategyEntrySizeText("pending_entry", "krw", 100000, "stock"), "100,000원");
  assert.equal(strategyEntrySizeText("pending_entry", "shares", 3, "kr_futures"), "3계약");
  assert.equal(strategyEntrySizeText("pending_entry", "percent_balance", 20, "stock"), "잔고 20%");
  assert.ok(SCREEN.includes("{STRATEGY_ENTRY_SIZE_LABEL} {s.entrySizeText}"));
});

test("「물타기 n/m차」 줄과 그 사유 줄도 그대로다", () => {
  assert.ok(LIB.includes("export function strategyDcaTierView("));
  assert.ok(LIB.includes("export function strategyDcaDropGateText("));
  assert.ok(SCREEN.includes("{s.dcaTier.text}"));
  assert.ok(SCREEN.includes("{STRATEGY_NOTICE_MARK} {s.dcaTier.gateText}"));
});

// ── ⑼ 실자금 0줄 · 컴플라이언스 ───────────────────────────────────────────

test("실자금 주문 경로를 한 줄도 건드리지 않았다", () => {
  // ★이 회차가 ⟪새로 적은 글자⟫ 만 센다★ — 종전 줄의 머리말을 결함으로 세면 거짓이다.
  const at = SCREEN.indexOf("{STRATEGY_NOTICE_MARK} {s.dcaPlanText}");
  const mine = BODY + SCREEN.slice(at - 2200, at + 200);
  for (const bad of ["_LIVE_ORDER_ENABLED", "place_order", "sendOrder"]) {
    assert.ok(!mine.includes(bad), "이 회차가 " + bad + " 를 적었다");
  }
});

test("이 자리 글자에 금지표현이 0건이다", () => {
  const outs = [
    say({ value: 100000, tiers: 3, mult: 2 }),
    say({ value: 100000, tiers: 2, mult: 1 }),
    say({ type: "usdt", value: 250.5, tiers: 2, mult: 1.5, ac: "spot" }),
  ];
  for (const o of outs) {
    assert.ok(o.length > 0);
    for (const bad of ["자동매매", "수익보장", "원금보장", "투자자문", "일임"]) {
      assert.ok(!o.includes(bad), "금지표현: " + bad);
    }
  }
});
