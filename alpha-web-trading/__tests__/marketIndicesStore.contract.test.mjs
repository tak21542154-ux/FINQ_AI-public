/**
 * marketIndicesStore.contract.test.mjs — 재구독 시 ⟪물어보는 중⟫ 표시가
 * 영구히 안 풀리는 문제를 고쳤다는 계약(Q-158).
 *
 * 실행: node --test "__tests__/marketIndicesStore.contract.test.mjs"
 *
 * ★무엇을 지키는가★
 *  ⑴ 마지막 구독자가 해지될 때 `inFlight`가 `false`로 리셋된다 — 종전엔
 *     타이머만 끄고 이 표시를 그대로 둬서, 응답 대기 중(최대 6초) 바로
 *     재구독하면 재구독의 첫 poll이 이 표시에 막혀 네트워크 호출이
 *     ★0건★ 으로 조용히 삼켜졌다.
 *  ⑵ 끝나지 않은 요청을 끊지는 않는다(설계 선택) — 리셋만 한다.
 *  ⑶ 구독자가 둘 이상일 때 하나만 해지하면 리셋하지 않는다(남은 구독자가
 *     아직 그 응답을 기다리는 중이다).
 *  ⑷ 정상 경로(응답이 끝난 뒤 다음 poll)는 그대로 통과한다 — 회귀 없음.
 *
 * ★왜 소스를 복사해 돌리는가★ `marketIndicesStore.ts` → `./auth` →
 * `./config`(Vite 전용 `import.meta.env.DEV`)로 이어져 플레인 node 에서는
 * 그 자리에서 죽는다(`authTokenStorage.contract.test.mjs` 와 같은 사정).
 * 로직을 베껴 다시 쓰지 않고 **실 소스를 바이트 그대로** 임시 폴더에 복사해
 * `config.ts` 자리에만 더미를 놓고, 확장자 없는 상대경로 한 줄씩만 고쳐
 * 돌린다. 모듈 전역상태(`inFlight`/`timer`/`listeners`)가 테스트끼리 섞이지
 * 않도록 **테스트마다 새 임시 폴더 → 새 모듈 인스턴스**를 만든다.
 */
import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, dirname } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const HERE = dirname(fileURLToPath(import.meta.url));
const REAL_STORE_TS = join(HERE, "..", "src", "lib", "marketIndicesStore.ts");
const REAL_AUTH_TS = join(HERE, "..", "src", "lib", "auth.ts");
const REAL_STATUS_TS = join(HERE, "..", "src", "lib", "statusBarView.ts");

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
  globalThis.localStorage = new MemoryStorage();
  globalThis.sessionStorage = new MemoryStorage();
}

/** 응답을 손으로 쥐고 있는 fetch 더미 — 언제 몇 번 불렸는지 그대로 본다. */
function deferredFetchStub() {
  const pending = [];
  const fn = () =>
    new Promise((resolve) => {
      pending.push(resolve);
    });
  fn.callCount = () => pending.length + fn._resolved;
  fn._resolved = 0;
  fn.resolveOldest = (status = 200, body = {}) => {
    const resolve = pending.shift();
    fn._resolved += 1;
    resolve({ status, json: async () => body });
  };
  return fn;
}

/** 실 소스를 그대로 복사한 임시 모듈 — 매 호출마다 전역상태가 새로 시작한다. */
async function freshStore() {
  const sandboxDir = mkdtempSync(join(tmpdir(), "market-indices-contract-"));
  writeFileSync(join(sandboxDir, "config.ts"), 'export const API_BASE = "http://localhost:0";\n');

  const authSrc = readFileSync(REAL_AUTH_TS, "utf8").replace('from "./config";', 'from "./config.ts";');
  assert.ok(authSrc.includes('from "./config.ts";'), "auth.ts의 ./config import 자리를 못 찾았다 — 소스가 바뀌었다");
  writeFileSync(join(sandboxDir, "auth.ts"), authSrc);

  writeFileSync(join(sandboxDir, "statusBarView.ts"), readFileSync(REAL_STATUS_TS, "utf8"));

  const storeSrc = readFileSync(REAL_STORE_TS, "utf8")
    .replace('from "./auth";', 'from "./auth.ts";')
    .replace('from "./statusBarView";', 'from "./statusBarView.ts";');
  assert.ok(storeSrc.includes('from "./auth.ts";'), "marketIndicesStore.ts의 ./auth import 자리를 못 찾았다 — 소스가 바뀌었다");
  assert.ok(
    storeSrc.includes('from "./statusBarView.ts";'),
    "marketIndicesStore.ts의 ./statusBarView import 자리를 못 찾았다 — 소스가 바뀌었다"
  );
  writeFileSync(join(sandboxDir, "marketIndicesStore.ts"), storeSrc);

  return import(pathToFileURL(join(sandboxDir, "marketIndicesStore.ts")).href);
}

