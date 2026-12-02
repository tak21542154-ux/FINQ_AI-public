/**
 * quickExecutionView.contract.test.mjs — 왼쪽 「빠른실행」 패널이 ⟪하지 않는 일을
 * 할 수 있는 것처럼⟫ 서지 않고, ⟪잰 적 없는 수⟫ 를 적지 않는다는 계약(§178).
 *
 * 실행: node --test "__tests__/quickExecutionView.contract.test.mjs"
 *
 * ★종전 결함★ `QuickExecution.tsx` 는 ⟪로그인하면 늘 보이는⟫ 자리인데
 *   ⑴ [동시매입 실행]·[잔고매도 실행]·[멀티설정 변경] 세 단추의 `onClick` 이 ★0개★
 *     였다 — ★매수색·매도색 그대로★ 멀쩡히 눌렸고 누른 결과가 ⟪아무것도⟫ 였다.
 *   ⑵ 「관심 5종목」·「보유 5종목」 이 ★손박음★ 이었다.
 *   ⑶ 계좌 칸이 `i < 2 ? "활성" : "대기"` 라 ★앞의 두 칸이 늘 초록 「활성」★ 이었다.
 *   ⑷ 투자금액 칸이 `defaultValue="1,000,000"` 였다 — ⟪고객이 적은 값⟫ 처럼 보였다.
 *
 * ★무엇을 지키는가★
 *  ⑴ 세 단추가 ⟪부르는 자리가 0건⟫ 인 회에 ★못 눌린다★ · 글자는 종전과 같다.
 *  ⑵ 화면에 손박음 수·손박음 상태가 ★0건★ 이다(`5종목`·`활성`·`대기`·`1,000,000`).
 *  ⑶ 화면이 글자·색·사유를 제가 짓지 않는다 — 그 한 벌을 import 해서 쓴다.
 *  ⑷ ⟪잰 0⟫ 은 삼키지 않는다 — 실제로 받은 0종목은 `0` 으로 적는다.
 *  ⑸ ⟪주문을 여는 변경이 0줄⟫ 이다 — 이 조각에 `fetch`·주문 라우트가 0건이다.
 *  ⑹ 컴플라이언스 — 이 자리 글자에 금지표현이 0건이다.
 */
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

import {
  QUICK_BUY_LABEL,
  QUICK_DEAD_CLASS,
  QUICK_HELD_COUNT,
  QUICK_MULTI_LABEL,
  QUICK_MULTI_WIRED,
  QUICK_ORDER_UNAVAILABLE_NOTE,
  QUICK_ORDER_WIRED,
  QUICK_MULTI_UNAVAILABLE_NOTE,
  QUICK_SELL_LABEL,
  QUICK_SLOT_ACTIVE,
  QUICK_SLOT_UNKNOWN_TEXT,
  QUICK_COUNT_UNKNOWN_TEXT,
  QUICK_COUNT_UNMEASURED_NOTE,
  QUICK_SLOT_UNMEASURED_NOTE,
  QUICK_WATCH_COUNT,
  quickBuyAction,
  quickCountView,
  quickMultiAction,
  quickSellAction,
  quickSlotView,
} from "../src/lib/quickExecutionView.ts";

const HERE = dirname(fileURLToPath(import.meta.url));
const read = (...p) => readFileSync(join(HERE, "..", ...p), "utf8");
const SCREEN = read("src", "components", "QuickExecution.tsx");
const LIB = read("src", "lib", "quickExecutionView.ts");
const APP = read("src", "App.tsx");

const NL = String.fromCharCode(10);

/** 주석을 걷어낸다 — ⟪종전 결함을 적어 둔 글⟫ 과 ⟪그리는 코드⟫ 를 섞어 세지 않는다. */
function code(src) {
  return src
    .split(NL)
    .filter((l) => {
      const t = l.trim();
      return !(
        t.startsWith("//") ||
        t.startsWith("*") ||
        t.startsWith("/*") ||
        t.startsWith("{/*") ||
        t.startsWith("*/")
      );
    })
    .join(NL);
}

const SCREEN_CODE = code(SCREEN);

// ── ⑴ 세 단추가 못 눌린다 · 글자는 종전과 같다 ─────────────────────────────

test("단추 셋의 글자가 ★종전과 한 글자도 같다★", () => {
  assert.equal(QUICK_BUY_LABEL, "동시매입 실행");
  assert.equal(QUICK_SELL_LABEL, "잔고매도 실행");
  assert.equal(QUICK_MULTI_LABEL, "멀티설정 변경");
});

