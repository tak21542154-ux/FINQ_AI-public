/**
 * scheduledStrategySplitInterval.contract.test.mjs — 웹 「전략」 탭이 ⟪조각과 조각
 * 사이가 몇 초인가⟫ 를 ★서버가 실어 보낸 그 칸으로만★ 적는다는 계약(§178).
 *
 * 실행: node --test "__tests__/scheduledStrategySplitInterval.contract.test.mjs"
 *
 * ★무엇을 지키는가★
 *  ⑴ 문은 ⟪바로 위 줄⟫ 그 하나다 — 그 줄이 침묵하면 이 줄도 침묵한다(새 판정 0개).
 *  ⑵ 모르면 한 글자도 안 적는다 — 0초·음수·숫자아님·칸없음(구버전 서버).
 *  ⑶ 어휘 — 「분할매수 N회 · M초 간격」 이 PC·폰 마켓 상세와 ★한 글자도 같다★.
 *  ⑷ 꼬리(익절·손절)는 ⟪매수 분할⟫ 에만 붙고 PC 한 벌의 그 문장이다.
 *  ⑸ 배선 — 화면이 그 한 벌을 부르고 글자·색을 제가 짓지 않는다.
 *  ⑹ 새 조회 0회 — 이 한 벌에 `fetch` 가 0건이고 백엔드 0파일이다.
 *  ⑺ 실자금 — 주문 경로를 한 줄도 건드리지 않았다.
 *  ⑻ 컴플라이언스 — 이 자리 글자에 금지표현이 0건이다.
 */
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

import {
  strategySplitIntervalText,
  strategySplitNextAtText,
  scheduledStrategyListView,
} from "../src/lib/scheduledStrategyList.ts";

const HERE = dirname(fileURLToPath(import.meta.url));
const read = (...p) => readFileSync(join(HERE, "..", ...p), "utf8");
const readRepo = (...p) => readFileSync(join(HERE, "..", "..", ...p), "utf8");
const LIB = read("src", "lib", "scheduledStrategyList.ts");
const SCREEN = read("src", "components", "OrderPanel.tsx");
const NL = String.fromCharCode(10);
/** 주석을 뺀 ★실행되는 줄★ 만 — 머리말이 근거로 적은 이름을 결함으로 세지 않는다. */
const codeOnly = (src) =>
  src
    .split(NL)
    .filter((l) => !/^\s*(\/\/|\*|\/\*)/.test(l))
    .join(NL);

/** 이 전략은 ⟪지금 분할매수가 도는 중⟫ 이다 — 바로 위 줄이 서는 그 모양. */
const FUTURE = new Date(Date.now() + 3600 * 1000).toISOString();

const callBuy = (gap) =>
  strategySplitIntervalText("entering", FUTURE, 1, 3, 0, 1, null, gap, null);
const callSell = (gap) =>
  strategySplitIntervalText("exiting", FUTURE, 0, 1, 1, 4, null, null, gap);

const BUY_LINE =
  "분할매수 3회 · 30초 간격. 마지막 조각이 들어가기 전까지는 익절·손절을 평가하지 않습니다.";

// ── ⑴ 문은 바로 위 줄 그 하나다 ──────────────────────────────────────

test("분할매수가 도는 전략에 ⟪간격⟫ 이 적힌다", () => {
  assert.equal(callBuy(30), BUY_LINE);
});

test("분할매도가 도는 전략에도 적힌다 — 꼬리는 없다", () => {
  assert.equal(callSell(45), "분할매도 4회 · 45초 간격.");
});

test("★바로 위 줄이 침묵하는 회는 이 줄도 침묵한다★ — 문이 그 하나다", () => {
  const cases = [
    // 분할이 도는 중이 아니다(살아 있어도 `entered`·`waiting` 은 조각이 안 나간다)
    ["entered", FUTURE, 1, 3, 0, 1, null, 30, null],
    ["waiting", FUTURE, 1, 3, 0, 1, null, 30, null],
    ["stopped", FUTURE, 1, 3, 0, 1, null, 30, null],
    // 분할을 안 쓴 전략(횟수 1)
    ["entering", FUTURE, 0, 1, 0, 1, null, 30, null],
    // 남은 조각이 없다
    ["entering", FUTURE, 3, 3, 0, 1, null, 30, null],
    // 못 읽는 시각 · 칸 없음(구버전 서버)
    ["entering", null, 1, 3, 0, 1, null, 30, null],
    ["entering", "어제", 1, 3, 0, 1, null, 30, null],
    // 조각 수를 안 주는 구버전 서버
    ["entering", FUTURE, null, 3, 0, 1, null, 30, null],
    ["entering", FUTURE, 1, null, 0, 1, null, 30, null],
    // ★만료된 분할매수★ — 엔진이 조각을 전부 막는다(위 줄과 같은 문)
    ["entering", FUTURE, 1, 3, 0, 1, "2020-01-01T00:00:00+00:00", 30, null],
  ];
  for (const args of cases) {
    assert.equal(strategySplitNextAtText(...args.slice(0, 7)), "", JSON.stringify(args));
    assert.equal(strategySplitIntervalText(...args), "", JSON.stringify(args));
  }
});

