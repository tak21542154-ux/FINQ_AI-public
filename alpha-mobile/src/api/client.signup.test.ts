/**
 * 가입 POST 가 «두 번 나간 회» 를 화면이 알 수 있는가 — 조각 ⓐ-3ᵖ³⁸ᵈ³ˣ¹ᶜ⁵ᵉ‴¹ᵃ′.
 *
 * ★순수 판정만 재면 배선이 빠진 날을 못 잡는다★ 판정(`signupResultNotice`)이
 * 아무리 옳아도 `trialSignup` 이 `resent` 를 안 실어 주면 화면은 종전처럼
 * 「가입 실패」만 띄운다. 그래서 여기서는 `global.fetch` 를 갈아 끼우고 진짜
 * `trialSignup` 을 태워 **던져진 오류에 무엇이 실려 오는지**를 잰다.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { api, API_TIMEOUT_MS, COLD_START_TIMEOUT_MS } from './client';
import { signupFailureView } from '../lib/signupResultNotice';

const BODY = {
  full_name: '홍길동', phone: '01012345678',
  username: 'hong1234', password: 'pw1234', consent: true,
};

/** 1차는 한 바이트도 안 보내고(타임아웃), 2차는 중복으로 거절하는 서버. */
function serverAnswersOnSecondCall(calls: string[], second: () => Response) {
  return vi.fn((url: string, init?: RequestInit) => {
    calls.push(`${init?.method || 'GET'} ${url}`);
    if (calls.length >= 2) return Promise.resolve(second());
    return new Promise<Response>((_resolve, reject) => {
      init?.signal?.addEventListener('abort', () => {
        const err = new Error('Aborted');
        err.name = 'AbortError';
        reject(err);
      });
    });
  });
}

function jsonResponse(status: number, body: unknown): Response {
  return {
    ok: status >= 200 && status < 300,
    status,
    json: async () => body,
  } as unknown as Response;
}

let calls: string[];
let originalFetch: typeof globalThis.fetch;

beforeEach(() => {
  calls = [];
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

describe('trialSignup — 답이 늦어 두 번 나간 회', () => {
  it('가입 POST 는 여전히 재전송된다(콜드스타트 첫 요청이라 그대로 둔 것)', async () => {
    globalThis.fetch = serverAnswersOnSecondCall(
      calls, () => jsonResponse(400, { detail: '이미 사용 중인 아이디입니다.' }),
    ) as unknown as typeof globalThis.fetch;
    await settle(api.trialSignup(BODY as any));
    expect(calls).toHaveLength(2);
    expect(calls[1]).toContain('/api/auth/trial-signup');
  });

  it('★던진 오류에 «두 번 나갔다» 와 상태코드가 실려 온다★', async () => {
    globalThis.fetch = serverAnswersOnSecondCall(
      calls, () => jsonResponse(400, { detail: '이미 사용 중인 아이디입니다.' }),
    ) as unknown as typeof globalThis.fetch;
    const r = await settle(api.trialSignup(BODY as any));
    expect(r.ok).toBe(false);
    expect(r.error.message).toBe('이미 사용 중인 아이디입니다.');
    expect(r.error.resent).toBe(true);
    expect(r.error.httpStatus).toBe(400);
  });

  it('그 오류를 화면 규칙에 태우면 로그인 길이 나온다 — 배선 끝까지', async () => {
    globalThis.fetch = serverAnswersOnSecondCall(
      calls, () => jsonResponse(400, { detail: '이미 사용 중인 아이디입니다.' }),
    ) as unknown as typeof globalThis.fetch;
    const r = await settle(api.trialSignup(BODY as any));
    const view = signupFailureView({
      detail: r.error.message, status: r.error.httpStatus, resent: r.error.resent === true,
    });
    expect(view.offerLogin).toBe(true);
    expect(view.title).toBe('가입 결과 확인 필요');
  });
});

describe('trialSignup — 한 번에 답이 온 회는 종전 그대로', () => {
  it('중복 거절이어도 «두 번 나갔다» 고 하지 않는다', async () => {
    globalThis.fetch = vi.fn((url: string, init?: RequestInit) => {
      calls.push(`${init?.method || 'GET'} ${url}`);
      return Promise.resolve(jsonResponse(400, { detail: '이미 사용 중인 아이디입니다.' }));
    }) as unknown as typeof globalThis.fetch;
    const r = await settle(api.trialSignup(BODY as any));
    expect(calls).toHaveLength(1);
    expect(r.error.resent).toBe(false);
    expect(signupFailureView({
      detail: r.error.message, status: r.error.httpStatus, resent: r.error.resent === true,
    }).offerLogin).toBe(false);
  });

  it('성공 회는 토큰을 그대로 돌려준다', async () => {
    globalThis.fetch = vi.fn(() =>
      Promise.resolve(jsonResponse(200, { access_token: 'a', refresh_token: 'r', username: 'hong1234' })),
    ) as unknown as typeof globalThis.fetch;
    const r = await settle(api.trialSignup(BODY as any));
    expect(r.ok).toBe(true);
    expect(r.value.access_token).toBe('a');
  });
});
