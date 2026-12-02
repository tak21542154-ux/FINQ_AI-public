/**
 * brokerSetupSaveOutcome.contract.test.mjs — 가입 2/3 단계 「증권사 API 연결」이
 * ★고객의 AppKey·AppSecret 을 버리던 자리★ 로 되돌아가지 않는다는 계약(§178).
 *
 * 실행: node --test __tests__/brokerSetupSaveOutcome.contract.test.mjs
 *
 * ★종전(2026-10-17 에 소스로 셌다)★ [시작하기] 가 부르는 `onConnect` 이 하는 일은
 * `localStorage.setItem("alpha_broker", brokerId)` ⟪하나⟫ 였다(`App.tsx:99`〜`:103`)
 * — 고객이 적어 넣은 AppKey·AppSecret·계좌번호는 ★어디에도 담기지 않았다★.
 * 담을 칸(`BrokerCredential.encrypted_app_key`·`encrypted_app_secret`)은 처음부터
 * 있었고 ★쓰는 길만 0개★ 였다.
 *
 * ★이 테스트가 지키는 것★
 *  ⑴ [시작하기] 가 ★실제로★ `POST /api/broker/credentials` 를 부른다.
 *  ⑵ 저장은 ⟪2xx + `status:"ok"`⟫ 인 회만이다 — 그 밖은 ⟪저장됐다⟫ 고 적지 않는다.
 *  ⑶ 실패 사유 글자는 이 앱의 ★기존 한 벌★(`brokerCredentials`)을 그대로 쓴다.
 *  ⑷ 저장이 안 된 회에 ★길을 막지 않는다★ — 한 번 더 누르면 ⟪저장 없이 계속⟫ 이다.
 *  ⑸ COM·모의투자 갈래는 ⟪보낼 쌍이 0개⟫ 라 저장을 시도하지 않는다.
 *  ⑹ ★`trading_mode` 를 싣지 않는다★ — 안 물어본 것을 `real` 로 적지 않는다.
 *  ⑺ 머리말 아래 한 줄이 ⟪갈래마다 지금 참인 것⟫ 을 적는다(손박음 문장 0건).
 *  ⑻ 고객의 키가 ⟪판정 한 벌⟫ 에 0건 실린다(보안 원칙 — `brokerCredentials` 와 같음).
 *  ⑼ 컴플라이언스 — 이 한 벌에 금지표현 0건.
 */
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

import {
  BROKER_SETUP_KEY_NOTE_NOT_SAVED,
  BROKER_SETUP_KEY_NOTE_SAVED,
  BROKER_SETUP_SAVE_OK,
  BROKER_SETUP_SAVE_SKIP_LABEL,
  BROKER_SETUP_SAVE_SKIP_NOTE,
  BROKER_SETUP_SAVE_UNPROCESSABLE,
  brokerSetupKeyNote,
  brokerSetupSaveOutcome,
  brokerSetupShouldSave,
  BROKER_CRED_SAVE_BAD_SHAPE,
  brokerCredSaveFailText,
} from "../src/lib/brokerCredentials.ts";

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
const LIB = ["src", "lib", "brokerCredentials.ts"];

// ── ⑴ 실제로 부른다 ────────────────────────────────────────────────────────

