/**
 * strategyPanelAuth.contract.test.mjs — 웹 트레이딩 ⟪전략 화면 셋⟫ 의 모든
 * 서버 요청에 ★토큰이 붙는다★ 는 계약(§178).
 *
 * 실행: node --test "__tests__/strategyPanelAuth.contract.test.mjs"
 *
 * ★종전 결함(2026-10-15 에 소스로 셌다 · 추측 0건)★
 *  앞 조각(`287b56d95`)이 `SubStrategy.tsx` 의 `apiCall` 을 ⟪맨 fetch⟫ 에서
 *  `authFetch` 로 고치며 「★같은 병의 형제가 둘 있다★ — `StrategyPanel.tsx:103` ·
 *  `StrategyConfigModal.tsx:205` · ★집기 전에 재라★ 그 둘이 부르는 라우트가
 *  `get_current_user` 를 끼고 있는지부터 세고, 끼고 있으면 같은 자를 쓰라」 고
 *  남겼다. ★쟀다 — 열두 라우트가 전부 끼고 있다★ ::
 *   · `StrategyPanel`  → `/api/strategy/main`(생성) · `/{id}`(상세) ·
 *     `/{id}/start` · `/{id}/stop` — `strategy_main_sub.py` 네 자리
 *   · `StrategyConfigModal` → `/api/crypto/exchange-key` ·
 *     `/api/crypto/strategy`(생성) · `/api/crypto/strategy/{id}`(수정) ·
 *     `/api/crypto/strategy/{id}/start` — `crypto.py` 네 자리 ·
 *     `/api/strategy`(생성) · `/api/strategy/{id}`(수정) · `/api/strategy/run` ·
 *     `/api/strategy/backtest` — `strategy.py` 네 자리
 *  ⇒ 토큰 없는 요청은 전부 401 이었다: 패널은 전략을 못 불러와(`catch { }`)
 *    빈 칸으로 떴고, 설정창 [저장]·[실행]·[백테스트] 는 「Not authenticated」 로
 *    끝났다.
 *
 * ★무엇을 지키는가★
 *  ⑴ 배선 — 세 화면 모두 `authFetch` 로만 묻고, ⟪맨 fetch⟫ 가 0곳이다.
 *  ⑵ 사유 — 세 화면이 ★같은 한 벌★ 로 사유를 꺼낸다(사본 0개).
 *  ⑶ 판정 — 그 한 벌이 `detail` 을 꺼내고, 못 꺼내면 지어내지 않는다.
 *  ⑷ 백엔드 대조 — 열두 라우트가 ⟪실제로⟫ `get_current_user` 를 낀다.
 *  ⑸ 어제 되던 것 — 보내는 경로·본문·주소가 0글자도 안 바뀌었다.
 *  ⑹ 컴플라이언스·실자금 — 금지표현 0건 · 주문 경로 0줄.
 */
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

import { apiFailReason } from "../src/lib/apiFailReason.ts";

const HERE = dirname(fileURLToPath(import.meta.url));
const read = (...p) => readFileSync(join(HERE, "..", ...p), "utf-8");
const beRead = (f) =>
  readFileSync(join(HERE, "..", "..", "alpha-backend", "app", "api", "routes", f), "utf-8");

const PANEL = read("src", "components", "StrategyPanel.tsx");
const MODAL = read("src", "components", "StrategyConfigModal.tsx");
const SUB = read("src", "components", "SubStrategy.tsx");
const LIB = read("src", "lib", "apiFailReason.ts");

const SCREENS = [
  ["StrategyPanel.tsx", PANEL],
  ["StrategyConfigModal.tsx", MODAL],
  ["SubStrategy.tsx", SUB],
];

