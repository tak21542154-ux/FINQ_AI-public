/**
 * multiOrderbookRowsNote.contract.test.mjs — 멀티 호가창의 ⟪호가 표가 빈 자리⟫ 가
 * ★잰 적 없는 「장 마감」 을 단정하지 않는다★ 는 계약(§178).
 *
 * 실행: node --test "__tests__/multiOrderbookRowsNote.contract.test.mjs"
 *
 * ★★무엇이 결함이었나(2026-10-16 소스 실측 · 추측 0건)★★
 *  ⑴ `MultiOrderBook.tsx:244` 가 호가 표가 비면
 *     `{data.error ? "브릿지 연결 실패" : "장 마감 — 호가 없음"}` 이었다.
 *     ★「장 마감」 은 어디서도 잰 값이 아니다★ — 브릿지 미연결·캐시에 아직 없음·
 *     진짜 휴장이 ⟪전부⟫ 그 자리로 떨어지는데 화면은 ⟪휴장⟫ 이라고 단정했다.
 *  ⑵ ★그 판정마저 어긋나 있었다★ `data.error` 는 `!quoteData?.ok && !obData?.ok` 라
 *     ⟪시세·호가가 둘 다⟫ 실패한 회에만 참이다 ⇒ ★호가만 실패한 회★ (시세는 왔다)
 *     에는 `error` 가 거짓이라 그 단정이 그대로 섰다.
 *  ⑶ ★사유를 쥔 자리가 0곳이었다★ 패널은 `/quote` 의 `error` 는 `quoteReason` 으로
 *     쥐면서 `/orderbook` 의 `error` 는 ★어디에도 담지 않았다★ — 적을 사유가 없었다.
 *
 * ★무엇을 지키는가★
 *  ⑴ 빈 자리의 글자는 형제 한 벌(`orderbookRowsEmptyNote`)이 낸다 — 새 어휘 0자.
 *  ⑵ 사유는 ⟪호가⟫ 쪽(`obReason`)이다 — 시세 사유(`quoteReason`)와 ★따로★ 쥔다.
 *  ⑶ 그 사유 둘이 ★브릿지 소스의 `/orderbook` 갈래에 실제로 있는 글자★ 다.
 *  ⑷ 화면에 「장 마감」·「브릿지 연결 실패」 를 적는 자리가 0건이다.
 *  ⑸ 컴플라이언스 — 이 글자들에 금지표현이 0건이다.
 *  ⑹ 실자금 주문 경로 0줄.
 */
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

import {
  orderbookRowsEmptyNote,
  ORDERBOOK_ROWS_EMPTY_NOTE,
} from "../src/lib/orderbookCodeView.ts";

const HERE = dirname(fileURLToPath(import.meta.url));
const read = (...p) => readFileSync(join(HERE, "..", ...p), "utf8");
const SCREEN = read("src", "components", "MultiOrderBook.tsx");
const BRIDGE = read("..", "broker_bridge", "bridge_server.py");

// ── ⑴ 빈 자리의 글자 ──────────────────────────────────────────────────────

test("사유를 못 얻은 회에는 머리말만 적는다 — ⟪장 마감⟫ 이라 단정하지 않는다", () => {
  for (const reason of [null, undefined, "", "   "]) {
    const t = orderbookRowsEmptyNote(reason);
    assert.equal(t, ORDERBOOK_ROWS_EMPTY_NOTE, String(reason));
    assert.ok(!t.includes("장 마감"), t);
  }
});

test("브릿지가 밝힌 사유 둘을 그대로 옮긴다", () => {
  assert.equal(orderbookRowsEmptyNote("not connected"), "호가 없음 — 브릿지 미연결");
  assert.equal(orderbookRowsEmptyNote("no data"), "호가 없음 — 브릿지에 아직 시세가 없음");
});

test("모르는 사유는 지어내지 않고 받은 글자를 그대로 적는다", () => {
  const t = orderbookRowsEmptyNote("screen pool exhausted");
  assert.ok(t.startsWith(ORDERBOOK_ROWS_EMPTY_NOTE), t);
  assert.ok(t.includes("screen pool exhausted"), t);
});

// ── ⑵ 사유를 ⟪따로⟫ 쥔다 ──────────────────────────────────────────────────

test("패널이 ⟪호가⟫ 쪽 사유를 제 칸으로 쥔다 — 종전엔 0곳이었다", () => {
  assert.ok(SCREEN.includes("obReason: string | null;"), "state 칸");
  assert.ok(SCREEN.includes("obReason: null,"), "씨앗값");
  assert.ok(SCREEN.includes("const gotOb = obData?.ok === true;"), "ok 판정");
  assert.ok(/obData\?\.error === "string"/.test(SCREEN), "브릿지가 밝힌 사유를 담는 자리");
});

