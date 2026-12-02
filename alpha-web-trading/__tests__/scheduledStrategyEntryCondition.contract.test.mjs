/**
 * scheduledStrategyEntryCondition.contract.test.mjs — 「전략」 탭의 줄이
 * ★⟪이 전략은 어떤 조건에서 사는가⟫★ 를 스스로 말한다는 계약(§178).
 *
 * 실행: node --test "__tests__/scheduledStrategyEntryCondition.contract.test.mjs"
 *
 * ★무엇을 지키는가★
 *  ⑴ 근거 — 엔진이 그 두 칸으로 ★실제로 사거나 안 산다★(표시용이 아니다).
 *  ⑵ 근거 — 목록 응답이 둘을 진작부터 싣는다(새 조회 0회 · 새 라우트 0개).
 *  ⑶ ★여덟 글자가 PC 한 벌과 한 글자도 같다★ — PC 소스에서 뽑아 견준다.
 *  ⑷ ★가격 표기가 PC `scheduledPriceText` 와 같은 셈이다★ — 네 자산군을 센다.
 *  ⑸ ★문이 PC 와 같다★ — ⟪살아 있는 다섯⟫ 가운데 ⟪아직 체결가가 없는 줄⟫.
 *  ⑹ ★모르면 침묵한다★ — 빈 칸·표에 없는 이름·끝난 줄·이미 산 줄은 0픽셀이다.
 *  ⑺ 배선 — 줄에 실리고 화면이 청산 줄들 ★위★ 에 그린다.
 *  ⑻ ★더하기만 했다★ — 종전 칸이 한 글자도 안 바뀐다.
 *  ⑼ 실자금 0줄 · 컴플라이언스 — 이 자리 글자에 금지표현이 0건이다.
 */
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

