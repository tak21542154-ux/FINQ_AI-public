import { describe, it, expect } from 'vitest';
import { normalizeKisAccountNo, kisAccountNoError, KIS_ACCOUNT_NO_ERROR } from './kisAccountNo';

describe('kisAccountNo', () => {
  it('하이픈·공백을 제거한다', () => {
    expect(normalizeKisAccountNo('81012345-01')).toBe('8101234501');
    expect(normalizeKisAccountNo(' 8101 2345 01 ')).toBe('8101234501');
  });
  it('9자리는 오류', () => {
    expect(kisAccountNoError('korea', 'openapi', '810123450')).toBe(KIS_ACCOUNT_NO_ERROR);
  });
  it('빈값은 오류', () => {
    expect(kisAccountNoError('korea', 'openapi', '')).toBe(KIS_ACCOUNT_NO_ERROR);
  });
  it('10자리는 통과 (하이픈 포함도)', () => {
    expect(kisAccountNoError('korea', 'openapi', '8101234501')).toBeNull();
    expect(kisAccountNoError('kis_us', 'openapi', '81012345-01')).toBeNull();
  });
  it('11자리는 오류', () => {
    expect(kisAccountNoError('korea', 'openapi', '81012345011')).toBe(KIS_ACCOUNT_NO_ERROR);
  });
  it('비KIS·ocx 는 검사 안 함', () => {
    expect(kisAccountNoError('kiwoom', 'openapi', 'abc')).toBeNull();
    expect(kisAccountNoError('upbit', 'openapi', '')).toBeNull();
    expect(kisAccountNoError('korea', 'ocx', '')).toBeNull();
  });
});
