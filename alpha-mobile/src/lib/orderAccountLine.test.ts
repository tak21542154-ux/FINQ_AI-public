import { describe, it, expect } from 'vitest';
import {
  orderAccountLine,
  ORDER_ACCOUNT_LIVE_NOTE,
  ORDER_ACCOUNT_MOCK_NOTE,
} from './orderAccountLine';

describe('orderAccountLine — 이 주문이 어느 계좌로 나가는지', () => {
  it('이름·증권사·계좌번호를 아는 대로 적는다', () => {
    const r = orderAccountLine({
      name: '내 주식봇',
      brokerType: 'kiwoom',
      accountNo: '12345678',
      isMock: false,
    });
    expect(r).not.toBeNull();
    expect(r!.title).toBe('내 주식봇');
    expect(r!.meta).toContain('12345678');
    // 증권사 이름은 새로 짓지 않고 `brokerLabel` 한 벌을 쓴다.
    expect(r!.meta).not.toContain('kiwoom');
  });

  it('★고쳐진 병★ 실계좌면 실제 자금이 나간다고 누르기 전에 말한다', () => {
    const r = orderAccountLine({ name: '실전', brokerType: 'kiwoom', isMock: false });
    expect(r!.live).toBe(true);
    expect(r!.note).toBe(ORDER_ACCOUNT_LIVE_NOTE);
    expect(r!.note).toContain('실제 자금');
  });

  it('모의 계좌면 돈이 나가지 않는다고 말한다', () => {
    const r = orderAccountLine({ name: '모의봇', brokerType: 'kiwoom', isMock: true });
    expect(r!.live).toBe(false);
    expect(r!.note).toBe(ORDER_ACCOUNT_MOCK_NOTE);
  });

  it('★모르면 아무 말도 하지 않는다(§178)★ is_mock 이 없으면 실계좌라고도 모의라고도 안 한다', () => {
    for (const v of [undefined, null] as const) {
      const r = orderAccountLine({ name: '어떤 계좌', brokerType: 'kiwoom', isMock: v });
      expect(r!.live).toBeNull();
      expect(r!.note).toBeNull();
      // 계좌 자체는 여전히 보여 준다 — 모르는 것은 모의/실계좌 여부뿐이다.
      expect(r!.title).toBe('어떤 계좌');
    }
  });

  it('이름이 이미 증권사를 품고 있으면 두 번 적지 않는다(기본 이름 「키움증권 실전」)', () => {
    const r = orderAccountLine({
      name: '키움증권 실전',
      brokerType: 'kiwoom',
      accountNo: '999',
      isMock: false,
    });
    expect(r!.title).toBe('키움증권 실전');
    expect(r!.meta).toBe('999');
  });

  it('이름이 없으면 증권사, 그것도 없으면 계좌번호를 제목으로 쓴다', () => {
    expect(orderAccountLine({ brokerType: 'kiwoom', accountNo: '77' })!.title).toBe('키움증권');
    expect(orderAccountLine({ accountNo: '77' })!.title).toBe('77');
  });

  it('제목으로 쓴 값을 아랫줄에 되풀이하지 않는다', () => {
    expect(orderAccountLine({ accountNo: '77' })!.meta).toBeNull();
    expect(orderAccountLine({ brokerType: 'kiwoom' })!.meta).toBeNull();
  });

  it('모르는 증권사 id 는 이름을 지어내지 않고 그대로 적는다(§178)', () => {
    const r = orderAccountLine({ name: '계좌', brokerType: 'someday_sec', accountNo: '1' });
    expect(r!.meta).toContain('someday_sec');
  });

  it('계좌가 없거나 적을 것이 하나도 없으면 null — 사유 줄이 이미 말한다', () => {
    expect(orderAccountLine(null)).toBeNull();
    expect(orderAccountLine(undefined)).toBeNull();
    expect(orderAccountLine({})).toBeNull();
    expect(orderAccountLine({ name: '   ', brokerType: ' ', accountNo: '' })).toBeNull();
  });

  it('공백만 있는 칸은 없는 것으로 본다', () => {
    const r = orderAccountLine({ name: ' 내 계좌 ', brokerType: ' ', accountNo: ' ' });
    expect(r!.title).toBe('내 계좌');
    expect(r!.meta).toBeNull();
  });
});
