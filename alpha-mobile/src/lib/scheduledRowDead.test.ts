import { describe, it, expect } from 'vitest';
import { scheduledRowDeadNotice, scheduledRowsNeedInstances } from './scheduledRowDead';

/**
 * ★이 표는 «화면이 무엇을 말하는가» 를 못박는다★ (BACKLOG ㋐-3′ᵃ¹ᵖ¹ˢ¹ᵈ²¹)
 * 판정 자체는 `deadInstanceNotice`(→ `brokerSupport`) 한 벌이 갖는다 — 여기서
 * 다시 세지 않는다. 여기서 재는 것은 **줄과 계좌를 잇는 자리**다.
 */
describe('scheduledRowDeadNotice', () => {
  const rows = [
    { id: 1, broker_type: 'kiwoom' },
    { id: 2, broker_type: 'yuanta' },
    { id: 3, broker_type: 'ibkr' },
    { id: 4, broker_type: 'nxt' },
  ];

  it('붙을 수 있는 계좌면 아무 말도 안 한다', () => {
    expect(scheduledRowDeadNotice(1, rows)).toBeNull();
  });

  it('어댑터 없는 국내 증권사(유안타)로 걸린 줄은 ⛔ 로 말한다', () => {
    const n = scheduledRowDeadNotice(2, rows);
    expect(n).not.toBeNull();
    expect(n!.mark).toBe('⛔');
    expect(n!.text).toContain('유안타');
  });

  it('해외주식(IBKR)과 거래소(NXT)는 사유가 갈려 있다', () => {
    const us = scheduledRowDeadNotice(3, rows)!;
    const venue = scheduledRowDeadNotice(4, rows)!;
    expect(us.text).not.toBe(venue.text);
    // 영영 오지 않을 것을 기다리게 하지 않는다 — 거래소에는 「연동되면」이 없다.
    expect(venue.text).not.toContain('연동되면');
    expect(us.text).toContain('연동되면');
  });

  it('모르는 계좌·못 읽은 목록에는 단정하지 않는다(§178)', () => {
    expect(scheduledRowDeadNotice(99, rows)).toBeNull();
    expect(scheduledRowDeadNotice(2, [])).toBeNull();
    expect(scheduledRowDeadNotice(2, null)).toBeNull();
    expect(scheduledRowDeadNotice(null, rows)).toBeNull();
    expect(scheduledRowDeadNotice(undefined, rows)).toBeNull();
    expect(scheduledRowDeadNotice(NaN, rows)).toBeNull();
  });
});

describe('scheduledRowsNeedInstances', () => {
  it('판정할 줄이 하나도 없으면 계좌를 안 읽는다', () => {
    expect(scheduledRowsNeedInstances([])).toBe(false);
    expect(scheduledRowsNeedInstances(null)).toBe(false);
    expect(scheduledRowsNeedInstances([{ instance_id: null }])).toBe(false);
  });

  it('줄이 하나라도 계좌를 가리키면 읽는다', () => {
    expect(scheduledRowsNeedInstances([{ instance_id: null }, { instance_id: 7 }])).toBe(true);
  });
});