// ── ⑴ 배선 ──────────────────────────────────────────────────────────────
for (const [name, src] of SCREENS) {
  test(`⑴ ${name} 의 apiCall 이 ★authFetch★ 로 묻는다`, () => {
    const call = src.match(/async function apiCall[\s\S]{0,900}?\n\}/);
    assert.ok(call, "apiCall 이 없다");
    assert.match(call[0], /await authFetch\(path, \{/);
    assert.match(src, /import \{ authFetch \} from "@\/lib\/auth"/);
  });

  test(`⑴ ${name} 에 ⟪토큰 없는 맨 fetch⟫ 가 0곳이다`, () => {
    assert.equal(/[^h]fetch\(`\$\{API_BASE\}/.test(src), false);
    assert.equal(src.includes("API_BASE"), false);
  });
}

// ── ⑵ 사유 한 벌 ────────────────────────────────────────────────────────
for (const [name, src] of SCREENS) {
  test(`⑵ ${name} 이 ★한 벌★ 로 사유를 꺼낸다(사본 0개)`, () => {
    assert.match(src, /import \{ apiFailReason \} from "@\/lib\/apiFailReason"/);
    assert.match(src, /throw new Error\(apiFailReason\(text, res\.status\)\)/);
    // 사본(제 파일에 다시 적은 판정)이 없다.
    assert.equal(/function apiFailReason\(/.test(src), false, "사본이 남았다");
  });
}

// ── ⑶ 판정 ──────────────────────────────────────────────────────────────
test("⑶ `detail` 을 꺼내 앞뒤 공백 없이 낸다", () => {
  assert.equal(apiFailReason('{"detail":"Not authenticated"}', 401), "Not authenticated");
  assert.equal(
    apiFailReason('{"detail":"  종목코드는 비울 수 없습니다.  "}', 400),
    "종목코드는 비울 수 없습니다.",
  );
});

test("⑶ JSON 이 아니면 본문을 그대로 쓴다", () => {
  assert.equal(apiFailReason("Internal Server Error", 500), "Internal Server Error");
});

test("⑶ `detail` 이 글자가 아니면 본문을 그대로 쓴다(지어내지 않는다)", () => {
  assert.equal(apiFailReason('{"detail":[{"msg":"x"}]}', 422), '{"detail":[{"msg":"x"}]}');
  assert.equal(apiFailReason('{"detail":"   "}', 400), '{"detail":"   "}');
  assert.equal(apiFailReason('{"other":1}', 400), '{"other":1}');
});

test("⑶ 본문이 비면 ★상태코드★ 를 그대로 쓴다 — 말을 만들지 않는다", () => {
  assert.equal(apiFailReason("", 503), "503");
  assert.equal(apiFailReason("   ", 403), "403");
  for (const made of ["알 수 없는 오류", "오류가 발생했습니다", "잠시 후 다시", "실패했습니다"]) {
    assert.equal(LIB.includes(made), false, `지어낸 글자: ${made}`);
  }
});

// ── ⑷ 백엔드 대조 ───────────────────────────────────────────────────────
/** 라우트 데코레이터 바로 아래 함수 서랍에 `get_current_user` 가 있는가. */
function routeGuards(py, decorator) {
  const i = py.indexOf(decorator);
  assert.ok(i >= 0, `라우트가 없다: ${decorator}`);
  const head = py.slice(i, i + 700);
  const sig = head.match(/\n(?:async )?def [\s\S]*?\n\)?:/);
  assert.ok(sig, `서랍을 못 읽었다: ${decorator}`);
  return sig[0].includes("Depends(get_current_user)");
}

const MAIN_SUB = beRead("strategy_main_sub.py");
const CRYPTO = beRead("crypto.py");
const STRATEGY = beRead("strategy.py");

const PANEL_ROUTES = [
  '@router.post("/api/strategy/main"',
  '@router.get("/api/strategy/main/{strategy_id}"',
  '@router.post("/api/strategy/main/{strategy_id}/start"',
  '@router.post("/api/strategy/main/{strategy_id}/stop"',
];
for (const r of PANEL_ROUTES) {
  test(`⑷ 패널이 부르는 ${r} 가 get_current_user 를 낀다`, () => {
    assert.equal(routeGuards(MAIN_SUB, r), true);
  });
}

const MODAL_ROUTES = [
  [CRYPTO, '@router.post("/exchange-key"'],
  [CRYPTO, '@router.post("/strategy"'],
  [CRYPTO, '@router.put("/strategy/{strategy_id}"'],
  [CRYPTO, '@router.post("/strategy/{strategy_id}/start"'],
  [STRATEGY, '@router.post("", response_model=StrategyOut'],
  [STRATEGY, '@router.put("/{strategy_id}", response_model=StrategyOut'],
  [STRATEGY, '@router.post("/run"'],
  [STRATEGY, '@router.post("/backtest"'],
];
for (const [py, r] of MODAL_ROUTES) {
  test(`⑷ 설정창이 부르는 ${r} 가 get_current_user 를 낀다`, () => {
    assert.equal(routeGuards(py, r), true);
  });
}

test("⑷ 그 가드가 ★HTTPBearer★ 다 — 토큰이 없으면 거절한다", () => {
  const deps = readFileSync(
    join(HERE, "..", "..", "alpha-backend", "app", "api", "deps.py"),
    "utf-8",
  );
  assert.match(deps, /HTTPBearer/);
});

// ── ⑸ 어제 되던 것 ──────────────────────────────────────────────────────
test("⑸ 패널이 부르는 ★주소 넷★ 이 0글자도 안 바뀌었다", () => {
  assert.match(PANEL, /apiCall\("GET", `\/api\/strategy\/main\/\$\{strategyId\}`\)/);
  assert.match(PANEL, /apiCall\("POST", `\/api\/strategy\/main\/\$\{stg\.id\}\/start`, payload\)/);
  assert.match(PANEL, /apiCall\("POST", "\/api\/strategy\/main", payload\)/);
  assert.match(PANEL, /apiCall\("POST", `\/api\/strategy\/main\/\$\{stg\.id\}\/stop`\)/);
});

test("⑸ 설정창이 부르는 ★주소 여덟★ 이 0글자도 안 바뀌었다", () => {
  for (const addr of [
    'apiCall("POST", "/api/crypto/exchange-key"',
    'apiCall("POST", "/api/crypto/strategy"',
    'apiCall("POST", "/api/strategy/run"',
    'apiCall("POST", "/api/strategy/backtest"',
    'apiCall("POST", "/api/strategy", payload)',
  ]) {
    assert.ok(MODAL.includes(addr), `주소가 바뀌었다: ${addr}`);
  }
  assert.match(MODAL, /apiCall\("PUT", `\/api\/crypto\/strategy\/\$\{strategyId\}`/);
  assert.match(MODAL, /apiCall\("PUT", `\/api\/strategy\/\$\{strategyId\}`, payload\)/);
  assert.match(MODAL, /apiCall\("POST", `\/api\/crypto\/strategy\/\$\{sid\}\/start`\)/);
});

test("⑸ 보내는 방식(메서드·헤더·본문)이 종전과 같다", () => {
  for (const [name, src] of SCREENS) {
    const call = src.match(/async function apiCall[\s\S]{0,900}?\n\}/)[0];
    assert.match(call, /method,/, name);
    assert.match(call, /headers: \{ "Content-Type": "application\/json" \}/, name);
    assert.match(call, /body: body \? JSON\.stringify\(body\) : undefined/, name);
    assert.match(call, /return res\.json\(\)\.catch\(\(\) => \(\{ ok: true \}\)\)/, name);
  }
});

// ── ⑹ 컴플라이언스·실자금 ───────────────────────────────────────────────
test("⑹ 금지표현 0건 · 실자금 주문 경로 0줄", () => {
  for (const [name, src] of [...SCREENS, ["apiFailReason.ts", LIB]]) {
    for (const banned of ["자동매매", "수익보장", "원금보장", "투자자문", "일임"]) {
      assert.equal(src.includes(banned), false, `금지표현(${name}): ${banned}`);
    }
    assert.equal(src.includes("_LIVE_ORDER_ENABLED"), false, name);
  }
});
