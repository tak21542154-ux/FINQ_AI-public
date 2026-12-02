import { describe, it, expect } from 'vitest';
import { scheduledExpiredDetailNote, SCHEDULED_EXPIRED_DETAIL_NOTE } from './scheduledExpiredDetailNote';
import { SUPPORT_PHONE } from './accountDeleteNotice';

describe('scheduledExpiredDetailNote — 라이선스 만료·계정 정지로 끝난 전략에 "할 일"을 적는다', () => {
  it('exit_reason === "expired" 일 때만 적는다', () => {
    expect(scheduledExpiredDetailNote('expired')).toBe(SCHEDULED_EXPIRED_DETAIL_NOTE);
  });

  it('다른 사유·빈 값·모르는 값에는 아무 말도 안 한다(§178)', () => {
    expect(scheduledExpiredDetailNote('take_profit')).toBeNull();
    expect(scheduledExpiredDetailNote('circuit_breaker')).toBeNull();
    expect(scheduledExpiredDetailNote('')).toBeNull();
    expect(scheduledExpiredDetailNote(undefined)).toBeNull();
    expect(scheduledExpiredDetailNote(null)).toBeNull();
  });

  it('전화번호는 이 앱이 이미 쓰는 그 번호와 같다 — 두 곳이 다르면 안 된다', () => {
    expect(SCHEDULED_EXPIRED_DETAIL_NOTE).toContain(SUPPORT_PHONE);
    expect(SUPPORT_PHONE).toBe('010-4694-5203');
  });

  it('"다시 등록" 과 "고객센터 문의" 를 둘 다 말한다 — PC·웹 사본과 한 글자도 다르지 않다', () => {
    expect(SCHEDULED_EXPIRED_DETAIL_NOTE).toContain('새로 등록해 주셔야 합니다');
    expect(SCHEDULED_EXPIRED_DETAIL_NOTE).toContain('고객센터');
  });
});
