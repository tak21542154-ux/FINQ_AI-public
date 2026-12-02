import { describe, it, expect } from 'vitest';
import { CREDIT_TYPE_ALLOWED, scheduledCreditType } from './creditType';

describe('scheduledCreditType — 등록이 보내는 credit_type 은 백엔드가 받는 값만', () => {
  // 백엔드 실측(2026-08-27 pydantic): Field(default="", pattern="^(|loan)$").
  // 폰이 보내던 '21' 은 422 라 **모든 등록이 실패**했다.

  it('★어떤 입력에도 백엔드 패턴 밖 값이 나오지 않는다★', () => {
    for (const assetClass of ['stock', 'crypto', 'us_stock', '']) {
      for (const useCredit of [true, false]) {
        expect(CREDIT_TYPE_ALLOWED).toContain(scheduledCreditType({ assetClass, useCredit }));
      }
    }
  });

  it("'21' 은 다시 나올 수 없다 — 이 값이 등록을 통째로 422 로 만들었다", () => {
    for (const assetClass of ['stock', 'crypto']) {
      for (const useCredit of [true, false]) {
        expect(scheduledCreditType({ assetClass, useCredit })).not.toBe('21');
      }
    }
  });

  it('신용융자 매수를 켠 국내주식만 loan — use_credit 과 같은 조건이다', () => {
    expect(scheduledCreditType({ assetClass: 'stock', useCredit: true })).toBe('loan');
  });

  it('신용을 안 켰으면 빈 값 — PC 폼이 안 보내서 들어가는 기본값과 같다', () => {
    expect(scheduledCreditType({ assetClass: 'stock', useCredit: false })).toBe('');
  });

  it('국내주식이 아니면 신용을 켜 뒀어도 빈 값 — use_credit 도 false 로 나간다', () => {
    // `use_credit: assetClass === 'stock' ? useCredit : false` 와 갈라지면
    // 저장된 라벨이 실제 주문 방식과 다른 말을 하게 된다.
    expect(scheduledCreditType({ assetClass: 'crypto', useCredit: true })).toBe('');
    expect(scheduledCreditType({ assetClass: 'us_stock', useCredit: true })).toBe('');
  });

  it('허용값 목록은 백엔드 패턴 그대로다', () => {
    expect([...CREDIT_TYPE_ALLOWED]).toEqual(['', 'loan']);
  });
});
