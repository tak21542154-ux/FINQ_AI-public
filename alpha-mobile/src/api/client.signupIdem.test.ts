/**
 * 가입 재전송 «멱등 키» 배선 — 조각 ⓐ-3ᵖ³⁸ᵈ³ˣ¹ᶜ⁵ᵉ‴¹ᵃ″.
 *
 * ★키가 몸통에 실리는지, 그리고 재전송된 2차에도 «같은 키» 가 실리는지★
 * 키가 재전송마다 갈리면 서버는 두 요청을 다른 시도로 보고 1차의 결과를 못 준다
 * — 그러면 고객은 종전처럼 「이미 사용 중인 아이디」를 읽는다. 판정이 아니라
 * 배선을 재는 자리다(`global.fetch` 를 갈아 끼우고 진짜 `trialSignup` 을 태운다).
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { api, API_TIMEOUT_MS, COLD_START_TIMEOUT_MS } from './client';

const BODY = {
  full_name: '홍길동', phone: '01012345678',
  username: 'hong1234', password: 'pw1234', consent: true,
};

function jsonResponse(status: number, body: unknown): Response {
  return { ok: status >= 200 && status < 300, status, json: async () => body } as unknown as Response;
}

let bodies: any[];
let originalFetch: typeof globalThis.fetch;

beforeEach(() => {
  bodies = [];
  originalFetch = globalThis.fetch;
  vi.useFakeTimers();
});
afterEach(() => {
  vi.useRealTimers();
  globalThis.fetch = originalFetch;
});

async function settle<T>(p: Promise<T>): Promise<any> {
  const done = p.then((value) => ({ ok: true, value }), (error) => ({ ok: false, error }));
  await vi.advanceTimersByTimeAsync(API_TIMEOUT_MS + COLD_START_TIMEOUT_MS + 1_000);
  return done;
}

/** 1차는 답이 없어 타임아웃, 2차는 서버가 1차 결과를 그대로 돌려주는 회. */
function silentThen(second: () => Response) {
  return vi.fn((_url: string, init?: RequestInit) => {
    bodies.push(JSON.parse(String(init?.body ?? '{}')));
    if (bodies.length >= 2) return Promise.resolve(second());
    return new Promise<Response>((_r, reject) => {
      init?.signal?.addEventListener('abort', () => {
        const err = new Error('Aborted'); err.name = 'AbortError'; reject(err);
      });
    });
  });
}

describe('trialSignup — 멱등 키', () => {
  it('키를 몸통에 실어 보낸다(서버가 받아 주는 최소 길이 8 이상)', async () => {
    globalThis.fetch = vi.fn((_u: string, init?: RequestInit) => {
      bodies.push(JSON.parse(String(init?.body ?? '{}')));
      return Promise.resolve(jsonResponse(200, { access_token: 'a', refresh_token: 'r' }));
    }) as unknown as typeof globalThis.fetch;
    await settle(api.trialSignup(BODY as any));
    expect(typeof bodies[0].idempotency_key).toBe('string');
    expect(bodies[0].idempotency_key.length).toBeGreaterThanOrEqual(8);
  });

  it('★재전송된 2차에도 «같은» 키가 실린다★ 갈리면 서버가 1차 결과를 못 준다', async () => {
    globalThis.fetch = silentThen(
      () => jsonResponse(200, { access_token: 'a', refresh_token: 'r', username: 'hong1234' }),
    ) as unknown as typeof globalThis.fetch;
    const r = await settle(api.trialSignup(BODY as any));
    expect(bodies).toHaveLength(2);
    expect(bodies[1].idempotency_key).toBe(bodies[0].idempotency_key);
    // 서버가 1차의 토큰을 돌려주면 고객은 아무것도 안 하고 들어간다.
    expect(r.ok).toBe(true);
    expect(r.value.access_token).toBe('a');
  });

  it('시도가 다르면 키도 다르다 — 두 사람의 가입이 한 키로 묶이면 안 된다', async () => {
    globalThis.fetch = vi.fn((_u: string, init?: RequestInit) => {
      bodies.push(JSON.parse(String(init?.body ?? '{}')));
      return Promise.resolve(jsonResponse(200, { access_token: 'a', refresh_token: 'r' }));
    }) as unknown as typeof globalThis.fetch;
    await settle(api.trialSignup(BODY as any));
    await settle(api.trialSignup(BODY as any));
    expect(bodies[1].idempotency_key).not.toBe(bodies[0].idempotency_key);
  });

  it('호출자가 준 키가 있으면 그것을 쓴다(덮어쓰지 않는다)', async () => {
    globalThis.fetch = vi.fn((_u: string, init?: RequestInit) => {
      bodies.push(JSON.parse(String(init?.body ?? '{}')));
      return Promise.resolve(jsonResponse(200, { access_token: 'a', refresh_token: 'r' }));
    }) as unknown as typeof globalThis.fetch;
    await settle(api.trialSignup({ ...BODY, idempotency_key: 'caller-key-0001' } as any));
    expect(bodies[0].idempotency_key).toBe('caller-key-0001');
  });

  it('서버가 여전히 중복으로 거절하면 «가름» 은 종전 그대로 남는다(구버전 서버)', async () => {
    globalThis.fetch = silentThen(
      () => jsonResponse(400, { detail: '이미 사용 중인 아이디입니다.' }),
    ) as unknown as typeof globalThis.fetch;
    const r = await settle(api.trialSignup(BODY as any));
    expect(r.ok).toBe(false);
    expect(r.error.resent).toBe(true);
    expect(r.error.httpStatus).toBe(400);
  });
});
