/**
 * 폰 「주문」 매수 탭 「매수가능 금액」 (조각 ㋿¹⁹⁵ᶠ′)
 *
 * ★고치기 전★ 매수 탭은 얼마까지 살 수 있는지 한 줄도 말하지 않았다. 고객은 수량을
 * 치고 [매수] 를 누른 뒤에야 증권사가 거절하는 것으로 잔고 부족을 알았다.
 *
 * ★여기서 고정하는 것★
 *   · 못 읽었으면 **0원이라고 말하지 않는다**(§178) — 사유를 말한다
 *   · 실패가 최우선이다 — 성공한 뒤 실패하면 화면의 수는 낡은 것이다
 *   · `available_cash === 0` 은 **진짜 답**이다. '못 읽음' 과 섞이면 안 된다
 *   · 판정은 안 한다 — 이 파일은 주문을 막지 않는다
 */

import { describe, it, expect } from 'vitest';
import {
  buyableState,
  krwText,
  stockBalanceReasonNote,
  BUYABLE_IDLE_NOTE,
  BUYABLE_LOADING_NOTE,
  BUYABLE_NO_INSTANCE_NOTE,
  BUYABLE_SCOPE_NOTE,
  CASH_FIELD_ORDERABLE,
  CASH_FIELD_UNNAMED_NOTE,
  cashFieldNote,
  cashFieldOtherNote,
} from './buyableCash';

const base = { loading: false, loaded: false, error: null, raw: null, instanceId: 3 };

describe('아직 물어보지 않은 상태', () => {
  it('계좌를 안 골랐으면 무엇을 해야 수가 나오는지 말한다', () => {
    const s = buyableState({ ...base, instanceId: null });
    expect(s.kind).toBe('idle');
    expect(s.note).toBe(BUYABLE_NO_INSTANCE_NOTE);
  });

  it('조회 전에는 조회하지 않았다고 말한다 — 0원이 아니다', () => {
    const s = buyableState(base);
    expect(s.kind).toBe('idle');
    expect(s.note).toBe(BUYABLE_IDLE_NOTE);
    expect(s.note).not.toContain('0원');
  });

  it('읽는 중에는 없다고 말하지 않는다', () => {
    const s = buyableState({ ...base, loading: true });
    expect(s.kind).toBe('loading');
    expect(s.note).toBe(BUYABLE_LOADING_NOTE);
  });
});

describe('실패가 최우선이다', () => {
  it('한 번 성공한 뒤 실패하면 낡은 수가 아니라 사유를 낸다', () => {
    const s = buyableState({
      ...base,
      loaded: true,
      raw: { available_cash: 1000000, reason: null },
      error: new Error('네트워크'),
    });
    expect(s.kind).toBe('failed');
    expect(s.note).toContain('/api/instances/{id}/stock-balance');
    expect(s.note).toContain('0원이라고 단정하지 않습니다');
  });

  it('읽는 중이어도 사유가 손에 있으면 그것부터 말한다', () => {
    const s = buyableState({ ...base, loading: true, error: new Error('x') });
    expect(s.kind).toBe('failed');
  });
});

describe('서버가 금액을 못 낸 갈래 — 0 을 만들지 않는다', () => {
  it('중지된 계좌', () => {
    const s = buyableState({
      ...base,
      loaded: true,
      raw: { available_cash: null, reason: 'not_running' },
    });
    expect(s.kind).toBe('unknown');
    expect(s.note).toContain('가동중이 아니라');
    expect(s.note).toContain(BUYABLE_SCOPE_NOTE);
    expect(s.note).not.toContain('0원');
  });

  it('코인 계좌는 이 화면이 답하는 척하지 않는다', () => {
    const s = buyableState({
      ...base,
      loaded: true,
      raw: { available_cash: null, reason: 'use_crypto_balance' },
    });
    expect(s.kind).toBe('unknown');
    expect(s.note).toContain('코인·해외 거래소');
  });

  it('모르는 사유는 지어내지 않고 그대로 옮긴다', () => {
    const s = buyableState({
      ...base,
      loaded: true,
      raw: { available_cash: null, reason: 'error: TimeoutError' },
    });
    expect(s.kind).toBe('unknown');
    expect(s.note).toContain('TimeoutError');
  });

  it('사유조차 없으면 사유가 없다고 말한다', () => {
    const s = buyableState({ ...base, loaded: true, raw: { available_cash: null } });
    expect(s.kind).toBe('unknown');
    expect(s.note).toContain('사유 없음');
  });

  it('응답이 객체가 아니어도 화면이 깨지지 않는다', () => {
    for (const raw of [null, 'nope', 42, []]) {
      const s = buyableState({ ...base, loaded: true, raw });
      expect(['unknown']).toContain(s.kind);
    }
  });

  it('숫자로 읽히지 않는 금액은 버린다', () => {
    const s = buyableState({
      ...base,
      loaded: true,
      raw: { available_cash: '몰라요', reason: 'unreadable_balance' },
    });
    expect(s.kind).toBe('unknown');
    expect(s.note).toContain('숫자로 읽지 못했습니다');
  });
});

