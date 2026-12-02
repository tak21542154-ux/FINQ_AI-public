/**
 * cryptoSpotOrderGate.contract.test.mjs — 웹 코인(현물) 매매화면의 ★주문 자리★ 가
 * ⟪할 수 없는 일⟫ 을 할 수 있는 것처럼 세워 두지 않는다는 계약.
 *
 * 실행: node --test "__tests__/cryptoSpotOrderGate.contract.test.mjs"
 *
 * ★이 테스트가 지키는 것★
 *  ⑴ 판정 — 어댑터가 없는 거래소 · 로그인 정보가 안 실리는 회에 ★닫는다★.
 *     ⟪둘 다 아닌 회⟫ 에는 열어 둔다(될 수도 있는 것을 안 된다고 적지 않는다).
 *  ⑵ 백엔드 소스 대조 — 어댑터 셋·주문 라우트의 인증 가드를 ⟪파일을 읽어⟫ 잠근다.
 *     어댑터가 늘거나 가드가 빠지는 날 ★빨강★ 으로 이 화면도 같이 고치라고 알려 준다.
 *  ⑶ ★`WEB_SPOT_ORDER_SENDS_LOGIN` 이 화면의 사실과 같다★ — 주문 `fetch` 가
 *     `authFetch` 로 바뀌는 날 빨강이 되어, 사유 문장도 함께 고치게 한다.
 *  ⑷ 실패 글자 — 영문 「Not authenticated」 가 ★한 글자도 고객에게 새지 않는다★ ·
 *     서버의 한국어 사유는 ⟪그대로⟫ 옮긴다(라우트와 화면이 두 말을 하지 않는다).
 *  ⑸ 배선 — 닫힌 회에 버튼이 `disabled` 고 사유가 ⟪누르기 전에⟫ 선다 ·
 *     화면에 손박음 문장이 0건이다.
 *  ⑹ ★이 모듈(`cryptoSpotOrderGate.ts`) 자체는 여전히 ⟪여는⟫ 파일이 아니다★ —
 *     `fetch`·토큰이 0건이다. ★2026-10-18 — 토니 승인으로 화면(`handleOrder`)의
 *     수단은 `fetch` → `authFetch` 로 바뀌었다★(주소·본문 모양은 그대로다) —
 *     판단·서술은 여전히 이 한 벌이 한다는 사실만 잠근다.
 *  ⑺ 컴플라이언스 — 새 글자에 금지표현이 0건이다.
 */
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

import {
  spotOrderAdapterExists,
  spotOrderFailText,
  spotOrderGate,
  SPOT_ORDER_ADAPTER_EXCHANGES,
  SPOT_ORDER_GATE_OPEN,
  SPOT_ORDER_NETWORK_NOTE,
  SPOT_ORDER_NO_LOGIN_NOTE,
  WEB_SPOT_ORDER_SENDS_LOGIN,
} from "../src/lib/cryptoSpotOrderGate.ts";

const HERE = dirname(fileURLToPath(import.meta.url));
const read = (...p) => readFileSync(join(HERE, "..", ...p), "utf8");
const SCREEN = read("src", "components", "CryptoTrading.tsx");
const GATE = read("src", "lib", "cryptoSpotOrderGate.ts");
const FACTORY = read("..", "alpha-backend", "app", "adapters", "crypto_factory.py");
const CRYPTO_PY = read("..", "alpha-backend", "app", "api", "routes", "crypto.py");
const DEPS_PY = read("..", "alpha-backend", "app", "api", "deps.py");

// ── ⑴ 판정 ──────────────────────────────────────────────────────────────────

test("어댑터가 없는 거래소는 닫고, 이름표를 그대로 적는다", () => {
  const g = spotOrderGate("tapbit", "탭비트⭐");
  assert.equal(g.open, false);
  assert.match(g.note, /「탭비트⭐」/);
  assert.match(g.note, /거래소 연결이 아직 없어/);
  // ⟪가격·호가·캔들은 볼 수 있다⟫ 를 함께 말한다 — 탭 자체가 쓸모없다고 적지 않는다.
  assert.match(g.note, /가격·호가·캔들/);
});

test("이름표가 비면 거래소 코드를 적고, 둘 다 없으면 거래소를 특정하지 않는다", () => {
  assert.match(spotOrderGate("tapbit", "").note, /「tapbit」/);
  assert.match(spotOrderGate("tapbit", null).note, /「tapbit」/);
  const blank = spotOrderGate("", "");
  assert.equal(blank.open, false);
  assert.ok(!blank.note.includes("「"), "이름을 지어내지 않는다");
});

test("명시적으로 로그인 정보를 안 싣겠다고 넘긴 회는 — 어댑터가 있어도 — 닫는다", () => {
  for (const ex of ["upbit", "bithumb", "coinone"]) {
    const g = spotOrderGate(ex, ex, false);
    assert.equal(g.open, false, ex);
    assert.equal(g.note, SPOT_ORDER_NO_LOGIN_NOTE, ex);
  }
});

