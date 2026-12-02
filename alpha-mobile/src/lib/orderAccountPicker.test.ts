import { describe, it, expect } from 'vitest';
import {
  orderAccountPicker,
  PICKER_NONE_SELECTABLE,
  PICKER_NONE_SELECTABLE_DEAD_BROKER,
  type PickableAccount,
} from './orderAccountPicker';

const 모의: PickableAccount = {
  id: 1,
  name: '모의 연습',
  brokerType: 'kiwoom',
  accountNo: '11110000',
  isMock: true,
  assetClass: 'stock',
};
const 실전: PickableAccount = {
  id: 2,
  name: '실전 국내',
  brokerType: 'kiwoom',
  accountNo: '22220000',
  isMock: false,
  assetClass: 'stock',
};
const 코인: PickableAccount = {
  id: 3,
  name: '업비트봇',
  brokerType: 'upbit',
  accountNo: null,
  isMock: false,
  assetClass: 'crypto',
};

describe('orderAccountPicker — 주문 화면에서 계좌를 바꾼다', () => {
  it('★고쳐진 병★ 계좌가 둘 이상이면 이 화면에서 바꿀 수 있다', () => {
    const p = orderAccountPicker([모의, 실전], 1);
    expect(p.canPick).toBe(true);
    expect(p.choices.map((c) => c.id)).toEqual([1, 2]);
    expect(p.choices[0].selected).toBe(true);
    expect(p.choices[1].selected).toBe(false);
  });

  it('계좌가 하나뿐이면 고르는 시늉을 하지 않는다', () => {
    expect(orderAccountPicker([실전], 2).canPick).toBe(false);
    expect(orderAccountPicker([], null).canPick).toBe(false);
    expect(orderAccountPicker(null, null).choices).toEqual([]);
  });

  it('못 고르는 계좌를 숨기지 않고 이유를 적는다(§178)', () => {
    const p = orderAccountPicker([실전, 코인], 2);
    const c = p.choices.find((x) => x.id === 3)!;
    expect(c.selectable).toBe(false);
    expect(c.reason).toContain('국내주식 주문 폼');
    // 판정을 새로 만들지 않고 폼이 이미 쓰는 것을 그대로 쓴다.
    expect(c.reason).toContain('업비트봇');
    // 지우지 않았다 — 목록에 그대로 있다.
    expect(p.choices).toHaveLength(2);
  });

  it('고를 수 있는 계좌가 하나도 없으면 그 사실을 적는다', () => {
    const p = orderAccountPicker([코인], null);
    expect(p.note).toBe(PICKER_NONE_SELECTABLE);
    expect(p.choices[0].selectable).toBe(false);
  });

  it('평범하면 아무 말도 덧붙이지 않는다', () => {
    expect(orderAccountPicker([모의, 실전], 1).note).toBeNull();
  });

  it('모르는 것은 말하지 않는다 — is_mock 이 없으면 실계좌라고도 모의라고도 안 한다', () => {
    const p = orderAccountPicker([{ id: 9, name: '어떤 계좌', assetClass: 'stock' }], 9);
    expect(p.choices[0].live).toBeNull();
  });

  it('자산군을 못 읽은 계좌는 막지 않는다 — 백엔드도 그때 국내주식으로 취급한다', () => {
    const p = orderAccountPicker([{ id: 8, name: '이름만 있는 계좌' }], 8);
    expect(p.choices[0].selectable).toBe(true);
    expect(p.choices[0].reason).toBeNull();
  });

  it('이름도 증권사도 계좌번호도 없는 줄은 「계좌」라며 내놓지 않는다', () => {
    const p = orderAccountPicker([{ id: 7, assetClass: 'stock' }, 실전], 2);
    expect(p.choices.map((c) => c.id)).toEqual([2]);
    expect(p.canPick).toBe(false);
  });

  it('제목·부제는 확인창과 같은 규칙(orderAccountLine)을 쓴다 — 내부 코드가 새지 않는다', () => {
    const p = orderAccountPicker([코인], 3);
    expect(p.choices[0].title).toBe('업비트봇');
    expect(p.choices[0].meta ?? '').not.toContain('upbit');
  });
});

// ── 붙을 어댑터가 없는 증권사로 만들어진 «국내주식» 계좌 (2026-09-19) ────────
describe('orderAccountPicker — 그 증권사로 주문이 나가는가', () => {
  const 유안타: PickableAccount = {
    id: 9, name: '유안타 계좌', brokerType: 'yuanta', accountNo: '55550000',
    isMock: false, assetClass: 'stock',
  };
  const 키움: PickableAccount = {
    id: 2, name: '실전', brokerType: 'kiwoom', accountNo: '22220000',
    isMock: false, assetClass: 'stock',
  };

  it('계좌 탭이 ⛔ 로 막아 둔 계좌를 「고를 수 있음」 으로 내놓지 않는다', () => {
    const p = orderAccountPicker([키움, 유안타], 2);
    const 죽은줄 = p.choices.find((c) => c.id === 9)!;
    expect(죽은줄.selectable).toBe(false);
    expect(죽은줄.reason).toContain('아직 연동되지 않았습니다');
    // 숨기지는 않는다 — 사라졌다고 읽히면 안 된다(§178).
    expect(p.choices.map((c) => c.id)).toEqual([2, 9]);
    expect(p.choices.find((c) => c.id === 2)!.selectable).toBe(true);
    expect(p.note).toBeNull();
  });

  it('국내주식 계좌가 «있는데» 전부 막힌 회는 「먼저 만들어 주세요」라고 하지 않는다', () => {
    const p = orderAccountPicker([유안타], 9);
    expect(p.note).toBe(PICKER_NONE_SELECTABLE_DEAD_BROKER);
    expect(p.note).not.toBe(PICKER_NONE_SELECTABLE);
    expect(p.note!).not.toContain('먼저 만들어 주세요');
  });

  it('국내주식 계좌가 «아예 없는» 회는 종전 문장 그대로다', () => {
    const p = orderAccountPicker([코인], 3);
    expect(p.note).toBe(PICKER_NONE_SELECTABLE);
  });
});
