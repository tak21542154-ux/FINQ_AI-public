import { describe, it, expect } from 'vitest';
import { scheduledCycleRow } from './scheduledCycleSummary';

describe('scheduledCycleRow', () => {
  it('재진입이 실제로 일어났으면 누적 회차를 말한다', () => {
    const row = scheduledCycleRow({ totalCycles: 3 });
    expect(row).not.toBeNull();
    expect(row!.label).toBe('반복매매 재진입');
    expect(row!.value).toBe('누적 3회');
    expect(row!.cycles).toBe(3);
  });

  it('회차가 커지면 자릿수를 끊어 읽기 쉽게 한다', () => {
    expect(scheduledCycleRow({ totalCycles: 1234 })!.value).toBe('누적 1,234회');
  });

  it('0 은 그리지 않는다 — 반복매매를 켠 적 없는 고객에게도 0 이라 성과가 0 인 것처럼 읽힌다', () => {
    expect(scheduledCycleRow({ totalCycles: 0 })).toBeNull();
  });

  it('없거나 숫자가 아니면 그리지 않는다(구버전 서버 응답)', () => {
    expect(scheduledCycleRow({})).toBeNull();
    expect(scheduledCycleRow({ totalCycles: null })).toBeNull();
    expect(scheduledCycleRow({ totalCycles: undefined })).toBeNull();
    expect(scheduledCycleRow({ totalCycles: NaN })).toBeNull();
    expect(scheduledCycleRow({ totalCycles: Infinity })).toBeNull();
  });

  it('서버가 낼 수 없는 값(음수·소수)은 반올림해 있는 척하지 않고 버린다', () => {
    expect(scheduledCycleRow({ totalCycles: -2 })).toBeNull();
    expect(scheduledCycleRow({ totalCycles: 2.5 })).toBeNull();
  });
});
