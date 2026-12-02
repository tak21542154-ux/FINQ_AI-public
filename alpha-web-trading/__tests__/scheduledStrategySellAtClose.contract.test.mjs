/**
 * scheduledStrategySellAtClose.contract.test.mjs — 「전략」 탭의 줄이
 * ★⟪이 전략은 마감 시각에 보유분 전량이 시장가로 팔린다⟫★ 를 스스로 말한다는
 * 계약(§178).
 *
 * 실행: node --test "__tests__/scheduledStrategySellAtClose.contract.test.mjs"
 *
 * ★무엇을 지키는가★
 *  ⑴ 근거 — 엔진이 그 칸으로 ★실제로 보유분 전량을 시장가 청산★ 한다.
 *  ⑵ 근거 — 목록 응답이 두 칸을 진작부터 싣는다(새 조회 0회).
 *  ⑶ ★문이 PC·폰과 같은 둘이다★ — 두 소스를 읽어 견준다.
 *  ⑷ ★글자가 PC·폰과 한 글자도 같다★ — PC 소스에서 뽑아 견준다.
 *  ⑸ ★모르면 침묵한다★ — `undefined`·`"true"`·`1` 은 참이 아니다.
 *  ⑹ ★끝난 줄에는 0글자★ · 국내주식이 아닌 회는 ⟪돌지 않는다⟫ 고 적는다.
 *  ⑺ 배선 — 줄에 실리고 화면이 신용융자 줄 아래·고지 묶음 위에 그린다.
 *  ⑻ ★더하기만 했다★ — 종전 칸이 한 글자도 안 바뀐다.
 *  ⑼ 실자금 — 이 한 벌에 `fetch`·주문·`pause`/`resume` 가 0건이다.
 *  ⑽ 컴플라이언스 — 이 자리 글자에 금지표현이 0건이다.
 */
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

