/**
 * brokerCredKeyNote.contract.test.mjs — 「저장된 계정」 목록이 ⟪HTS 아이디만 저장된
 * 계정⟫ 과 ⟪API 키가 저장된 계정⟫ 을 ★가른다★ 는 계약(§178).
 *
 * 실행: node --test "__tests__/brokerCredKeyNote.contract.test.mjs"
 *
 * ★무엇을 지키는가★
 *  ⑴ 갈래 — API 키 있음·HTS 만·둘 다 없음·모르는 회가 ★서로 다른 글자★ 다.
 *  ⑵ ★모르는 회는 0픽셀★ 옛 서버(칸 없음)에 「없습니다」 라고 지어내지 않는다.
 *  ⑶ ★보안★ 이 글자들에 값·앞자리·칸 이름이 0건이다.
 *  ⑷ 근거 — 백엔드가 그 두 칸을 ★실제로★ 싣고, `go_live_service` 가 ⟪둘 다⟫ 를 본다.
 *  ⑸ 배선 — 화면이 이 한 벌을 부르고 `silent` 회에 아무것도 그리지 않는다.
 *  ⑹ 가리키는 자리 — 「증권사 API 연동 설정」 은 ★실재하는 화면의 글자★ 다.
 *  ⑺ 실자금 — 이 한 벌에 `fetch`·주문이 0건이다.
 *  ⑻ 컴플라이언스 — 금지표현이 0건이다.
 */
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

import {
  BROKER_CRED_KEY_PRESENT,
  BROKER_CRED_KEY_HTS_ONLY,
  BROKER_CRED_KEY_NONE,
  brokerCredKeyNote,
} from "../src/lib/brokerCredentials.ts";

const HERE = dirname(fileURLToPath(import.meta.url));
const WEB = join(HERE, "..");
const REPO = join(WEB, "..");
const read = (p) => readFileSync(p, "utf8");

const LIB = read(join(WEB, "src/lib/brokerCredentials.ts"));
const MODAL = read(join(WEB, "src/components/BrokerLoginModal.tsx"));
const APP = read(join(WEB, "src/App.tsx"));
const ROUTE = read(join(REPO, "alpha-backend/app/api/routes/broker_auth.py"));
const GOLIVE = read(join(REPO, "alpha-backend/app/services/go_live_service.py"));

// ⑴ 네 갈래가 서로 다르다 ───────────────────────────────────────────────────
test("API 키가 담긴 계정은 ⟪저장됨⟫ 을 적는다", () => {
  const n = brokerCredKeyNote({ has_api_key: true, has_hts_login: false });
  assert.equal(n.kind, "present");
  assert.equal(n.text, BROKER_CRED_KEY_PRESENT);
});

test("HTS 만 담긴 계정은 ⟪API 키는 없다⟫ 를 적는다", () => {
  const n = brokerCredKeyNote({ has_api_key: false, has_hts_login: true });
  assert.equal(n.kind, "hts-only");
  assert.equal(n.text, BROKER_CRED_KEY_HTS_ONLY);
});

test("둘 다 없는 옛 행은 ⟪HTS 가 있다⟫ 고 단정하지 않는다", () => {
  const n = brokerCredKeyNote({ has_api_key: false, has_hts_login: false });
  assert.equal(n.kind, "none");
  assert.equal(n.text, BROKER_CRED_KEY_NONE);
  assert.ok(!n.text.includes("HTS"));
});

test("API 키가 있으면 HTS 여부와 무관하게 ⟪저장됨⟫ 이다", () => {
  assert.equal(brokerCredKeyNote({ has_api_key: true, has_hts_login: true }).kind, "present");
});

test("세 글자가 서로 다르다", () => {
  const all = [BROKER_CRED_KEY_PRESENT, BROKER_CRED_KEY_HTS_ONLY, BROKER_CRED_KEY_NONE];
  assert.equal(new Set(all).size, 3);
  for (const t of all) assert.ok(t.length > 0);
});

// ⑵ 모르는 회는 0픽셀 ──────────────────────────────────────────────────────
for (const [label, cred] of [
  ["칸이 아예 없는 응답(옛 서버)", {}],
  ["null 로 온 회", { has_api_key: null }],
  ["글자로 온 회", { has_api_key: "true" }],
  ["수로 온 회", { has_api_key: 1 }],
  ["객체 자체가 빈 회", { has_hts_login: true }],
]) {
  test(`모르는 회는 침묵한다 — ${label}`, () => {
    const n = brokerCredKeyNote(cred);
    assert.equal(n.kind, "silent");
    assert.equal(n.text, "");
  });
}

test("`has_api_key` 가 참거짓일 때만 말한다", () => {
  assert.notEqual(brokerCredKeyNote({ has_api_key: false }).kind, "silent");
  assert.equal(brokerCredKeyNote({ has_hts_login: false }).kind, "silent");
});

// ⑶ 보안 — 값·앞자리·칸 이름이 0건 ────────────────────────────────────────
test("세 글자에 시크릿 칸 이름이 0건이다", () => {
  for (const t of [BROKER_CRED_KEY_PRESENT, BROKER_CRED_KEY_HTS_ONLY, BROKER_CRED_KEY_NONE]) {
    for (const banned of ["encrypted_", "app_secret", "AppSecret", "appSecret",
                          "password", "비밀번호"]) {
      assert.ok(!t.includes(banned), `${banned} in "${t}"`);
    }
  }
});

