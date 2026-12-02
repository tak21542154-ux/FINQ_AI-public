/**
 * brokerSetupTestOutcome.contract.test.mjs — 가입 2/3 단계 「증권사 API 연결」이
 * ★아무것도 부르지 않고 「✅ 연결 성공! 잔고: 12,450,000원」 을 적던 자리★ 로
 * 되돌아가지 않는다는 계약(§178).
 *
 * 실행: node --test __tests__/brokerSetupTestOutcome.contract.test.mjs
 *
 * ★이 테스트가 지키는 것★
 *  ⑴ ⟪글자로 박힌 잔고⟫ 가 소스에서 사라졌다 — 금액을 적는 갈래가 0개다.
 *  ⑵ ⟪시늉⟫ 이 사라졌다 — REST 갈래가 ★실제로★ `/api/broker/test` 를 부른다.
 *  ⑶ 「실계좌가 확인되었습니다」 는 ★서버가 `verified: account` 라고 말한 회뿐★ 이다.
 *  ⑷ 형식만 본 회·모양을 모르는 회는 ⟪성공⟫ 이 아니다(노랑) — 그래도 길은 열린다.
 *  ⑸ 서버가 「안 된다」 고 말한 회는 ★막는다★ 그리고 ⟪서버가 한 말⟫ 을 싣는다.
 *  ⑹ 못 닿은 회·HTTP 오류 회는 ⟪키가 틀렸다⟫ 고 말하지 않고, 길도 막지 않는다.
 *  ⑺ 결과 상자가 ★세 갈래★ 다 — ⟪확인하지 못한 회⟫ 가 성공과 같은 초록이 아니다.
 *  ⑻ 고객의 키가 ⟪판정 한 벌⟫ 에 0건 실린다(보안 원칙).
 */
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

import {
  BROKER_TEST_ACCOUNT_OK,
  BROKER_TEST_BAD_SHAPE,
  BROKER_TEST_FAIL_NO_REASON,
  BROKER_TEST_FORMAT_ONLY,
  BROKER_TEST_MOCK,
  brokerSetupTestOutcome,
  brokerSetupTestUnverifiedText,
  readBrokerSetupMessage,
  readBrokerSetupOk,
  readBrokerSetupVerified,
} from "../src/lib/brokerSetupTestOutcome.ts";

const HERE = dirname(fileURLToPath(import.meta.url));
const read = (...p) => readFileSync(join(HERE, "..", ...p), "utf8");

