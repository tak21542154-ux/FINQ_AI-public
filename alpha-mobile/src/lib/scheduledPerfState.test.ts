import { describe, it, expect } from 'vitest';
import { scheduledPerfView } from './scheduledPerfState';

describe('scheduledPerfView — 예약 매매 성과 카드', () => {
  it('첫 조회가 안 끝났으면 카드를 안 그린다', () => {
    const v = scheduledPerfView({ attempted: false, fetched: false, perf: null });
    expect(v.tone).toBe('loading');
    expect(v.showCard).toBe(false);
    expect(v.showStats).toBe(false);
    expect(v.notice).toBeNull();
  });

  it('★조회 실패인데 손에 든 성과가 없으면 사라지지 않고 사유를 말한다★', () => {
    const v = scheduledPerfView({
      attempted: true,
      fetched: false,
      errorText: 'Network request failed',
      perf: null,
    });
    expect(v.tone).toBe('failed');
    expect(v.showCard).toBe(true);
    // 못 받은 것을 「실현손익 0원」·「승률 0%」로 찍지 않는다(§178).
    expect(v.showStats).toBe(false);
    expect(v.notice).toContain('불러오지 못했습니다');
    expect(v.notice).toContain('Network request failed');
  });

  it('실패 사유가 비어 있으면 괄호를 지어내지 않는다', () => {
    const v = scheduledPerfView({ attempted: true, fetched: false, errorText: '   ', perf: null });
    expect(v.tone).toBe('failed');
    expect(v.notice).toBe('전략 성과를 불러오지 못했습니다 — 아래로 당겨 다시 시도해주세요.');
  });

  it('조회는 됐고 청산이 0 건이면 카드를 안 그린다(계좌 사실)', () => {
    const v = scheduledPerfView({ attempted: true, fetched: true, perf: { closed_trades: 0 } });
    expect(v.tone).toBe('empty');
    expect(v.showCard).toBe(false);
    expect(v.showStats).toBe(false);
  });

  it('조회가 성공하고 청산이 있으면 수치를 그린다', () => {
    const v = scheduledPerfView({ attempted: true, fetched: true, perf: { closed_trades: 7 } });
    expect(v.tone).toBe('ready');
    expect(v.showCard).toBe(true);
    expect(v.showStats).toBe(true);
    expect(v.notice).toBeNull();
  });

  it('★데이터가 플래그보다 우선★ 폴링 한 번이 끊겨도 직전 성과를 지우지 않는다', () => {
    const v = scheduledPerfView({
      attempted: true,
      fetched: false,
      errorText: 'timeout',
      perf: { closed_trades: 7 },
    });
    expect(v.tone).toBe('stale');
    expect(v.showCard).toBe(true);
    expect(v.showStats).toBe(true); // 숨기는 쪽으로 틀리지 않는다
    expect(v.notice).toContain('최신 값을 받지 못했습니다');
    expect(v.notice).toContain('timeout');
  });

  it('성공 직후에는 낡았다는 말을 붙이지 않는다', () => {
    const v = scheduledPerfView({ attempted: true, fetched: true, perf: { closed_trades: 1 } });
    expect(v.notice).toBeNull();
  });

  it('closed_trades 가 숫자가 아니면 수치를 그리지 않는다', () => {
    const v = scheduledPerfView({
      attempted: true,
      fetched: true,
      perf: { closed_trades: Number.NaN },
    });
    expect(v.tone).toBe('empty');
    expect(v.showStats).toBe(false);
  });

  it('closed_trades 가 없는(null) 응답도 0 으로 본다', () => {
    const v = scheduledPerfView({ attempted: true, fetched: true, perf: { closed_trades: null } });
    expect(v.tone).toBe('empty');
    expect(v.showCard).toBe(false);
  });

  it('입력이 비어 있으면 loading — 아무것도 단정하지 않는다', () => {
    const v = scheduledPerfView({});
    expect(v.tone).toBe('loading');
    expect(v.showCard).toBe(false);
    expect(v.notice).toBeNull();
  });

  it('수치를 그리는 갈래는 반드시 카드도 그린다', () => {
    const cases = [
      { attempted: true, fetched: true, perf: { closed_trades: 3 } },
      { attempted: true, fetched: false, perf: { closed_trades: 3 } },
      { attempted: true, fetched: false, perf: null },
      { attempted: true, fetched: true, perf: { closed_trades: 0 } },
      {},
    ];
    for (const c of cases) {
      const v = scheduledPerfView(c);
      if (v.showStats) expect(v.showCard).toBe(true);
    }
  });
});
