/**
 * scheduledStrategyBuyAtClose.contract.test.mjs — 「전략」 탭의 줄이
 * ★⟪이 전략은 저장된 진입조건이 아니라 마감 시각에 시장가로 산다⟫★ 를 스스로
 * 말한다는 계약(§178).
 *
 * 실행: node --test "__tests__/scheduledStrategyBuyAtClose.contract.test.mjs"
 *
 * ★무엇을 지키는가★
 *  ⑴ 근거 — 엔진이 그 칸으로 ★진입조건을 평가하지 않고 시장가로 산다★.
 *  ⑵ 근거 — 목록 응답이 두 칸을 진작부터 싣는다(새 조회 0회).
 *  ⑶ ★문이 PC·폰과 같은 하나다★ — 두 소스를 읽어 견준다.
 *  ⑷ ★글자가 PC·폰과 한 글자도 같다★ — PC·폰 소스에서 뽑아 견준다(「위」 한 낱말만
 *    다르고 그 까닭도 이 시험이 센다 — 이 탭에 그 칸이 0개다).
 *  ⑸ ★모르면 침묵한다★ — `undefined`·문자열 `true`·`1` 은 참이 아니다.
 *  ⑹ ★진입 전에만 말한다★ · 국내주식이 아닌 회는 ⟪돌지 않는다⟫ 고 적는다.
 *  ⑺ 배선 — 줄에 실리고 화면이 종가청산 줄 ★바로 위★ 에 그린다.
 *  ⑻ ★종가청산과 함께 서는 회가 없다★ — 서버가 400 으로 막는다.
 *  ⑼ ★더하기만 했다★ — 종전 칸이 한 글자도 안 바뀐다.
 *  ⑽ 실자금 — 이 한 벌에 `fetch`·주문·`pause`/`resume` 가 0건이다.
 *  ⑾ 컴플라이언스 — 이 자리 글자에 금지표현이 0건이다.
 */
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