// ★2026-10-18 — 토니 승인으로 기본값이 열렸다★ 어댑터가 있는 거래소는 이제
// 셋째 인자를 안 넘겨도(=지금 화면의 사실 그대로) 열린다.
test("기본값(지금 화면의 사실)은 어댑터가 있는 거래소를 연다", () => {
  assert.equal(WEB_SPOT_ORDER_SENDS_LOGIN, true);
  for (const ex of ["upbit", "bithumb", "coinone"]) {
    assert.deepEqual(spotOrderGate(ex, ex), SPOT_ORDER_GATE_OPEN, ex);
  }
});

test("로그인 정보가 실리는 회에는 ⟪어댑터가 있는 거래소⟫ 만 열어 둔다", () => {
  assert.deepEqual(spotOrderGate("upbit", "업비트", true), SPOT_ORDER_GATE_OPEN);
  assert.equal(spotOrderGate("UPBIT", "업비트", true).open, true, "대소문자·공백은 같게 본다");
  assert.equal(spotOrderGate(" coinone ", "코인원", true).open, true);
  // 로그인이 실려도 어댑터가 없으면 주문은 닿지 않는다(백엔드가 `ValueError` 다).
  assert.equal(spotOrderGate("tapbit", "탭비트⭐", true).open, false);
});

test("닫는 사유는 ⟪더 구체적인 쪽⟫(어댑터 없음)을 먼저 적는다", () => {
  assert.notEqual(spotOrderGate("tapbit", "탭비트⭐").note, SPOT_ORDER_NO_LOGIN_NOTE);
});

test("spotOrderAdapterExists 가 목록과 어긋나지 않는다", () => {
  for (const ex of SPOT_ORDER_ADAPTER_EXCHANGES) assert.equal(spotOrderAdapterExists(ex), true, ex);
  for (const ex of ["tapbit", "binance", "", "bybit"]) assert.equal(spotOrderAdapterExists(ex), false, ex);
});

// ── ⑵ 백엔드 소스 대조 ──────────────────────────────────────────────────────

