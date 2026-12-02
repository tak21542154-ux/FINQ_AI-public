/**
 * cryptoSpotSource.contract.test.mjs — 코인 매매화면이 ★자기가 보여 주는 값이
 * 누구 것인지★ 적는다는 계약(§178).
 *
 * 실행: node --test "__tests__/cryptoSpotSource.contract.test.mjs"
 *
 * ★무엇을 지키는가★
 *  ⑴ 어댑터가 없는 거래소 탭(지금은 「탭비트⭐」)은 ⟪업비트 기준⟫ 이라고 적는다.
 *  ⑵ 제 거래소에서 받아 오는 탭(업비트·빗썸·코인원)은 ★한 글자도 안 적는다★ —
 *     0픽셀이다(없는 경고를 띄우지 않는다).
 *  ⑶ 그 판정의 근거가 ★백엔드 세 라우트와 같다★ — 어댑터가 붙는 날 빨강이 된다.
 *  ⑷ 배선 — 화면이 그 한 벌을 부르고, 글자를 제가 짓지 않는다.
 *  ⑸ 컴플라이언스 — 이 한 줄에 수익보장·투자자문·'자동매매' 어휘가 0건이다.
 */
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

import {
  spotSourceIsOwn,
  spotSourceNote,
  ADAPTER_SPOT_EXCHANGES,
  SPOT_FALLBACK_EXCHANGE,
  SPOT_FALLBACK_LABEL,
} from "../src/lib/cryptoOrderbook.ts";

const HERE = dirname(fileURLToPath(import.meta.url));
const read = (...p) => readFileSync(join(HERE, "..", ...p), "utf8");
const SCREEN = read("src", "components", "CryptoTrading.tsx");
const PY = read("..", "alpha-backend", "app", "api", "routes", "crypto.py");

// ── ⑴⑵ 누구에게 말하고 누구에게 침묵하는가 ──────────────────────────────────

test("제 거래소에서 받아 오는 탭에는 한 글자도 안 적는다 — 0픽셀이다", () => {
  for (const ex of ["upbit", "bithumb", "coinone"]) {
    assert.equal(spotSourceIsOwn(ex), true, ex);
    assert.equal(spotSourceNote(ex, "아무이름"), "", ex);
  }
});

test("어댑터가 없는 탭(탭비트)에는 ⟪업비트 기준⟫ 이라고 적는다", () => {
  assert.equal(spotSourceIsOwn("tapbit"), false);
  const note = spotSourceNote("tapbit", "탭비트⭐");
  assert.ok(note.includes("탭비트⭐"), note);
  assert.ok(note.includes(SPOT_FALLBACK_LABEL), note);
  // ★무엇이 업비트 것인지 세 가지를 다 적는다★ 가격만 적으면 호가·캔들은
  //   여전히 제 거래소 것으로 읽힌다(호가 줄을 누르면 지정가 칸에 꽂힌다).
  assert.ok(note.includes("가격"), note);
  assert.ok(note.includes("호가"), note);
  assert.ok(note.includes("캔들"), note);
});

test("대소문자·공백에 흔들리지 않는다", () => {
  assert.equal(spotSourceIsOwn(" BITHUMB "), true);
  assert.equal(spotSourceIsOwn("Coinone"), true);
  assert.equal(spotSourceIsOwn(" UPBIT "), true);
  assert.notEqual(spotSourceNote(" TAPBIT ", "탭비트⭐"), "");
});

test("빈 거래소 코드는 백엔드와 같이 ⟪업비트⟫ 로 본다 — 침묵한다", () => {
  // 백엔드 `_norm_exchange` 가 `(exchange or "upbit")` 다.
  assert.match(PY, /_norm_exchange[\s\S]{0,160}?\(exchange or "upbit"\)\.lower\(\)\.strip\(\)/);
  assert.equal(spotSourceIsOwn(""), true);
  assert.equal(spotSourceNote("", "탭비트⭐"), "");
});

test("이름표가 없으면 ⟪코드⟫ 를 적는다 — 이름을 지어내지 않는다", () => {
  assert.ok(spotSourceNote("tapbit", "").includes("tapbit"));
  assert.ok(spotSourceNote("tapbit", null).includes("tapbit"));
  assert.ok(spotSourceNote("tapbit", "   ").includes("tapbit"));
});

test("코드도 이름도 없으면 아무 말도 안 한다(§178)", () => {
  assert.equal(spotSourceNote("   ", "  "), "");
});

// ── ⑶ 판정 근거가 백엔드와 같은가 ────────────────────────────────────────────