test("이 한 벌은 ⟪참거짓 둘⟫ 밖에 읽지 않는다", () => {
  const fn = LIB.slice(LIB.indexOf("export function brokerCredKeyNote"));
  for (const banned of ["encrypted_app_key", "encrypted_app_secret", "slice(", "substring(", "mask"]) {
    assert.ok(!fn.includes(banned), banned);
  }
});

// ⑷ 근거 — 백엔드가 실제로 싣는다 ─────────────────────────────────────────
test("백엔드 목록 라우트가 두 칸을 싣는다", () => {
  assert.ok(ROUTE.includes('"has_api_key": bool(c.encrypted_app_key and c.encrypted_app_secret)'));
  assert.ok(ROUTE.includes('"has_hts_login": bool(c.encrypted_login_id)'));
});

test("그 라우트는 로그인한 고객만 닿는다", () => {
  const i = ROUTE.indexOf("async def get_credentials");
  assert.ok(i > 0);
  assert.ok(ROUTE.slice(i, i + 400).includes("Depends(get_current_user)"));
});

test("`has_api_key` 가 ⟪둘 다⟫ 인 까닭이 go_live 에 있다", () => {
  // ★줄바꿈은 세지 않는다★ 2026-10-17 에 이 줄이 ⟪줄만 접혀⟫ 빨강이던 것을 고쳤다 —
  // `go_live_service.py:156` 이 두 줄로 접혔을 뿐(`c.encrypted_app_key` 뒤에서 줄이 바뀐다)
  // ★판정은 종전 그대로 ⟪둘 다⟫★ 였다(소스로 셌다 · §178).
  const flat = GOLIVE.replace(/\s+/g, " ");
  assert.ok(flat.includes("c.encrypted_app_key and c.encrypted_app_secret"));
});

// ⑸ 배선 ──────────────────────────────────────────────────────────────────
test("화면이 이 한 벌을 부른다", () => {
  assert.ok(MODAL.includes("brokerCredKeyNote"));
  assert.ok(MODAL.includes("has_api_key?: boolean"));
  assert.ok(MODAL.includes("has_hts_login?: boolean"));
});

test("`silent` 회에 화면이 아무것도 그리지 않는다", () => {
  assert.ok(MODAL.includes("if (note.kind === 'silent') return null;"));
});

test("그 줄은 목록 행 안이다 — 「계좌:」 줄 바로 뒤다", () => {
  const acc = MODAL.indexOf("계좌: {c.account_no}");
  const note = MODAL.indexOf("brokerCredKeyNote(c)");
  assert.ok(acc > 0 && note > acc);
});

test("새 색을 만들지 않았다 — 이 파일의 `theme` 한 벌이다", () => {
  const i = MODAL.indexOf("brokerCredKeyNote(c)");
  const block = MODAL.slice(i, i + 500);
  assert.ok(block.includes("theme.textMuted") && block.includes("theme.goldLight"));
  assert.ok(!/#[0-9a-fA-F]{6}/.test(block));
});

// ⑹ 가리키는 자리가 실재한다 ──────────────────────────────────────────────
test("「증권사 API 연동 설정」 은 실재하는 화면의 글자다", () => {
  assert.ok(APP.includes("증권사 API 연동 설정"));
  assert.ok(BROKER_CRED_KEY_HTS_ONLY.includes("증권사 API 연동 설정"));
  assert.ok(BROKER_CRED_KEY_NONE.includes("증권사 API 연동 설정"));
});

test("그 화면은 ⟪로그아웃 뒤 다시 로그인⟫ 으로 열린다 — 적은 길이 참이다", () => {
  assert.ok(APP.includes('localStorage.removeItem("alpha_broker")'));
  assert.ok(APP.includes('setStep("broker-setup")'));
  for (const t of [BROKER_CRED_KEY_HTS_ONLY, BROKER_CRED_KEY_NONE]) {
    assert.ok(t.includes("로그아웃") && t.includes("다시 로그인"));
  }
});

test("이 창에는 AppKey 칸이 0개다 — ⟪위에서 등록⟫ 이라 적지 않는다", () => {
  assert.ok(!MODAL.includes("app_key"));
  for (const t of [BROKER_CRED_KEY_HTS_ONLY, BROKER_CRED_KEY_NONE]) {
    assert.ok(!t.includes("위에서"));
  }
});

// ⑺⑻ 실자금 · 컴플라이언스 ───────────────────────────────────────────────
test("이 한 벌에 fetch·주문이 0건이다", () => {
  for (const banned of ["fetch(", "_LIVE_ORDER_ENABLED", "order"]) {
    assert.ok(!LIB.includes(banned), banned);
  }
});

test("금지표현이 0건이다", () => {
  for (const t of [BROKER_CRED_KEY_PRESENT, BROKER_CRED_KEY_HTS_ONLY, BROKER_CRED_KEY_NONE]) {
    for (const banned of ["자동매매", "수익보장", "일임", "투자자문", "원금보장"]) {
      assert.ok(!t.includes(banned), `${banned} in "${t}"`);
    }
  }
});