import {
  STRATEGY_BUY_AT_CLOSE_WINDOW_MIN,
  STRATEGY_BUY_AT_CLOSE_DEFAULT_TIME,
  STRATEGY_BUY_AT_CLOSE_ASSET_CLASS,
  STRATEGY_BUY_AT_CLOSE_STATUS,
  STRATEGY_BUY_AT_CLOSE_HOLIDAY_TAIL,
  STRATEGY_BUY_AT_CLOSE_FIXED_TIME_NOTE,
  STRATEGY_SELL_AT_CLOSE_FIXED_TIME_NOTE,
  strategyBuyAtCloseText,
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
const PC = readRepo("alpha-desktop", "src", "lib", "buyAtCloseSaved.ts");
const PHONE = readRepo("alpha-mobile", "src", "lib", "buyAtCloseSaved.ts");

const NL = String.fromCharCode(10);

/** 주석을 뺀 ★실행되는 줄★ 만 — 머리말이 근거로 적은 글자를 결함으로 세지 않는다. */
const codeOnly = (src) =>
  src
    .replace(/\{\/\*[\s\S]*?\*\/\}/g, "")
    .split(NL)
    .filter((l) => !/^\s*(\/\/|\*|\/\*)/.test(l))
    .join(NL);

/** 이 한 벌의 본문만 — 머리말을 결함으로 세지 않는다. */
const BODY = /export function strategyBuyAtCloseText\([\s\S]*?\n}/.exec(LIB)[0];

const TAILS =
  STRATEGY_BUY_AT_CLOSE_HOLIDAY_TAIL + " " + STRATEGY_BUY_AT_CLOSE_FIXED_TIME_NOTE;

const RUNS_LINE =
  "종가매수로 돌고 있습니다 — 저장된 진입조건과 진입 가격은 평가되지 않습니다. " +
  "15:20 부터 15분 안에 시장가로 삽니다. " + TAILS;
const IGNORED_LINE =
  "이 전략에는 종가매수가 저장돼 있지만 국내주식이 아니라 돌지 않습니다 — " +
  "저장된 진입조건대로 감시합니다.";

const ROW = (over = {}) => ({
  id: 1,
  symbol_name: "삼성전자",
  status: "pending_entry",
  buy_at_close: true,
  asset_class: "stock",
  close_time_kst: "15:20",
  ...over,
});

// ── ⑴⑵ 근거 — 엔진이 조건을 안 보고 시장가로 사고 · 응답에 이미 있다 ───────

test("엔진은 종가매수 + 국내주식이면 ★그 분기에서 진입을 실행하고 돌아오지 않는다★", () => {
  assert.ok(
    /if getattr\(strategy, "buy_at_close", False\) and strategy\.asset_class == "stock":/
      .test(ENGINE),
    "엔진의 종가매수 분기가 바뀌었다 — 이 줄의 근거가 사라졌다",
  );
  assert.ok(
    /_within_close_window\(strategy\.close_time_kst\)/.test(ENGINE),
    "마감 창 판정이 엔진에 없다",
  );
});

test("진입 가격(지정가)도 보지 않는다 — 시장가로 바꿔 낸다", () => {
  assert.ok(
    /_entry_ot = "market" if getattr\(strategy, "buy_at_close", False\) else "limit"/
      .test(ENGINE),
    "엔진이 종가매수를 시장가로 바꾸는 그 줄이 바뀌었다",
  );
});

test("창 길이 기본값이 엔진의 그 값과 같다", () => {
  const m = /def _within_close_time_only\(close_time_kst: str, window_min: int = (\d+)\)/
    .exec(ENGINE);
  assert.ok(m, "엔진의 창 길이 기본값을 못 찾았다");
  assert.equal(STRATEGY_BUY_AT_CLOSE_WINDOW_MIN, Number(m[1]));
});

test("목록 응답은 두 칸을 진작부터 싣는다 — 새 조회 0회", () => {
  assert.ok(/"buy_at_close":\s*bool\(getattr\(s,\s*"buy_at_close"/.test(ROUTE));
  assert.ok(/"close_time_kst":\s*getattr\(s,\s*"close_time_kst"/.test(ROUTE));
});

test("서버는 이 전략에 조건식 고지를 ★일부러 끈다★ — 웹에 알 자리가 0곳이었다", () => {
  assert.ok(
    /not \(d\.get\("buy_at_close"\) and d\.get\("asset_class"\) == "stock"\)/.test(ROUTE),
    "서버가 조건식 고지를 끄는 그 자리가 바뀌었다",
  );
});

test("이 한 벌은 새 조회를 0회 한다 — fetch 가 0건이다", () => {
  assert.equal(/\bfetch\s*\(/.test(codeOnly(LIB)), false);
});

// ── ⑶ 문이 PC·폰과 같은 하나 ─────────────────────────────────────────────

test("PC 한 벌의 문과 ★같은 하나★ 다", () => {
  assert.ok(
    /input\.status !== 'pending_entry'/.test(PC),
    "PC 쪽 문이 바뀌었다 — 두 화면이 갈린다",
  );
  assert.equal(STRATEGY_BUY_AT_CLOSE_STATUS, "pending_entry");
});

test("폰 한 벌의 문도 그 하나다", () => {
  assert.ok(/input\.status !== 'pending_entry'/.test(PHONE), "폰 쪽 문이 바뀌었다");
});

test("자산군 문도 PC·폰과 같다", () => {
  assert.ok(/input\.assetClass !== 'stock'/.test(PC));
  assert.ok(/input\.assetClass !== 'stock'/.test(PHONE));
  assert.equal(STRATEGY_BUY_AT_CLOSE_ASSET_CLASS, "stock");
});

test("판정을 새로 짓지 않았다 — 이 한 벌이 그 상수를 쓴다", () => {
  assert.ok(BODY.includes("STRATEGY_BUY_AT_CLOSE_STATUS"));
  assert.ok(BODY.includes("STRATEGY_BUY_AT_CLOSE_ASSET_CLASS"));
  assert.ok(BODY.includes("STRATEGY_BUY_AT_CLOSE_WINDOW_MIN"));
});

// ── ⑷ 글자가 PC·폰과 한 글자도 같다 ──────────────────────────────────────

test("창 길이·기본 시각이 PC 상수와 같다", () => {
  const w = /BUY_AT_CLOSE_SAVED_WINDOW_MIN = (\d+)/.exec(PC);
  const t = /BUY_AT_CLOSE_SAVED_DEFAULT_TIME = '([^']*)'/.exec(PC);
  assert.ok(w && t, "PC 두 상수를 못 찾았다");
  assert.equal(STRATEGY_BUY_AT_CLOSE_WINDOW_MIN, Number(w[1]));
  assert.equal(STRATEGY_BUY_AT_CLOSE_DEFAULT_TIME, t[1]);
});

test("⟪그 날 마감을 보지 않는다⟫ 꼬리가 PC 상수와 한 글자도 같다", () => {
  const m = /BUY_AT_CLOSE_SAVED_FIXED_TIME_NOTE =\s*\n?\s*'([^']*)'/.exec(PC);
  assert.ok(m, "PC FIXED_TIME_NOTE 를 못 찾았다");
  assert.equal(STRATEGY_BUY_AT_CLOSE_FIXED_TIME_NOTE, m[1]);
});

test("청산 쪽 꼬리와도 한 글자도 다르지 않다 — 그래도 ★상수는 둘★ 이다", () => {
  assert.equal(
    STRATEGY_BUY_AT_CLOSE_FIXED_TIME_NOTE,
    STRATEGY_SELL_AT_CLOSE_FIXED_TIME_NOTE,
  );
  assert.ok(LIB.includes("STRATEGY_BUY_AT_CLOSE_FIXED_TIME_NOTE ="));
  assert.ok(LIB.includes("STRATEGY_SELL_AT_CLOSE_FIXED_TIME_NOTE ="));
});

test("두 문장이 PC·폰 한 벌의 그 글자다 — 「위」 한 낱말만 다르다", () => {
  // PC·폰 소스에서 그 토막을 뽑아 견준다 — 베낀 것이 아니라 ★같은 것★ 이다.
  for (const src of [PC, PHONE]) {
    assert.ok(src.includes("'종가매수로 돌고 있습니다 — '"), "⟪돌고 있다⟫ 앞머리가 바뀌었다");
    assert.ok(
      src.includes("진입조건과 진입 가격은 평가되지 않습니다. "),
      "⟪조건이 평가되지 않는다⟫ 마디가 바뀌었다",
    );
    assert.ok(
      src.includes("분 안에 시장가로 삽니다. "),
      "⟪시장가로 삽니다⟫ 마디가 바뀌었다",
    );
    assert.ok(
      src.includes("휴장일에는 사지 않고 다음 개장일 같은 시각에 실행됩니다."),
      "휴장일 꼬리가 바뀌었다",
    );
    assert.ok(
      src.includes("이 전략에는 종가매수가 저장돼 있지만 국내주식이 아니라 돌지 않습니다"),
      "⟪무시된다⟫ 문장이 바뀌었다",
    );
    assert.ok(src.includes("진입조건대로 감시합니다."), "⟪조건대로 감시한다⟫ 꼬리가 바뀌었다");
  }
});

test("★「위 진입조건」 이라고 짚지 않는다 — 이 탭에 그 칸이 0개다★", () => {
  // 세어 보고 그러한다 — 이 탭이 진입조건을 찍는 자리가 생기면 이 시험이 빨개진다.
  assert.equal(/진입조건/.test(codeOnly(SCREEN)), false, "이 탭에 진입조건 칸이 생겼다");
  assert.equal(RUNS_LINE.includes("위 진입조건"), false);
  assert.equal(IGNORED_LINE.includes("위 진입조건"), false);
  // 그런데 PC·폰은 그 칸이 줄에 서 있어서 「위」 로 짚는다.
  assert.ok(PC.includes("'위 진입조건과 진입 가격은 평가되지 않습니다. '"));
  assert.ok(PHONE.includes("위 진입조건과 진입 가격은 평가되지 않습니다. "));
});

test("진입 전 전략의 한 줄", () => {
  assert.equal(
    strategyBuyAtCloseText("pending_entry", true, "stock", "15:20"),
    RUNS_LINE,
  );
});

test("저장된 시각이 15:20 이 아니면 ★그 시각★ 을 적는다", () => {
  const t = strategyBuyAtCloseText("pending_entry", true, "stock", "14:50");
  assert.ok(t.includes("14:50 부터"));
  assert.equal(t.includes("15:20"), false);
});

test("시각이 비었거나 글자가 아니면 기본값을 적는다", () => {
  for (const v of ["", "   ", null, undefined, 1520, {}]) {
    assert.ok(
      strategyBuyAtCloseText("pending_entry", true, "stock", v).includes("15:20 부터"),
    );
  }
});

// ── ⑸⑹ 모르면 침묵 · 진입 전에만 · 국내주식이 아닌 회 ────────────────────

test("구버전 서버(칸이 없다)에는 ★0글자★ 다", () => {
  assert.equal(strategyBuyAtCloseText("pending_entry", undefined, "stock", "15:20"), "");
});

test("boolean true 만 참이다 — 문자열·숫자·객체는 참이 아니다", () => {
  for (const v of ["true", 1, {}, [], "Y", false, null]) {
    assert.equal(strategyBuyAtCloseText("pending_entry", v, "stock", "15:20"), "");
  }
});

test("이미 산 줄·끝난 줄에는 ★0글자★ 다 — 지난 이야기다", () => {
  for (const st of [
    "entered", "entering", "exiting", "exited", "expired", "cancelled", "paused", "",
  ]) {
    assert.equal(strategyBuyAtCloseText(st, true, "stock", "15:20"), "");
  }
});

test("국내주식이 아니면 ⟪저장돼 있지만 돌지 않는다⟫ 고 정직하게 적는다", () => {
  for (const cls of ["crypto", "us_stock", "futures", "", null, undefined]) {
    assert.equal(
      strategyBuyAtCloseText("pending_entry", true, cls, "15:20"),
      IGNORED_LINE,
    );
  }
});

test("⟪돌지 않는다⟫ 줄에는 시각·창을 한 글자도 적지 않는다", () => {
  assert.equal(IGNORED_LINE.includes("15:20"), false);
  assert.equal(IGNORED_LINE.includes("15분"), false);
});

test("금액·수익을 한 글자도 말하지 않는다", () => {
  const all = RUNS_LINE + " " + IGNORED_LINE;
  for (const bad of ["원", "%", "수익", "손익", "금액"]) {
    assert.equal(all.includes(bad), false, `금액·수익 낱말: ${bad}`);
  }
});

// ── ⑺⑻ 배선 · 종가청산과 겹치지 않는다 ──────────────────────────────────

test("줄이 그 글자를 싣는다", () => {
  const [row] = scheduledStrategyRows([ROW()]);
  assert.equal(row.buyAtCloseText, RUNS_LINE);
});

test("안 쓰는 전략의 줄은 ★빈 글자★ 다", () => {
  const [row] = scheduledStrategyRows([ROW({ buy_at_close: false })]);
  assert.equal(row.buyAtCloseText, "");
});

test("화면이 그 칸을 ★종가청산 줄 바로 위★ 에 그린다", () => {
  const bac = SCREEN.indexOf("{s.buyAtCloseText}");
  const sac = SCREEN.indexOf("{s.sellAtCloseText}");
  const credit = SCREEN.indexOf("{s.creditText}");
  assert.ok(bac > 0 && sac > 0 && credit > 0);
  assert.ok(credit < bac, "신용융자 줄보다 아래에 섰다");
  assert.ok(bac < sac, "종가청산 줄보다 위에 섰다");
});

test("표식·색을 새로 만들지 않았다", () => {
  assert.ok(
    /\{STRATEGY_NOTICE_MARK\} \{s\.buyAtCloseText\}/.test(SCREEN),
    "이 파일이 이미 쓰는 표식을 쓰지 않았다",
  );
  const at = SCREEN.indexOf("{s.buyAtCloseText}");
  assert.ok(
    SCREEN.slice(Math.max(0, at - 200), at).includes("text-[#f59e0b]"),
    "아래 종가청산 줄과 같은 경고색이 아니다",
  );
});

test("종가매수·종가청산은 ★서버가 400 으로 막아★ 같은 회에 함께 서지 않는다", () => {
  assert.ok(
    /if getattr\(body, "buy_at_close", False\) and body\.sell_at_close:/.test(ROUTE),
    "서버의 그 문이 사라졌다 — 두 줄이 겹칠 수 있게 됐다",
  );
  assert.ok(
    /종가매수와 종가매도는 함께 사용할 수 없습니다/.test(ROUTE),
    "서버의 그 400 문장이 바뀌었다",
  );
});

// ── ⑼⑽⑾ 더하기만 · 실자금 0줄 · 컴플라이언스 ───────────────────────────

test("종전 칸들이 그대로 있다 — 더하기만 했다", () => {
  const [row] = scheduledStrategyRows([ROW()]);
  for (const k of [
    "id", "name", "status", "statusLabel", "watching", "notices",
    "exitReasonLabel", "entryFillHint", "exitFillHint", "circuit", "checkNote",
    "enginePulse", "expiresLabel", "expiredHoldingText", "creditText",
    "sellAtCloseText", "halfSellArmedText", "splitNextAtLabel", "recursiveCycle",
    "trailingGate", "holdLineCut", "exitOrderTypeText",
  ]) {
    assert.ok(k in row, `사라진 칸: ${k}`);
  }
});

test("이웃 칸의 글자가 한 글자도 안 바뀐다", () => {
  const [row] = scheduledStrategyRows([ROW({ use_credit: true })]);
  assert.ok(row.creditText.includes("신용융자"));
  assert.ok(row.statusLabel.length > 0);
  assert.equal(row.sellAtCloseText, "");
});

test("이 한 벌에 주문·멈춤/재개 호출이 0건이다", () => {
  for (const bad of ["fetch", "order", "pause", "resume", "POST"]) {
    assert.equal(BODY.includes(bad), false, `실자금 낱말: ${bad}`);
  }
});

test("컴플라이언스 — 이 자리 글자에 금지표현이 0건이다", () => {
  const all = [RUNS_LINE, IGNORED_LINE].join(" ");
  for (const bad of ["자동매매", "자동 매매", "수익보장", "투자자문", "일임", "원금보장"]) {
    assert.equal(all.includes(bad), false, `금지표현: ${bad}`);
  }
});
