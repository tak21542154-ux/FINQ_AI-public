/**
 * orderbookRowsReason.contract.test.mjs — 매매화면 ⟪호가창⟫ 의 빈 자리가
 * ★제 라우트(`/orderbook`)가 밝힌 사유★ 를 적는다는 계약(§178).
 *
 * 실행: node --test "__tests__/orderbookRowsReason.contract.test.mjs"
 *
 * ★★무엇이 결함이었나(2026-10-16 소스 실측 · 추측 0건)★★
 *  앞 회차(`fb3c26c82`)가 남긴 ⟪세는 자⟫ — 「한 라우트의 `error` 는 쥐는데 형제
 *  라우트의 `error` 는 0곳인 자리」 — 로 세어 찾았다. 그 자리가 여기였다 ::
 *  ⑴ `hooks/useLiveData.ts` 의 `useSharedLiveData` 는 `/quote` 와 `/orderbook` 을
 *     ★따로★ 두드리면서 `/quote` 의 `error` 만 `quoteReason` 으로 쥐었다 —
 *     ★`/orderbook` 의 `error` 를 담는 자리가 0곳★ 이었다.
 *  ⑵ 그래서 `components/OrderBook.tsx` 는 호가 표가 빈 자리에
 *     `orderbookRowsEmptyNote(quoteReason)` 으로 ⟪시세⟫ 사유를 적었다 ⇒
 *     ⒜ 시세는 왔고 호가만 못 온 회에는 `quoteReason` 이 `null` 이라 ★사유를 한
 *       글자도 못 적었고★(「호가 없음」 만 섰다),
 *     ⒝ 둘이 ⟪다른 사유⟫ 로 실패한 회에는 호가 자리에 ★시세의 사유★ 가 섰다.
 *  ⑶ 응답 자체가 안 온 회(브릿지 미기동·끊김)는 `catch {}` 가 삼켜 ★아무 사유도
 *     쥐지 않았다★ — 브릿지가 아예 안 떠 있는, 고객이 가장 자주 겪는 회다.
 *
 * ★무엇을 지키는가★
 *  ⑴ 훅이 호가 사유를 ⟪제 칸⟫(`obReason`)으로 쥔다 — 시세 사유와 다른 칸이다.
 *  ⑵ 화면이 그 칸을 쓴다(종전 `quoteReason` 이 0건).
 *  ⑶ 응답이 안 온 회의 사유를 ⟪지어내지 않고⟫ 한 벌의 글자로 적는다.
 *  ⑷ 그 사유 글자가 ★한 벌에 하나★ 다 — 두 호가창이 한 글자도 다르지 않다.
 *  ⑸ 사유 둘이 브릿지 소스의 `/orderbook` 갈래에 실제로 있다.
 *  ⑹ 컴플라이언스 — 금지표현 0건.
 *  ⑺ 실자금 주문 경로 0줄.
 */
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

import {
  orderbookRowsEmptyNote,
  ORDERBOOK_ROWS_EMPTY_NOTE,
  NO_REACH_REASON,
} from "../src/lib/orderbookCodeView.ts";

const HERE = dirname(fileURLToPath(import.meta.url));
const read = (...p) => readFileSync(join(HERE, "..", ...p), "utf8");
const HOOK = read("src", "hooks", "useLiveData.ts");
const SCREEN = read("src", "components", "OrderBook.tsx");
const MULTI = read("src", "components", "MultiOrderBook.tsx");
const LIB = read("src", "lib", "multiOrderbookQuote.ts");
const BRIDGE = read("..", "broker_bridge", "bridge_server.py");

// ── ⑴ 훅이 호가 사유를 ⟪제 칸⟫ 으로 쥔다 ─────────────────────────────────

test("훅의 상태에 호가 사유 칸이 있다 — 종전엔 0곳이었다", () => {
  assert.ok(HOOK.includes("obReason: string | null;"), "state 타입 칸");
  // 씨앗값이 세 벌(useLiveData · SharedLiveDataManager · useSharedLiveData) 다 있다.
  assert.equal((HOOK.match(/obReason: null,/g) || []).length >= 3, true, "씨앗값 3곳");
});

test("시세 사유와 호가 사유가 ★다른 칸★ 이다 — 한 칸으로 합치지 않았다", () => {
  assert.ok(HOOK.includes("quoteReason: string | null;"), "시세 사유 칸");
  assert.ok(HOOK.includes("obReason: string | null;"), "호가 사유 칸");
});

test("`/orderbook` 이 밝힌 사유를 담는 자리가 있다", () => {
  assert.ok(/typeof ob\?\.error === "string"/.test(HOOK), "브릿지 사유를 담는다");
  assert.ok(HOOK.includes("if (ob?.ok)"), "실패도 HTTP 200 인 브릿지 — `ok` 를 본다");
});

test("호가가 ⟪온⟫ 회에는 쥔 사유를 지운다 — 철 지난 사유를 적지 않는다", () => {
  // REST 갈래 · WS 갈래 둘 다 비운다.
  assert.ok(/dataCode: code,\s*\r?\n\s*obReason: null,/.test(HOOK), "REST 성공 갈래");
  assert.ok(/orderbook: ob as OrderbookData, dataCode: code, obReason: null/.test(HOOK), "WS 갈래");
});

test("종목을 바꾸면 호가 사유도 함께 버린다 — 앞 종목의 사유가 남지 않는다", () => {
  assert.ok(
    HOOK.includes("quote: null, orderbook: null, dataCode: null, quoteReason: null, obReason: null"),
    "종목 전환 비우기",
  );
});