import {
  STRATEGY_SELL_AT_CLOSE_DEFAULT_TIME,
  STRATEGY_SELL_AT_CLOSE_ASSET_CLASS,
  STRATEGY_SELL_AT_CLOSE_HOLIDAY_TAIL,
  STRATEGY_SELL_AT_CLOSE_FIXED_TIME_NOTE,
  STRATEGY_SELL_AT_CLOSE_STATUSES,
  strategySellAtCloseText,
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
const PC = readRepo("alpha-desktop", "src", "lib", "sellAtCloseSaved.ts");
const PHONE = readRepo("alpha-mobile", "src", "lib", "sellAtCloseSaved.ts");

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
const BODY = /export function strategySellAtCloseText\([\s\S]*?\n}/.exec(LIB)[0];

const TAILS =
  STRATEGY_SELL_AT_CLOSE_HOLIDAY_TAIL + " " + STRATEGY_SELL_AT_CLOSE_FIXED_TIME_NOTE;

const RUNS_LINE =
  "종가청산으로 돌고 있습니다 — 15:20 이 지나면 보유분 전량을 시장가로 청산합니다. " + TAILS;
const PENDING_LINE =
  "종가청산이 켜져 있습니다 — 진입한 뒤 15:20 이 지나면 보유분 전량을 시장가로 청산합니다. " +
  TAILS;
const IGNORED_LINE =
  "이 전략에는 종가청산이 저장돼 있지만 국내주식이 아니라 돌지 않습니다.";

const ROW = (over = {}) => ({
  id: 1,
  symbol_name: "삼성전자",
  status: "entered",
  sell_at_close: true,
  asset_class: "stock",
  close_time_kst: "15:20",
  ...over,
});

// ── ⑴⑵ 근거 — 엔진이 그 값으로 전량 청산하고 · 응답에 이미 있다 ──────────

test("엔진은 `sell_at_close` + 국내주식 + 마감 경과로 ★전량 청산★ 한다", () => {
  assert.ok(
    /strategy\.sell_at_close and strategy\.asset_class == "stock"[\s\S]{0,120}_is_past_close_kst\(strategy\.close_time_kst\)/
      .test(ENGINE),
    "엔진의 종가청산 분기가 바뀌었다 — 이 줄의 근거가 사라졌다",
  );
  assert.ok(
    /exit_reason = "close_time"/.test(ENGINE),
    "`close_time` 청산 사유가 엔진에 없다",
  );
});

test("종가청산은 ★익절·손절보다 먼저★ 본다 — 분기가 물타기 위에 있다", () => {
  const close = ENGINE.indexOf('exit_reason = "close_time"');
  const dca = ENGINE.indexOf("_dca_should_add(strategy, current_price)");
  assert.ok(close > 0 && dca > 0);
  assert.ok(close < dca, "종가청산 분기가 물타기 아래로 내려갔다");
});

test("목록 응답은 두 칸을 진작부터 싣는다 — 새 조회 0회", () => {
  assert.ok(/"sell_at_close":\s*getattr\(s,\s*"sell_at_close"/.test(ROUTE));
  assert.ok(/"close_time_kst":\s*getattr\(s,\s*"close_time_kst"/.test(ROUTE));
});

test("이 한 벌은 새 조회를 0회 한다 — `fetch` 가 0건이다", () => {
  assert.equal(/\bfetch\s*\(/.test(codeOnly(LIB)), false);
});

// ── ⑶ 문이 PC·폰과 같은 둘 ───────────────────────────────────────────────

test("PC 한 벌의 문과 ★같은 둘★ 이다", () => {
  assert.ok(
    /input\.status !== 'pending_entry' && input\.status !== 'entered'/.test(PC),
    "PC 쪽 문이 바뀌었다 — 두 화면이 갈린다",
  );
  assert.deepEqual([...STRATEGY_SELL_AT_CLOSE_STATUSES], ["pending_entry", "entered"]);
});

test("폰 한 벌의 문도 그 둘이다", () => {
  assert.ok(
    /status !== 'pending_entry'[\s\S]{0,60}status !== 'entered'/.test(PHONE),
    "폰 쪽 문이 바뀌었다",
  );
});

test("판정을 새로 짓지 않았다 — 이 한 벌이 그 상수를 쓴다", () => {
  assert.ok(BODY.includes("STRATEGY_SELL_AT_CLOSE_STATUSES"));
  assert.ok(BODY.includes("STRATEGY_SELL_AT_CLOSE_ASSET_CLASS"));
});

// ── ⑷ 글자가 PC·폰과 한 글자도 같다 ──────────────────────────────────────

test("기본 마감 시각이 PC 상수와 같다", () => {
  const m = /SELL_AT_CLOSE_SAVED_DEFAULT_TIME = '([^']*)'/.exec(PC);
  assert.ok(m, "PC DEFAULT_TIME 을 못 찾았다");
  assert.equal(STRATEGY_SELL_AT_CLOSE_DEFAULT_TIME, m[1]);
});

test("휴장일 꼬리가 PC 상수와 한 글자도 같다", () => {
  const m = /const HOLIDAY_TAIL =\s*\n?\s*'([^']*)'/.exec(PC);
  assert.ok(m, "PC HOLIDAY_TAIL 을 못 찾았다");
  assert.equal(STRATEGY_SELL_AT_CLOSE_HOLIDAY_TAIL, m[1]);
});

test("⟪그 날 마감을 보지 않는다⟫ 꼬리가 PC 상수와 한 글자도 같다", () => {
  const m = /SELL_AT_CLOSE_SAVED_FIXED_TIME_NOTE =\s*\n?\s*'([^']*)'/.exec(PC);
  assert.ok(m, "PC FIXED_TIME_NOTE 를 못 찾았다");
  assert.equal(STRATEGY_SELL_AT_CLOSE_FIXED_TIME_NOTE, m[1]);
});

test("세 문장이 PC 한 벌의 ⟪이름을 짚지 않는 갈래⟫ 와 한 글자도 같다", () => {
  // PC 소스에서 그 갈래의 토막을 뽑아 견준다 — 베낀 것이 아니라 ★같은 것★ 이다.
  assert.ok(
    PC.includes("'이 전략에는 종가청산이 저장돼 있지만 국내주식이 아니라 돌지 않습니다'"),
    "PC 의 ⟪무시된다⟫ 문장이 바뀌었다",
  );
  assert.ok(
    PC.includes("'종가청산이 켜져 있습니다 — 진입한 뒤 '"),
    "PC 의 ⟪진입 전⟫ 앞머리가 바뀌었다",
  );
  assert.ok(
    PC.includes("'종가청산으로 돌고 있습니다 — '"),
    "PC 의 ⟪보유 중⟫ 앞머리가 바뀌었다",
  );
  assert.ok(
    PC.includes("'보유분 전량을 시장가로 청산합니다. '"),
    "PC 의 ⟪전량 시장가⟫ 마디가 바뀌었다",
  );
});

