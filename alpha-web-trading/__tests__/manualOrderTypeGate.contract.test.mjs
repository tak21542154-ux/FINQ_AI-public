/**
 * manualOrderTypeGate.contract.test.mjs — 웹 「일반주문」 의 ⟪주문유형⟫ 이
 * ★브리지에 전달되지도 않는 「시장가」 를 고를 수 있는 것처럼 세워 두지 않는다★ 는 계약(§178).
 *
 * 실행: node --test "__tests__/manualOrderTypeGate.contract.test.mjs"
 *
 * ★이 테스트가 지키는 것★
 *  ⑴ 「시장가」 는 닫혀 있고, 사유가 ⟪무엇이 안 되는가·왜·어디서⟫ 셋을 적는다.
 *  ⑵ 「지정가」 는 ★종전 그대로★ 열려 있다(되는 것을 안 된다고 적지 않는다).
 *  ⑶ 브리지 소스 대조 — 주문유형이 없는 요청의 기본값이 ⟪지정가(00)⟫ 다
 *     (`broker_bridge/bridge_server.py` 를 읽어 잠근다).
 *  ⑷ PC 소스 대조 — 짚어 준 앱이 ★실제로 시장가를 보낸다★(없는 길을 알려 주지 않는다).
 *  ⑸ 꼬리 글자 대조 — 「알파시스템 앱에서 해주세요.」 가 이 앱이 이미 쓰는 그 글자다.
 *  ⑹ ★실자금 주문 경로 0줄★ — 한 벌에 `fetch`·주문 본문이 0건이고, 화면의 주문 본문이
 *     종전 그대로(`{code, qty, price}`)이며 `order_type` 이 화면에 0건이다.
 *  ⑺ 배선 — 화면이 이 한 벌을 쓰고, 손박음 사유·손박음 색이 0건이다.
 *  ⑻ 열리는 날 — `wired` 가 참이면 단추도 사유 줄도 ★종전 모양⟫ 으로 돌아온다.
 *  ⑼ 컴플라이언스 — 새 글자에 금지표현이 0건이다.
 */
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

import {
  BRIDGE_DEFAULT_ORDER_TYPE_CODE,
  BRIDGE_ORDER_TYPE_CODE_LABEL,
  MARKET_ORDER_UNAVAILABLE_NOTE,
  ORDER_TYPE_DEAD_CLASS,
  ORDER_TYPE_LABEL,
  WEB_ORDER_SENDS_ORDER_TYPE,
  manualOrderTypeChoice,
  manualOrderTypeFallback,
  manualOrderTypeNote,
} from "../src/lib/manualOrderTypeGate.ts";

const HERE = dirname(fileURLToPath(import.meta.url));
const read = (...p) => readFileSync(join(HERE, "..", ...p), "utf8");
const SET = read("src", "lib", "manualOrderTypeGate.ts");
const SCREEN = read("src", "components", "OrderPanel.tsx");
const QUICK = read("src", "lib", "quickExecutionView.ts");
// 저장소 뿌리의 브리지·PC 소스(이 앱 밖) — ⟪지금의 사실⟫ 을 그 파일에서 읽어 잠근다.
const BRIDGE = readFileSync(join(HERE, "..", "..", "broker_bridge", "bridge_server.py"), "utf8");
const PC_BRIDGE_API = readFileSync(join(HERE, "..", "..", "alpha-desktop", "src", "api", "bridge.ts"), "utf8");
const PC_PANEL = readFileSync(
  join(HERE, "..", "..", "alpha-desktop", "src", "components", "trading", "OrderPanel.tsx"),
  "utf8",
);

// ── ⑴ 「시장가」 는 닫혀 있다 ────────────────────────────────────────────────
test("「시장가」 는 고를 수 없고, 사유가 ⟪무엇이·왜·어디서⟫ 를 적는다", () => {
  const market = manualOrderTypeChoice("market", "limit");
  assert.equal(market.enabled, false);
  assert.equal(market.label, "시장가");
  assert.equal(market.note, MARKET_ORDER_UNAVAILABLE_NOTE);
  assert.equal(market.className, ORDER_TYPE_DEAD_CLASS);
  // 무엇이 안 되는가 · 왜 · 어디서
  assert.match(MARKET_ORDER_UNAVAILABLE_NOTE, /시장가 주문을 내지 못합니다/);
  assert.match(MARKET_ORDER_UNAVAILABLE_NOTE, /주문유형이 실리지 않아/);
  assert.match(MARKET_ORDER_UNAVAILABLE_NOTE, /지정가로 접수/);
  assert.match(MARKET_ORDER_UNAVAILABLE_NOTE, /알파시스템 앱에서 해주세요\.$/);
});