test("재현 — subscribe 중 응답 전 해지 뒤 즉시 재구독하면 두 번째 poll이 실제로 네트워크 호출을 낸다", async () => {
  freshBrowserStorage();
  const fetchStub = deferredFetchStub();
  globalThis.fetch = fetchStub;
  const store = await freshStore();

  const unsub1 = store.subscribeMarketIndices(() => {});
  assert.equal(fetchStub.callCount(), 1, "첫 구독의 첫 poll이 fetch를 내야 한다");

  unsub1(); // 응답이 오기 전에 해지

  const unsub2 = store.subscribeMarketIndices(() => {});
  assert.equal(
    fetchStub.callCount(),
    2,
    "재구독의 첫 poll이 inFlight 표시에 막혀 네트워크 호출 0건으로 삼켜지면 안 된다"
  );

  unsub2();
  fetchStub.resolveOldest();
  fetchStub.resolveOldest();
});

test("구독자가 둘일 때 하나만 해지하면 inFlight를 리셋하지 않는다(남은 구독자가 응답을 기다리는 중)", async () => {
  freshBrowserStorage();
  const fetchStub = deferredFetchStub();
  globalThis.fetch = fetchStub;
  const store = await freshStore();

  const unsubA = store.subscribeMarketIndices(() => {}); // 첫 구독자 → poll 1회
  const unsubB = store.subscribeMarketIndices(() => {}); // 둘째 구독자 → 이미 inFlight라 poll 추가 없음
  assert.equal(fetchStub.callCount(), 1, "두 번째 구독자는 진행 중인 poll에 얹힐 뿐 새 호출을 내지 않는다");

  unsubA(); // 하나만 해지 — 아직 B가 남아 있다

  // 같은 틱에서 바로 poll을 다시 걸어도(실제론 타이머가 하지만 직접 호출로 대체)
  // inFlight가 그대로 true 라면 새 호출이 나가지 않아야 정상이다.
  await store.pollMarketIndices();
  assert.equal(fetchStub.callCount(), 1, "구독자가 남아 있는데 inFlight가 풀리면 안 된다(겹쳐 묻기 방지 계약 위반)");

  unsubB();
  fetchStub.resolveOldest(200, { ok: true });
});

test("정상 경로 회귀 없음 — 응답이 끝난 뒤 바로 또 폴링하면 다시 호출된다", async () => {
  freshBrowserStorage();
  const fetchStub = deferredFetchStub();
  globalThis.fetch = fetchStub;
  const store = await freshStore();

  const p1 = store.pollMarketIndices();
  assert.equal(fetchStub.callCount(), 1);
  fetchStub.resolveOldest(200, { kospi: 2500 });
  await p1;

  const p2 = store.pollMarketIndices();
  assert.equal(fetchStub.callCount(), 2, "앞 요청이 정상 종료됐으면 다음 poll은 그대로 나가야 한다");
  fetchStub.resolveOldest(200, { kospi: 2501 });
  await p2;
});

test("정상 경로 회귀 없음 — 해지 없이 계속 구독 중이면 재구독 처리와 무관하게 동작한다", async () => {
  freshBrowserStorage();
  const fetchStub = deferredFetchStub();
  globalThis.fetch = fetchStub;
  const store = await freshStore();

  const received = [];
  const unsub = store.subscribeMarketIndices((v) => received.push(v));
  assert.equal(fetchStub.callCount(), 1);
  fetchStub.resolveOldest(200, { kospi: 2500 });
  await new Promise((r) => setImmediate(r));

  assert.equal(received.at(-1)?.kind, "http");
  assert.equal(received.at(-1)?.status, 200);

  unsub();
});