test("위 줄이 선 모든 회에서 ⟪둘 중 하나만⟫ 비는 일이 없다 — 간격이 양수면 함께 선다", () => {
  for (const done of [0, 1, 2]) {
    const n = strategySplitNextAtText("entering", FUTURE, done, 3, 0, 1, null);
    const g = strategySplitIntervalText("entering", FUTURE, done, 3, 0, 1, null, 30, null);
    assert.ok(n.length > 0, "위 줄: " + done);
    assert.ok(g.length > 0, "이 줄: " + done);
  }
});

// ── ⑵ 모르면 한 글자도 안 적는다 ─────────────────────────────────────

test("★간격 0(쉼 없이 이어 낸다)·음수·숫자아님·칸없음은 ⟪빈 글자⟫ 다★", () => {
  const bad = [0, -1, -30, 0.4, Number.NaN, Number.POSITIVE_INFINITY, null, undefined, "", "곧", {}, []];
  for (const gap of bad) {
    assert.equal(callBuy(gap), "", String(gap));
  }
  // ★그래도 위 줄은 그대로 선다★ — 간격을 모른다고 다음 조각 시각을 숨기지 않는다.
  assert.ok(strategySplitNextAtText("entering", FUTURE, 1, 3, 0, 1, null).length > 0);
});

test("분할매수 회에 ⟪매도 간격⟫ 을 읽지 않는다(반대도 같다)", () => {
  // 매수가 도는데 매수 간격이 없으면 침묵한다 — 매도 간격으로 메우지 않는다.
  assert.equal(strategySplitIntervalText("entering", FUTURE, 1, 3, 0, 1, null, null, 999), "");
  assert.equal(strategySplitIntervalText("exiting", FUTURE, 0, 1, 1, 4, null, 999, null), "");
});

test("문자로 온 수·소수는 ⟪내림⟫ 으로 읽는다 — 엔진이 정수로 읽는 칸이다", () => {
  assert.equal(callBuy("30"), BUY_LINE);
  assert.ok(callBuy(30.9).includes("30초 간격"));
  assert.ok(callBuy(3600).includes("3600초 간격"));
});

// ── ⑶⑷ 어휘 — PC·폰과 한 글자도 같다 ────────────────────────────────

test("「분할매수 N회 · M초 간격」 이 PC·폰 마켓 상세와 ★한 글자도 같다★", () => {
  const pc = readRepo("alpha-desktop", "src", "components", "marketplace", "TemplateDetailModal.tsx");
  const mob = readRepo("alpha-mobile", "src", "lib", "marketplace.ts");
  // PC·폰이 쓰는 꼴: `${count}회 · ${interval ?? 0}초 간격`
  assert.ok(/회 · \$\{[^}]*split_buy_interval_sec[^}]*\}초 간격/.test(pc), "PC 설정 표");
  assert.ok(/회 · \$\{[^}]*split_buy_interval_sec[^}]*\}초 간격/.test(mob), "폰 설정 표");
  // 이 한 벌의 출력도 ⟪같은 꼴⟫ 이다.
  assert.ok(/^분할매수 3회 · 30초 간격\./.test(callBuy(30)));
  assert.ok(/^분할매도 4회 · 45초 간격\.$/.test(callSell(45)));
});

test("꼬리 한 문장이 PC 한 벌의 그 글자다 — 새 낱말 0글자", () => {
  const pc = readRepo("alpha-desktop", "src", "lib", "scheduledEntry.ts");
  assert.ok(pc.includes("마지막 조각이 들어가기 전까지는 익절·손절을 평가하지 않습니다"), "PC 원문");
  assert.ok(callBuy(30).includes("마지막 조각이 들어가기 전까지는 익절·손절을 평가하지 않습니다."));
  // ★그 꼬리는 ⟪매수 분할⟫ 의 사실이다★ — 분할매도에 붙으면 거짓이다(PC 와 같은 까닭).
  assert.ok(!callSell(45).includes("익절"));
});

test("금액·수익·수량을 한 글자도 말하지 않는다 — 이 줄은 ⟪초⟫ 와 ⟪조각 수⟫ 뿐이다", () => {
  for (const t of [callBuy(30), callSell(45)]) {
    for (const bad of ["원", "$", "%", "주", "계약", "수익", "손실"]) {
      assert.equal(t.includes(bad), false, bad + " in " + t);
    }
  }
});

// ── ⑸ 배선 — 화면이 글자·색을 짓지 않는다 ───────────────────────────