test("어댑터 목록이 백엔드 `crypto_factory` 와 ⟪정확히⟫ 같다", () => {
  const found = [...FACTORY.matchAll(/if key == "([a-z]+)":/g)].map(m => m[1]);
  assert.deepEqual(
    [...found].sort(),
    [...SPOT_ORDER_ADAPTER_EXCHANGES].sort(),
    "백엔드 주문 어댑터가 늘거나 줄었다 — `SPOT_ORDER_ADAPTER_EXCHANGES` 와 사유 문장을 같이 고쳐라",
  );
  // 그 밖의 코드는 ⟪말없이 업비트로⟫ 가 아니라 `ValueError` 로 떨어진다.
  assert.match(FACTORY, /raise ValueError\(/);
});

test("주문 라우트가 로그인 가드를 끼고 있다(= 토큰 없는 요청은 거절된다)", () => {
  const order = CRYPTO_PY.slice(CRYPTO_PY.indexOf('@router.post("/order"'));
  const head = order.slice(0, order.indexOf("):"));
  assert.match(head, /current_user: User = Depends\(get_current_user\)/);
  // 그 가드는 HTTPBearer 다 — 쿠키·세션 대체 경로가 0개다.
  assert.match(DEPS_PY, /security = HTTPBearer\(\)/);
  assert.match(DEPS_PY, /credentials: HTTPAuthorizationCredentials = Depends\(security\)/);
});

test("주문 본문의 `exchange` 는 백엔드 기본값이 업비트다(= 안 실으면 업비트로 간다)", () => {
  // ★이 줄이 ⟪왜 토큰만 붙이면 안 되는지⟫ 를 잠근다★ 화면은 `exchange` 를 0개 싣는다 —
  // 토큰만 붙이면 빗썸·코인원 고객의 주문이 ⟪업비트⟫ 로 나간다(소유자 판단 대기 사유).
  const req = CRYPTO_PY.slice(CRYPTO_PY.indexOf("class OrderRequest(BaseModel):"));
  assert.match(req.slice(0, 400), /exchange: str = "upbit"/);
  const sent = SCREEN.slice(SCREEN.indexOf("/api/crypto/order"), SCREEN.indexOf("/api/crypto/order") + 600);
  assert.ok(!/exchange:/.test(sent), "주문 본문에 `exchange` 가 실리면 이 줄과 백로그를 같이 고쳐라");
});

// ── ⑶ 화면의 사실과 같은가 ──────────────────────────────────────────────────

test("WEB_SPOT_ORDER_SENDS_LOGIN 이 화면 소스의 사실과 같다", () => {
  const i = SCREEN.indexOf("/api/crypto/order");
  assert.ok(i > 0, "화면이 주문 라우트를 부른다");
  const callSite = SCREEN.slice(Math.max(0, i - 120), i);
  const usesAuthFetch = /authFetch\(\s*`?$/.test(callSite.trimEnd()) || /authFetch\([^)]*crypto\/order/.test(SCREEN);
  assert.equal(
    WEB_SPOT_ORDER_SENDS_LOGIN,
    usesAuthFetch,
    "주문 요청의 ⟪로그인 정보 실림⟫ 이 바뀌었다 — 이 상수와 `SPOT_ORDER_NO_LOGIN_NOTE` 를 같이 고쳐라",
  );
});

// ── ⑷ 실패 글자 ────────────────────────────────────────────────────────────

test("로그인 가드가 낸 거절은 ⟪영문⟫ 이 아니라 사유로 적는다", () => {
  assert.equal(spotOrderFailText(403, "Not authenticated"), SPOT_ORDER_NO_LOGIN_NOTE);
  assert.equal(spotOrderFailText(401, "Not authenticated"), SPOT_ORDER_NO_LOGIN_NOTE);
  // 다른 상태코드로 와도 그 영문은 새지 않는다.
  assert.ok(!spotOrderFailText(400, "Not authenticated").includes("Not authenticated"));
  assert.ok(!spotOrderFailText(500, "not authenticated").includes("authenticated"));
});

test("서버가 한국어로 말한 사유는 ⟪그대로⟫ 옮긴다", () => {
  const detail = "업비트에 등록된 API KEY 가 없습니다.";
  assert.equal(spotOrderFailText(400, detail), detail);
});

test("사유가 없는 회에도 ⟪접수되지 않았다⟫ 를 말한다", () => {
  assert.match(spotOrderFailText(400, null), /접수되지 않았습니다/);
  assert.match(spotOrderFailText(404, ""), /접수되지 않았습니다/);
  assert.match(spotOrderFailText(503, undefined), /HTTP 503/);
  // ★나갔는지 모르는 회를 ⟪안 나갔다⟫ 고 단정하지 않는다★
  assert.match(spotOrderFailText(503, undefined), /확인하세요/);
  assert.match(SPOT_ORDER_NETWORK_NOTE, /알 수 없습니다/);
});

// ── ⑸ 배선 ─────────────────────────────────────────────────────────────────

test("화면이 판정을 한 벌에서 받아 버튼을 잠그고 사유를 적는다", () => {
  assert.match(SCREEN, /from "@\/lib\/cryptoSpotOrderGate"/);
  assert.match(SCREEN, /const orderGate = spotOrderGate\(exchangeKey\(exchange\), exchange\)/);
  assert.match(SCREEN, /disabled=\{loading \|\| !orderGate\.open\}/);
  assert.match(SCREEN, /\{!orderGate\.open && \(/);
  assert.match(SCREEN, /⚠ \{orderGate\.note\}/);
  // 누른 뒤의 글자도 같은 한 벌에서 받는다.
  assert.match(SCREEN, /spotOrderFailText\(res\.status, data\?\.detail\)/);
  assert.match(SCREEN, /SPOT_ORDER_NETWORK_NOTE/);
});

test("화면에 손박음 사유 문장이 0건이다", () => {
  assert.ok(!SCREEN.includes("주문 실패\""), "옛 손박음 문장이 남아 있다");
  assert.ok(!SCREEN.includes("네트워크 오류"), "옛 손박음 문장이 남아 있다");
  assert.ok(!SCREEN.includes("접수하지 못합니다"), "사유 문장은 한 벌에만 둔다");
});

// ── ⑹ 이 모듈 자체는 ⟪여는⟫ 파일이 아니다 / 화면의 수단만 바뀌었다 ──────────

test("새 모듈에 fetch·토큰·거래소 키가 0건이다", () => {
  // 주석(머리말이 ⟪왜 닫는지⟫ 를 적는다)은 걷어내고 ★실제 코드★ 만 센다.
  const code = GATE.replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "");
  for (const banned of ["fetch(", "Authorization", "access_key", "secret", "localStorage"]) {
    assert.ok(!code.includes(banned), `새 모듈의 코드에 ${banned} 가 있다`);
  }
});

test("주문 요청의 주소는 그대로고, 수단만 토큰이 실리는 쪽으로 바뀌었다", () => {
  // ★2026-10-18 — 토니 승인으로 `fetch` → `authFetch`★ 주소·본문 모양은 안 바뀐다.
  assert.match(SCREEN, /await authFetch\(`\$\{API_BASE\}\/api\/crypto\/order`/);
  assert.ok(!/_LIVE_ORDER_ENABLED/.test(SCREEN), "실자금 스위치는 이 화면의 것이 아니다");
});

// ── ⑺ 컴플라이언스 ─────────────────────────────────────────────────────────

test("새 글자에 금지표현이 0건이다", () => {
  const BANNED = ["자동매매", "수익", "보장", "추천", "자문", "일임", "안전", "원금"];
  const texts = [
    SPOT_ORDER_NO_LOGIN_NOTE,
    SPOT_ORDER_NETWORK_NOTE,
    spotOrderGate("tapbit", "탭비트⭐").note,
    spotOrderFailText(404, ""),
    spotOrderFailText(503, undefined),
    spotOrderFailText(400, null),
  ];
  for (const t of texts) {
    for (const w of BANNED) assert.ok(!t.includes(w), `"${w}" in "${t}"`);
  }
});
