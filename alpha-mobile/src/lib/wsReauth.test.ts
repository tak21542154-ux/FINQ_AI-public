import { describe, it, expect } from 'vitest';
import { shouldReauthWs } from './wsReauth';

describe('shouldReauthWs — 폰', () => {
  it('token_rejected 면 재발급한다 — 이것이 고객이 겪던 그 회다', () => {
    expect(shouldReauthWs({ type: 'connected', auth: 'token_rejected' }, false)).toBe(true);
  });

  it('★한 번만★ — 이미 해 봤으면 또 하지 않는다(재연결 폭풍 금지)', () => {
    expect(shouldReauthWs({ type: 'connected', auth: 'token_rejected' }, true)).toBe(false);
  });

  it('로그인 연결(user)은 건드리지 않는다', () => {
    expect(shouldReauthWs({ type: 'connected', auth: 'user' }, false)).toBe(false);
  });

  it('비로그인(anonymous)은 건드리지 않는다 — 토큰을 안 실은 정상 회다', () => {
    expect(shouldReauthWs({ type: 'connected', auth: 'anonymous' }, false)).toBe(false);
  });

  it('auth 칸이 없는 응답은 «모르는 회» 다 — 거절로 읽지 않는다(§178)', () => {
    expect(shouldReauthWs({ type: 'connected' }, false)).toBe(false);
  });

  it('connected 가 아닌 메시지는 보지 않는다', () => {
    expect(shouldReauthWs({ type: 'quote', auth: 'token_rejected' }, false)).toBe(false);
  });

  it('빈 값에 터지지 않는다', () => {
    expect(shouldReauthWs(null, false)).toBe(false);
    expect(shouldReauthWs(undefined, false)).toBe(false);
  });
});
