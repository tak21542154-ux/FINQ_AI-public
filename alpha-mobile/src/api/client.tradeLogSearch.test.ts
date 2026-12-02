/**
 * 폰 매매일지의 「종목」 칸이 **실제로 서버까지 가는지** 를 잰다.
 *
 * ★왜 URL 을 세는가★ 좁히는 일은 서버가 한다(`GET /api/trade-logs` 의 `search` —
 * 종목코드·종목명 부분일치). 화면이 손에 든 1페이지만 걸러 버리면 「없습니다」가
 * 거짓이 되므로(§178), 여기서 확인해야 하는 것은 «요청에 그 칸이 실렸는가» 다.
 * 그래서 `global.fetch` 를 갈아 끼우고 진짜 `getMyTradeLogs` 를 태운다.
 *
 * ★`symbol` 이 아니라 `search` 다★ 라우트의 `symbol` 은 코드 **완전일치**라
 * 「삼성전자」로는 한 건도 안 걸린다(`trade_logs.py`). 고객이 아는 건 코드가 아니다.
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
      json: async () => ({ count: 0, total: 0, limit: 100, offset: 0, items: [] }),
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

describe('getMyTradeLogs — 종목 검색어', () => {
  it('검색어를 `search` 칸으로 보낸다 (`symbol` 이 아니다)', async () => {
    await api.getMyTradeLogs(7, undefined, 100, 0, '삼성전자');
    const p = lastParams();
    expect(p.get('search')).toBe('삼성전자');
    expect(p.get('symbol')).toBeNull();
  });

  it('[더 보기] 의 다음 페이지도 같은 검색어 안에서 이어 받는다', async () => {
    await api.getMyTradeLogs(30, 'reject', 100, 100, '005930');
    const p = lastParams();
    expect(p.get('search')).toBe('005930');
    expect(p.get('offset')).toBe('100');
    expect(p.get('event')).toBe('reject');
    expect(p.get('days')).toBe('30');
  });

  it('비어 있거나 공백뿐이면 칸 자체를 안 보낸다 — 원래 목록 그대로다', async () => {
    await api.getMyTradeLogs(7, undefined, 100, 0, '   ');
    expect(lastParams().get('search')).toBeNull();
    await api.getMyTradeLogs(7);
    expect(lastParams().get('search')).toBeNull();
  });

  it('앞뒤 공백은 떼고 보낸다 — 붙여 보내면 서버가 한 건도 못 찾는다', async () => {
    await api.getMyTradeLogs(7, undefined, 100, 0, '  카카오 ');
    expect(lastParams().get('search')).toBe('카카오');
  });

  it('서버 상한(40자)을 넘기지 않는다 — 넘기면 422 로 조회가 통째로 실패한다', async () => {
    await api.getMyTradeLogs(7, undefined, 100, 0, 'ㄱ'.repeat(60));
    expect(lastParams().get('search')).toHaveLength(40);
  });
});

// ── 자산군 (2026-09-28 · 조각 ᵈʳᵛ-ᵗˡˢⁱᵈᵉ²²²¹) ────────────────────────────────
// 화면이 고른 자산군이 **요청에 실려야** 서버가 좁힌다. 손에 든 1페이지를 걸러 버리면
// [더 보기] 뒤와 「없습니다」가 둘 다 거짓이 된다(§178).
describe('getMyTradeLogs — 자산군', () => {
  it('고른 자산군을 `asset_class` 칸으로 보낸다', async () => {
    await api.getMyTradeLogs(7, undefined, 100, 0, '', 'spot');
    expect(lastParams().get('asset_class')).toBe('spot');
  });

  it('[더 보기] 의 다음 페이지도 같은 자산군 안에서 이어 받는다', async () => {
    await api.getMyTradeLogs(30, 'reject', 100, 100, '삼성', 'kr_options');
    const p = lastParams();
    expect(p.get('asset_class')).toBe('kr_options');
    expect(p.get('offset')).toBe('100');
    expect(p.get('search')).toBe('삼성');
  });

  it('[전체]이면 칸 자체를 안 보낸다 — 종전 목록 그대로다', async () => {
    await api.getMyTradeLogs(7, undefined, 100, 0, '', '');
    expect(lastParams().get('asset_class')).toBeNull();
    await api.getMyTradeLogs(7);
    expect(lastParams().get('asset_class')).toBeNull();
  });
});
