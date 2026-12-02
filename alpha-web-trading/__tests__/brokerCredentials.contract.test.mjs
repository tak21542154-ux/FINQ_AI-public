/**
 * brokerCredentials.contract.test.mjs — ⟪증권사 자동로그인⟫ 창이 ★저장을 못 한 회★ ·
 * ★목록을 못 받은 회★ 를 ⟪아무 일도 없었다⟫ 로 감추지 않는다는 계약(§178).
 *
 * 실행: node --test "__tests__/brokerCredentials.contract.test.mjs"
 *
 * ★무엇을 지키는가★
 *  ⑴ 토큰 — 그 창의 크리덴셜 세 길에 ⟪맨 `fetch`⟫ 가 0건이다(`authFetch` 만 쓴다).
 *  ⑵ 근거 — 백엔드 세 라우트가 실재하고 `get_current_user` 를 끼고 있다.
 *  ⑶ ⟪빈칸⟫ 0건 — 받는 중·못 받았다·목록 칸 없음·정말 0건이 ★서로 다른 글자★ 다.
 *  ⑷ 갈래 — 401·404·422·5xx·네트워크가 ⟪고객이 할 일⟫ 을 다르게 적는다.
 *  ⑸ 배선 — 화면이 `!res.ok` 와 `status !== 'ok'` 를 둘 다 글자로 적는다.
 *  ⑹ 영역 — 「저장된 계정」 이 조회 실패한 회에 ⟪통째로 사라지지⟫ 않는다.
 *  ⑺ 보안 — 사유 글자에 고객이 적어 넣은 값(비밀번호·인증서 비밀번호·아이디)이 0건이다.
 *  ⑻ 실자금 — 이 한 벌에 `fetch`·주문이 0건이다.
 *  ⑼ 컴플라이언스 — 이 글자들에 금지표현이 0건이다.
 */
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

import {
  BROKER_CRED_NOTE_LOADING,
  BROKER_CRED_NOTE_EMPTY,
  BROKER_CRED_NOTE_BAD_SHAPE,
  BROKER_CRED_SAVE_BAD_SHAPE,
  brokerCredListFailText,
  brokerCredSaveFailText,
  brokerCredDeleteFailText,
  brokerListFailText,
  brokerCredListView,
} from "../src/lib/brokerCredentials.ts";

