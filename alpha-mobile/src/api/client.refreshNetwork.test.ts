// Q-175 · Q-176 (2026-10-28)
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { api, requestTimeoutMs, ORDER_TIMEOUT_MS, API_TIMEOUT_MS } from './client';

function res(status: number, body: unknown = {}): Response {
  return { ok: status >= 200 && status < 300, status, json: async () => body, text: async () => JSON.stringify(body) } as unknown as Response;
}
let originalFetch: typeof globalThis.fetch;
let expired: number;
beforeEach(() => { originalFetch = globalThis.fetch; expired = 0; api.setOnSessionExpired(() => { expired += 1; }); api.clearToken(); });
afterEach(() => { globalThis.fetch = originalFetch; api.setOnSessionExpired(null); api.clearToken(); });

describe('Q-175 — refresh 가 서버에 안 닿으면 로그아웃시키지 않는다', () => {
  it('401 → refresh 네트워크 오류 → 토큰 유지·만료 알림 0회', async () => {
    api.setToken('A'); api.setRefreshToken('R');
    globalThis.fetch = vi.fn(async (url: string) => {
      if (String(url).includes('/api/auth/refresh')) throw new TypeError('Network request failed');
      return res(401);
    }) as unknown as typeof globalThis.fetch;
    await expect(api.get('/api/instances')).rejects.toThrow(/연결하지 못해/);
    expect(expired).toBe(0);
    expect(api.hasToken()).toBe(true);
  });
  it('401 → refresh 503(DB 장애) → 토큰 유지', async () => {
    api.setToken('A'); api.setRefreshToken('R');
    globalThis.fetch = vi.fn(async (url: string) => (String(url).includes('/api/auth/refresh') ? res(503) : res(401))) as unknown as typeof globalThis.fetch;
    await expect(api.get('/api/instances')).rejects.toThrow();
    expect(expired).toBe(0);
    expect(api.hasToken()).toBe(true);
  });
  it('401 → refresh 401(거절) → 종전대로 세션 종료', async () => {
    api.setToken('A'); api.setRefreshToken('R');
    globalThis.fetch = vi.fn(async () => res(401)) as unknown as typeof globalThis.fetch;
    await expect(api.get('/api/instances')).rejects.toThrow();
    expect(expired).toBe(1);
    expect(api.hasToken()).toBe(false);
  });
});

describe('Q-176 — 주문 경로만 45초', () => {
  it('주문·취소·정정·코인·모의 주문은 45초', () => {
    for (const p of ['/api/instances/3/order', '/api/instances/3/cancel', '/api/instances/12/modify', '/api/crypto/order', '/api/paper-trading/order']) {
      expect(requestTimeoutMs('https://api.krai.co.kr' + p)).toBe(ORDER_TIMEOUT_MS);
    }
  });
  it('조회·그 밖은 종전 20초', () => {
    for (const p of ['/api/instances', '/api/instances/3/open-orders', '/api/paper-trading/orders', '/api/market/indices']) {
      expect(requestTimeoutMs('https://api.krai.co.kr' + p)).toBe(API_TIMEOUT_MS);
    }
  });
});
