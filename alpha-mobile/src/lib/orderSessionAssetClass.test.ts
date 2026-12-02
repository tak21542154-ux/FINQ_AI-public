/**
 * orderSessionAssetClass — 폰 「주문」 화면이 **장 상태를 물을 자산군을 하나로 본다**.
 *
 * ★고객이 겪던 일(2026-10-01 실측 — 소스로 셌다, 추측 0건)★
 * AI 브리핑(`app/briefing.tsx`) 의 「Top 10 심층 분석」 카드를 눌러 종목을 고르면
 * 그 setStock 에 `assetClass` 가 **없었다**(세 setStock 중 이 한 곳만 빠졌다 —
 * `app/(tabs)/info.tsx:372`·`app/condition-search.tsx:761` 은 싣는다).
 * 그 뒤 「주문」 화면은 같은 빈 값을 **두 가지로** 읽었다 ::
 *   · `orderTarget(stock)` → `assetClass ?? 'stock'` → **국내주식으로 보고 주문을 받는다**
 *   · 장 상태 게이트 → `stock?.assetClass ?? null` → `sessionMarketFor(null)` → `null`
 *     → `GET /api/market/session` 을 **아예 부르지 않는다** → `session` 이 영원히 null
 *     → `orderTabClosedNotice(side, null)` 가 `null` → 「장 마감」이 **한 글자도 없다**
 * 즉 한 화면이 「이 종목은 주문할 수 있다」면서 장이 닫혀 있다는 말은 하지 않았다.
 * 시세 탭은 같은 종목에 대고 「장 마감」을 적는다(`app/(tabs)/market.tsx:525` 는
 * `?? 'stock'`) — 두 화면이 같은 종목을 두고 다른 말을 했다.
 *
 * 이 시험은 **기본값이 한 벌임**을 못박는다 — 주문을 받는 잣대와 장 상태를 묻는
 * 잣대가 갈리면 빨강이 된다.
 */
import { describe, it, expect } from 'vitest';
import { orderTarget } from './phoneOrderTarget';
import { sessionMarketFor } from './marketSessionView';

describe('주문 화면은 «주문을 받는 그 자산군» 으로 장 상태를 묻는다', () => {
  it('자산군이 비어 있어도 — 국내주식으로 주문을 받으므로 kr_stock 을 묻는다', () => {
    // 브리핑 카드가 실어 보내던 모양 그대로(자산군 칸이 없다).
    const t = orderTarget({ code: '005930', name: '삼성전자', price: 71000 });
    expect(t.canOrder).toBe(true);          // 폼은 국내주식으로 보고 주문을 받는다
    expect(t.assetClass).toBe('stock');     // ★그 본 값이 밖으로 나온다★
    expect(sessionMarketFor(t.assetClass)).toBe('kr_stock');  // ★서버에 묻는다★
  });

  it('비어 있는 자산군을 null 로 읽으면 서버에 묻지 않는다 — 그 길을 막는다', () => {
    // 고치기 전 코드가 하던 일. 이 줄이 통과한다는 것은 «null 로 읽으면 침묵» 이
    // 사실이라는 뜻이고, 그래서 위 시험이 지키는 것이 있다는 뜻이다.
    expect(sessionMarketFor(null)).toBeNull();
    expect(sessionMarketFor(undefined)).toBeNull();
  });

  it('국내·해외주식은 각자의 시장을 묻는다', () => {
    expect(sessionMarketFor(orderTarget({ code: '005930', assetClass: 'stock' }).assetClass)).toBe('kr_stock');
    expect(sessionMarketFor(orderTarget({ code: 'AAPL', assetClass: 'us_stock' }).assetClass)).toBe('us_stock');
  });

  it('24시간 자산군은 여전히 묻지 않는다 — 코인에 주식 휴장을 씌우지 않는다', () => {
    for (const ac of ['crypto', 'spot', 'futures'] as const) {
      const t = orderTarget({ code: 'BTC', assetClass: ac });
      expect(t.canOrder).toBe(false);                   // 이 폼은 국내주식 전용이다
      expect(t.assetClass).toBe(ac);                    // 받은 값을 바꾸지 않는다
      expect(sessionMarketFor(t.assetClass)).toBeNull(); // ★장 상태를 묻지 않는다★
    }
  });

  it('종목이 없을 때도 자산군 칸은 비지 않는다(기본값이 한 벌이다)', () => {
    const t = orderTarget({ code: '' });
    expect(t.canOrder).toBe(false);
    expect(t.assetClass).toBe('stock');
  });
});
