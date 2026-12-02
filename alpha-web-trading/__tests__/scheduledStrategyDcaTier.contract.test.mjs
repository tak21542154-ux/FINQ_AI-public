/**
 * scheduledStrategyDcaTier.contract.test.mjs — 「전략」 탭의 줄이
 * ★⟪내 돈이 몇 차까지 이미 들어갔는가 · 더 들어올 여지가 있는가⟫★ 를 스스로
 * 말한다는 계약(§178).
 *
 * 실행: node --test "__tests__/scheduledStrategyDcaTier.contract.test.mjs"
 *
 * ★무엇을 지키는가★
 *  ⑴ 근거 — 엔진이 그 두 칸으로 ★실제로 다음 차수를 내거나 안 낸다★(표시용이 아니다).
 *  ⑵ 근거 — 목록 응답이 셋을 진작부터 싣는다(새 조회 0회 · 새 라우트 0개).
 *  ⑶ ★문이 PC·폰과 같은 다섯이다★ — 두 소스를 읽어 견준다.
 *  ⑷ ★문장 넷이 폰 한 벌과 한 글자도 같다★ — 폰 소스에서 뽑아 견준다.
 *  ⑸ ★상태마다 ⟪앞으로⟫ 를 달리 센다★ — `entering`·`exiting` 갈래가 엔진과 같다.
 *  ⑹ ★하락 트리거 0 이면 사유 줄이 선다★ — 차수만 적고 말지 않는다.
 *  ⑺ ★모르면 침묵한다★ — `undefined`·0차·단발 진입·끝난 줄은 0픽셀이다.
 *  ⑻ 배선 — 줄에 실리고 화면이 분할 조각 줄 아래·고지 묶음 위에 그린다.
 *  ⑼ ★더하기만 했다★ — 종전 칸이 한 글자도 안 바뀐다.
 *  ⑽ 실자금 0줄 · 컴플라이언스 — 이 자리 글자에 금지표현이 0건이다.
 */
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