const HERE = dirname(fileURLToPath(import.meta.url));
const read = (...p) => readFileSync(join(HERE, "..", ...p), "utf8");
const NL = String.fromCharCode(10);
const SCREEN = read("src", "components", "BrokerLoginModal.tsx");
const LIB = read("src", "lib", "brokerCredentials.ts");
const BACKEND = read("..", "alpha-backend", "app", "api", "routes", "broker_auth.py");
/** 주석을 뺀 ★실행되는 줄★ 만 — 머리말이 근거로 적은 글자를 결함으로 세지 않는다. */
const BLOCK = /\/\*[\s\S]*?\*\//g;
const codeOnly = (src) =>
  src
    .replace(BLOCK, "")
    .split(NL)
    .filter((l) => !/^\s*\/\//.test(l))
    .join(NL);
const SCREEN_CODE = codeOnly(SCREEN);
const LIB_CODE = codeOnly(LIB);

// ⑴ 토큰 — 크리덴셜 세 길에 맨 `fetch` 가 0건이다.
test("크리덴셜 세 길을 authFetch 로만 두드린다 — 맨 fetch 0건", () => {
  assert.ok(SCREEN_CODE.includes("import { authFetch }"));
  // `res.json().catch(...)` 같은 꼴을 빼고 ⟪네트워크로 나가는⟫ 맨 호출만 센다.
  const bare = SCREEN_CODE.match(/(?<![.\w])fetch\s*\(/g) ?? [];
  assert.equal(bare.length, 0, `맨 fetch 가 남았다: ${bare.length}건`);
  for (const path of ["${BROKER_PATH}/credentials", "${BROKER_PATH}/list"]) {
    assert.ok(SCREEN_CODE.includes(`authFetch(\`${path}`), `authFetch 가 ${path} 를 안 두드린다`);
  }
  // 삭제 길도 같은 한 벌이다.
  assert.ok(SCREEN_CODE.includes("authFetch(`${BROKER_PATH}/credentials/${id}`"));
});

// ⑵ 근거 — 백엔드가 그 세 길에 로그인을 끼고 있다(그래서 토큰이 필요하다).
test("백엔드 크리덴셜 세 라우트가 get_current_user 를 낀다", () => {
  for (const route of [
    '@router.post("/credentials")',
    '@router.get("/credentials")',
    '@router.delete("/credentials/{cred_id}")',
  ]) {
    assert.ok(BACKEND.includes(route), `${route} 가 없다`);
  }
  // 세 라우트 몸통에 `get_current_user` 가 각각 있다 — `optional` 은 세지 않는다.
  const required = BACKEND.match(/Depends\(get_current_user\)/g) ?? [];
  assert.ok(required.length >= 3, `get_current_user 가 ${required.length}건뿐이다`);
  // 저장이 끝난 회에만 `status: ok` 를 싣는다 — 화면이 그 칸으로 가른다.
  assert.ok(BACKEND.includes('return {"status": "ok", "message"'));
});

// ⑶ ⟪빈칸⟫ 0건 — 네 회가 서로 다른 글자다.
test("받는 중·못 받았다·목록 칸 없음·0건이 서로 다른 글자다", () => {
  const notes = [
    brokerCredListView({ kind: "loading" }).note,
    brokerCredListView({ kind: "failed", status: null }).note,
    brokerCredListView({ kind: "badShape" }).note,
    brokerCredListView({ kind: "ok", rows: 0 }).note,
  ];
  assert.equal(new Set(notes).size, 4);
  for (const n of notes) assert.ok(n.trim().length > 0);
  assert.equal(brokerCredListView({ kind: "loading" }).note, BROKER_CRED_NOTE_LOADING);
  assert.equal(brokerCredListView({ kind: "ok", rows: 0 }).note, BROKER_CRED_NOTE_EMPTY);
  assert.equal(brokerCredListView({ kind: "badShape" }).note, BROKER_CRED_NOTE_BAD_SHAPE);
});

// ⑶⁻¹ 줄이 있는 회에만 표를 그린다 — ⟪0건⟫ 은 고장이 아니다.
test("줄이 있으면 rows · 0건·받는 중은 고장이 아니다", () => {
  const v = brokerCredListView({ kind: "ok", rows: 2 });
  assert.equal(v.kind, "rows");
  assert.equal(v.note, "");
  assert.equal(v.failed, false);
  assert.equal(brokerCredListView({ kind: "ok", rows: 0 }).failed, false);
  assert.equal(brokerCredListView({ kind: "loading" }).failed, false);
  assert.equal(brokerCredListView({ kind: "failed", status: 500 }).failed, true);
  assert.equal(brokerCredListView({ kind: "badShape" }).failed, true);
});

// ⑷ 갈래 — 네 벌 모두 ⟪고객이 할 일⟫ 을 갈라 적는다.
test("401·404·5xx·네트워크가 서로 다른 사유를 적는다", () => {
  for (const fn of [
    brokerListFailText,
    brokerCredListFailText,
    brokerCredSaveFailText,
    brokerCredDeleteFailText,
  ]) {
    const texts = [fn(null), fn(401), fn(404), fn(500)];
    assert.equal(new Set(texts).size, 4, `${fn.name} 의 갈래가 겹친다`);
    for (const t of texts) assert.ok(t.trim().length > 0);
    assert.ok(/네트워크/.test(fn(null)), `${fn.name}(null) 이 네트워크를 안 말한다`);
    assert.ok(/로그인/.test(fn(401)), `${fn.name}(401) 이 다시 로그인을 안 말한다`);
    assert.equal(fn(401), fn(403), `${fn.name} 의 401·403 이 다르다`);
    assert.ok(fn(500).includes("500"), `${fn.name}(500) 이 HTTP 수를 안 싣는다`);
  }
  // 저장만 가지는 갈래 — 422(입력값)는 5xx 와 다르게 말한다.
  assert.notEqual(brokerCredSaveFailText(422), brokerCredSaveFailText(500));
  // 삭제의 404 는 ⟪이미 지워졌다⟫ 다 — 고장이 아니라 결과가 같은 회다.
  assert.ok(/이미 삭제/.test(brokerCredDeleteFailText(404)));
});

// ⑸ 배선 — 화면이 두 갈래(`!res.ok` · `status !== 'ok'`)를 둘 다 글자로 적는다.
test("저장 실패와 모양 모르는 응답이 둘 다 글자가 된다", () => {
  assert.ok(SCREEN_CODE.includes("brokerCredSaveFailText(res.status)"));
  assert.ok(SCREEN_CODE.includes("brokerCredSaveFailText(null)"));
  assert.ok(SCREEN_CODE.includes("BROKER_CRED_SAVE_BAD_SHAPE"));
  assert.ok(SCREEN_CODE.includes("data?.status !== 'ok'"));
  // ⟪성공했다⟫ 는 2xx + `status: 'ok'` 를 둘 다 본 회에만 적는다.
  const okAt = SCREEN_CODE.indexOf("저장 완료");
  const badAt = SCREEN_CODE.indexOf("data?.status !== 'ok'");
  assert.ok(badAt > 0, "모양 검사가 0건이다");
  assert.ok(okAt > badAt, "성공 글자가 모양 검사보다 앞에 있다");
  // 삭제·목록·증권사 목록도 사정을 버리지 않는다.
  assert.ok(SCREEN_CODE.includes("brokerCredDeleteFailText(res.status)"));
  assert.ok(SCREEN_CODE.includes("brokerCredDeleteFailText(null)"));
  assert.ok(SCREEN_CODE.includes("brokerListFailText(null)"));
  assert.ok(SCREEN_CODE.includes("setCredLoad({ kind: 'failed', status: res.status })"));
  assert.ok(SCREEN_CODE.includes("setCredLoad({ kind: 'failed', status: null })"));
  // ★사정을 통째로 버리는 catch 가 0건★ — `console.error` 만 쥐던 자리였다.
  assert.equal((SCREEN_CODE.match(/console\.error/g) ?? []).length, 0);
});

// ⑹ 영역 — 「저장된 계정」 이 `length > 0` 하나로 사라지지 않는다.
test("저장된 계정 영역이 조회 실패한 회에도 남는다", () => {
  assert.ok(
    !SCREEN_CODE.includes("{credentials.length > 0 && ("),
    "종전의 length>0 게이트가 남았다 — 실패한 회에 영역이 통째로 사라진다",
  );
  assert.ok(SCREEN_CODE.includes("brokerCredListView(credLoad)"));
  assert.ok(SCREEN_CODE.includes("credListView.kind === 'note'"));
  assert.ok(SCREEN_CODE.includes("credListView.note"));
});

// ⑺ 보안 — 사유 글자에 고객이 적어 넣은 값이 0건이다.
test("사유 글자가 싣는 것은 HTTP 상태 수뿐이다", () => {
  const all = [
    BROKER_CRED_NOTE_LOADING,
    BROKER_CRED_NOTE_EMPTY,
    BROKER_CRED_NOTE_BAD_SHAPE,
    BROKER_CRED_SAVE_BAD_SHAPE,
    ...[null, 401, 403, 404, 422, 500, 503].flatMap((st) => [
      brokerListFailText(st),
      brokerCredListFailText(st),
      brokerCredSaveFailText(st),
      brokerCredDeleteFailText(st),
    ]),
  ];
  for (const t of all) {
    // ⟪값⟫ 을 끼울 자리가 애초에 없다 — 이 한 벌은 `status` 하나만 받는다.
    assert.ok(!/password|cert_pw|login_id|api_secret/i.test(t), `사유에 입력값 이름이 실렸다: ${t}`);
  }
  for (const fn of [
    brokerListFailText,
    brokerCredListFailText,
    brokerCredSaveFailText,
    brokerCredDeleteFailText,
  ]) {
    assert.equal(fn.length, 1, `${fn.name} 이 인자를 둘 이상 받는다`);
  }
  // 적어 넣은 값은 ⟪실패한 회에⟫ 지우지 않는다 — 다시 눌러 볼 수 있어야 한다.
  const saveBody = SCREEN_CODE.slice(
    SCREEN_CODE.indexOf("const handleSave"),
    SCREEN_CODE.indexOf("const handleDelete"),
  );
  const failAt = saveBody.indexOf("brokerCredSaveFailText(res.status)");
  const clearAt = saveBody.indexOf("setPassword('')");
  assert.ok(failAt > 0, "저장 실패 갈래가 0건이다");
  assert.ok(clearAt > failAt, "실패 갈래가 입력값을 지운다");
});

// ⑻ 실자금 — 이 한 벌에 네트워크 호출이 0건이다.
test("한 벌에 fetch·주문이 0건이다", () => {
  for (const bad of ["fetch(", "XMLHttpRequest", "/order", "authFetch"]) {
    assert.ok(!LIB_CODE.includes(bad), `한 벌에 ${bad} 가 있다`);
  }
});

// ⑼ 컴플라이언스 — 금지표현 0건.
test("금지표현이 0건이다", () => {
  const banned = ["수익보장", "원금보장", "투자자문", "일임"];
  const texts = [
    LIB,
    ...[null, 401, 404, 422, 500].flatMap((st) => [
      brokerListFailText(st),
      brokerCredListFailText(st),
      brokerCredSaveFailText(st),
      brokerCredDeleteFailText(st),
    ]),
  ];
  for (const t of texts) {
    for (const w of banned) {
      assert.ok(!t.includes(w), `금지표현 「${w}」 가 있다`);
    }
  }
});
