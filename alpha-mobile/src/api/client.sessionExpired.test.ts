/**
 * 「세션이 끝났다」가 **실제로 밖까지 나가는가** — 조각(2026-09-16).
 *
 * ★순수 판정만 재면 배선이 빠진 날을 못 잡는다★ `sessionExpiredHref` 가 아무리
 * 옳아도 `client.ts` 가 만료를 알려 주지 않으면 고객은 종전처럼 그 화면에 서 있는다.
 * 그래서 여기서는 `global.fetch` 를 갈아 끼우고 진짜 `api` 를 태워, 만료된 회에
 * **콜백이 오는지** / 처음 켠 사람에게는 **안 오는지**를 잰다.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { api } from './client';

function res(status: number, body: unknown = {}): Response {
  return {
    ok: status >= 200 && status < 300,
    status,
    json: async () => body,
    text: async () => JSON.stringify(body),
  } as unknown as Response;
}

let originalFetch: typeof globalThis.fetch;
let expired: number;

beforeEach(() => {
  originalFetch = globalThis.fetch;
  expired = 0;
  api.setOnSessionExpired(() => { expired += 1; });
  api.clearToken();
});

afterEach(() => {
  globalThis.fetch = originalFetch;
  api.setOnSessionExpired(null);
  api.clearToken();
});

describe('★refresh 까지 거절당하면 «끝났다»고 알린다★', () => {
  it('401 → refresh 도 401 → 콜백 1회 + 토큰이 비워진다', async () => {
    api.setToken('ACCESS-OLD');
    api.setRefreshToken('REFRESH-OLD');
    globalThis.fetch = vi.fn(async () => res(401)) as unknown as typeof globalThis.fetch;

    await expect(api.get('/api/instances')).rejects.toThrow();

    expect(expired).toBe(1);
    expect(api.hasToken()).toBe(false);
  });

  it('refresh 가 살아 있으면 알리지 않는다 — 고객을 내쫓지 않는다', async () => {
    api.setToken('ACCESS-OLD');
    api.setRefreshToken('REFRESH-OLD');
    let n = 0;
    globalThis.fetch = vi.fn(async (url: string) => {
      n += 1;
      if (String(url).includes('/api/auth/refresh')) {
        return res(200, { access_token: 'ACCESS-NEW', refresh_token: 'REFRESH-NEW' });
      }
      return n === 1 ? res(401) : res(200, { ok: true });
    }) as unknown as typeof globalThis.fetch;

    await api.get('/api/instances');

    expect(expired).toBe(0);
    expect(api.hasToken()).toBe(true);
  });

  it('★처음 켠 사람(토큰 없음)의 401 로는 알리지 않는다★ 둘러보지도 못하게 된다', async () => {
    globalThis.fetch = vi.fn(async () => res(401)) as unknown as typeof globalThis.fetch;

    await expect(api.get('/api/instances')).rejects.toThrow();

    expect(expired).toBe(0);
  });

  it('동시에 나간 요청 둘이 같이 만료를 받아도 «한 번만» 알린다', async () => {
    api.setToken('ACCESS-OLD');
    api.setRefreshToken(null);
    globalThis.fetch = vi.fn(async () => res(401)) as unknown as typeof globalThis.fetch;

    await Promise.allSettled([api.get('/api/instances'), api.get('/api/account/license')]);

    expect(expired).toBe(1);
  });
});