test("폰 한 벌도 같은 세 앞머리를 쓴다", () => {
  assert.ok(PHONE.includes("'종가청산이 켜져 있습니다 — 진입한 뒤 '"));
  assert.ok(PHONE.includes("'종가청산으로 돌고 있습니다 — '"));
});

test("보유 중 전략의 한 줄", () => {
  assert.equal(strategySellAtCloseText("entered", true, "stock", "15:20"), RUNS_LINE);
});

test("진입 전 전략의 한 줄 — ★'진입한 날' 이라고 쓰지 않는다★", () => {
  const t = strategySellAtCloseText("pending_entry", true, "stock", "15:20");
  assert.equal(t, PENDING_LINE);
  assert.equal(t.includes("진입한 날"), false);
});

test("저장된 시각이 15:20 이 아니면 ★그 시각★ 을 적는다", () => {
  const t = strategySellAtCloseText("entered", true, "stock", "14:50");
  assert.ok(t.includes("14:50"));
  assert.equal(t.includes("15:20"), false);
});

test("★「위 목표선·손절선」 을 이 탭에서는 짚지 않는다★ — 화면에 없는 낱말이다", () => {
  for (const st of STRATEGY_SELL_AT_CLOSE_STATUSES) {
    const t = strategySellAtCloseText(st, true, "stock", "15:20");
    for (const name of ["목표선", "손절선", "보유선"]) {
      assert.equal(t.includes(name), false, `${st} 에 ${name} 이 섰다`);
    }
  }
  // 그 까닭 — 이 화면에 그 칸이 ★0건★ 이다.
  for (const name of ["목표선", "손절선", "보유선"]) {
    assert.equal(codeOnly(SCREEN).includes(name), false, `화면에 ${name} 이 생겼다`);
  }
});

test("★이 문장에 수가 0개다★ — 달력을 화면이 베끼지 않는다", () => {
  assert.equal(/[0-9]/.test(STRATEGY_SELL_AT_CLOSE_FIXED_TIME_NOTE), false);
});

test("★금액·수익을 한 글자도 말하지 않는다★", () => {
  const t = strategySellAtCloseText("entered", true, "stock", "15:20");
  for (const bad of ["원", "수익", "손익", "%"]) {
    assert.equal(t.includes(bad), false, `금액·수익 낱말: ${bad}`);
  }
});

// ── ⑸ 모르면 침묵한다 ────────────────────────────────────────────────────

test("구버전 서버(`undefined`)에는 ★0글자★ — 없는 청산을 예고하지 않는다", () => {
  assert.equal(strategySellAtCloseText("entered", undefined, "stock", "15:20"), "");
});

test("`false` 에는 0글자다", () => {
  assert.equal(strategySellAtCloseText("entered", false, "stock", "15:20"), "");
});

test("`true` 를 흉내낸 값들은 참이 아니다 — PC·폰과 같은 잣대", () => {
  for (const v of ["true", 1, {}, [], "1", null]) {
    assert.equal(
      strategySellAtCloseText("entered", v, "stock", "15:20"),
      "",
      `값: ${JSON.stringify(v)}`,
    );
  }
});

test("마감 시각이 비거나 없으면 ★기본 시각★ 으로 적는다(백엔드 폴백과 같다)", () => {
  for (const v of [undefined, null, "", "   ", 1520, {}]) {
    assert.equal(
      strategySellAtCloseText("entered", true, "stock", v),
      RUNS_LINE,
      `값: ${v}`,
    );
  }
});

// ── ⑹ 끝난 줄에는 0글자 · 국내주식이 아니면 ⟪돌지 않는다⟫ ────────────────

test("끝난·멈춘·분할 중 상태에는 ★0글자★ 다 — 지난 이야기를 적지 않는다", () => {
  for (const st of ["exited", "expired", "cancelled", "paused", "entering", "exiting"]) {
    assert.equal(
      strategySellAtCloseText(st, true, "stock", "15:20"),
      "",
      `status: ${st}`,
    );
  }
});

test("모르는 상태·빈 상태에도 0글자다", () => {
  assert.equal(strategySellAtCloseText("", true, "stock", "15:20"), "");
  assert.equal(strategySellAtCloseText(null, true, "stock", "15:20"), "");
  assert.equal(strategySellAtCloseText("뭔지모름", true, "stock", "15:20"), "");
});

