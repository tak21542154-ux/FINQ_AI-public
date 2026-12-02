import { describe, it, expect, beforeEach } from 'vitest';
import {
  saveTradeLogView,
  restoreTradeLogView,
  clearTradeLogCache,
  TRADE_LOG_CACHE_TTL_MS,
} from './tradeLogCache';

const r = (id: number) => ({ id });
const page = (from: number, n: number) => Array.from({ length: n }, (_, i) => r(from - i));

beforeEach(() => clearTradeLogCache());

describe('매매일지 — 화면을 나갔다 와도 펼쳐 둔 뒷페이지가 남는다', () => {
  it('300건을 펼쳐 두고 나갔다 오면 300건 그대로 돌아온다', () => {
    saveTradeLogView({ days: 7, event: '', items: page(300, 300), total: 543, lastPageCount: 100 }, 1000);
    const back = restoreTradeLogView(2000);
    expect(back).not.toBeNull();
    expect(back!.items).toHaveLength(300);
    expect(back!.items[0].id).toBe(300);
    expect(back!.total).toBe(543);
    // 「여기가 끝인가」 판정이 이어져야 [더 보기] 가 계속 나온다
    expect(back!.lastPageCount).toBe(100);
  });

  it('필터도 같이 돌아온다 — 떠난 자리로 돌아간다', () => {
    saveTradeLogView({ days: 30, event: 'reject', items: page(120, 120), total: 120, lastPageCount: 20 }, 1000);
    const back = restoreTradeLogView(1000);
    expect(back!.days).toBe(30);
    expect(back!.event).toBe('reject');
  });

  it('든 게 없으면 null — 호출부는 종전처럼 처음부터 부른다', () => {
    expect(restoreTradeLogView(1000)).toBeNull();
  });
});

describe('§178 — 남의 것·오래된 것을 그 사람 것인 양 그리지 않는다', () => {
  it('나이가 TTL 을 넘으면 안 돌려준다', () => {
    saveTradeLogView({ days: 7, event: '', items: page(200, 200), total: 200, lastPageCount: 100 }, 1000);
    expect(restoreTradeLogView(1000 + TRADE_LOG_CACHE_TTL_MS)).not.toBeNull();
    saveTradeLogView({ days: 7, event: '', items: page(200, 200), total: 200, lastPageCount: 100 }, 1000);
    expect(restoreTradeLogView(1000 + TRADE_LOG_CACHE_TTL_MS + 1)).toBeNull();
  });

  it('한 번 늙어서 버린 뒤에는 시간을 되돌려도 안 살아난다', () => {
    saveTradeLogView({ days: 7, event: '', items: page(200, 200), total: 200, lastPageCount: 100 }, 1000);
    expect(restoreTradeLogView(1000 + TRADE_LOG_CACHE_TTL_MS + 1)).toBeNull();
    expect(restoreTradeLogView(1000)).toBeNull();
  });

  it('계정이 바뀌면(clear) 다음 사람에게 안 보인다', () => {
    saveTradeLogView({ days: 7, event: '', items: page(50, 50), total: 50, lastPageCount: 50 }, 1000);
    clearTradeLogCache();
    expect(restoreTradeLogView(1000)).toBeNull();
  });

  it('빈 목록은 들지 않는다 — 「기록이 없습니다」를 미리 그리지 않는다', () => {
    saveTradeLogView({ days: 7, event: '', items: page(50, 50), total: 50, lastPageCount: 50 }, 1000);
    saveTradeLogView({ days: 7, event: 'fail', items: [], total: 0, lastPageCount: 0 }, 1000);
    expect(restoreTradeLogView(1000)).toBeNull();
  });

  it('마지막에 보던 목록 한 벌만 든다 — 필터를 바꾸면 그쪽으로 갈린다', () => {
    saveTradeLogView({ days: 7, event: '', items: page(300, 300), total: 300, lastPageCount: 100 }, 1000);
    saveTradeLogView({ days: 1, event: 'reject', items: page(5, 5), total: 5, lastPageCount: 5 }, 1100);
    const back = restoreTradeLogView(1100)!;
    expect(back.days).toBe(1);
    expect(back.event).toBe('reject');
    expect(back.items).toHaveLength(5);
  });

  it('종목 검색어도 함께 되돌린다 — 좁혀 둔 목록을 전체인 양 그리지 않는다', () => {
    saveTradeLogView(
      { days: 30, event: '', search: '삼성전자', items: page(7, 7), total: 7, lastPageCount: 7 },
      1000,
    );
    const back = restoreTradeLogView(1000)!;
    expect(back.search).toBe('삼성전자');
    expect(back.days).toBe(30);
  });

  it('검색어 없이 든 목록은 되살릴 때도 없다 — 없던 좁힘을 지어내지 않는다', () => {
    saveTradeLogView({ days: 7, event: '', items: page(3, 3), total: 3, lastPageCount: 3 }, 1000);
    expect(restoreTradeLogView(1000)!.search).toBe('');
  });

  it('되살린 목록을 화면이 주물러도 들고 있는 것은 안 변한다(사본을 준다)', () => {
    saveTradeLogView({ days: 7, event: '', items: page(3, 3), total: 3, lastPageCount: 3 }, 1000);
    const first = restoreTradeLogView(1000)!;
    first.items.push(r(999));
    expect(restoreTradeLogView(1000)!.items).toHaveLength(3);
  });
});

// ── 자산군까지 들어야 한다 (2026-09-28 · 조각 ᵈʳᵛ-ᵗˡˢⁱᵈᵉ²²²¹) ────────────────
// 「코인 현물」로 좁혀 둔 목록을 자산군 칩이 [전체] 인 화면에 되살리면 **전체 기록인 양**
// 보여 준다 — days·event·search 를 열쇠에 넣은 이유와 같다(§178).
describe('saveTradeLogView — 자산군', () => {
  it('걸어 둔 자산군을 함께 들고 함께 되돌린다', () => {
    saveTradeLogView({
      days: 30, event: 'reject', search: '', assetClass: 'spot',
      items: [{ id: 1 }], total: 1, lastPageCount: 1,
    }, 1000);
    expect(restoreTradeLogView(1000)?.assetClass).toBe('spot');
  });

  it('안 걸어 둔 회는 빈 문자열이다 — 없는 자산군을 지어내지 않는다', () => {
    saveTradeLogView({
      days: 7, event: '', search: '', items: [{ id: 2 }], total: 1, lastPageCount: 1,
    }, 1000);
    expect(restoreTradeLogView(1000)?.assetClass).toBe('');
  });
});