import {
  STRATEGY_ENTRY_CONDITION_LABEL,
  STRATEGY_LIVE_STATUSES,
  strategyEntryConditionText,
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
const PC_ENTRY = readRepo("alpha-desktop", "src", "lib", "scheduledEntry.ts");
const PC_PRICE = readRepo("alpha-desktop", "src", "api", "backend.ts");
const PC_LIST = readRepo(
  "alpha-desktop", "src", "components", "trading", "StrategyRunList.tsx",
);
const PHONE_SCREEN = readRepo("alpha-mobile", "app", "(tabs)", "scheduled.tsx");

const NL = String.fromCharCode(10);

/** 주석을 뺀 ★실행되는 줄★ 만 — 머리말이 근거로 적은 글자를 결함으로 세지 않는다. */
const codeOnly = (src) =>
  src
    .replace(/\{\/\*[\s\S]*?\*\/\}/g, "")
    .split(NL)
    .filter((l) => !/^\s*(\/\/|\*|\/\*)/.test(l))
    .join(NL);

/** 이 한 벌의 본문만 — 머리말을 결함으로 세지 않는다. */
const BODY = /export function strategyEntryConditionText\([\s\S]*?\n}/.exec(LIB)[0];

/**
 * PC 한 벌(`scheduledEntryLabel`)의 ⟪조건별 글자⟫ 를 ★소스에서 뽑는다★ —
 * 베낀 것이 아니라 ★같은 것★ 임을 글자로 센다(해석기를 쓰지 않는다).
 */
const PC_LABEL_BODY = /export function scheduledEntryLabel\([\s\S]*?\n}/.exec(PC_ENTRY)[0];
const pcCase = (type) => {
  const re = new RegExp("case '" + type + "':[\\s\\S]*?return ([`'][^`']*[`'])");
  const m = re.exec(PC_LABEL_BODY);
  assert.ok(m, "PC 소스에서 「" + type + "」 글자를 못 찾았다 — 세 기기가 갈렸다");
  return m[1].slice(1, -1);
};

/** PC 템플릿의 구멍만 메워 ⟪한 글자도 같은가⟫ 를 센다. */
const fillPc = (tpl, { priceText, v }) =>
  tpl
    .replace(/\$\{price\(v\)\}/g, () => priceText)
    .replace(
      /\$\{\(5 <= v && v <= 120 \? v : 20\)\.toLocaleString\(\)\}/g,
      () => String(5 <= v && v <= 120 ? v : 20),
    )
    .replace(/\$\{v\.toLocaleString\(\)\}/g, () => v.toLocaleString());

const LIVE = "pending_entry";
const say = (type, v, ac = "stock", fill = 0) =>
  strategyEntryConditionText(LIVE, type, v, ac, fill);

// ── ⑴⑵ 근거 — 엔진이 그 칸으로 사거나 안 산다 · 응답에 이미 있다 ──────────

test("엔진은 `entry_condition_type` 으로 갈라 `entry_value` 를 그대로 견준다", () => {
  assert.ok(
    /def _entry_met\(/.test(ENGINE),
    "엔진의 진입 판정 함수 이름이 바뀌었다 — 이 줄의 근거가 사라졌다",
  );
  // ★가격 둘은 동기 쌍에서, 지표 넷은 `_entry_met` 에서 본다★ — 두 자리를 다 센다.
  const sync = /def _check_entry_condition\([\s\S]*?\n(?=def |async def |class )/.exec(ENGINE)[0];
  for (const t of ["market", "price_below", "price_above"]) {
    assert.ok(sync.includes(t), "엔진이 「" + t + "」 갈래를 잃었다");
  }
  assert.ok(
    /v = strategy\.entry_value or 0/.test(sync),
    "엔진이 `entry_value` 를 안 본다 — 표시용 값이 되었다",
  );
  const ind = /async def _entry_met\([\s\S]*?\n(?=def |async def |class )/.exec(ENGINE)[0];
  for (const t of ["rsi_below", "macd_cross_up", "ma_cross_up", "bb_lower"]) {
    assert.ok(ind.includes(t), "엔진이 「" + t + "」 갈래를 잃었다");
  }
  // ★MA 기간의 5~120 매듭은 ⟪엔진이 말없이 20 으로 돌린다⟫ 는 그 셈이다★
  assert.ok(
    /long_p = int\(ev\) if 5 <= ev <= 120 else 20/.test(ind),
    "엔진의 MA 매듭이 바뀌었다 — 화면이 다른 기간을 적는다",
  );
});

test("목록 응답은 둘을 진작부터 싣는다 — 새 조회 0회 · 새 라우트 0개", () => {
  assert.ok(/"entry_condition_type":\s*s\.entry_condition_type/.test(ROUTE));
  assert.ok(/"entry_value":\s*s\.entry_value or 0/.test(ROUTE));
  assert.ok(/"entry_fill_price":\s*s\.entry_fill_price or 0/.test(ROUTE));
});

test("이 한 벌은 새 조회를 0회 한다 — `fetch` 가 0건이다", () => {
  assert.equal(/\bfetch\s*\(/.test(codeOnly(BODY)), false);
});

test("PC·폰은 같은 칸을 진작부터 그린다 — 웹만 0곳이었다", () => {
  assert.ok(
    /scheduledEntryLabel\(s\.entry_condition_type, s\.entry_value, s\.asset_class\)/
      .test(PC_LIST),
    "PC 목록이 이 글자를 그리지 않는다 — 베낄 원본이 사라졌다",
  );
  assert.ok(
    /scheduledEntryLabel\(s\.entry_condition_type, s\.entry_value, s\.asset_class\)/
      .test(PHONE_SCREEN),
    "폰 카드가 이 글자를 그리지 않는다",
  );
});

// ── ⑶ 여덟 글자가 PC 한 벌과 한 글자도 같다 ──────────────────────────────

test("값을 안 쓰는 조건 넷이 PC 한 벌과 한 글자도 같다 — 숫자를 0개 붙인다", () => {
  for (const [t, v] of [
    ["market", 0],
    ["macd_cross_up", 0],
    ["bb_lower", 0],
    ["finq_condition", 12],
  ]) {
    const got = say(t, v);
    assert.equal(got, fillPc(pcCase(t), { priceText: "", v }));
    assert.equal(/[0-9]/.test(got), false, "「" + t + "」 글자에 숫자가 붙었다");
  }
});

test("⟪조건검색식 ID⟫ 를 진입가처럼 찍지 않는다 — PC·폰이 그 까닭을 적어 두었다", () => {
  assert.equal(say("finq_condition", 12), "조건검색식 충족");
  assert.ok(/조건식 ID/.test(PC_ENTRY), "PC 머리말의 그 까닭이 사라졌다");
});

test("지정가 두 갈래가 PC 한 벌과 한 글자도 같다", () => {
  assert.equal(
    say("price_below", 70000),
    fillPc(pcCase("price_below"), { priceText: "70,000원", v: 70000 }),
  );
  assert.equal(say("price_below", 70000), "진입 ≤ 70,000원");
  assert.equal(say("price_above", 70000), "진입 ≥ 70,000원");
});

test("지표 두 갈래가 PC 한 벌과 한 글자도 같다 — MA 는 PC 와 같이 범위 밖을 20 으로 적는다", () => {
  assert.equal(say("rsi_below", 30), fillPc(pcCase("rsi_below"), { priceText: "", v: 30 }));
  assert.equal(say("rsi_below", 30), "RSI ≤ 30");
  assert.equal(
    say("ma_cross_up", 60),
    fillPc(pcCase("ma_cross_up"), { priceText: "", v: 60 }),
  );
  assert.equal(say("ma_cross_up", 60), "MA5×60 골든크로스");
  // ★엔진이 말없이 바꾸는 그 값★ 5~120 밖이면 엔진이 20 으로 돌린다 — PC 와 같이 적는다.
  assert.equal(say("ma_cross_up", 200), "MA5×20 골든크로스");
  assert.equal(
    say("ma_cross_up", 200),
    fillPc(pcCase("ma_cross_up"), { priceText: "", v: 200 }),
  );
});

test("칸 이름은 폰 카드의 그 낱말이다 — 새 낱말 0글자", () => {
  assert.equal(STRATEGY_ENTRY_CONDITION_LABEL, "진입조건");
  assert.ok(
    /detailLabel\}>진입조건</.test(PHONE_SCREEN),
    "폰 카드의 그 칸 이름이 바뀌었다 — 두 기기가 갈린다",
  );
});

// ── ⑷ 가격 표기가 PC `scheduledPriceText` 와 같은 셈이다 ──────────────────

test("원화는 반올림·「원」 · 달러는 두 자리·「$」 — PC 한 벌의 그 꼴이다", () => {
  assert.equal(say("price_below", 70000, "stock"), "진입 ≤ 70,000원");
  assert.equal(say("price_below", 185.32, "us_stock"), "진입 ≤ $185.32");
  assert.equal(say("price_below", 185.32, "spot"), "진입 ≤ $185.32");
  assert.ok(
    /minimumFractionDigits: 2, maximumFractionDigits: 2/.test(PC_PRICE),
    "PC `paperMoney` 의 달러 꼴이 바뀌었다 — 두 화면이 다른 가격을 말한다",
  );
});

test("1원·1달러 미만은 자리를 늘린다 — ★$0.00001234 가 '0' 이 되지 않는다★", () => {
  assert.equal(say("price_below", 0.00001234, "spot"), "진입 ≤ $0.00001234");
  assert.equal(say("price_below", 0.5, "crypto"), "진입 ≤ 0.5원");
  assert.ok(
    /Math\.max\(2, Math\.min\(8, Math\.ceil\(-Math\.log10\(price\)\) \+ 3\)\)/.test(PC_PRICE),
    "PC 의 자릿수 셈이 바뀌었다 — 두 화면이 다른 가격을 말한다",
  );
});

test("국내 선물·옵션은 ★통화가 아니라 지수 포인트★ 다 — 「원」 을 붙이지 않는다", () => {
  const got = say("price_below", 385.2, "kr_futures");
  assert.equal(got, "진입 ≤ 385.20pt");
  assert.equal(
    /원/.test(got),
    false,
    "지수 포인트에 「원」 을 붙였다 — 승수분의 1 로 잘못 말한다",
  );
  assert.equal(say("price_above", 385.2, "kr_options"), "진입 ≥ 385.20pt");
  assert.ok(
    /ac === 'kr_futures' \|\| ac === 'kr_options'/.test(PC_PRICE),
    "PC 의 그 갈래가 바뀌었다",
  );
});

test("가격을 0·음수로 둔 옛 행에 ⟪0원⟫ 을 지어내지 않는다 — PC 와 같은 「—」 다", () => {
  assert.equal(say("price_below", 0), "진입 ≤ —");
  assert.equal(say("price_below", -1), "진입 ≤ —");
  assert.ok(/return '—'/.test(PC_PRICE), "PC 의 그 「—」 가 바뀌었다");
});

// ── ⑸ 문이 PC 와 같다 ────────────────────────────────────────────────────

test("문은 ⟪살아 있는 다섯⟫ 이다 — 형제 줄들과 같은 다섯", () => {
  assert.deepEqual(
    [...STRATEGY_LIVE_STATUSES],
    ["pending_entry", "entered", "entering", "exiting", "paused"],
  );
  assert.ok(BODY.includes("STRATEGY_LIVE_STATUSES"));
  for (const st of STRATEGY_LIVE_STATUSES) {
    assert.ok(
      strategyEntryConditionText(st, "price_below", 70000, "stock", 0).length > 0,
      "살아 있는 「" + st + "」 줄이 침묵했다",
    );
  }
});

test("★이미 산 줄은 침묵한다★ — PC 와 같은 문(그 자리는 체결 정보가 말한다)", () => {
  assert.equal(
    strategyEntryConditionText("entered", "price_below", 70000, "stock", 69900),
    "",
  );
  assert.ok(
    /\{s\.entry_fill_price > 0 \? \(/.test(PC_LIST),
    "PC 의 그 문이 바뀌었다 — 두 화면이 갈린다",
  );
});

test("끝난 줄은 0픽셀이다 — 지난 전략의 진입조건은 앞으로의 이야기가 아니다", () => {
  for (const st of ["exited", "expired", "cancelled"]) {
    assert.equal(strategyEntryConditionText(st, "price_below", 70000, "stock", 0), "");
  }
});

// ── ⑹ 모르면 침묵한다(§178) ──────────────────────────────────────────────

test("칸을 안 주는 구버전 서버에 ⟪즉시 진입⟫ 을 지어내지 않는다", () => {
  assert.equal(
    strategyEntryConditionText(LIVE, undefined, undefined, undefined, undefined),
    "",
  );
  assert.equal(say("", 0), "");
  assert.equal(say("   ", 0), "");
});

test("★표에 없는 조건 이름은 영문 내부 이름을 고객 화면에 세우지 않는다★", () => {
  assert.equal(say("some_new_entry_v9", 1), "");
  // ★여기만 PC 와 갈라지고 까닭이 적혀 있다★ PC 는 원문을 그대로 찍는다(`default: return t`).
  assert.ok(/return t\s*$/m.test(PC_LABEL_BODY), "PC 의 그 폴백이 사라졌다");
  assert.ok(
    /모르는 조건 이름은 ⟪침묵⟫ 이다/.test(LIB),
    "그 까닭이 머리말에서 사라졌다 — 다음 회차가 결함으로 읽는다",
  );
});

// ── ⑺ 배선 ───────────────────────────────────────────────────────────────

test("줄에 실린다 — 서버 응답 한 벌에서 그대로 나온다", () => {
  const rows = scheduledStrategyRows([
    {
      id: 1,
      symbol_name: "삼성전자",
      status: "pending_entry",
      entry_condition_type: "price_below",
      entry_value: 70000,
      asset_class: "stock",
      entry_fill_price: 0,
    },
    {
      id: 2,
      symbol_name: "SK하이닉스",
      status: "entered",
      entry_condition_type: "price_below",
      entry_value: 70000,
      asset_class: "stock",
      entry_fill_price: 69900,
    },
  ]);
  assert.equal(rows[0].entryConditionText, "진입 ≤ 70,000원");
  assert.equal(rows[1].entryConditionText, "");
});

test("화면이 그 줄을 그린다 — 청산 줄들 ★위★ 다", () => {
  const code = codeOnly(SCREEN);
  assert.ok(code.includes("s.entryConditionText"), "화면이 그 칸을 안 읽는다");
  assert.ok(code.includes("STRATEGY_ENTRY_CONDITION_LABEL"), "칸 이름을 안 쓴다");
  const at = code.indexOf("s.entryConditionText");
  const exitAt = code.indexOf("s.exitOrderTypeText");
  assert.ok(at > 0 && exitAt > 0 && at < exitAt, "진입조건 줄이 청산 줄 아래로 내려갔다");
});

test("새 색 0개 — 「만료 …」·차수 줄과 같은 흐린색이다", () => {
  const code = codeOnly(SCREEN);
  const at = code.indexOf("s.entryConditionText");
  const blk = code.slice(at - 300, at + 200);
  assert.ok(/#9999bb/.test(blk), "이 줄이 새 색을 들였다");
});

// ── ⑻⑼ 더하기만 했다 · 컴플라이언스 ─────────────────────────────────────

test("종전 칸이 한 글자도 안 바뀐다 — 더하기만 했다", () => {
  const rows = scheduledStrategyRows([
    { id: 1, symbol_name: "삼성전자", status: "pending_entry" },
  ]);
  assert.equal(rows[0].name, "삼성전자");
  assert.equal(rows[0].statusLabel, "진입 대기");
  assert.equal(rows[0].entryConditionText, "");
});

test("이 자리 글자에 금지표현이 0건이다", () => {
  const all = [
    STRATEGY_ENTRY_CONDITION_LABEL,
    say("market", 0),
    say("price_below", 70000),
    say("price_above", 70000),
    say("rsi_below", 30),
    say("macd_cross_up", 0),
    say("ma_cross_up", 60),
    say("bb_lower", 0),
    say("finq_condition", 1),
  ].join(" ");
  for (const bad of ["자동매매", "수익보장", "원금보장", "투자자문", "일임"]) {
    assert.equal(all.includes(bad), false, "금지표현 「" + bad + "」 가 들어갔다");
  }
});

test("실자금 주문 경로를 0줄 건드린다", () => {
  assert.equal(/_LIVE_ORDER_ENABLED/.test(BODY), false);
  assert.equal(/place_order|submit_order/.test(BODY), false);
});