// ── ⑶ 응답 자체가 안 온 회 ───────────────────────────────────────────────

test("응답이 안 온 회(`catch`·HTTP 실패)에도 사유를 쥔다 — 종전엔 0곳이었다", () => {
  assert.ok(HOOK.includes("obReason: NO_REACH_REASON"), "catch 갈래");
  assert.ok(HOOK.includes("quoteReason: NO_REACH_REASON"), "시세 쪽 catch 갈래");
  assert.ok(HOOK.includes("const ob = or2.ok ? await or2.json() : null;"), "HTTP 실패 갈래");
  assert.ok(/ob === null\s*\r?\n\s*\? NO_REACH_REASON/.test(HOOK), "응답 0건 갈래");
});

// ── ⑵ 화면이 그 칸을 쓴다 ────────────────────────────────────────────────

test("화면이 ⟪호가⟫ 사유로 빈 자리를 적는다 — ⟪시세⟫ 사유가 0건이다", () => {
  assert.ok(SCREEN.includes("orderbookRowsEmptyNote(obReason)"), "배선");
  assert.ok(!SCREEN.includes("orderbookRowsEmptyNote(quoteReason)"), "시세 사유가 남았다");
  assert.ok(/const \{[^}]*obReason[^}]*\} = useSharedLiveData\(code\)/.test(SCREEN), "훅에서 받는다");
});

test("머리줄은 여전히 ⟪시세⟫ 사유를 쓴다 — 두 사유를 바꿔 끼우지 않았다", () => {
  assert.ok(SCREEN.includes("orderbookQuoteView(stock, quoteReason)"), "머리줄");
});

test("종전의 단정이 화면에서 0건이다", () => {
  assert.ok(!SCREEN.includes('"장 마감 — 호가 없음"'), "「장 마감」 단정");
  assert.ok(!SCREEN.includes("'장 마감 — 호가 없음'"), "「장 마감」 단정(작은따옴표)");
});

// ── ⑷ 사유 글자가 ★한 벌에 하나★ ────────────────────────────────────────

test("⟪닿지 못했음⟫ 글자를 한 벌에서 낸다 — 화면마다 따로 짓지 않는다", () => {
  assert.equal(NO_REACH_REASON, "브릿지에 닿지 못했음");
  assert.ok(LIB.includes('export const NO_REACH_REASON = "브릿지에 닿지 못했음";'), "한 벌의 정의");
  // 두 호가창과 훅이 ★같은 상수★ 를 부른다 — 제 글자를 짓는 자리가 0곳이다.
  for (const [name, src] of [["MultiOrderBook", MULTI], ["useLiveData", HOOK]]) {
    assert.ok(src.includes("NO_REACH_REASON"), `${name} 가 상수를 쓴다`);
    assert.ok(!/const NO_REACH_REASON\s*=/.test(src), `${name} 가 제 글자를 또 지었다`);
  }
});

test("그 사유도 머리말 뒤에 그대로 붙는다", () => {
  assert.equal(
    orderbookRowsEmptyNote(NO_REACH_REASON),
    `${ORDERBOOK_ROWS_EMPTY_NOTE} — ${NO_REACH_REASON}`,
  );
});

// ── ⑸ 브릿지 소스 대조 — 저쪽이 바뀌면 이 시험이 빨강이 된다 ─────────────

test("`/orderbook` 이 주는 사유 둘이 브릿지 소스에 실제로 있다", () => {
  assert.ok(BRIDGE.includes('elif p == "/orderbook":'), "`/orderbook` 갈래가 사라졌다");
  assert.ok(BRIDGE.includes('{"ok": False, "error": "not connected"}'), "미연결 사유");
  assert.ok(BRIDGE.includes('{"ok": False, "error": "no data"}'), "no data 사유");
});

test("그 둘이 한국어로 옮겨진다 — 모르는 사유는 지어내지 않는다", () => {
  assert.equal(orderbookRowsEmptyNote("not connected"), "호가 없음 — 브릿지 미연결");
  assert.equal(orderbookRowsEmptyNote("no data"), "호가 없음 — 브릿지에 아직 시세가 없음");
  assert.ok(orderbookRowsEmptyNote("screen pool exhausted").includes("screen pool exhausted"));
  for (const r of [null, undefined, "", "   "]) {
    assert.equal(orderbookRowsEmptyNote(r), ORDERBOOK_ROWS_EMPTY_NOTE, String(r));
  }
});

// ── ⑹ 컴플라이언스 ───────────────────────────────────────────────────────

test("이 자리의 글자에 금지표현이 0건이다", () => {
  const words = ["자동매매", "자동 매매", "보장", "수익", "추천", "자문", "일임", "안전", "원금", "공증"];
  const texts = [
    NO_REACH_REASON,
    orderbookRowsEmptyNote(NO_REACH_REASON),
    orderbookRowsEmptyNote("not connected"),
    orderbookRowsEmptyNote("no data"),
  ];
  for (const t of texts) for (const w of words) assert.ok(!t.includes(w), `${t} ⊃ ${w}`);
});

// ── ⑺ 실자금 주문 경로 ───────────────────────────────────────────────────

test("이 조각은 주문을 보내는 자리를 0줄 건드리지 않았다", () => {
  for (const [name, src] of [["useLiveData", HOOK], ["OrderBook", SCREEN]]) {
    assert.ok(!src.includes("_LIVE_ORDER_ENABLED"), `${name} 실자금 깃발`);
    assert.ok(!/\/order\/(buy|sell|modify|cancel)/.test(src), `${name} 주문 라우트`);
  }
});
