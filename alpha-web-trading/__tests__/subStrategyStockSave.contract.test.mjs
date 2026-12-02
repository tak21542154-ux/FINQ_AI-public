/**
 * subStrategyStockSave.contract.test.mjs — 웹 트레이딩 「보조전략」 에서
 * ★고친 종목이 실제로 저장되고, 요청에 토큰이 붙는다★ 는 계약(§178).
 *
 * 실행: node --test "__tests__/subStrategyStockSave.contract.test.mjs"
 *
 * ★종전 결함(2026-10-15 에 소스로 셌다 · 추측 0건)★
 *  ⑴ ★이 화면의 모든 요청에 Authorization 헤더가 0개였다★ `apiCall` 이 맨
 *    `fetch` 였고, `/api/strategy/sub` 는 `get_current_user`(HTTPBearer ·
 *    `app/api/deps.py`)를 끼고 있어 토큰 없는 요청을 전부 거절한다 ⇒ 목록은
 *    빈 화면, [저장]·[실행] 은 「Not authenticated」 였다.
 *  ⑵ ★고친 종목이 저장되지 않았다★ PUT 본문이 `name`·`config`·`invest_amount`
 *    세 칸뿐이고 서버 `SubStrategyUpdate` 도 그 셋만 받았다 ⇒ 종목코드·종목명을
 *    바꿔 [저장] 해도 그대로였고 화면은 「✅ 저장 완료」 를 띄웠다.
 *  ⑶ ★이름 없이 저장된 카드는 ⟪빈 줄⟫ 이었다★ `{item.hname}` 하나라서 어느
 *    종목의 전략인지 알 수 없었다.
 *
 * ★무엇을 지키는가★
 *  ⑴ 배선 — 화면이 한 벌을 부르고 `authFetch` 로만 묻는다.
 *  ⑵ 저장 — PUT 본문에 종목 두 칸이 실린다 · 앞뒤 공백은 안 보낸다.
 *  ⑶ 카드 — 이름이 없으면 ★코드★ 를, 둘 다 없으면 ★0글자★ (지어내지 않는다).
 *  ⑷ 백엔드 대조 — 수정 라우트가 그 두 칸을 ⟪실제로⟫ 쓰고, ⟪비우기⟫ 는 거절한다.
 *  ⑸ 어제 되던 것 — 생성(POST) 경로·코드→이름 되찾기가 0글자도 안 줄었다.
 *  ⑹ 컴플라이언스·실자금 — 금지표현 0건 · 주문 경로 0줄.
 */
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

import {
  subStrategyCardSymbol,
  subStrategyUpdateBody,
} from "../src/lib/subStrategyStock.ts";

const HERE = dirname(fileURLToPath(import.meta.url));
// CRLF 체크아웃(core.autocrlf=true)이 아래 `\n\n` 경계(함수 끝 빈 줄) 찾기를 깨뜨린다
// — 읽을 때 정규화한다(production 코드 0줄, readSourceForWiring.ts 전례).
const SRC = readFileSync(join(HERE, "..", "src", "components", "SubStrategy.tsx"), "utf-8")
  .replace(/\r\n/g, "\n");
const BE = readFileSync(
  join(HERE, "..", "..", "alpha-backend", "app", "api", "routes", "strategy_main_sub.py"),
  "utf-8",
).replace(/\r\n/g, "\n");