test("시세 사유와 호가 사유가 ★다른 칸★ 이다 — 한 칸으로 합치지 않았다", () => {
  assert.ok(SCREEN.includes("quoteReason: string | null;"), "시세 사유 칸");
  assert.ok(SCREEN.includes("obReason: string | null;"), "호가 사유 칸");
  // 빈 자리의 글자가 ⟪시세⟫ 사유를 쓰면 ⟪시세만 못 온 회⟫ 에 다른 거짓말이 된다.
  assert.ok(!SCREEN.includes("orderbookRowsEmptyNote(data.quoteReason)"), "시세 사유를 호가 자리에 썼다");
});

test("응답 자체가 안 온 회(`catch`·`null`)에도 호가 사유를 쥔다", () => {
  assert.ok(SCREEN.includes("obReason: NO_REACH_REASON"), "catch 갈래");
  assert.ok(/obData === null\s*\r?\n\s*\? NO_REACH_REASON/.test(SCREEN), "응답 0건 갈래");
});

// ── ⑶ 브릿지 소스 대조 — 저쪽이 바뀌면 이 시험이 빨강이 된다 ──────────────

test("`/orderbook` 이 주는 사유 둘이 브릿지 소스에 실제로 있다", () => {
  assert.ok(
    BRIDGE.includes('elif p == "/orderbook":'),
    "`/orderbook` 갈래가 사라졌다",
  );
  // 미연결 갈래 · 캐시에 없음 갈래
  assert.ok(BRIDGE.includes('{"ok": False, "error": "not connected"}'), "미연결 사유");
  assert.ok(BRIDGE.includes('{"ok": False, "error": "no data"}'), "no data 사유");
});

// ── ⑷ 배선 — 화면이 글자를 제가 짓지 않는다 ───────────────────────────────

test("빈 자리의 글자를 형제 한 벌이 낸다", () => {
  assert.ok(SCREEN.includes('from "@/lib/orderbookCodeView"'), "한 벌을 부른다");
  assert.ok(SCREEN.includes("orderbookRowsEmptyNote(data.obReason)"), "배선");
});

test("종전의 두 단정이 화면에서 0건이다", () => {
  // 주석에는 ⟪종전엔 이랬다⟫ 로 남아 있어도 되지만, ⟪그리는 자리⟫ 에는 0건이어야 한다.
  assert.ok(!SCREEN.includes('"장 마감 — 호가 없음"'), "「장 마감」 단정이 남았다");
  assert.ok(!SCREEN.includes('"브릿지 연결 실패"'), "제가 지은 사유가 남았다");
  assert.ok(!/data\.error \? "/.test(SCREEN), "`error` 로 사유를 가르는 자리가 남았다");
});

test("호가 표를 담는 판정이 `ok` 를 본다 — 실패도 HTTP 200 인 브릿지다", () => {
  assert.ok(SCREEN.includes("asks: gotOb ? mapEntries(obData.asks) : prev.asks"), "asks");
  assert.ok(SCREEN.includes("bids: gotOb ? mapEntries(obData.bids) : prev.bids"), "bids");
});

// ── ⑸ 컴플라이언스 ────────────────────────────────────────────────────────

test("이 자리의 글자에 금지표현이 0건이다", () => {
  const words = ["자동매매", "자동 매매", "보장", "수익", "추천", "자문", "일임", "안전", "원금", "공증"];
  const texts = [
    ORDERBOOK_ROWS_EMPTY_NOTE,
    orderbookRowsEmptyNote(null),
    orderbookRowsEmptyNote("not connected"),
    orderbookRowsEmptyNote("no data"),
  ];
  for (const t of texts) for (const w of words) assert.ok(!t.includes(w), `${t} ⊃ ${w}`);
});

// ── ⑹ 실자금 주문 경로 ────────────────────────────────────────────────────

test("이 조각은 주문을 보내는 자리를 0줄 건드리지 않았다", () => {
  assert.ok(!SCREEN.includes("_LIVE_ORDER_ENABLED"), "실자금 깃발");
  assert.ok(!/\/order\b/.test(SCREEN), "주문 라우트");
  // 이 패널은 ⟪읽어서 적는⟫ 일만 한다 — 누르는 자리가 애초에 0개다.
  assert.ok(!SCREEN.includes("onPriceClick"), "가격을 꽂는 자리");
});
