/**
 * `timedFetch` 가 **실제로** 무엇을 다시 보내는지 — 판정이 아니라 «전송 동작» 을 잰다.
 *
 * ★순수 판정만 재면 배선이 빠진 날을 못 잡는다★ 조각 ⓐ-3ᵖ³⁸ᵈ³ˣ¹ᶜ⁵ᵉ‴¹ᵃ 가 막으려는
 * 사고는 「주문 POST 가 두 번 나가는 것」이라, 세어야 하는 것은 `fetch` **호출 횟수**다.
 * 그래서 `global.fetch` 를 갈아 끼우고 진짜 `timedFetch` 를 태운다.
 * (`src/api/client.ts` 는 `react-native` 를 import 하지 않아 node 에서 그대로 읽힌다.)
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { ORDER_TIMEOUT_MS, timedFetch, API_TIMEOUT_MS, COLD_START_TIMEOUT_MS } from './client';
import { noResendTimeoutText } from '../lib/requestResend';

interface Sent { url: string; method?: string }

/** 서버가 TCP 는 받아주고 **한 바이트도 안 보내는** 회 — 실제 장애 모양 그대로. */
function silentServer(sent: Sent[]) {
  return vi.fn((url: string, init?: RequestInit) => {
    sent.push({ url, method: init?.method });
    return new Promise<Response>((_resolve, reject) => {
      init?.signal?.addEventListener('abort', () => {
        const err = new Error('Aborted');
        err.name = 'AbortError';
        reject(err);
      });
    });
  });
}

const BASE = 'https://api.krai.co.kr';

let sent: Sent[];
let originalFetch: typeof globalThis.fetch;

beforeEach(() => {
  sent = [];
  originalFetch = globalThis.fetch;
  globalThis.fetch = silentServer(sent) as unknown as typeof globalThis.fetch;
  vi.useFakeTimers();
});

afterEach(() => {
  vi.useRealTimers();
  globalThis.fetch = originalFetch;
});

/** 두 상한을 모두 넘겨 «다시 보냈다면» 그것까지 끝나게 한다. */
async function runToEnd<T>(p: Promise<T>): Promise<unknown> {
  const settled = p.then(
    (v) => ({ ok: true, value: v }),
    (e) => ({ ok: false, error: e }),
  );
  await vi.advanceTimersByTimeAsync(API_TIMEOUT_MS + COLD_START_TIMEOUT_MS + 1_000);
  return settled;
}

describe('timedFetch — 타임아웃 뒤 재전송', () => {
  it('★주문 POST 는 한 번만 나간다★ (고객이 한 번 눌렀는데 두 번 나가던 것)', async () => {
    const r: any = await runToEnd(
      timedFetch(`${BASE}/api/instances/12/order`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ symbol: '005930', quantity: 10 }),
      }),
    );
    expect(sent).toHaveLength(1);
    expect(r.ok).toBe(false);
    // Q-176(2026-10-28): 주문 경로는 45초를 기다린다 — 재전송 0회는 그대로.
    expect(r.error.message).toBe(noResendTimeoutText(ORDER_TIMEOUT_MS));
  });

  it('조회는 여태대로 한 번 더 기다린다 — 콜드스타트 재시도가 살아 있다', async () => {
    const r: any = await runToEnd(timedFetch(`${BASE}/api/quote?symbol=005930`));
    expect(sent).toHaveLength(2);
    expect(r.ok).toBe(false);
    expect(r.error.message).toContain('서버가 응답하지 않습니다');
  });

  it('로그인 POST 도 한 번 더 기다린다 — 첫 고객이 항상 실패하면 안 된다', async () => {
    await runToEnd(
      timedFetch(`${BASE}/api/auth/login`, { method: 'POST', body: '{}' }),
    );
    expect(sent).toHaveLength(2);
  });

  it('회원 탈퇴 DELETE 는 한 번만 나간다', async () => {
    await runToEnd(
      timedFetch(`${BASE}/api/auth/me`, { method: 'DELETE', body: '{}' }),
    );
    expect(sent).toHaveLength(1);
  });

  it('호출부가 signal 을 준 회는 여태 그대로 — 상한도 재전송도 걸지 않는다', async () => {
    const ctl = new AbortController();
    void timedFetch(`${BASE}/api/instances/12/order`, { method: 'POST', signal: ctl.signal });
    await vi.advanceTimersByTimeAsync(API_TIMEOUT_MS + 1_000);
    expect(sent).toHaveLength(1);
  });
});
