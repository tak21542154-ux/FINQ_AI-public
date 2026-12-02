/** `apiErrorStatus` — 상태코드를 **값으로** 낸다 (2026-09-24, 조각 ᵈʳᵛ-h⁴ᵐ⁴). */
import { describe, it, expect } from 'vitest';
import { apiErrorStatus } from './apiErrorText';

describe('apiErrorStatus', () => {
  it('사유가 붙은 꼴에서 숫자를 낸다', () => {
    expect(apiErrorStatus(new Error('API Error: 403 — 비활성화된 계정입니다.'))).toBe(403);
  });

  it('사유 없는 꼴도 낸다', () => {
    expect(apiErrorStatus(new Error('API Error: 401'))).toBe(401);
  });

  it('★부분 일치로 넓히지 않는다★ 사유 안의 숫자는 상태코드가 아니다', () => {
    expect(apiErrorStatus(new Error('API Error: 403 — 401 회 시도했습니다'))).toBe(403);
  });

  it('닿지 못한 회에는 상태코드가 없다 — 지어내지 않는다', () => {
    expect(apiErrorStatus(new Error('Network request failed'))).toBeNull();
  });

  it('접두사가 없는 말(`인증 만료`)도 null 이다', () => {
    expect(apiErrorStatus(new Error('인증 만료'))).toBeNull();
  });

  it('문자열·빈 값도 터지지 않는다', () => {
    expect(apiErrorStatus('API Error: 429 — 잠김')).toBe(429);
    expect(apiErrorStatus(null)).toBeNull();
    expect(apiErrorStatus(undefined)).toBeNull();
  });
});