test("국내주식이 아니면 ⟪저장돼 있지만 돌지 않는다⟫ 고 적는다 — 침묵하지 않는다", () => {
  for (const cls of ["crypto", "us_stock", "spot", "futures", "", undefined, null, 7]) {
    assert.equal(
      strategySellAtCloseText("entered", true, cls, "15:20"),
      IGNORED_LINE,
      `asset_class: ${cls}`,
    );
  }
});

test("국내주식 한 가지만 ⟪돈다⟫ — 엔진이 보는 그 글자다", () => {
  assert.equal(STRATEGY_SELL_AT_CLOSE_ASSET_CLASS, "stock");
  assert.ok(/strategy\.asset_class == "stock"/.test(ENGINE));
});

// ── ⑺ 배선 — 줄에 실리고 화면이 그린다 ───────────────────────────────────

test("줄이 그 글자를 들고 온다", () => {
  const [row] = scheduledStrategyRows([ROW()]);
  assert.equal(row.sellAtCloseText, RUNS_LINE);
});

test("`sell_at_close` 없는 옛 행의 줄은 빈 글자다", () => {
  const [row] = scheduledStrategyRows([ROW({ sell_at_close: undefined })]);
  assert.equal(row.sellAtCloseText, "");
});

test("코인 계좌의 줄은 ⟪돌지 않는다⟫ 를 들고 온다", () => {
  const [row] = scheduledStrategyRows([ROW({ asset_class: "crypto" })]);
  assert.equal(row.sellAtCloseText, IGNORED_LINE);
});

test("줄 만드는 자리가 그 한 벌을 부른다 — 글자를 다시 짓지 않는다", () => {
  assert.ok(
    /sellAtCloseText: strategySellAtCloseText\(\s*status,\s*o\.sell_at_close,\s*o\.asset_class,\s*o\.close_time_kst,\s*\)/
      .test(LIB),
  );
});

test("화면이 그 칸을 그린다", () => {
  assert.ok(/\{!!s\.sellAtCloseText && \(/.test(SCREEN));
  assert.ok(/\{s\.sellAtCloseText\}/.test(SCREEN));
});

test("화면은 글자를 짓지 않는다 — 「종가청산」 을 손으로 적은 JSX 가 0건이다", () => {
  assert.equal(/종가청산/.test(codeOnly(SCREEN)), false);
  assert.equal(/보유분 전량/.test(codeOnly(SCREEN)), false);
});

test("자리 — 신용융자 줄 ★아래★ · 고지 묶음 ★위★ 다", () => {
  const credit = SCREEN.indexOf("{s.creditText}");
  const sac = SCREEN.indexOf("{s.sellAtCloseText}");
  const notices = SCREEN.indexOf("s.notices.map(");
  assert.ok(credit > 0 && sac > 0 && notices > 0);
  assert.ok(credit < sac, "신용융자 줄보다 위에 섰다");
  assert.ok(sac < notices, "고지 묶음보다 아래에 섰다");
});

// ── ⑻⑼⑽ 더하기만 · 실자금 0줄 · 컴플라이언스 ────────────────────────────

test("종전 칸들이 그대로 있다 — 더하기만 했다", () => {
  const [row] = scheduledStrategyRows([ROW()]);
  for (const k of [
    "id", "name", "status", "statusLabel", "watching", "notices",
    "exitReasonLabel", "entryFillHint", "exitFillHint", "circuit", "checkNote",
    "enginePulse", "expiresLabel", "expiredHoldingText", "creditText",
    "splitNextAtLabel",
  ]) {
    assert.ok(k in row, `사라진 칸: ${k}`);
  }
});

test("이웃 칸의 글자가 한 글자도 안 바뀐다", () => {
  const [row] = scheduledStrategyRows([ROW({ use_credit: true })]);
  assert.ok(row.creditText.includes("신용융자"));
  assert.ok(row.statusLabel.length > 0);
});

test("이 한 벌에 주문·멈춤/재개 호출이 0건이다", () => {
  for (const bad of ["fetch", "order", "pause", "resume", "POST"]) {
    assert.equal(BODY.includes(bad), false, `실자금 낱말: ${bad}`);
  }
});

test("컴플라이언스 — 이 자리 글자에 금지표현이 0건이다", () => {
  const all = [RUNS_LINE, PENDING_LINE, IGNORED_LINE].join(" ");
  for (const bad of ["자동매매", "자동 매매", "수익보장", "투자자문", "일임", "원금보장"]) {
    assert.equal(all.includes(bad), false, `금지표현: ${bad}`);
  }
});