test("부르는 자리가 0건인 회 — 세 단추가 못 눌리고 사유를 쥔다", () => {
  for (const a of [quickBuyAction(false), quickSellAction(false), quickMultiAction(false)]) {
    assert.equal(a.enabled, false);
    assert.ok(a.note.length > 0, "못 누르는 회에는 사유가 있어야 한다");
    assert.equal(a.className, QUICK_DEAD_CLASS);
  }
});

test("주문 두 단추는 ⟪같은 사유⟫ · 멀티는 ⟪제 사유⟫ 다", () => {
  assert.equal(quickBuyAction(false).note, QUICK_ORDER_UNAVAILABLE_NOTE);
  assert.equal(quickSellAction(false).note, QUICK_ORDER_UNAVAILABLE_NOTE);
  assert.equal(quickMultiAction(false).note, QUICK_MULTI_UNAVAILABLE_NOTE);
  assert.notEqual(QUICK_ORDER_UNAVAILABLE_NOTE, QUICK_MULTI_UNAVAILABLE_NOTE);
});

test("사유는 ⟪어디서 하면 되는지⟫ 까지 적는다 — 단추만 끄고 끝내지 않는다", () => {
  for (const n of [QUICK_ORDER_UNAVAILABLE_NOTE, QUICK_MULTI_UNAVAILABLE_NOTE]) {
    assert.match(n, /알파시스템 앱/);
  }
});

test("자리가 생기는 날 ⟪종전 모양 그대로⟫ 돌아온다", () => {
  const buy = quickBuyAction(true);
  const sell = quickSellAction(true);
  assert.equal(buy.enabled, true);
  assert.equal(buy.note, "", "누를 수 있는 회의 사유는 빈 글자다");
  assert.match(buy.className, /btn-buy/);
  assert.match(sell.className, /btn-sell/);
  assert.equal(quickMultiAction(true).enabled, true);
});

test("지금 이 패널은 ⟪주문·설정 자리가 0건⟫ 이다", () => {
  assert.equal(QUICK_ORDER_WIRED, false);
  assert.equal(QUICK_MULTI_WIRED, false);
});

// ── ⑵ 화면에 손박음 수·상태가 0건이다 ──────────────────────────────────────

test("화면에 손박음 「5종목」·「활성」·「대기」·「1,000,000」 이 0건이다", () => {
  assert.equal(SCREEN_CODE.includes("5종목"), false, "손박음 종목 수가 남았다");
  assert.equal(SCREEN_CODE.includes('"활성"'), false, "손박음 「활성」 이 남았다");
  assert.equal(SCREEN_CODE.includes('"대기"'), false, "손박음 「대기」 가 남았다");
  assert.equal(SCREEN_CODE.includes("defaultValue"), false, "손박음 값이 남았다");
  assert.equal(SCREEN_CODE.includes("i < 2"), false, "앞의 두 칸을 ⟪활성⟫ 으로 떨구는 줄이 남았다");
});

test("「1,000,000」 은 ⟪값⟫ 이 아니라 ⟪예시 표시⟫ 로만 남는다", () => {
  assert.match(SCREEN_CODE, /placeholder="1,000,000"/);
  assert.equal(SCREEN_CODE.includes('defaultValue="1,000,000"'), false);
});

// ── ⑶ 화면이 글자·색·사유를 제가 짓지 않는다 ───────────────────────────────

test("화면이 그 한 벌을 import 해서 쓴다", () => {
  assert.match(SCREEN, /from "@\/lib\/quickExecutionView"/);
  for (const name of [
    "quickBuyAction",
    "quickSellAction",
    "quickMultiAction",
    "quickCountView",
    "quickSlotView",
  ]) {
    assert.ok(SCREEN_CODE.includes(name + "("), name + " 를 화면이 불러야 한다");
  }
});

test("단추 셋이 `disabled`·`title`·`aria-label` 을 ★한 벌에서★ 받는다", () => {
  for (const v of ["buy", "sell", "multi"]) {
    assert.ok(SCREEN_CODE.includes("disabled={!" + v + ".enabled}"), v + " 가 못 누르는 회를 받아야 한다");
    assert.ok(SCREEN_CODE.includes("title={" + v + ".note || undefined}"), v + " 가 사유를 쥐어야 한다");
    assert.ok(SCREEN_CODE.includes("{" + v + ".label}"), v + " 글자는 한 벌이 낸다");
  }
});

