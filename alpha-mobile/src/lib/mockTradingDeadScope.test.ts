import { describe, it, expect } from 'vitest';
import {
  mockDeadAccountAlert,
  firstLiveMockInstanceId,
  allMockDeadNote,
} from './mockTradingDeadScope';
import { brokerSupport } from './brokerSupport';
import { deadInstanceNotice } from './deadInstanceNotice';

const inst = (id: number, broker_type?: string | null) => ({ id, broker_type });

describe('mockDeadAccountAlert — 주문이 나가지 않는 계좌만 막는다', () => {
  it('붙는 증권사(키움·한국투자·업비트)는 아무 말도 하지 않는다', () => {
    for (const bt of ['kiwoom', 'hantu', 'kis', 'upbit']) {
      expect(mockDeadAccountAlert(inst(1, bt))).toBeNull();
    }
  });

  it('모르는 증권사·빈 값은 막지 않는다(§178 — 근거 없이 거절하지 않는다)', () => {
    expect(mockDeadAccountAlert(inst(1, 'someday_securities'))).toBeNull();
    expect(mockDeadAccountAlert(inst(1, ''))).toBeNull();
    expect(mockDeadAccountAlert(inst(1, null))).toBeNull();
    expect(mockDeadAccountAlert(null)).toBeNull();
  });

  it('어댑터가 없는 증권사는 막고, 사유는 계좌 탭과 **같은 한 벌**이다', () => {
    for (const bt of ['yuanta', 'kb', 'nxt', 'samsung', 'mirae', 'daishin', 'nh']) {
      const a = mockDeadAccountAlert(inst(7, bt));
      expect(a, bt).not.toBeNull();
      // 문장을 여기서 새로 짓지 않았다는 못질 — `deadInstanceNotice` 것 그대로다.
      expect(a!.text).toBe(deadInstanceNotice(inst(7, bt))!.text);
      expect(a!.title).toBe('⛔ 이 계좌로는 주문이 나가지 않습니다');
    }
  });

  it('★표가 바뀌면 이 시험도 같이 바뀐다★ 막는 근거는 brokerSupport 뿐이다', () => {
    // 어댑터가 생겨 `selectable:true` 가 되면 이 문도 같이 열려야 한다.
    for (const bt of ['yuanta', 'kb', 'nxt', 'samsung']) {
      expect(brokerSupport(bt).selectable, bt).toBe(false);
    }
    expect(brokerSupport('kiwoom').selectable).toBe(true);
  });
});

describe('firstLiveMockInstanceId — 고르지도 않은 죽은 계좌를 자동으로 선택하지 않는다', () => {
  it('죽은 계좌가 첫 칸이어도 주문이 나가는 첫 계좌를 고른다', () => {
    expect(firstLiveMockInstanceId([inst(3, 'samsung'), inst(4, 'kiwoom')])).toBe(4);
  });

  it('첫 칸이 이미 살아 있으면 그대로 그것이다(종전 동작)', () => {
    expect(firstLiveMockInstanceId([inst(4, 'kiwoom'), inst(5, 'hantu')])).toBe(4);
  });

  it('전부 죽었으면 아무것도 고르지 않는다', () => {
    expect(firstLiveMockInstanceId([inst(3, 'samsung'), inst(9, 'yuanta')])).toBeNull();
  });

  it('빈 목록·없는 목록은 null', () => {
    expect(firstLiveMockInstanceId([])).toBeNull();
    expect(firstLiveMockInstanceId(null)).toBeNull();
    expect(firstLiveMockInstanceId(undefined)).toBeNull();
  });
});

describe('allMockDeadNote — 「계좌가 없다」고 말하지 않는다', () => {
  it('하나라도 고를 수 있으면 아무 말도 하지 않는다', () => {
    expect(allMockDeadNote([inst(3, 'samsung'), inst(4, 'kiwoom')])).toBeNull();
  });

  it('담긴 계좌가 아예 없으면 이 줄의 일이 아니다(그 말은 다른 자리가 한다)', () => {
    expect(allMockDeadNote([])).toBeNull();
    expect(allMockDeadNote(null)).toBeNull();
  });

  it('전부 죽었으면 **몇 개인지 센 그대로** 적고 없다고 하지 않는다', () => {
    const note = allMockDeadNote([inst(3, 'samsung'), inst(9, 'yuanta')]);
    expect(note).not.toBeNull();
    expect(note).toContain('2개');
    expect(note).toContain('⛔');
    // 있는 계좌를 두고 「없다」·「먼저 생성」 이라고 말하지 않는다(§178).
    expect(note).not.toContain('없습니다 —');
    expect(note).toContain('연동된 증권사로 모의 계좌를 만들어 주세요');
  });
});