/** 주석을 걷어낸 ⟪실제로 도는 줄⟫ 만 본다 — 머리말이 종전 결함을 그 이름대로 적는다. */
const code = (...p) =>
  read(...p)
    .replace(/\/\*[\s\S]*?\*\//g, "")
    .split("\n")
    .filter((l) => !l.trim().startsWith("//") && !l.trim().startsWith("*"))
    .join("\n");

const SETUP = ["src", "components", "BrokerSetup.tsx"];
const LIB = ["src", "lib", "brokerSetupTestOutcome.ts"];

test("⑴ 글자로 박힌 잔고가 사라졌다 — 두 수가 화면 줄에 0건", () => {
  const src = code(...SETUP);
  assert.equal(src.includes("12,450,000"), false);
  assert.equal(src.includes("12450000"), false);
  assert.equal(src.includes("100,000,000"), false);
  assert.equal(src.includes("100000000"), false);
  // 판정 한 벌에도 금액을 적는 갈래가 없다 — 「원」 이 붙은 수가 0건이다.
  const lib = code(...LIB);
  assert.equal(/[0-9][0-9,]*\s*원/.test(lib), false);
});

test("⑵ 시늉이 사라졌다 — REST 갈래가 실제로 /api/broker/test 를 부른다", () => {
  const src = code(...SETUP);
  assert.ok(src.includes("/api/broker/test"), "서버에 묻는 줄이 있어야 한다");
  assert.ok(src.includes("brokerSetupTestOutcome"), "판정은 그 한 벌이 한다");
  // 종전의 ⟪기다리기만 하는 줄⟫ 이 REST·모의 갈래에서 사라졌다.
  assert.equal(src.includes("setTimeout(r, 1500)"), false);
  assert.equal(src.includes("setTimeout(r, 800)"), false);
  // 고객이 적어 넣은 키가 ★서버로 간다★ — 종전엔 어느 줄에도 실리지 않았다.
  assert.ok(src.includes("api_key: appKey"), "AppKey 가 본문에 실려야 한다");
  assert.ok(src.includes("api_secret: appSecret"), "AppSecret 이 본문에 실려야 한다");
});

test("⑶ 실계좌가 확인되었습니다 는 verified=account 인 회뿐이다", () => {
  const got = brokerSetupTestOutcome({
    status: 200,
    body: { ok: true, verified: "account", message: "실계좌 확인" },
  });
  assert.equal(got.tone, "ok");
  assert.equal(got.canProceed, true);
  assert.equal(got.text, BROKER_TEST_ACCOUNT_OK);
  assert.ok(got.text.includes("실계좌가 확인되었습니다"));

  // ★다른 어떤 회에도 그 말이 없다★
  for (const body of [
    { ok: true, verified: "format" },
    { ok: true, verified: "none" },
    { ok: true },
    { ok: true, verified: "ACCOUNT" },
    { ok: true, verified: 1 },
    { ok: false, verified: "account" },
  ]) {
    const o = brokerSetupTestOutcome({ status: 200, body });
    assert.equal(
      o.text.includes("실계좌가 확인되었습니다"), false,
      `지어낸 확인: ${JSON.stringify(body)}`,
    );
  }
});

test("⑷ 형식만 본 회·모양을 모르는 회는 성공이 아니다 — 그래도 길은 열린다", () => {
  const fmt = brokerSetupTestOutcome({
    status: 200,
    body: { ok: true, verified: "format", message: "키 형식 OK" },
  });
  assert.equal(fmt.tone, "warn");
  assert.equal(fmt.canProceed, true, "가입 필수 단계다 — 막지 않는다");
  assert.ok(fmt.text.startsWith(BROKER_TEST_FORMAT_ONLY));
  assert.ok(fmt.text.includes("키 형식 OK"), "서버가 한 말을 버리지 않는다");
  assert.equal(fmt.text.includes("연결 성공"), false);

  // 2xx 인데 `ok` 칸이 없다 — ⟪성공⟫ 이라 적지 않는다.
  for (const body of [{}, null, { ok: "true" }, "ok", 7]) {
    const o = brokerSetupTestOutcome({ status: 200, body });
    assert.equal(o.tone, "warn");
    assert.equal(o.canProceed, true);
    assert.equal(o.text, BROKER_TEST_BAD_SHAPE);
    assert.equal(o.text.includes("연결 성공"), false);
  }
});

test("⑸ 서버가 안 된다고 말한 회는 막고, 서버가 한 말을 싣는다", () => {
  const got = brokerSetupTestOutcome({
    status: 200,
    body: { ok: false, verified: "none", message: "App Key 형식이 올바르지 않습니다 (최소 16자)" },
  });
  assert.equal(got.tone, "fail");
  assert.equal(got.canProceed, false, "틀린 키로는 다음 화면에 못 간다");
  assert.ok(got.text.includes("App Key 형식이 올바르지 않습니다"));
  // ⟪지어낸 안내⟫ 로 덮지 않는다 — 「입력값을 확인해주세요」 는 틀린 지시가 될 수 있다.
  assert.equal(got.text.includes("입력값을 확인해주세요"), false);

  // 사유를 안 실은 회에도 ⟪성공⟫ 이라 적지 않는다.
  const bare = brokerSetupTestOutcome({ status: 200, body: { ok: false } });
  assert.equal(bare.tone, "fail");
  assert.equal(bare.canProceed, false);
  assert.equal(bare.text, BROKER_TEST_FAIL_NO_REASON);
});

test("⑹ 못 닿은 회·HTTP 오류 회는 키가 틀렸다고 말하지 않고 길도 막지 않는다", () => {
  for (const status of [null, 401, 403, 404, 422, 500, 502, 503]) {
    const o = brokerSetupTestOutcome({ status, body: null });
    assert.equal(o.tone, "warn", `status=${status}`);
    assert.equal(o.canProceed, true, `status=${status} — 가입을 막지 않는다`);
    assert.ok(o.text.includes("키가 틀렸다는 뜻은 아닙니다"), `status=${status}`);
    assert.equal(o.text.includes("연결 성공"), false, `status=${status}`);
  }
  // 갈래별 사유가 ⟪서로 다르다⟫ — 이 앱의 `brokerCredentials.ts` 와 같은 규칙이다.
  assert.ok(brokerSetupTestUnverifiedText(null).includes("네트워크"));
  assert.ok(brokerSetupTestUnverifiedText(401).includes("다시 로그인"));
  assert.ok(brokerSetupTestUnverifiedText(404).includes("서버 버전"));
  assert.ok(brokerSetupTestUnverifiedText(500).includes("HTTP 500"));
});

test("⑺ 결과 상자가 세 갈래다 — 확인하지 못한 회가 성공과 같은 색이 아니다", () => {
  const src = code(...SETUP);
  assert.ok(src.includes("result.tone === 'ok'"), "초록 갈래");
  assert.ok(src.includes("result.tone === 'warn'"), "노랑 갈래");
  // 종전엔 `result.ok ? 초록 : 빨강` 둘뿐이라 노랑이 설 자리가 없었다.
  assert.equal(src.includes("background: result.ok ?"), false);
  // 「시작하기」 는 종전 그대로 `result?.ok` 를 본다 — 열리는 조건을 안 건드렸다.
  //   ★`|| saving` 이 붙었다(2026-10-17)★ 그 단추가 이제 고객의 키를 저장하므로,
  //   저장이 도는 동안만 ⟪두 번 눌림⟫ 을 막는다 — 열리는 조건은 `result?.ok` 그대로다.
  assert.ok(src.includes("disabled={!result?.ok || saving}"));
  assert.equal(src.includes("disabled={!result?.ok || result"), false);
  // 모의투자 글자는 금액이 0건이다.
  assert.equal(/[0-9]/.test(BROKER_TEST_MOCK), false);
  assert.ok(BROKER_TEST_MOCK.includes("실계좌에는 주문이 나가지 않습니다"));
});

test("⑻ 고객의 키가 판정 한 벌에 0건 실린다(보안 원칙)", () => {
  // ★⟪실제로 도는 줄⟫ 만 본다★ 머리말은 ⟪이 파일이 하지 않는 일⟫ 을 그 이름대로
  //   적어 두었으므로(`appKey`·`appSecret`), 주석까지 세면 제 설명에 걸려 빨강이 된다.
  const lib = code(...LIB);
  // 판정은 HTTP 상태 수와 서버가 한 말만 본다 — 키를 받는 칸이 없다.
  assert.equal(lib.includes("appKey"), false);
  assert.equal(lib.includes("appSecret"), false);
  assert.equal(lib.includes("fetch("), false, "이 한 벌에 네트워크 호출이 0건이다");
  // 실자금 주문 경로는 0글자다.
  assert.equal(lib.includes("_LIVE_ORDER_ENABLED"), false);
  assert.equal(code(...SETUP).includes("_LIVE_ORDER_ENABLED"), false);
});

test("읽는 함수 셋은 모르는 값을 지어내지 않는다", () => {
  assert.equal(readBrokerSetupVerified({ verified: "account" }), "account");
  assert.equal(readBrokerSetupVerified({ verified: "format" }), "format");
  assert.equal(readBrokerSetupVerified({ verified: "none" }), "none");
  for (const b of [null, {}, "x", { verified: "Account" }, { verified: null }]) {
    assert.equal(readBrokerSetupVerified(b), null, JSON.stringify(b));
  }
  assert.equal(readBrokerSetupOk({ ok: true }), true);
  assert.equal(readBrokerSetupOk({ ok: false }), false);
  for (const b of [null, {}, { ok: "true" }, { ok: 1 }]) {
    assert.equal(readBrokerSetupOk(b), null, JSON.stringify(b));
  }
  assert.equal(readBrokerSetupMessage({ message: "  말  " }), "말");
  assert.equal(readBrokerSetupMessage({ message: 5 }), "");
  assert.equal(readBrokerSetupMessage(null), "");
});