// ── ⑴ 배선 ──────────────────────────────────────────────────────────────
test("⑴ 화면이 한 벌을 부른다(두 함수 모두)", () => {
  assert.match(SRC, /from "@\/lib\/subStrategyStock"/);
  assert.match(SRC, /subStrategyUpdateBody\(\{/);
  assert.match(SRC, /subStrategyCardSymbol\(item\)/);
});

test("⑴ ★토큰을 붙인다★ 맨 fetch 가 0곳이다", () => {
  const call = SRC.match(/async function apiCall[\s\S]{0,700}?\n\}/);
  assert.ok(call, "apiCall 이 없다");
  assert.match(call[0], /await authFetch\(path, \{/);
  // 이 파일 어디에도 ⟪토큰 없는 맨 fetch⟫ 가 없다.
  assert.equal(/[^h]fetch\(`\$\{API_BASE\}/.test(SRC), false);
  assert.equal(SRC.includes("API_BASE"), false);
});

test("⑴ 서버가 말한 사유를 ⟪그대로⟫ 보여준다(JSON 덩어리가 아니라)", () => {
  assert.match(SRC, /throw new Error\(apiFailReason\(text, res\.status\)\)/);
  // ★한 벌이 `src/lib/apiFailReason.ts` 로 옮겨갔다(`strategyPanelAuth` 회차)★
  //   — 형제 화면 셋(`StrategyPanel`·`StrategyConfigModal`·이 화면)이 같은 글자로
  //   말하도록 사본을 걷어냈다. 이 화면은 그 한 벌을 ★부를 뿐★ 이다.
  assert.match(SRC, /import \{ apiFailReason \} from "@\/lib\/apiFailReason"/);
  assert.equal(/function apiFailReason\(/.test(SRC), false, "사본이 남았다");
  const lib = readFileSync(join(HERE, "..", "src", "lib", "apiFailReason.ts"), "utf-8");
  assert.match(lib, /JSON\.parse\(text\)/);
  assert.match(lib, /detail/);
});

// ── ⑵ 저장 ──────────────────────────────────────────────────────────────
test("⑵ PUT 본문에 ★종목 두 칸★ 이 실린다", () => {
  const body = subStrategyUpdateBody({
    name: "모멘텀",
    shcode: "128940",
    hname: "한미약품",
    config: { period: 10 },
    invest_amount: 2000000,
  });
  assert.equal(body.shcode, "128940");
  assert.equal(body.hname, "한미약품");
  assert.equal(body.name, "모멘텀");
  assert.equal(body.invest_amount, 2000000);
  assert.deepEqual(body.config, { period: 10 });
});

test("⑵ 앞뒤 공백은 보내지 않는다", () => {
  const body = subStrategyUpdateBody({ name: " 전략 ", shcode: " 005930 ", hname: " 삼성전자 " });
  assert.equal(body.shcode, "005930");
  assert.equal(body.hname, "삼성전자");
  assert.equal(body.name, "전략");
});

test("⑵ 글자가 아닌 칸은 0글자로 낸다(지어내지 않는다)", () => {
  const body = subStrategyUpdateBody({ shcode: null, hname: undefined, name: null });
  assert.equal(body.shcode, "");
  assert.equal(body.hname, "");
  assert.equal(body.name, "");
});

test("⑵ 화면의 PUT 이 ★그 한 벌로만★ 본문을 만든다", () => {
  const save = SRC.match(/const handleSave = useCallback\([\s\S]{0,1600}?\}, \[/);
  assert.ok(save, "handleSave 가 없다");
  const put = save[0].match(/apiCall\("PUT"[\s\S]{0,400}?\)\);/);
  assert.ok(put, "PUT 호출이 없다");
  assert.match(put[0], /subStrategyUpdateBody\(\{/);
  assert.match(put[0], /shcode: editing\.shcode/);
  assert.match(put[0], /hname: editing\.hname/);
});

// ── ⑶ 카드 ──────────────────────────────────────────────────────────────
test("⑶ 이름이 있으면 이름을 적는다", () => {
  assert.equal(subStrategyCardSymbol({ hname: "삼성전자", shcode: "005930" }), "삼성전자");
});

test("⑶ ★이름이 없으면 코드를 적는다★ (어제는 빈 줄이었다)", () => {
  assert.equal(subStrategyCardSymbol({ hname: "", shcode: "005930" }), "005930");
  assert.equal(subStrategyCardSymbol({ hname: "   ", shcode: "005930" }), "005930");
  assert.equal(subStrategyCardSymbol({ shcode: "128940" }), "128940");
});

test("⑶ 둘 다 없으면 ★0글자★ 다 — 「미지정」 같은 말을 지어내지 않는다", () => {
  assert.equal(subStrategyCardSymbol({ hname: "", shcode: "" }), "");
  assert.equal(subStrategyCardSymbol({}), "");
  assert.equal(subStrategyCardSymbol(null), "");
  assert.equal(subStrategyCardSymbol(undefined), "");
  const lib = readFileSync(join(HERE, "..", "src", "lib", "subStrategyStock.ts"), "utf-8");
  for (const made of ["미지정", "알 수 없음", "없음", "N/A"]) {
    assert.equal(lib.includes(`"${made}"`), false, `지어낸 글자: ${made}`);
  }
});

// ── ⑷ 백엔드 대조 ───────────────────────────────────────────────────────
test("⑷ 수정 모델이 ★종목 두 칸★ 을 받는다", () => {
  const model = BE.match(/class SubStrategyUpdate\(BaseModel\):[\s\S]{0,800}?\n\n/);
  assert.ok(model, "SubStrategyUpdate 가 없다");
  assert.match(model[0], /shcode: Optional\[str\] = None/);
  assert.match(model[0], /hname: Optional\[str\] = None/);
});

test("⑷ 수정 라우트가 그 두 칸을 ⟪실제로 저장⟫ 한다", () => {
  const route = BE.match(/def update_sub_strategy\([\s\S]{0,3200}?_strategy_to_sub_dict\(strategy\)\}/);
  assert.ok(route, "update_sub_strategy 가 없다");
  assert.match(route[0], /settings\["shcode"\] = code/);
  assert.match(route[0], /hname = \(data\.hname or ""\)\.strip\(\)/);
  assert.match(route[0], /settings\["hname"\] = hname/);
});

test("⑷ ★종목코드 비우기는 사유와 함께 거절한다★ (종목 없는 전략은 돌 수 없다)", () => {
  const route = BE.match(/def update_sub_strategy\([\s\S]{0,3200}?_strategy_to_sub_dict\(strategy\)\}/);
  assert.match(route[0], /status_code=400/);
  assert.match(route[0], /종목코드는 비울 수 없습니다/);
});

test("⑷ 목록 응답이 `shcode` 를 실어 준다(카드가 코드를 적을 수 있는 근거)", () => {
  const ser = BE.match(/def _strategy_to_sub_dict\(s: Strategy\) -> dict:[\s\S]{0,900}?\n\n/);
  assert.ok(ser, "_strategy_to_sub_dict 가 없다");
  assert.match(ser[0], /"shcode": settings\.get\("shcode", ""\)/);
  assert.match(ser[0], /"hname": settings\.get\("hname", ""\)/);
});

// ── ⑸ 어제 되던 것 ──────────────────────────────────────────────────────
test("⑸ 생성(POST) 경로가 0글자도 안 줄었다", () => {
  assert.match(SRC, /apiCall\("POST", "\/api\/strategy\/sub"/);
  assert.match(SRC, /name: editing\.name/);
  assert.match(SRC, /type: editing\.type/);
});

test("⑸ 코드→이름 되찾기(직전 조각)가 그대로다", () => {
  assert.match(SRC, /stockCodeNameView\(\{/);
  assert.match(SRC, /if \(!codeTouched\) return;/);
  assert.ok(SRC.includes("종목명 (이름으로 찾기)"));
});

test("⑸ 두 칸을 손으로 적는 길이 그대로다", () => {
  assert.match(SRC, /value=\{editing\.shcode\}/);
  assert.match(SRC, /value=\{editing\.hname\}/);
});

// ── ⑹ 컴플라이언스·실자금 ───────────────────────────────────────────────
test("⑹ 금지표현 0건 · 실자금 주문 경로 0줄", () => {
  const lib = readFileSync(join(HERE, "..", "src", "lib", "subStrategyStock.ts"), "utf-8");
  for (const banned of ["자동매매", "수익보장", "원금보장", "투자자문", "일임"]) {
    assert.equal(SRC.includes(banned), false, `금지표현: ${banned}`);
    assert.equal(lib.includes(banned), false, `금지표현(lib): ${banned}`);
  }
  assert.equal(lib.includes("_LIVE_ORDER_ENABLED"), false);
  assert.equal(SRC.includes("_LIVE_ORDER_ENABLED"), false);
});