test("골라 둔 값이 「시장가」 로 남아 있어도 ⟪고를 수 있는 쪽⟫ 으로 되돌린다", () => {
  assert.equal(manualOrderTypeFallback("market"), "limit");
  assert.equal(manualOrderTypeFallback("limit"), "limit");
});

test("사유 한 줄은 닫힌 회에만 글자가 있다", () => {
  assert.equal(manualOrderTypeNote(), MARKET_ORDER_UNAVAILABLE_NOTE);
  assert.equal(manualOrderTypeNote(true), "");
});

// ── ⑵ 「지정가」 는 종전 그대로 열려 있다 ───────────────────────────────────
test("「지정가」 는 열려 있고 사유가 ⟪빈 글자⟫ 다", () => {
  const limit = manualOrderTypeChoice("limit", "limit");
  assert.equal(limit.enabled, true);
  assert.equal(limit.note, "");
  assert.equal(limit.label, "지정가");
});

test("고른 쪽·안 고른 쪽의 색이 ★종전 글자 그대로★ 다(새 색 0개)", () => {
  assert.equal(manualOrderTypeChoice("limit", "limit").className, "bg-[#e94560] text-white");
  assert.equal(
    manualOrderTypeChoice("limit", "market").className,
    "bg-[#16213e] border border-[#2a2a4a] text-[#9999bb] hover:border-[#e94560]",
  );
  // 꺼진 모양은 이 앱이 이미 ⟪꺼짐⟫ 에 쓰는 그 색(`#555577`)이다.
  assert.match(ORDER_TYPE_DEAD_CLASS, /#555577/);
  assert.match(QUICK, /#555577/);
});

test("이름표 두 개가 종전 화면 글자와 같다", () => {
  assert.deepEqual({ ...ORDER_TYPE_LABEL }, { market: "시장가", limit: "지정가" });
});

// ── ⑶ 브리지 소스 대조 ─────────────────────────────────────────────────────
test("브리지는 주문유형이 없는 요청을 ⟪지정가(00)⟫ 로 접수한다", () => {
  assert.equal(BRIDGE_DEFAULT_ORDER_TYPE_CODE, "00");
  // 매수·매도 두 자리와 릴레이가 모두 기본값 "00" 이다.
  const defaults = BRIDGE.match(/b\.get\("order_type",\s*"00"\)/g) ?? [];
  assert.ok(defaults.length >= 2, `브리지 기본값 자리가 ${defaults.length}곳이다`);
  assert.match(BRIDGE, /p\.get\("order_type"\)\s*or\s*"00"/);
  // 「00=지정가, 03=시장가」 라는 뜻도 브리지가 적어 둔 그대로다.
  assert.match(BRIDGE, /"00"=지정가,\s*"03"=시장가/);
  assert.equal(BRIDGE_ORDER_TYPE_CODE_LABEL["00"], "지정가");
  assert.equal(BRIDGE_ORDER_TYPE_CODE_LABEL["03"], "시장가");
  // 시장가만 가격을 0으로 낸다 — 지정가는 받은 가격 그대로다(그래서 어긋남이 생겼다).
  assert.match(BRIDGE, /actual_price = 0 if order_type == "03" else price/);
});

// ── ⑷ 짚어 준 앱이 실제로 시장가를 보낸다 ──────────────────────────────────
test("PC 앱은 같은 브리지에 ⟪시장가(03)⟫ 를 싣는다 — 없는 길을 알려 주지 않는다", () => {
  assert.match(PC_BRIDGE_API, /order_type\?:\s*'00'\s*\|\s*'03'/);
  assert.match(PC_PANEL, /orderType === 'limit' \? '00' : '03'/);
});

// ── ⑸ 꼬리 글자가 이 앱이 이미 쓰는 그 글자다 ─────────────────────────────
test("「알파시스템 앱에서 해주세요.」 는 새로 지은 말이 아니다", () => {
  assert.match(QUICK, /알파시스템 앱에서 해주세요\./);
});

// ── ⑹ 실자금 주문 경로 0줄 ─────────────────────────────────────────────────
test("한 벌에 `fetch`·주문 본문·주소가 0건이다", () => {
  // ★근거를 적은 머리말은 세지 않는다★ 주석에는 ⟪어느 자리가 무엇을 싣는가⟫ 가
  //  적혀 있어야 한다 — 세는 것은 ★돌아가는 줄★ 뿐이다.
  const code = SET.replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "");
  for (const banned of ["fetch(", "BRIDGE_URL", "/order/", "JSON.stringify", "Authorization"]) {
    assert.ok(!code.includes(banned), `한 벌의 돌아가는 줄에 ${banned} 가 있다`);
  }
});

test("★화면의 주문 요청이 종전 그대로다★ — 본문 세 칸 · `order_type` 0건", () => {
  const bodies = SCREEN.match(/JSON\.stringify\(\{code, qty: q, price: p\}\)/g) ?? [];
  assert.equal(bodies.length, 2, `주문 본문이 ${bodies.length}곳이다(매수·매도 두 곳이어야 한다)`);
  const paths = SCREEN.match(/\/order\/(buy|sell)/g) ?? [];
  assert.equal(paths.length, 2);
  // ★이 값이 ⟪지금의 사실⟫ 과 어긋나는 날 빨강이 된다★ 본문에 `order_type` 을 싣게
  //  되면 이 줄이 깨지고, 그 날은 `WEB_ORDER_SENDS_ORDER_TYPE` 와 사유 문장도 함께 고친다.
  assert.equal(WEB_ORDER_SENDS_ORDER_TYPE, false);
  assert.ok(!SCREEN.includes("order_type"), "화면 본문에 order_type 이 생겼다");
});

// ── ⑺ 배선 ─────────────────────────────────────────────────────────────────
test("화면이 이 한 벌을 쓰고, 손박음 사유가 0건이다", () => {
  assert.match(SCREEN, /from "@\/lib\/manualOrderTypeGate"/);
  assert.match(SCREEN, /manualOrderTypeChoice\(t, orderType\)/);
  assert.match(SCREEN, /manualOrderTypeNote\(\)/);
  assert.match(SCREEN, /manualOrderTypeFallback\("limit"\)/);
  assert.match(SCREEN, /disabled=\{!choice\.enabled\}/);
  // 종전 손박음 삼항(색·이름표)이 화면에서 사라졌다 — 두 벌이 되면 또 어긋난다.
  assert.ok(!SCREEN.includes('{t === "market" ? "시장가" : "지정가"}'), "손박음 이름표가 남아 있다");
  assert.ok(!SCREEN.includes("bg-[#e94560] text-white"), "손박음 색이 남아 있다");
  assert.ok(!SCREEN.includes("orderType === t"), "손박음 삼항이 남아 있다");
  // 사유 문장을 화면에 손으로 적지 않았다.
  assert.ok(!SCREEN.includes("시장가 주문을 내지 못합니다"));
});

// ── ⑻ 열리는 날 ────────────────────────────────────────────────────────────
test("주문 본문이 주문유형을 싣는 날에는 단추가 ★종전 모양⟫ 으로 돌아온다", () => {
  const market = manualOrderTypeChoice("market", "market", true);
  assert.equal(market.enabled, true);
  assert.equal(market.note, "");
  assert.equal(market.className, "bg-[#e94560] text-white");
  assert.equal(manualOrderTypeFallback("market", true), "market");
  assert.equal(manualOrderTypeNote(true), "");
});

// ── ⑼ 컴플라이언스 ─────────────────────────────────────────────────────────
test("새 글자에 금지표현이 0건이다", () => {
  for (const banned of ["자동매매", "수익보장", "수익 보장", "투자자문", "일임", "원금보장"]) {
    assert.ok(!MARKET_ORDER_UNAVAILABLE_NOTE.includes(banned), `사유에 ${banned} 가 있다`);
    assert.ok(!SET.includes(banned), `한 벌에 ${banned} 가 있다`);
  }
});
