/**
 * 상단줄 문 아이콘 — 세션이 없으면 [로그인] (2026-11-08, v1.0.7 에뮬레이터 실측)
 *
 * 만료로 로그아웃된 뒤 다시 켠 앱은 비로그인 홈으로 열리는데, 문 아이콘이 늘 [로그아웃] 이라
 * 「로그아웃하시겠습니까?」를 물었고 홈 어디에도 [로그인] 손잡이가 없었다.
 */
import { describe, expect, it } from 'vitest';
import { headerSessionAction } from './headerSessionAction';

describe('headerSessionAction', () => {
  it('세션이 있으면 종전 그대로 [로그아웃]', () => {
    expect(headerSessionAction(true)).toEqual({ kind: 'signOut', label: '로그아웃', icon: 'exit-outline' });
  });

  it('★세션이 없으면 [로그인]★ — 없는 세션을 로그아웃하라고 묻지 않는다', () => {
    expect(headerSessionAction(false)).toEqual({ kind: 'signIn', label: '로그인', icon: 'log-in-outline' });
  });

  it('모르는 값은 로그인 쪽이다(참일 때만 로그아웃)', () => {
    for (const v of [null, undefined]) expect(headerSessionAction(v).kind).toBe('signIn');
  });
});
