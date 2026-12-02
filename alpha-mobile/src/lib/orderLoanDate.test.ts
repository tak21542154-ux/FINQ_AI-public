import { describe, it, expect } from 'vitest';
import {
  LOAN_ORDER_SENT,
  LOAN_DATE_VALUE_TEXT,
  LOAN_DATE_NOTE,
  loanDateVisible,
  pressLoanDate,
} from './orderLoanDate';

describe('orderLoanDate — 「대출일」 행은 채워질 수 없는 칸이다', () => {
  it('이 폼은 신용/대출 주문을 내지 않는다 — 어댑터의 credit 이 기본값으로 남는다', () => {
    // instances.py:522 가 `fn(symbol, int(qty), price, order_type)` 로 위치인자 넷만
    // 넘기므로 hantu_broker.buy 의 `credit: bool = False` 가 그대로 남는다.
    // 여기가 true 로 뒤집히면 아래 안내 문구가 전부 거짓말이 된다.
    expect(LOAN_ORDER_SENT).toBe(false);
  });

  it('행은 매수 탭에만 선다 — 고치기 전과 같은 조건이다', () => {
    expect(loanDateVisible('buy')).toBe(true);
    expect(loanDateVisible('sell')).toBe(false);
    expect(loanDateVisible('modify')).toBe(false);
  });

  it('빈 상자가 아니라 값이 있다 — 「해당 없음」', () => {
    expect(LOAN_DATE_VALUE_TEXT).toBe('해당 없음');
    expect(LOAN_DATE_VALUE_TEXT.trim()).not.toBe('');
  });

  it('눌러도 고른 척하지 않는다 — 대출일은 바뀌지 않는다', () => {
    // 고른 척하면 고객은 신용 매수를 낸 줄 알고 현금 매수를 낸다.
    expect(pressLoanDate().changed).toBe(false);
  });

  it('누르면 왜 비어 있는지 말한다', () => {
    expect(pressLoanDate().note).toBe(LOAN_DATE_NOTE);
    expect(LOAN_DATE_NOTE).toContain('현금');
  });

  it('신용융자가 이 앱 어디에 있는지 말한다 — 예약 매매 등록', () => {
    // scheduled-new.tsx:1470 「신용융자 매수 (레버리지)」 → use_credit →
    // scheduled_strategy_engine 이 credit= 로 어댑터에 넘긴다. 실제로 있는 길이다.
    expect(LOAN_DATE_NOTE).toContain('예약 매매');
  });

  it('※ 이 폼에 신용이 있다고 말하지 않는다', () => {
    expect(LOAN_DATE_NOTE).not.toContain('신용융자로 나갑니다');
  });
});