test("⑴ [시작하기] 가 POST /api/broker/credentials 를 부른다", () => {
  const src = code(...SETUP);
  assert.ok(src.includes("/api/broker/credentials"), "저장 길을 두드리는 줄이 있어야 한다");
  assert.ok(src.includes("brokerSetupSaveOutcome"), "판정은 그 한 벌이 한다");
  // ★토큰을 싣는 길로 부른다★ 맨 `fetch` 는 `Authorization` 머리가 0건이라 401 이다.
  assert.ok(
    /authFetch\(\s*['"]\/api\/broker\/credentials['"]/.test(src),
    "authFetch 로 불러야 한다(맨 fetch 는 401)",
  );
  assert.ok(src.includes("app_key: appKey"), "AppKey 가 본문에 실려야 한다");
  assert.ok(src.includes("app_secret: appSecret"), "AppSecret 이 본문에 실려야 한다");
});

// ── ⑵ 저장은 2xx + status:"ok" 인 회만 ────────────────────────────────────

test("⑵ 2xx 와 status:ok 가 둘 다 있는 회만 저장이다", () => {
  const o = brokerSetupSaveOutcome({ status: 200, body: { status: "ok" } });
  assert.equal(o.saved, true);
  assert.equal(o.text, BROKER_SETUP_SAVE_OK);
});

test("⑵ 2xx 인데 status:ok 가 없으면 ⟪저장됐다⟫ 고 적지 않는다", () => {
  for (const body of [null, {}, { status: "pending" }, "ok", 7]) {
    const o = brokerSetupSaveOutcome({ status: 200, body });
    assert.equal(o.saved, false, `body=${JSON.stringify(body)}`);
    assert.equal(o.text, BROKER_CRED_SAVE_BAD_SHAPE);
  }
});

test("⑵ 2xx 가 아니면 status:ok 가 실려도 저장이 아니다", () => {
  const o = brokerSetupSaveOutcome({ status: 500, body: { status: "ok" } });
  assert.equal(o.saved, false);
});

// ── ⑶ 실패 사유는 기존 한 벌 그대로 ───────────────────────────────────────

test("⑶ 401·404·5xx·네트워크 사유가 기존 한 벌과 한 글자도 다르지 않다", () => {
  for (const status of [null, 401, 403, 404, 500, 502]) {
    const o = brokerSetupSaveOutcome({ status, body: null });
    assert.equal(o.saved, false);
    assert.equal(o.text, brokerCredSaveFailText(status), `status=${status}`);
  }
});

test("⑶ 422 만 ⟪이 화면의 칸 이름⟫ 으로 말한다 — 없는 칸을 찾게 하지 않는다", () => {
  const o = brokerSetupSaveOutcome({ status: 422, body: null });
  assert.equal(o.text, BROKER_SETUP_SAVE_UNPROCESSABLE);
  assert.ok(o.text.includes("AppKey"));
  // 종전 한 벌의 422 글자(⟪아이디·비밀번호⟫)는 이 갈래에 서지 않는다.
  assert.notEqual(o.text, brokerCredSaveFailText(422));
});

// ── ⑷ 저장이 안 된 회에 길을 막지 않는다 ──────────────────────────────────

test("⑷ 저장이 안 된 회에 ⟪저장 없이 계속⟫ 단추가 선다", () => {
  const src = code(...SETUP);
  assert.ok(src.includes("BROKER_SETUP_SAVE_SKIP_LABEL"), "단추 글자가 바뀌어야 한다");
  assert.ok(src.includes("BROKER_SETUP_SAVE_SKIP_NOTE"), "사유 줄에 그 안내가 붙어야 한다");
  // 한 번 더 누르면 길이 열린다 — `saveFailNote` 가 선 회에 `onConnect` 를 부른다.
  assert.ok(
    /if\s*\(\s*saveFailNote\s*\)\s*\{[\s\S]{0,120}onConnect\(/.test(src),
    "두 번째 누름이 길을 열어야 한다",
  );
  assert.ok(src.includes("{saveFailNote && ("), "그 사유가 화면에 서야 한다");
});

test("⑷ 그 안내는 ⟪저장되지 않았다⟫ 와 ⟪다시 넣을 자리⟫ 를 둘 다 적는다", () => {
  assert.ok(BROKER_SETUP_SAVE_SKIP_NOTE.includes("저장되지 않았습니다"));
  assert.ok(BROKER_SETUP_SAVE_SKIP_NOTE.includes("증권사 자동로그인"));
  assert.ok(BROKER_SETUP_SAVE_SKIP_NOTE.includes(BROKER_SETUP_SAVE_SKIP_LABEL));
});

// ── ⑸ 보낼 쌍이 없는 갈래는 시도하지 않는다 ───────────────────────────────

test("⑸ REST 갈래에 두 칸이 다 찬 회만 저장을 시도한다", () => {
  assert.equal(brokerSetupShouldSave({ isRest: true, appKey: "k", appSecret: "s" }), true);
  assert.equal(brokerSetupShouldSave({ isRest: false, appKey: "k", appSecret: "s" }), false);
  assert.equal(brokerSetupShouldSave({ isRest: true, appKey: "", appSecret: "s" }), false);
  assert.equal(brokerSetupShouldSave({ isRest: true, appKey: "k", appSecret: "" }), false);
});

// ── ⑹ 안 물어본 것을 적지 않는다 ──────────────────────────────────────────

test("⑹ trading_mode 를 싣지 않는다 — 안 물어본 것을 real 로 적지 않는다", () => {
  const src = code(...SETUP);
  assert.equal(src.includes("trading_mode"), false);
  assert.equal(/['"]real['"]/.test(src), false);
});

// ── ⑺ 머리말 아래 한 줄 ───────────────────────────────────────────────────

test("⑺ 갈래마다 지금 참인 것을 적는다", () => {
  assert.equal(brokerSetupKeyNote({ isRest: true }), BROKER_SETUP_KEY_NOTE_SAVED);
  assert.equal(brokerSetupKeyNote({ isRest: false }), BROKER_SETUP_KEY_NOTE_NOT_SAVED);
  assert.ok(BROKER_SETUP_KEY_NOTE_SAVED.includes("저장됩니다"));
  assert.ok(BROKER_SETUP_KEY_NOTE_NOT_SAVED.includes("저장되지 않습니다"));
});

test("⑺ 화면에 손박음 문장이 0건이다 — 그 한 벌만 부른다", () => {
  const src = code(...SETUP);
  assert.ok(src.includes("brokerSetupKeyNote({ isRest })"));
  assert.equal(src.includes("이 화면에서는 저장되지 않습니다"), false);
  // 종전의 ⟪잰 적 없는 말⟫ 도 돌아오지 않았다.
  assert.equal(src.includes("고객님 PC에만 저장됩니다"), false);
});

// ── ⑻ 보안 — 고객의 키가 판정 한 벌에 0건 ────────────────────────────────

test("⑻ 판정 한 벌에 fetch 가 0건이고, 고객의 키가 ⟪글자로⟫ 실리지 않는다", () => {
  const lib = code(...LIB);
  // 이 한 벌은 저장도 조회도 하지 않는다 — 판정과 글자만 낸다.
  assert.equal(/\bfetch\s*\(/.test(lib), false);
  assert.equal(/\bconsole\./.test(lib), false);
  // ★키는 ⟪있는가⟫ 만 본다★ 어느 글자(문구·템플릿)에도 그 값이 끼지 않는다.
  assert.equal(/\$\{[^}]*(appKey|appSecret)/.test(lib), false);
  assert.ok(lib.includes("!!input.appKey"), "있는지만 세는 줄이어야 한다");
  assert.ok(lib.includes("!!input.appSecret"), "있는지만 세는 줄이어야 한다");
});

// ── ⑼ 컴플라이언스 ────────────────────────────────────────────────────────

test("⑼ 금지표현 0건", () => {
  const all = read(...LIB);
  for (const w of ["자동매매", "수익보장", "보장", "추천", "자문", "일임", "원금", "안전"]) {
    assert.equal(all.includes(w), false, `금지표현: ${w}`);
  }
});