test("`_ADAPTER_PUBLIC_EXCHANGES` 와 같은 목록을 쓴다 — 갈라지면 빨강이다", () => {
  const m = PY.match(/_ADAPTER_PUBLIC_EXCHANGES\s*=\s*\{([^}]*)\}/);
  assert.ok(m, "백엔드에서 `_ADAPTER_PUBLIC_EXCHANGES` 를 찾지 못했다");
  const backend = m[1].split(",").map(s => s.trim().replace(/^["']|["']$/g, "")).filter(Boolean).sort();
  assert.deepEqual([...ADAPTER_SPOT_EXCHANGES].sort(), backend);
});

test("`/tickers`·`/orderbook` 은 그 집합이 아니면 업비트 갈래로 떨어진다", () => {
  // 두 라우트 모두 `if ex in _ADAPTER_PUBLIC_EXCHANGES:` 로만 갈라 본다.
  const hits = PY.match(/if ex in _ADAPTER_PUBLIC_EXCHANGES:/g) ?? [];
  assert.ok(hits.length >= 3, `갈림 ${hits.length}건 — 3건 이상이어야 한다`);
  // `3455595`(2026-11-02) 이후 둘 다 `quote_cache.get_or_fetch(…, lambda: …)` 로 감싸인다 —
  // 429 예방 캐시일 뿐 갈래(어댑터 집합 / 그 밖은 업비트)는 같다. 래퍼는 있어도 없어도 된다.
  const CACHED = String.raw`(?:quote_cache\.get_or_fetch\([\s\S]{0,240}?lambda:\s*)?`;
  assert.match(PY, new RegExp(String.raw`if ex in _ADAPTER_PUBLIC_EXCHANGES:\s*\r?\n\s*return await ${CACHED}_fetch_adapter_tickers\(ex, symbols\)`));
  assert.match(PY, new RegExp(String.raw`raw = await ${CACHED}_fetch_upbit_tickers\(symbols\)`));
});

test("`/candles` 는 coinone·bithumb 둘만 갈라 보고 ⟪기본⟫ 이 업비트다", () => {
  const i = PY.indexOf('@router.get("/candles/{market}"');
  assert.ok(i > 0, "캔들 라우트를 찾지 못했다");
  const body = PY.slice(i, i + 4000);
  assert.match(body, /if ex == "coinone":/);
  assert.match(body, /if ex == "bithumb":/);
  assert.match(body, /# 업비트 \(기본\)/);
  // ★`tapbit` 을 아는 갈래가 0건이다★ — 그래서 업비트로 떨어진다.
  assert.equal((PY.match(/tapbit/g) ?? []).length, 0);
});

test("폴백 거래소 코드가 백엔드 기본값과 같다", () => {
  assert.equal(SPOT_FALLBACK_EXCHANGE, "upbit");
  assert.match(PY, /exchange: str = Query\("upbit"/);
});

// ── ⑷ 배선 ───────────────────────────────────────────────────────────────────

test("화면이 그 한 벌을 부른다 — 글자를 제가 짓지 않는다", () => {
  assert.match(SCREEN, /spotSourceNote,/);
  assert.match(SCREEN, /const spotNote = spotSourceNote\(exchangeKey\(exchange\), exchange\);/);
  // 화면에 손박음 문장이 0건이다(한 벌이 낸 글자만 그린다).
  assert.equal(SCREEN.includes("업비트 기준입니다"), false);
});

test("기본 탭이 아직 「탭비트⭐」 다 — 그래서 첫 화면에 이 줄이 선다", () => {
  assert.match(SCREEN, /useState<Exchange>\("탭비트⭐"\)/);
  assert.match(SCREEN, /ex === "업비트" \? "upbit"[\s\S]{0,120}?"tapbit"/);
});

test("적을 것이 없는 회에는 그리지 않는다 — 0픽셀 조건부다", () => {
  assert.match(SCREEN, /\{spotNote && \(/);
});

test("탭은 그대로 넷이다 — 고객이 고를 수 있던 것을 없애지 않았다", () => {
  assert.match(SCREEN, /const EXCHANGES = \["탭비트⭐", "업비트", "빗썸", "코인원"\] as const;/);
});

test("주문 경로는 0글자 손대지 않았다", () => {
  // 코인 주문은 이 화면의 다른 자리다 — 이 조각은 ⟪적는 일⟫ 만 했다.
  assert.equal(SCREEN.includes("spotNote") && SCREEN.includes("spotSourceNote"), true);
  assert.equal(/spotNote[^\r\n]*order/i.test(SCREEN), false);
});

// ── ⑸ 컴플라이언스 ──────────────────────────────────────────────────────────

test("이 한 줄에 금지표현이 0건이다", () => {
  const note = spotSourceNote("tapbit", "탭비트⭐");
  for (const bad of ["자동매매", "자동 매매", "수익", "보장", "추천", "자문", "일임", "안전"]) {
    assert.equal(note.includes(bad), false, `금지표현: ${bad}`);
  }
});
