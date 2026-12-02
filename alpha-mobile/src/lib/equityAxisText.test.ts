/**
 * 자산곡선 y축 표기 회귀 — 폰 사본.
 *
 * ★고정하는 것★ 달러 계좌에서 축이 '만' 을 찍지 않을 것, 눈금이 좁을 때
 * 위·아래가 같은 글자로 뭉개지지 않을 것, 반올림으로 값을 부풀리지 않을 것.
 * 세 가지 모두 PC 에서 실제로 났던 결함이다(`1e20906a1`).
 */
import { describe, it, expect } from 'vitest';
import { equityAxisText } from './equityAxisText';

describe('equityAxisText — 달러 계좌', () => {
  it("$10,500 을 '1만' 으로 찍지 않는다", () => {
    expect(equityAxisText(10_500, 42, 'USD')).toBe('$10,500');
  });

  it('눈금이 좁으면 소수를 늘려 위·아래가 뭉개지지 않는다', () => {
    // 눈금 간격 0.42 → 소수 1자리. 간격이 더 좁으면(0.042) 2자리까지 늘어난다.
    expect(equityAxisText(10_500.21, 0.42, 'USD')).toBe('$10,500.2');
    expect(equityAxisText(10_500.05, 0.42, 'USD')).toBe('$10,500.0');
    expect(equityAxisText(10_500.21, 0.042, 'USD')).toBe('$10,500.21');
  });

  it('$10,000 미만에도 통화가 붙는다 (원화로 읽히지 않는다)', () => {
    expect(equityAxisText(6_998.45, 1000, 'USD')).toBe('$6,998');
  });
});

describe('equityAxisText — 원화 계좌', () => {
  it('만 단위로 접되 반올림으로 부풀리지 않는다', () => {
    // 10,499,999원 → '1,049만'. 반올림이면 '1,050만' 이 되어 없는 돈이 생긴다.
    expect(equityAxisText(10_499_999, 1_000_000, 'KRW')).toBe('1,049만');
  });

  it('1만 미만은 접지 않고 원값에 원을 붙인다', () => {
    expect(equityAxisText(9_800, 100, 'KRW')).toBe('9,800원');
  });

  it('억 단위는 소수 두 자리를 유지한다', () => {
    expect(equityAxisText(123_456_789, 1_000_000, 'KRW')).toBe('1.23억');
  });
});

describe('equityAxisText — 값이 없을 때', () => {
  it('숫자가 아니면 0 으로 채우지 않는다 (§178)', () => {
    expect(equityAxisText(Number.NaN, 1, 'KRW')).toBe('—');
    expect(equityAxisText(Number.POSITIVE_INFINITY, 1, 'USD')).toBe('—');
  });
});
