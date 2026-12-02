/**
 * authTokenStorage.contract.test.mjs — 공용PC 로그인 전환이 ⟪반대쪽 스토리지의
 * 이전 사용자 토큰⟫ 을 지운다는 계약(Q-157).
 *
 * 실행: node --test "__tests__/authTokenStorage.contract.test.mjs"
 *
 * ★무엇을 지키는가★
 *  ⑴ `saveTokens(tokens, publicPC)` 호출 시 쓰지 않는 쪽 스토리지의 토큰 칸이
 *     전부 비워진다 — 종전엔 반대쪽을 그대로 둬서 `loadTokens()`(localStorage
 *     우선 조회)가 먼저 로그인한 사람의 신원으로 되돌아갈 수 있었다.
 *  ⑵ 재현 시나리오 그대로: ①공용PC 미체크 로그인(A) ②같은 브라우저에서 공용PC
 *     체크 로그인(B) ③`loadTokens()`는 B여야 한다(종전엔 A가 남아 있었다).
 *  ⑶ `loadTokens`의 localStorage 우선 순서 자체는 이 조각의 범위 밖 — 바꾸지 않는다.
 *
 * ★왜 `../src/lib/auth.ts` 를 그대로 import 하지 않는가★ `auth.ts` 는
 * `./config`(Vite 전용 `import.meta.env.DEV`)를 import 해서 플레인 node 에서는
 * 그 자리에서 죽는다. 로그인/로그아웃 로직(`saveTokens`·`loadTokens`·`clearTokens`)은
 * `API_BASE` 를 쓰지 않으므로, **실제 파일을 바이트 그대로** 임시 폴더에 복사하고
 * `config.ts` 자리에만 더미(`API_BASE` 상수 하나)를 놓아 실행한다 — 로직을 베껴
 * 다시 쓰지 않고 실 소스를 그대로 돌린다.
 */
import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, dirname } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const HERE = dirname(fileURLToPath(import.meta.url));
const REAL_AUTH_TS = join(HERE, "..", "src", "lib", "auth.ts");

const sandboxDir = mkdtempSync(join(tmpdir(), "auth-contract-"));
writeFileSync(join(sandboxDir, "config.ts"), 'export const API_BASE = "http://localhost:0";\n');
// 플레인 node ESM 은 확장자 없는 상대경로를 못 찾는다(vite/bundler 전용 관례) —
// 로직은 그대로, import 한 줄만 확장자를 붙여 돌아가게 한다.
const authSrc = readFileSync(REAL_AUTH_TS, "utf8").replace(
  'from "./config";',
  'from "./config.ts";'
);
assert.ok(authSrc.includes('from "./config.ts";'), "auth.ts의 ./config import 자리를 못 찾았다 — 소스가 바뀌었다");
writeFileSync(join(sandboxDir, "auth.ts"), authSrc);

const { saveTokens, loadTokens, clearTokens } = await import(
  pathToFileURL(join(sandboxDir, "auth.ts")).href
);

const ACCESS_KEY = "alpha_access_token";
const REFRESH_KEY = "alpha_refresh_token";
const USERNAME_KEY = "alpha_username";
const EXPIRES_KEY = "alpha_expires_at";

class MemoryStorage {
  #store = new Map();
  getItem(key) {
    return this.#store.has(key) ? this.#store.get(key) : null;
  }
  setItem(key, value) {
    this.#store.set(key, String(value));
  }
  removeItem(key) {
    this.#store.delete(key);
  }
  clear() {
    this.#store.clear();
  }
}

function freshBrowserStorage() {
  const local = new MemoryStorage();
  const session = new MemoryStorage();
  globalThis.localStorage = local;
  globalThis.sessionStorage = session;
  return { local, session };
}

const tokensFor = (who, over = {}) => ({
  accessToken: `access-${who}`,
  refreshToken: `refresh-${who}`,
  username: who,
  expiresAt: Date.now() + 60 * 60 * 1000,
  ...over,
});

test("재현 — 공용PC 미체크 로그인 뒤 공용PC 체크 로그인하면 loadTokens가 새 사용자를 돌려준다", () => {
  freshBrowserStorage();
  saveTokens(tokensFor("alice"), false); // ①
  saveTokens(tokensFor("bob"), true); // ②

  const loaded = loadTokens(); // ③
  assert.equal(loaded?.username, "bob", "공용PC 로그인 뒤에도 이전 사용자(alice)가 돌아오면 안 된다");
});

test("saveTokens(B, true) 는 localStorage 에 남은 A 의 토큰 칸을 전부 지운다", () => {
  const { local, session } = freshBrowserStorage();
  saveTokens(tokensFor("alice"), false);
  saveTokens(tokensFor("bob"), true);

  for (const key of [ACCESS_KEY, REFRESH_KEY, USERNAME_KEY, EXPIRES_KEY]) {
    assert.equal(local.getItem(key), null, `localStorage.${key} 가 지워지지 않았다`);
  }
  assert.equal(session.getItem(ACCESS_KEY), "access-bob");
});

test("saveTokens(B, false) 는 반대로 sessionStorage 에 남은 토큰 칸을 전부 지운다", () => {
  const { local, session } = freshBrowserStorage();
  saveTokens(tokensFor("alice"), true);
  saveTokens(tokensFor("bob"), false);

  for (const key of [ACCESS_KEY, REFRESH_KEY, USERNAME_KEY, EXPIRES_KEY]) {
    assert.equal(session.getItem(key), null, `sessionStorage.${key} 가 지워지지 않았다`);
  }
  assert.equal(local.getItem(ACCESS_KEY), "access-bob");
});

test("정상 경로 회귀 없음 — 같은 publicPC 값으로 거듭 저장해도 그 칸은 그대로 읽힌다", () => {
  freshBrowserStorage();
  saveTokens(tokensFor("alice"), false);
  saveTokens(tokensFor("alice2"), false);

  const loaded = loadTokens();
  assert.equal(loaded?.username, "alice2");
});

test("clearTokens 는 여전히 양쪽 스토리지를 다 비운다(이 조각의 범위 밖 — 회귀만 확인)", () => {
  const { local, session } = freshBrowserStorage();
  saveTokens(tokensFor("alice"), false);
  saveTokens(tokensFor("bob"), true);
  clearTokens();

  assert.equal(loadTokens(), null);
  assert.equal(local.getItem(ACCESS_KEY), null);
  assert.equal(session.getItem(ACCESS_KEY), null);
});