describe('실제로 읽은 갈래', () => {
  it('금액과 단위를 붙여 말한다', () => {
    const s = buyableState({
      ...base,
      loaded: true,
      raw: { available_cash: 1234567, reason: null },
    });
    expect(s.kind).toBe('have');
    if (s.kind !== 'have') return;
    expect(s.cash).toBe(1234567);
    expect(s.cashText).toBe('1,234,567원');
    expect(s.note).toBe('매수가능 1,234,567원');
  });

  it('★0원은 진짜 답이다★ 못 읽음과 섞이지 않는다', () => {
    const s = buyableState({ ...base, loaded: true, raw: { available_cash: 0, reason: null } });
    expect(s.kind).toBe('have');
    expect(s.note).toBe('매수가능 0원');
  });

  it('문자열로 온 금액도 숫자로 읽는다', () => {
    const s = buyableState({ ...base, loaded: true, raw: { available_cash: '5000' } });
    expect(s.kind).toBe('have');
    if (s.kind !== 'have') return;
    expect(s.cash).toBe(5000);
  });

  it('모의투자 계좌는 실잔고로 읽히지 않게 밝힌다', () => {
    const s = buyableState({
      ...base,
      loaded: true,
      raw: { available_cash: 10000000, is_mock: true },
    });
    expect(s.note).toBe('모의투자 계좌 매수가능 10,000,000원');
  });

  it('실계좌에는 꼬리표를 붙이지 않는다', () => {
    const s = buyableState({
      ...base,
      loaded: true,
      raw: { available_cash: 10000, is_mock: false },
    });
    expect(s.note).toBe('매수가능 10,000원');
  });
});

