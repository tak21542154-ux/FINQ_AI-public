import { describe, it, expect } from 'vitest';
import {
  sniperTradeMoreView,
  SNIPER_TRADE_LIMIT_INITIAL,
  SNIPER_TRADE_LIMIT_MAX,
} from './sniperTradeList';

describe('sniperTradeMoreView', () => {
  it('감춘 것이 없으면 아무 말도 덧붙이지 않는다', () => {
    expect(sniperTradeMoreView({ total: 12, shown: 12, limit: 30 })).toBeNull();
    expect(sniperTradeMoreView({ total: 0, shown: 0, limit: 30 })).toBeNull();
  });

  it('★고치기 전 그 화면★ 43건 중 30건만 왔으면 잘렸다고 말하고 [더 보기] 를 준다', () => {
    const v = sniperTradeMoreView({ total: 43, shown: 30, limit: SNIPER_TRADE_LIMIT_INITIAL });
    expect(v?.kind).toBe('more');
    expect(v?.hidden).toBe(13);
    expect(v?.note).toContain('43');
    expect(v?.note).toContain('30');
    // 두 배(60)로 늘리되 전체 건수(43)를 넘지 않는다.
    expect(v?.nextLimit).toBe(43);
    expect(v?.label).toBe('13건 더 보기');
  });

  it('한 번에 상한까지 뛰지 않는다 — 직전 조회의 두 배까지만', () => {
    const v = sniperTradeMoreView({ total: 400, shown: 30, limit: 30 });
    expect(v?.nextLimit).toBe(60);
    expect(v?.label).toBe('30건 더 보기');

    const v2 = sniperTradeMoreView({ total: 400, shown: 60, limit: 60 });
    expect(v2?.nextLimit).toBe(120);
  });

  it('라우트 상한을 넘겨 보내지 않는다', () => {
    const v = sniperTradeMoreView({ total: 900, shown: 300, limit: 300 });
    expect(v?.nextLimit).toBe(SNIPER_TRADE_LIMIT_MAX);
    expect(v?.label).toBe('200건 더 보기');
  });

  it('상한까지 왔는데도 남으면 버튼을 빼고 상한이라고 밝힌다(§178)', () => {
    const v = sniperTradeMoreView({ total: 900, shown: 500, limit: SNIPER_TRADE_LIMIT_MAX });
    expect(v?.kind).toBe('at_server_max');
    expect(v?.hidden).toBe(400);
    expect(v?.nextLimit).toBeNull();
    expect(v?.label).toBeNull();
    expect(v?.note).toContain('500');
  });

  it('더 불러도 늘지 않으면 버튼을 내밀지 않는다', () => {
    // 서버가 limit 보다 적게 준 상태(total 이 더 크다고 말하는데 행은 안 온다).
    const v = sniperTradeMoreView({ total: 100, shown: 10, limit: 60 });
    expect(v?.kind).toBe('more');
    // shown(10) 보다 nextLimit(100) 이 크니 버튼은 있다.
    expect(v?.label).toBe('90건 더 보기');

    const stuck = sniperTradeMoreView({ total: 40, shown: 40, limit: 20 });
    expect(stuck).toBeNull();
  });

  it('★모르는 것을 단정하지 않는다★ total 이 없으면 아무 말도 안 한다', () => {
    expect(sniperTradeMoreView({ total: null, shown: 20, limit: 30 })).toBeNull();
    expect(sniperTradeMoreView({ shown: 20, limit: 30 })).toBeNull();
    expect(sniperTradeMoreView({ total: NaN, shown: 20, limit: 30 })).toBeNull();
    expect(sniperTradeMoreView({ total: 50, shown: null, limit: 30 })).toBeNull();
  });

  it('limit 을 모르면 받은 줄 수를 기준으로 센다', () => {
    const v = sniperTradeMoreView({ total: 43, shown: 30 });
    expect(v?.nextLimit).toBe(43);
  });
});
