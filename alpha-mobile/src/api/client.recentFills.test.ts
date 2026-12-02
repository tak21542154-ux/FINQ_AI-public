/**
 * 폰 계좌 「전략·봇 체결」 칸이 **봇 청산을 실제로 달라고 하는지** 를 잰다.
 *
 * ★왜 URL 을 세는가(조각 ᶜᵖⁿ-b⁶ᵃ⁴ʸ²ᵈ³³ᶜ⁴)★ 봇 줄을 합치는 일은 서버가 한다
 * (`GET /api/instances/fills/recent` 의 `include_bot` — `instances.py`). 서버
 * 기본값이 `false` 라, 화면이 그 칸을 안 실으면 봇 줄은 **한 줄도 안 온다.**
 * 제목만 「전략·봇 체결」 로 바꾸고 요청을 안 바꾸면 그 제목이 곧 거짓이 된다(§178).
 * 그래서 여기서 확인하는 것은 «요청에 그 칸이 실렸는가» 다 — `global.fetch` 를
 * 갈아 끼우고 진짜 `getRecentFills` 를 태운다.
 *
 * ★배너는 종전 그대로여야 한다★ 체결 배너(`src/ui/FillToast.tsx`)는 이 인자를
 * 안 넘긴다 — 봇이 청산할 때마다 배너가 뜨는 것은 다른 결정이다. 그 «안 붙음» 도
 * 함께 잰다(둘이 갈라진 것이 이 조각의 요점이라, 한쪽만 재면 나머지가 조용히
 * 따라 움직인다).
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import api from './client';

let sent: string[];
let originalFetch: typeof globalThis.fetch;

beforeEach(() => {
  sent = [];
  originalFetch = globalThis.fetch;
  globalThis.fetch = vi.fn((url: string) => {
    sent.push(String(url));
    return Promise.resolve({
      ok: true,
      status: 200,
      json: async () => ({ fills: [], count: 0, server_time: '2026-09-18T12:00:00+09:00' }),
    } as unknown as Response);
  }) as unknown as typeof globalThis.fetch;
});

afterEach(() => {
  globalThis.fetch = originalFetch;
});

/** 마지막 요청의 쿼리 칸들. */
function lastParams(): URLSearchParams {
  return new URLSearchParams(sent[sent.length - 1].split('?')[1] ?? '');
}

describe('getRecentFills — 봇 청산을 달라고 하는 회와 아닌 회', () => {
  it('계좌 칸은 `include_bot=true` 를 실어 보낸다', async () => {
    await api.getRecentFills(undefined, 50, { includeBot: true });
    expect(lastParams().get('include_bot')).toBe('true');
    expect(lastParams().get('limit')).toBe('50');
  });

  it('체결 배너처럼 안 달라고 한 회는 칸 자체를 안 보낸다 — 종전 목록 그대로다', async () => {
    await api.getRecentFills('2026-09-18T00:00:00+09:00', 50);
    const p = lastParams();
    expect(p.get('include_bot')).toBeNull();
    expect(p.get('since')).toBe('2026-09-18T00:00:00+09:00');
  });

  it('`includeBot: false` 도 칸을 안 보낸다 — 서버 기본값과 같은 뜻이다', async () => {
    await api.getRecentFills(undefined, 50, { includeBot: false });
    expect(lastParams().get('include_bot')).toBeNull();
  });
});