describe('이 현금이 어느 칸의 값인가 (조각 ㋿¹⁹⁵ᶠ′³ᶜ¹″)', () => {
  /**
   * 브리지 `/balance` 의 `deposit` 키에는 **주문가능금액**과, 옛 브리지가 그 자리에
   * 덮어쓰던 **추정예탁자산(계좌 총액)** 이 둘 다 들어올 수 있다. 브리지는 자동
   * 업데이트가 없어 옛 버전이 고객 PC 에 섞여 돈다 — 그때 이 화면은 계좌 총액을
   * 「매수가능」이라 부르고, [최대] 는 그 수로 살 수 없는 주수를 채웠다.
   */
  const withCash = (extra: Record<string, unknown>) =>
    buyableState({ ...base, loaded: true, raw: { available_cash: 10000000, reason: null, ...extra } });

  it('이름표가 「주문가능금액」이면 종전 그대로 부른다', () => {
    const s = withCash({ cash_field: CASH_FIELD_ORDERABLE, cash_field_expected: true });
    expect(s.note).toBe('매수가능 10,000,000원');
  });

  it('★이름표가 없으면 「매수가능」이라 부르지 않는다★ 수는 그대로 낸다', () => {
    const s = withCash({ cash_field: null, cash_field_expected: true });
    expect(s.kind).toBe('have');
    if (s.kind !== 'have') return;
    expect(s.cash).toBe(10000000);          // 숫자를 지우지 않는다
    expect(s.note).toContain('증권사 잔고 (항목 미확인) 10,000,000원');
    expect(s.note).toContain(CASH_FIELD_UNNAMED_NOTE);
    expect(s.note).not.toContain('매수가능 10,000,000원');
  });

  it('★단정하지 않는다★ 「계좌 총액입니다」라고 말하지 않는다', () => {
    expect(CASH_FIELD_UNNAMED_NOTE).toContain('알려주지 않았습니다');
    expect(CASH_FIELD_UNNAMED_NOTE).toContain('클 수 있습니다');
    expect(CASH_FIELD_UNNAMED_NOTE).not.toContain('계좌 총액입니다');
  });

  it('무엇을 하면 제 이름을 받는지 말한다', () => {
    expect(CASH_FIELD_UNNAMED_NOTE).toContain('PC 의 키움 브리지를 최신 버전으로');
  });

  it('모르는 이름이 오면 받은 이름을 그대로 옮긴다', () => {
    const s = withCash({ cash_field: '추정예탁자산', cash_field_expected: true });
    expect(s.note).toContain(cashFieldOtherNote('추정예탁자산'));
    expect(s.note).toContain('「추정예탁자산」');
  });

  it('★이름표를 다루지 않는 증권사에는 아무 말도 만들지 않는다★', () => {
    expect(cashFieldNote({ cash_field: null, cash_field_expected: false })).toBeNull();
    expect(cashFieldNote({})).toBeNull();
    expect(withCash({ cash_field_expected: false }).note).toBe('매수가능 10,000,000원');
  });

  it('빈 문자열·공백은 이름표가 아니다', () => {
    expect(cashFieldNote({ cash_field: '', cash_field_expected: true })).toBe(CASH_FIELD_UNNAMED_NOTE);
    expect(cashFieldNote({ cash_field: '  ', cash_field_expected: true })).toBe(CASH_FIELD_UNNAMED_NOTE);
  });

  it('모의투자 꼬리표와 겹쳐도 둘 다 말한다', () => {
    const s = withCash({ is_mock: true, cash_field: null, cash_field_expected: true });
    expect(s.note).toContain('모의투자 계좌 증권사 잔고 (항목 미확인)');
  });

  it('금액을 못 읽은 회에는 이름표를 말하지 않는다 — 사유가 먼저다', () => {
    const s = buyableState({
      ...base,
      loaded: true,
      raw: { available_cash: null, reason: 'not_running', cash_field_expected: true },
    });
    expect(s.kind).toBe('unknown');
    expect(s.note).not.toContain(CASH_FIELD_UNNAMED_NOTE);
  });
});

describe('금액 문자열', () => {
  it('소수를 통째로 버리지 않는다', () => {
    expect(krwText(1234.56)).toBe('1,234.56원');
  });
  it('정수는 자릿수만 끊는다', () => {
    expect(krwText(1000000)).toBe('1,000,000원');
  });
  it('음수도 그대로 말한다 — 부호를 지우면 다른 계좌가 된다', () => {
    expect(krwText(-500)).toBe('-500원');
  });
});

describe('사유 문장', () => {
  it('알려진 사유는 고객의 말로 옮긴다', () => {
    expect(stockBalanceReasonNote('not_running')).toContain('가동중이 아니라');
  });
  it('모르는 사유는 원문을 남긴다 — 삼키면 고객이 물어볼 것이 없어진다', () => {
    expect(stockBalanceReasonNote('weird_reason')).toContain('weird_reason');
  });

  it('조회 실패는 증권사가 말한 것을 적는다 — 예외 이름은 안 나간다', () => {
    // 조각 ᶜᵖⁿ-b⁶ᵃ⁴ˣ¹ᵈ²ᵇ²′ᵃ¹ᵇ²ᵝ¹ᵅ — 서버가 이제 원문을 싣는다.
    const note = stockBalanceReasonNote(
      'error: RuntimeError: EGW00123 접근토큰이 만료되었습니다',
    );
    expect(note).toContain('EGW00123 접근토큰이 만료되었습니다');
    expect(note).not.toContain('RuntimeError');
  });

  it('원문이 없는 회는 종전과 한 글자도 같다(§178)', () => {
    expect(stockBalanceReasonNote('error: TimeoutError')).toBe(
      '증권사 잔고 조회가 실패했습니다 (TimeoutError).',
    );
  });
});