test("목록 한 벌이 그 줄을 실어 보낸다", () => {
  const view = scheduledStrategyListView({
    loggedIn: true,
    loading: false,
    failed: false,
    raw: [
      {
        id: 7,
        symbol: "BTC/USDT",
        status: "entering",
        split_next_at: FUTURE,
        split_buy_done: 1,
        split_buy_count: 3,
        split_sell_done: 0,
        split_sell_count: 1,
        split_buy_interval_sec: 30,
        split_sell_interval_sec: 30,
      },
    ],
  });
  assert.equal(view.rows.length, 1);
  assert.equal(view.rows[0].splitIntervalLabel, BUY_LINE);
  assert.ok(view.rows[0].splitNextAtLabel.length > 0, "위 줄도 함께 선다");
});

test("화면은 그 한 벌의 값을 ⟪그대로⟫ 그린다 — 글자를 제가 짓지 않는다", () => {
  const code = codeOnly(SCREEN);
  assert.ok(code.includes("s.splitIntervalLabel"), "화면이 그 칸을 읽는다");
  // ★화면에 「초 간격」 글자가 0건이다★ — 문장은 한 벌이 짓는다.
  assert.equal(/초 간격/.test(code), false);
  // ★꼬리 문장도 화면에 0건이다★
  assert.equal(code.includes("익절·손절을 평가하지 않습니다"), false);
});

test("★새 색 0개★ — 바로 위 줄과 같은 하늘색이다", () => {
  const code = codeOnly(SCREEN);
  const idx = code.indexOf("s.splitIntervalLabel");
  assert.ok(idx > 0);
  const near = code.slice(Math.max(0, idx - 240), idx + 240);
  assert.ok(near.includes("text-[#38bdf8]"), "위 줄과 같은 색");
  assert.ok(code.includes("s.splitNextAtLabel"), "위 줄도 그대로 서 있다");
});

test("★바로 위 줄이 한 글자도 안 바뀌었다★", () => {
  assert.ok(
    LIB.includes("return `남은 ${what} 조각(${next}/${c})은 ${at} 부터 이어집니다.`;"),
  );
});

// ── ⑹⑺⑻ 새 조회 0회 · 실자금 0줄 · 컴플라이언스 ──────────────────────

const FN = LIB.slice(
  LIB.indexOf("export function strategySplitIntervalText"),
  LIB.indexOf("// ── ⟪내 돈이 몇 차까지 이미 들어갔는가⟫"),
);

test("★새 조회 0회★ — 이 한 벌에 `fetch` 가 0건이고 서버 칸을 그대로 읽는다", () => {
  assert.ok(FN.length > 0);
  assert.equal(/fetch\s*\(/.test(FN), false);
  assert.equal(/Date\.now\s*\(/.test(FN), false, "시각 판정은 위 줄 한 벌에 맡긴다");
});

test("★서버가 그 두 칸을 실제로 내려준다★ — 새 라우트 0개", () => {
  const route = readRepo("alpha-backend", "app", "api", "routes", "scheduled_strategy.py");
  assert.ok(route.includes('"split_buy_interval_sec": getattr(s, "split_buy_interval_sec"'));
  assert.ok(route.includes('"split_sell_interval_sec": getattr(s, "split_sell_interval_sec"'));
});

test("★엔진이 그 칸으로 다음 조각 시각을 만든다★ — 표시용 값이 아니다", () => {
  const eng = readRepo("alpha-backend", "app", "engine", "scheduled_strategy_engine.py");
  assert.ok(eng.includes("seconds=max(0, strategy.split_buy_interval_sec or 0)"));
  assert.ok(eng.includes("strategy.split_sell_interval_sec or 0"));
});

test("실자금 주문 경로를 한 줄도 건드리지 않았다", () => {
  // ★이 회차가 ⟪새로 적은 글자⟫ 만 센다★ — 종전 줄의 머리말을 결함으로 세면 거짓이다.
  const at = SCREEN.indexOf("{s.splitIntervalLabel}");
  assert.ok(at > 0);
  const mine = FN + SCREEN.slice(at - 1800, at + 200);
  for (const bad of ["_LIVE_ORDER_ENABLED", "place_order", "sendOrder"]) {
    assert.ok(!mine.includes(bad), "이 회차가 " + bad + " 를 적었다");
  }
  // 이 한 벌은 ⟪읽기⟫ 만 한다 — 전략을 바꾸는 낱말이 0건이다.
  for (const bad of ["pause", "resume", "fetch("]) {
    assert.equal(FN.includes(bad), false, bad);
  }
});

test("이 자리 글자에 금지표현이 0건이다", () => {
  for (const t of [callBuy(30), callSell(45)]) {
    for (const bad of ["자동매매", "수익보장", "원금보장", "투자자문", "일임", "확실한 수익"]) {
      assert.equal(t.includes(bad), false, bad);
    }
  }
});