test("못 누르는 회에 ⟪입력 칸도 함께 잠긴다⟫ — 채우고 기다리는 일이 없다", () => {
  // 투자금액 1 + 배분방식 1 = 매수 쪽 둘 · 매도유형 1 + 비율 1 = 매도 쪽 둘
  const buyLocks = SCREEN_CODE.split("disabled={!buy.enabled}").length - 1;
  const sellLocks = SCREEN_CODE.split("disabled={!sell.enabled}").length - 1;
  assert.equal(buyLocks, 3, "투자금액·배분방식·[동시매입 실행] 셋이 함께 잠겨야 한다");
  assert.equal(sellLocks, 3, "매도유형·비율·[잔고매도 실행] 셋이 함께 잠겨야 한다");
});

test("⟪0픽셀⟫ 이 되는 칸이 없다 — 단추·수 칸은 ★그대로 선다★", () => {
  // 고객이 고를 수 있던 것을 없애지 않았다: 세 단추·두 수 칸·계좌 칸이 그대로다.
  assert.match(SCREEN_CODE, /관심 \{watchCount\.text\}종목/);
  assert.match(SCREEN_CODE, /보유 \{heldCount\.text\}종목/);
  assert.match(SCREEN_CODE, /\{slot\.text\}/);
});

// ── ⑷ 모르는 수 · ⟪잰 0⟫ ──────────────────────────────────────────────────

test("모르는 수는 `—` 와 사유다", () => {
  for (const bad of [null, undefined, NaN, -1, "5", {}]) {
    const v = quickCountView(bad);
    assert.equal(v.known, false);
    assert.equal(v.text, QUICK_COUNT_UNKNOWN_TEXT);
    assert.equal(v.title, QUICK_COUNT_UNMEASURED_NOTE);
  }
});

test("★⟪잰 0⟫ 은 삼키지 않는다★ — 받은 0종목은 `0` 으로 적는다", () => {
  const z = quickCountView(0);
  assert.equal(z.known, true);
  assert.equal(z.text, "0");
  assert.equal(z.title, "");
  assert.equal(quickCountView(5).text, "5");
});

test("지금 이 패널은 ⟪수를 받는 길이 0개⟫ 다", () => {
  assert.equal(QUICK_WATCH_COUNT, null);
  assert.equal(QUICK_HELD_COUNT, null);
  assert.equal(QUICK_SLOT_ACTIVE, null);
});

test("계좌 칸 — 모르면 `-` 와 사유 · ⟪활성 초록⟫ 이 0건이다", () => {
  const u = quickSlotView(null);
  assert.equal(u.known, false);
  assert.equal(u.text, QUICK_SLOT_UNKNOWN_TEXT);
  assert.equal(u.title, QUICK_SLOT_UNMEASURED_NOTE);
  assert.equal(u.className.includes("#00cc88"), false, "모르는 회에 활성 초록을 쓰면 안 된다");
  assert.equal(quickSlotView(undefined).known, false);
});

test("계좌 칸 — 잰 값은 ★종전 글자·색 그대로★ 다", () => {
  const on = quickSlotView(true);
  assert.equal(on.text, "활성");
  assert.match(on.className, /#00cc88/);
  assert.equal(on.title, "");
  const off = quickSlotView(false);
  assert.equal(off.text, "대기");
  assert.match(off.className, /#9999bb/);
});

// ── ⑸ 주문을 여는 변경이 0줄이다 ──────────────────────────────────────────

test("★이 조각은 주문을 ⟪열지 않았다⟫★ — 화면·한 벌에 `fetch` 가 0건이다", () => {
  assert.equal(SCREEN_CODE.includes("fetch("), false, "화면에 조회가 생기면 안 된다");
  assert.equal(code(LIB).includes("fetch("), false, "한 벌에 조회가 생기면 안 된다");
  assert.equal(SCREEN_CODE.includes("/api/"), false);
  assert.equal(SCREEN_CODE.includes("BRIDGE_URL"), false);
});

test("★살아 있는 화면이다★ — 부모가 이 패널을 세운다(죽은 화면을 고친 것이 아니다)", () => {
  assert.match(APP, /<QuickExecution \/>/);
});

// ── ⑹ 컴플라이언스 ────────────────────────────────────────────────────────

test("이 자리 글자에 금지표현이 0건이다", () => {
  const 금지 = ["자동매매", "수익", "보장", "추천", "자문", "일임", "안전", "원금", "공증"];
  const 글자 = [
    QUICK_BUY_LABEL,
    QUICK_SELL_LABEL,
    QUICK_MULTI_LABEL,
    QUICK_ORDER_UNAVAILABLE_NOTE,
    QUICK_MULTI_UNAVAILABLE_NOTE,
    QUICK_COUNT_UNMEASURED_NOTE,
    QUICK_SLOT_UNMEASURED_NOTE,
  ].join(" ");
  for (const w of 금지) {
    assert.equal(글자.includes(w), false, "금지표현이 들어갔다: " + w);
  }
});