import {
  STRATEGY_LIVE_STATUSES,
  STRATEGY_NOTICE_MARK,
  strategyDcaTierView,
  strategyDcaDropGateApplies,
  strategyDcaDropGateText,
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
const PHONE = readRepo("alpha-mobile", "src", "lib", "dcaPlan.ts");
const PHONE_SCREEN = readRepo("alpha-mobile", "app", "(tabs)", "scheduled.tsx");
const PC_LIST = readRepo(
  "alpha-desktop", "src", "components", "trading", "StrategyRunList.tsx",
);
const PC_GROUP = readRepo(
  "alpha-desktop", "src", "lib", "strategyRunPausedSummary.ts",
);

const NL = String.fromCharCode(10);

/**
 * 주석을 뺀 ★실행되는 줄★ 만 — 머리말이 근거로 적은 글자를 결함으로 세지 않는다.
 * JSX 주석까지 걷어 낸다(형제 시험들과 같은 한 벌이다).
 */
const codeOnly = (src) =>
  src
    .replace(/\{\/\*[\s\S]*?\*\/\}/g, "")
    .split(NL)
    .filter((l) => !/^\s*(\/\/|\*|\/\*)/.test(l))
    .join(NL);

/** 이 한 벌의 본문만 — 머리말을 결함으로 세지 않는다. */
const BODY = /export function strategyDcaTierView\([\s\S]*?\n}/.exec(LIB)[0];

/**
 * 폰 한 벌의 ⟪문장⟫ 을 ★소스에서 뽑는다★ — 베낀 것이 아니라 ★같은 것★ 임을 글자로
 * 센다. 템플릿의 구멍만 수로 메워 견준다(해석기를 쓰지 않는다).
 */
const phoneTemplate = (head) => {
  const re = new RegExp("`(" + head + "[^`]*)`");
  const m = re.exec(PHONE);
  assert.ok(m, `폰 소스에서 「${head}…」 문장을 못 찾았다 — 두 기기가 갈렸다`);
  return m[1];
};

const TPL_HEAD = phoneTemplate("물타기 ");
const TPL_EXITING = phoneTemplate("\\$\\{head\\} — 분할매도 중");
const TPL_NO_LEFT = phoneTemplate("\\$\\{head\\} — 남은 차수가 없습니다");
const TPL_ENTERING = phoneTemplate("\\$\\{head\\} — \\$\\{tier \\+ 1\\}차 이후");
const TPL_LEFT = phoneTemplate("\\$\\{head\\} — \\$\\{tiers - tier\\}차가 남았습니다");
// ★등록 폼의 그 문장이 아니다★ 같은 파일에 꼴이 비슷한 셋이 있다 —
//   「1차만 실행 — …」(마켓 표) · 「… 2차 이후는 매수되지 않습니다 — ${n}차로
//   등록해도 …」(등록 폼 `dcaDropGateNote`) · 그리고 ⟪목록 카드⟫ 의 이것이다.
//   이 줄이 베낄 것은 ★카드 쪽(`dcaDropGateListNote`)★ 이라 그 꼴로 집는다.
const TPL_GATE = phoneTemplate("하락 트리거가 0% 이라 \\$\\{n\\}차로 등록돼 있어도");

const fill = (tpl, { tier, tiers, entering = false, n }) =>
  tpl
    .replace(/\$\{head\}/g, () => fill(TPL_HEAD, { tier, tiers, entering }))
    .replace(/\$\{entering \? '진행 중' : '체결'\}/g, entering ? "진행 중" : "체결")
    .replace(/\$\{tier \+ 1\}/g, String(tier + 1))
    .replace(/\$\{tiers - tier\}/g, String(tiers - tier))
    .replace(/\$\{tiers\}/g, String(tiers))
    .replace(/\$\{tier\}/g, String(tier))
    .replace(/\$\{n\}/g, String(n));

const ROW = (over = {}) => ({
  id: 1,
  symbol_name: "삼성전자",
  status: "entered",
  dca_max_tiers: 3,
  dca_current_tier: 1,
  dca_drop_pct: 5,
  ...over,
});

// ── ⑴⑵ 근거 — 엔진이 그 두 칸으로 차수를 내거나 안 낸다 · 응답에 이미 있다 ──

test("엔진의 물타기 문은 ★이 두 칸을 그대로 견준다★", () => {
  assert.ok(
    /if \(strategy\.dca_max_tiers or 1\) <= 1 or \(strategy\.dca_drop_pct or 0\) <= 0:[\s\S]{0,40}?return False/
      .test(ENGINE),
    "엔진의 ⟪단발·트리거 0⟫ 문이 바뀌었다 — 이 줄의 근거가 사라졌다",
  );
  assert.ok(
    /if \(strategy\.dca_current_tier or 0\) >= \(strategy\.dca_max_tiers or 1\):[\s\S]{0,40}?return False/
      .test(ENGINE),
    "엔진의 ⟪남은 차수⟫ 문이 바뀌었다 — 이 줄의 근거가 사라졌다",
  );
});

test("분할매수 조각은 차수 칸에 1 을 쓴다 — 그 구간의 `1` 은 ⟪들어가는 중⟫ 이다", () => {
  assert.ok(/s\.dca_current_tier = 1/.test(ENGINE));
});

test("`entering`·`exiting` 갈래는 물타기 문까지 되돌아오지 않는다", () => {
  assert.ok(/if strategy\.status == "entering":/.test(ENGINE));
  assert.ok(/if strategy\.status == "exiting":/.test(ENGINE));
  assert.ok(/if not buy_halted and _dca_should_add\(strategy, current_price\)/.test(ENGINE));
});

test("목록 응답은 셋을 진작부터 싣는다 — 새 조회 0회", () => {
  assert.ok(/"dca_max_tiers":\s*getattr\(s,\s*"dca_max_tiers"/.test(ROUTE));
  assert.ok(/"dca_current_tier":\s*getattr\(s,\s*"dca_current_tier"/.test(ROUTE));
  assert.ok(/"dca_drop_pct":\s*getattr\(s,\s*"dca_drop_pct"/.test(ROUTE));
});

test("이 한 벌은 새 조회를 0회 한다 — `fetch` 가 0건이다", () => {
  assert.equal(/\bfetch\s*\(/.test(codeOnly(LIB)), false);
});

test("PC 는 같은 칸을 진작부터 그린다 — 웹만 0곳이었다", () => {
  assert.ok(/currentTier: s\.dca_current_tier/.test(PC_LIST));
  assert.ok(/dcaTierProgressNote\(\{/.test(PHONE_SCREEN));
});

// ── ⑶ 문이 PC·폰과 같은 다섯 ─────────────────────────────────────────────

test("폰이 이 줄에 쓰는 문은 ⟪살아 있는 다섯⟫ 이다", () => {
  assert.ok(
    /ACTIVE_STATUSES = \['pending_entry', 'entered', 'entering', 'exiting', 'paused'\]/
      .test(PC_GROUP),
    "PC 의 그 다섯이 바뀌었다 — 세 기기가 갈린다",
  );
  assert.ok(
    /scheduledGroup\(s\.status\) === 'active' && \(\(\) => \{[\s\S]{0,400}dcaTierProgressNote\(\{/
      .test(PHONE_SCREEN),
    "폰이 이 줄에 쓰는 문이 바뀌었다",
  );
});

test("이 한 벌의 문도 그 다섯이다 — 새 판정 0개", () => {
  assert.deepEqual(
    [...STRATEGY_LIVE_STATUSES],
    ["pending_entry", "entered", "entering", "exiting", "paused"],
  );
  assert.ok(BODY.includes("STRATEGY_LIVE_STATUSES"));
});

test("일시정지된 줄에도 적는다 — 이미 들어간 차수가 그대로 남는다", () => {
  const v = strategyDcaTierView("paused", 3, 1, 5);
  assert.ok(v && v.text.length > 0);
});

// ── ⑷ 문장 넷이 폰 한 벌과 한 글자도 같다 ────────────────────────────────

test("⟪남은 차수⟫ 문장이 폰 한 벌과 한 글자도 같다", () => {
  const v = strategyDcaTierView("entered", 3, 1, 5);
  assert.equal(v.text, fill(TPL_LEFT, { tier: 1, tiers: 3 }));
  assert.equal(v.text, "물타기 1/3차 체결 — 2차가 남았습니다");
  assert.equal(v.gateText, "");
});

test("⟪남은 차수가 없다⟫ 문장이 폰 한 벌과 한 글자도 같다", () => {
  const v = strategyDcaTierView("entered", 3, 3, 5);
  assert.equal(v.text, fill(TPL_NO_LEFT, { tier: 3, tiers: 3 }));
  assert.equal(v.text, "물타기 3/3차 체결 — 남은 차수가 없습니다");
});

test("⟪분할매수 중⟫ 문장이 폰 한 벌과 한 글자도 같다 — 「체결」 이 아니다", () => {
  const v = strategyDcaTierView("entering", 3, 1, 5);
  assert.equal(v.text, fill(TPL_ENTERING, { tier: 1, tiers: 3, entering: true }));
  assert.equal(
    v.text,
    "물타기 1/3차 진행 중 — 2차 이후는 분할매수가 끝난 뒤부터 매수됩니다",
  );
});

test("⟪분할매도 중⟫ 문장이 폰 한 벌과 한 글자도 같다 — 「남았습니다」 를 쓰지 않는다", () => {
  const v = strategyDcaTierView("exiting", 3, 2, 5);
  assert.equal(v.text, fill(TPL_EXITING, { tier: 2, tiers: 3 }));
  assert.equal(v.text, "물타기 2/3차 체결 — 분할매도 중이라 추가 매수는 없습니다");
  assert.equal(v.text.includes("남았습니다"), false);
});

test("⟪왜 2차가 안 오는가⟫ 문장이 폰 한 벌과 한 글자도 같다", () => {
  assert.equal(strategyDcaDropGateText(3), fill(TPL_GATE, { n: 3 }));
  assert.ok(strategyDcaDropGateText(3).startsWith("하락 트리거가 0% 이라 3차로"));
});

test("★금액·수익을 한 글자도 말하지 않는다★", () => {
  for (const v of [
    strategyDcaTierView("entered", 3, 1, 5),
    strategyDcaTierView("entered", 3, 3, 5),
    strategyDcaTierView("entering", 3, 1, 5),
    strategyDcaTierView("exiting", 3, 2, 5),
  ]) {
    for (const bad of ["원", "수익", "손익", "평단", "%"]) {
      assert.equal(v.text.includes(bad), false, `금액·수익 낱말: ${bad}`);
    }
  }
});

test("★만료일을 겹쳐 적지 않는다★ — 날짜·시각이 0글자다", () => {
  for (const v of [
    strategyDcaTierView("entered", 3, 1, 5),
    strategyDcaTierView("exiting", 3, 2, 5),
  ]) {
    assert.equal(/\d{2}\/\d{2}|KST|:\d{2}/.test(v.text), false);
  }
});

// ── ⑹ 하락 트리거 0 이면 사유 줄이 선다 ──────────────────────────────────

test("트리거 0 인 회는 차수 줄이 꼬리를 떼고 사유를 둘째 줄에 맡긴다", () => {
  const v = strategyDcaTierView("entered", 3, 1, 0);
  assert.equal(v.text, "물타기 1/3차 체결");
  assert.equal(v.text.includes("남았습니다"), false);
  assert.ok(v.gateText.includes("2차 이후는 매수되지 않습니다"));
});

test("게이트 판정이 폰 한 벌과 같은 잣대다 — 모르는 회는 걸지 않는다", () => {
  assert.equal(strategyDcaDropGateApplies(3, 0), true);
  assert.equal(strategyDcaDropGateApplies(3, -1), true);
  assert.equal(strategyDcaDropGateApplies(3, 5), false);
  assert.equal(strategyDcaDropGateApplies(3, undefined), false);
  assert.equal(strategyDcaDropGateApplies(3, null), false);
  assert.equal(strategyDcaDropGateApplies(1, 0), false);
});

test("트리거를 모르는 구버전 서버에는 꼬리를 그대로 적는다 — 사유 줄은 0픽셀", () => {
  const v = strategyDcaTierView("entered", 3, 1, undefined);
  assert.equal(v.text, "물타기 1/3차 체결 — 2차가 남았습니다");
  assert.equal(v.gateText, "");
});

// ── ⑺ 모르면 침묵한다 ────────────────────────────────────────────────────

test("단발 진입에는 ★0픽셀★ 이다 — 「1/1차」 에 새 사실이 0개다", () => {
  for (const t of [undefined, null, 0, 1, "1", NaN]) {
    assert.equal(strategyDcaTierView("entered", t, 1, 5), null, `tiers: ${String(t)}`);
  }
});

test("차수를 안 주는 구버전 서버에는 0픽셀이다 — 「0차」 라고 단정하지 않는다", () => {
  assert.equal(strategyDcaTierView("entered", 3, undefined, 5), null);
  assert.equal(strategyDcaTierView("entered", 3, null, 5), null);
});

test("아직 1차도 체결되지 않은 줄은 침묵한다 — 상태 글자가 이미 말한다", () => {
  assert.equal(strategyDcaTierView("pending_entry", 3, 0, 5), null);
  assert.equal(strategyDcaTierView("pending_entry", 3, NaN, 5), null);
});

test("차수가 한도를 넘겨 저장된 옛 행도 한도 안에서 적는다", () => {
  assert.equal(
    strategyDcaTierView("entered", 3, 9, 5).text,
    "물타기 3/3차 체결 — 남은 차수가 없습니다",
  );
});

test("한도는 엔진·등록 폼이 보는 범위(1~10)로 가둔다", () => {
  assert.equal(strategyDcaTierView("entered", 99, 1, 5).text.includes("1/10차"), true);
});

test("끝난 줄에는 ★0픽셀★ 이다 — 지나간 일에 「남았습니다」 를 적지 않는다", () => {
  for (const st of ["exited", "expired", "cancelled", "", "뭔지모름"]) {
    assert.equal(strategyDcaTierView(st, 3, 1, 5), null, `status: ${st}`);
  }
  assert.equal(strategyDcaTierView(null, 3, 1, 5), null);
});

// ── ⑻ 배선 — 줄에 실리고 화면이 그린다 ───────────────────────────────────

test("줄이 그 칸을 들고 온다", () => {
  const [row] = scheduledStrategyRows([ROW()]);
  assert.equal(row.dcaTier.text, "물타기 1/3차 체결 — 2차가 남았습니다");
  assert.equal(row.dcaTier.gateText, "");
});

test("물타기를 안 쓴 옛 행의 줄은 `null` 이다", () => {
  const [row] = scheduledStrategyRows([ROW({ dca_max_tiers: undefined })]);
  assert.equal(row.dcaTier, null);
});

test("트리거 0 으로 저장된 줄은 사유까지 들고 온다", () => {
  const [row] = scheduledStrategyRows([ROW({ dca_drop_pct: 0 })]);
  assert.equal(row.dcaTier.text, "물타기 1/3차 체결");
  assert.ok(row.dcaTier.gateText.includes("1차뿐입니다"));
});

test("줄 만드는 자리가 그 한 벌을 부른다 — 글자를 다시 짓지 않는다", () => {
  assert.ok(
    /dcaTier: strategyDcaTierView\(\s*status,\s*o\.dca_max_tiers,\s*o\.dca_current_tier,\s*o\.dca_drop_pct,\s*\)/
      .test(LIB),
  );
});

test("화면이 그 칸을 그린다", () => {
  assert.ok(/\{s\.dcaTier && \(/.test(SCREEN));
  assert.ok(/\{s\.dcaTier\.text\}/.test(SCREEN));
  assert.ok(/\{s\.dcaTier\.gateText\}/.test(SCREEN));
});

test("화면은 문장을 짓지 않는다 — 손으로 적은 JSX 가 0건이다", () => {
  const code = codeOnly(SCREEN);
  assert.equal(code.includes("물타기"), false);
  assert.equal(code.includes("남은 차수"), false);
  assert.equal(code.includes("하락 트리거"), false);
});

test("★새 색·새 표식 0개★ — 둘은 이 패널이 이미 쓰던 그것이다", () => {
  const code = codeOnly(SCREEN);
  assert.ok(code.split("text-[#9999bb]").length > 2);
  assert.ok(code.split("text-[#f59e0b]").length > 2);
  assert.equal(STRATEGY_NOTICE_MARK, "⚠");
  assert.ok(/\{STRATEGY_NOTICE_MARK\} \{s\.dcaTier\.gateText\}/.test(code));
});

test("자리 — 분할 조각 줄 ★아래★ · 고지 묶음 ★위★ 다(폰과 같은 차례)", () => {
  const split = SCREEN.indexOf("{s.splitNextAtLabel}");
  const tier = SCREEN.indexOf("{s.dcaTier.text}");
  const notices = SCREEN.indexOf("s.notices.map(");
  assert.ok(split > 0 && tier > 0 && notices > 0);
  assert.ok(split < tier, "분할 조각 줄보다 위에 섰다");
  assert.ok(tier < notices, "고지 묶음보다 아래에 섰다");
});

// ── ⑼⑽ 더하기만 · 실자금 0줄 · 컴플라이언스 ──────────────────────────────

test("종전 칸들이 그대로 있다 — 더하기만 했다", () => {
  const [row] = scheduledStrategyRows([ROW()]);
  for (const k of [
    "id", "name", "status", "statusLabel", "watching", "notices",
    "exitReasonLabel", "entryFillHint", "exitFillHint", "circuit", "checkNote",
    "enginePulse", "expiresLabel", "expiredHoldingText", "creditText",
    "sellAtCloseText", "buyAtCloseText", "splitNextAtLabel", "recursiveCycle",
    "holdLineCut", "trailingGate",
  ]) {
    assert.ok(k in row, `사라진 칸: ${k}`);
  }
});

test("이웃 칸의 글자가 한 글자도 안 바뀐다", () => {
  const [row] = scheduledStrategyRows([
    ROW({
      use_credit: true,
      sell_at_close: true,
      asset_class: "stock",
      close_time_kst: "15:20",
      recursive: true,
      recursive_max_cycles: 3,
      cycle_count: 1,
    }),
  ]);
  assert.ok(row.creditText.includes("신용융자"));
  assert.ok(row.sellAtCloseText.includes("종가청산"));
  assert.ok(row.recursiveCycle.text.includes("반복매매"));
  assert.ok(row.statusLabel.length > 0);
});

test("이 한 벌에 주문·멈춤/재개 호출이 0건이다", () => {
  for (const bad of ["fetch", "order", "pause", "resume", "POST"]) {
    assert.equal(BODY.includes(bad), false, `실자금 낱말: ${bad}`);
  }
});

test("컴플라이언스 — 이 자리 글자에 금지표현이 0건이다", () => {
  const all = [
    strategyDcaTierView("entered", 3, 1, 5).text,
    strategyDcaTierView("entered", 3, 3, 5).text,
    strategyDcaTierView("entering", 3, 1, 5).text,
    strategyDcaTierView("exiting", 3, 2, 5).text,
    strategyDcaDropGateText(3),
  ].join(" ");
  for (const bad of ["자동매매", "자동 매매", "수익보장", "투자자문", "일임", "원금보장"]) {
    assert.equal(all.includes(bad), false, `금지표현: ${bad}`);
  }
});
